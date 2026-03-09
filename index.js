require('dotenv').config();
const { Client, LocalAuth, MessageMedia, Channel } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

// Patch Channel structure to prevent crash when channelMetadata is missing
if (Channel && Channel.prototype && Channel.prototype._patch) {
    const oldPatch = Channel.prototype._patch;
    Channel.prototype._patch = function (data) {
        if (data && !data.channelMetadata) {
            data.channelMetadata = {};
        }
        return oldPatch.call(this, data);
    };
}

// Monkey-patch Client.prototype.sendMessage to inject the chat.msgs fix and link preview wait
const oldSendMessage = Client.prototype.sendMessage;
Client.prototype.sendMessage = async function(chatId, content, options = {}) {
    if (this.pupPage) {
        try {
            await this.pupPage.evaluate(() => {
                if (window.WWebJS && window.WWebJS.sendMessage && !window.WWebJS.sendMessage._patched) {
                    const oldWWebJSMessage = window.WWebJS.sendMessage;
                    window.WWebJS.sendMessage = async function(chat, content, options) {
                        if (chat && !chat.msgs) {
                            chat.msgs = { add: () => {} };
                        }
                        
                        // Automatically try link preview if not explicitly disabled
                        const shouldTryPreview = options.linkPreview !== false;
                        if (shouldTryPreview && window.Store.LinkPreview && window.Store.Validators) {
                            const link = window.Store.Validators.findLink(content);
                            if (link) {
                                let preview;
                                // Try up to 3 times with a delay
                                for (let i = 0; i < 3; i++) {
                                    preview = await window.Store.LinkPreview.getLinkPreview(link);
                                    if (preview && preview.data) break;
                                    await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5s between attempts
                                }
                                
                                if (preview && preview.data) {
                                    const previewData = preview.data;
                                    previewData.preview = true;
                                    previewData.subtype = 'url';
                                    Object.assign(options, previewData);
                                }
                            }
                        }
                        delete options.linkPreview; // Remove the flag before passing to internal function

                        return oldWWebJSMessage.apply(this, arguments);
                    };
                    window.WWebJS.sendMessage._patched = true;
                }
            });
        } catch (err) {
            console.warn(`Link preview patch failed (likely detached frame): ${err.message}`);
        }
    }
    return oldSendMessage.apply(this, arguments);
};

const express = require('express');
const cors = require('cors');
const axios = require('axios'); // Add axios for webhooks
const app = express();
const port = process.env.PORT || 3000;

// CORS configuration
const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS ? process.env.CORS_ALLOWED_ORIGINS.split(',') : '*';
app.use(cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-API-KEY']
}));

// Config
const API_KEY = process.env.API_KEY || 'your-default-api-key';
const WEBHOOK_URL = process.env.WEBHOOK_URL; // URL to notify on events

const apiKeyMiddleware = (req, res, next) => {
    const providedKey = req.headers['x-api-key'];
    if (providedKey && providedKey === API_KEY) {
        next();
    } else {
        res.status(401).json({ error: 'Unauthorized: Invalid or missing API Key' });
    }
};

app.use(express.json());

// Helper for API requests to ensure client is ready and handle common errors
const handleRequest = async (res, fn) => {
    if (!isClientReady) {
        return res.status(503).json({ error: 'Client is not ready. Please wait for authentication or check QR code.' });
    }
    try {
        let retries = 3;
        while (retries > 0) {
            try {
                const result = await fn();
                if (!res.headersSent) res.json(result);
                return;
            } catch (err) {
                if ((err.message.includes('detached Frame') || err.message.includes('Session closed')) && retries > 1) {
                    console.warn(`Retrying request due to Puppeteer error: ${err.message}`);
                    retries--;
                    await new Promise(resolve => setTimeout(resolve, 2000));
                    continue;
                }
                throw err;
            }
        }
    } catch (error) {
        console.error('API Error:', error);
        if (!res.headersSent) res.status(500).json({ error: error.message });
    }
};

// Helper to send webhook
const sendWebhook = async (event, data) => {
    if (WEBHOOK_URL) {
        try {
            await axios.post(WEBHOOK_URL, { event, data, timestamp: Date.now() }, {
                headers: { 'X-API-KEY': API_KEY }
            });
        } catch (error) {
            console.error(`Webhook error (${event}):`, error.message);
        }
    }
};

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
    }
});

let isClientReady = false;

client.on('qr', (qr) => {
    console.log('QR RECEIVED', qr);
    qrcode.generate(qr, { small: true });
    sendWebhook('qr', { qr });
});

client.on('ready', () => {
    console.log('Client is ready!');
    isClientReady = true;
    sendWebhook('ready', { status: 'connected' });
});

client.on('message', async msg => {
    sendWebhook('message', msg);
    if (msg.body === '!ping') {
        msg.reply('pong');
    }
});

client.on('message_create', async msg => {
    // Fired on all messages, including ones sent by you
    sendWebhook('message_create', msg);
});

client.on('change_state', state => {
    console.log('STATE CHANGED:', state);
    if (state === 'CONNECTED') {
        isClientReady = true;
    } else if (state === 'DISCONNECTED' || state === 'CONFLICT' || state === 'UNPAIRED' || state === 'UNLAUNCHED') {
        console.warn(`isClientReady set to false due to state: ${state}`);
        isClientReady = false;
    }
    sendWebhook('status_change', { state });
});

client.on('contact_update', (contact) => {
    // Fired when a contact's profile info (status, name, etc.) changes
    sendWebhook('contact_update', contact);
});

client.on('disconnected', (reason) => {
    console.log('Client was logged out', reason);
    isClientReady = false;
    sendWebhook('disconnected', { reason });
});

// Apply middleware to API endpoints
app.use(apiKeyMiddleware);

// --- API Endpoints ---

// 1. Sending Messages
app.post('/send-message', (req, res) => {
    const { number, message, options } = req.body;
    handleRequest(res, async () => {
        const chatId = number.includes('@') ? number : `${number}@c.us`;
        const response = await client.sendMessage(chatId, message, options);
        return { success: true, response };
    });
});

// 2. Sending Media
app.post('/send-media', (req, res) => {
    const { number, url, caption, filename } = req.body;
    handleRequest(res, async () => {
        const chatId = number.includes('@') ? number : `${number}@c.us`;
        const media = await MessageMedia.fromUrl(url);
        const response = await client.sendMessage(chatId, media, { caption, filename });
        return { success: true, response };
    });
});

// 3. Group Management
app.post('/groups/create', (req, res) => {
    const { title, participants } = req.body;
    handleRequest(res, () => client.createGroup(title, participants));
});

app.post('/groups/add-participants', (req, res) => {
    const { groupId, participants } = req.body;
    handleRequest(res, async () => {
        const chat = await client.getChatById(groupId);
        if (chat.isGroup) {
            await chat.addParticipants(participants);
            return { success: true };
        } else {
            res.status(400).json({ error: 'Not a group' });
            return null;
        }
    });
});

// 4. Chat Retrieval
app.get('/chats', (req, res) => {
    handleRequest(res, () => client.getChats());
});

app.get('/chats/:id/messages', (req, res) => {
    const { id } = req.params;
    const { limit = 20 } = req.query;
    handleRequest(res, async () => {
        const chat = await client.getChatById(id);
        return await chat.fetchMessages({ limit: parseInt(limit) });
    });
});

// 5. Message Interactions
app.post('/messages/:id/react', (req, res) => {
    // This is maintained for compatibility but the more specific one below is preferred
    res.status(501).json({ error: 'Use /messages/:chatId/:messageId/react instead' });
});

// 6. Profile & Status
app.post('/set-status', (req, res) => {
    const { status } = req.body;
    handleRequest(res, async () => {
        await client.setStatus(status);
        return { success: true };
    });
});

app.post('/set-display-name', (req, res) => {
    const { name } = req.body;
    handleRequest(res, async () => {
        await client.setDisplayName(name);
        return { success: true };
    });
});

app.get('/profile-pic/:number', (req, res) => {
    const { number } = req.params;
    handleRequest(res, async () => {
        const chatId = number.includes('@') ? number : `${number}@c.us`;
        const url = await client.getProfilePicUrl(chatId);
        return { url };
    });
});

// 7. Chat Actions (Archive, Pin, Mute)
app.post('/chats/:id/archive', (req, res) => {
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        await chat.archive();
        return { success: true };
    });
});

app.post('/chats/:id/unarchive', (req, res) => {
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        await chat.unarchive();
        return { success: true };
    });
});

app.post('/chats/:id/pin', (req, res) => {
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        const success = await chat.pin();
        return { success };
    });
});

app.post('/chats/:id/mute', (req, res) => {
    const { durationInSeconds } = req.body;
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        await chat.mute(durationInSeconds ? new Date(Date.now() + durationInSeconds * 1000) : null);
        return { success: true };
    });
});

// 8. Message Actions (Delete, Edit, React)
app.delete('/messages/:chatId/:messageId', (req, res) => {
    const { chatId, messageId } = req.params;
    const { everyone = true } = req.query;
    handleRequest(res, async () => {
        const chat = await client.getChatById(chatId);
        const messages = await chat.fetchMessages({ limit: 100 });
        const message = messages.find(m => m.id.id === messageId);
        if (message) {
            await message.delete(everyone === 'true');
            return { success: true };
        } else {
            res.status(404).json({ error: 'Message not found in recent history' });
            return null;
        }
    });
});

app.post('/messages/:chatId/:messageId/react', (req, res) => {
    const { chatId, messageId } = req.params;
    const { reaction } = req.body;
    handleRequest(res, async () => {
        const chat = await client.getChatById(chatId);
        const messages = await chat.fetchMessages({ limit: 100 });
        const message = messages.find(m => m.id.id === messageId);
        if (message) {
            await message.react(reaction);
            return { success: true };
        } else {
            res.status(404).json({ error: 'Message not found' });
            return null;
        }
    });
});

// 9. Utilities & Info
app.get('/info', (req, res) => {
    handleRequest(res, async () => {
        const version = await client.getWWebVersion();
        const info = client.info;
        return { version, info };
    });
});

app.get('/contacts', (req, res) => {
    handleRequest(res, () => client.getContacts());
});

app.get('/contacts/:id', (req, res) => {
    handleRequest(res, () => client.getContactById(req.params.id));
});

app.get('/labels', (req, res) => {
    handleRequest(res, () => client.getLabels());
});

app.post('/check-number/:number', (req, res) => {
    const { number } = req.params;
    handleRequest(res, async () => {
        const chatId = number.includes('@') ? number : `${number}@c.us`;
        const isRegistered = await client.isRegisteredUser(chatId);
        return { number, isRegistered };
    });
});

// 10. Channel Operations (Newsletters)
app.get('/channels', (req, res) => {
    handleRequest(res, () => client.getChannels());
});

app.get('/channels/search', (req, res) => {
    const { query, limit } = req.query;
    handleRequest(res, () => client.searchChannels({ 
        query, 
        limit: limit ? parseInt(limit) : 10 
    }));
});

app.post('/channels/create', (req, res) => {
    const { title, description } = req.body;
    handleRequest(res, async () => {
        const response = await client.createChannel(title, { description });
        return { success: true, response };
    });
});

app.get('/channels/:id', (req, res) => {
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        if (chat.isChannel) {
            return chat;
        } else {
            res.status(400).json({ error: 'Not a channel' });
            return null; // Return null to signal handled error
        }
    });
});

app.post('/channels/:id/subscribe', (req, res) => {
    handleRequest(res, async () => {
        await client.subscribeToChannel(req.params.id);
        return { success: true };
    });
});

app.post('/channels/:id/unsubscribe', (req, res) => {
    handleRequest(res, async () => {
        await client.unsubscribeFromChannel(req.params.id);
        return { success: true };
    });
});

app.post('/channels/:id/mute', (req, res) => {
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        await chat.mute();
        return { success: true };
    });
});

app.post('/channels/:id/unmute', (req, res) => {
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        await chat.unmute();
        return { success: true };
    });
});

app.get('/channels/:id/invite-link', (req, res) => {
    handleRequest(res, async () => {
        const chat = await client.getChatById(req.params.id);
        const link = await chat.getInviteLink();
        return { link };
    });
});

app.delete('/channels/:id', (req, res) => {
    handleRequest(res, async () => {
        await client.deleteChannel(req.params.id);
        return { success: true };
    });
});

app.post('/channels/:id/send-message', (req, res) => {
    const { message, options } = req.body;
    handleRequest(res, async () => {
        const response = await client.sendMessage(req.params.id, message, { ...options, sendSeen: false });
        return { success: true, response };
    });
});

app.post('/channels/:id/send-media', (req, res) => {
    const { url, caption, filename, options } = req.body;
    handleRequest(res, async () => {
        const media = await MessageMedia.fromUrl(url);
        const response = await client.sendMessage(req.params.id, media, { ...options, caption, filename, sendSeen: false });
        return { success: true, response };
    });
});

client.initialize();

app.listen(port, () => {
    console.log(`API Server running on port ${port}`);
});
