# WA-Lite API User Guide

This guide provides detailed instructions on how to set up, configure, and use the WA-Lite API implementation.

## 1. Prerequisites
- Node.js (v16 or higher recommended)
- npm (Node Package Manager)
- A WhatsApp account on a mobile device
- Tested with `chromium-browser` in Linux for `arm64`

## 2. Installation
1. Clone or download this project.
2. In the project directory, run:
   ```bash
   npm install
   ```

## 3. Configuration
1. Rename `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Edit `.env` and set your preferred values:
   - `API_KEY`: A secure string for authenticating your requests.
   - `WEBHOOK_URL`: (Optional) An external URL to receive event notifications.
   - `PORT`: The port the server will listen on (default: 3000).
   - `CORS_ALLOWED_ORIGINS`: (Optional) Comma-separated list of allowed origins (e.g., `http://localhost:3000,https://myapp.com`).

   ## 4. Authentication
   1. Start the server: `node index.js`.
   2. A QR code will appear in your terminal.
   3. Open WhatsApp on your phone, go to **Linked Devices**, and scan the QR code.
   4. Once authenticated, the terminal will show `Client is ready!`. Session data is saved locally in `.wwebjs_auth`, so you won't need to scan again until you log out.

   ## 5. Security & Features

   ### 5.1 API Key
   All API requests must include the `X-API-KEY` header matching the one set in your `.env` file.
   Example Header: `X-API-KEY: your-secure-api-key`

   ### 5.2 Automatic Link Previews
   When sending text messages with `POST /send-message`, the API automatically attempts to generate link previews for URLs detected in the message. It includes a retry mechanism (up to 3 attempts with a 5s delay) to ensure previews are correctly fetched by the underlying browser.

   ### 5.3 Reliability (Retries)
   The API includes built-in retry logic for common Puppeteer-related errors (e.g., "detached Frame" or "Session closed"). If a request fails due to these transient issues, it will automatically retry up to 3 times before returning an error.

   ## 6. API Endpoints

   All examples assume your server is running on `http://localhost:3000` and your API Key is `your-secure-api-key`.

   ### 6.1 Sending Messages
   - **Send Text Message** [WORKING]
     - `POST /send-message`
     ```bash
     curl -X POST http://localhost:3000/send-message \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"number": "1234567890", "message": "Check this out: https://example.com", "options": {}}'
     ```

   - **Send Media (Image/Video/Document)**
     - `POST /send-media`
     ```bash
     curl -X POST http://localhost:3000/send-media \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"number": "1234567890", "url": "https://example.com/logo.png", "caption": "Our new logo", "filename": "logo.png"}'
     ```

   ### 6.2 Group Management
   - **Create Group**
     - `POST /groups/create`
     ```bash
     curl -X POST http://localhost:3000/groups/create \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"title": "Project Team", "participants": ["1234567890@c.us", "0987654321@c.us"]}'
     ```

   - **Add Participants**
     - `POST /groups/add-participants`
     ```bash
     curl -X POST http://localhost:3000/groups/add-participants \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"groupId": "1234567890@g.us", "participants": ["1122334455@c.us"]}'
     ```

   ### 6.3 Chat Retrieval
   - **Get All Chats**
     - `GET /chats`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/chats
     ```

   - **Get Messages by Chat ID**
     - `GET /chats/:id/messages?limit=20`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" "http://localhost:3000/chats/1234567890@c.us/messages?limit=20"
     ```

   ### 6.4 Chat Actions
   - **Archive Chat**
     - `POST /chats/:id/archive`
     ```bash
     curl -X POST http://localhost:3000/chats/1234567890@c.us/archive \
       -H "X-API-KEY: your-secure-api-key"
     ```

   - **Unarchive Chat**
     - `POST /chats/:id/unarchive`
     ```bash
     curl -X POST http://localhost:3000/chats/1234567890@c.us/unarchive \
       -H "X-API-KEY: your-secure-api-key"
     ```

   - **Pin Chat**
     - `POST /chats/:id/pin`
     ```bash
     curl -X POST http://localhost:3000/chats/1234567890@c.us/pin \
       -H "X-API-KEY: your-secure-api-key"
     ```

   - **Mute Chat**
     - `POST /chats/:id/mute`
     ```bash
     curl -X POST http://localhost:3000/chats/1234567890@c.us/mute \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"durationInSeconds": 3600}'
     ```

   ### 6.5 Message Actions
   - **React to Message**
     - `POST /messages/:chatId/:messageId/react`
     ```bash
     curl -X POST http://localhost:3000/messages/1234567890@c.us/ABC123XYZ/react \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"reaction": "👍"}'
     ```

   - **Delete Message**
     - `DELETE /messages/:chatId/:messageId?everyone=true`
     ```bash
     curl -X DELETE "http://localhost:3000/messages/1234567890@c.us/ABC123XYZ?everyone=true" \
       -H "X-API-KEY: your-secure-api-key"
     ```

   ### 6.6 Profile & Status
   - **Set Personal Status (About)**
     - `POST /set-status`
     ```bash
     curl -X POST http://localhost:3000/set-status \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"status": "Available on API"}'
     ```

   - **Set Display Name**
     - `POST /set-display-name`
     ```bash
     curl -X POST http://localhost:3000/set-display-name \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"name": "My API Bot"}'
     ```

   - **Get Profile Picture**
     - `GET /profile-pic/:number`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/profile-pic/1234567890
     ```

   ### 6.7 Utilities & Info
   - **Get Client Info**
     - `GET /info`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/info
     ```

   - **Get All Contacts**
     - `GET /contacts`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/contacts
     ```

   - **Get Contact by ID**
     - `GET /contacts/:id`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/contacts/1234567890@c.us
     ```

   - **Get Labels**
     - `GET /labels`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/labels
     ```

   - **Check Number Registration**
     - `POST /check-number/:number`
     ```bash
     curl -X POST http://localhost:3000/check-number/1234567890 \
       -H "X-API-KEY: your-secure-api-key"
     ```

   ### 6.8 Channel Operations (Newsletters)
   - **Get Subscribed Channels**
     - `GET /channels`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/channels
     ```

   - **Search Channels**
     - `GET /channels/search?query=News&limit=5`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" "http://localhost:3000/channels/search?query=Tech&limit=5"
     ```

   - **Create Channel**
     - `POST /channels/create`
     ```bash
     curl -X POST http://localhost:3000/channels/create \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"title": "API Updates", "description": "Official updates channel"}'
     ```

   - **Get Channel Info**
     - `GET /channels/:id`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/channels/1234567890@newsletter
     ```

   - **Subscribe to Channel**
     - `POST /channels/:id/subscribe`
     ```bash
     curl -X POST http://localhost:3000/channels/1234567890@newsletter/subscribe \
       -H "X-API-KEY: your-secure-api-key"
     ```

   - **Unsubscribe from Channel**
     - `POST /channels/:id/unsubscribe`
     ```bash
     curl -X POST http://localhost:3000/channels/1234567890@newsletter/unsubscribe \
       -H "X-API-KEY: your-secure-api-key"
     ```

   - **Mute Channel**
     - `POST /channels/:id/mute`
     ```bash
     curl -X POST http://localhost:3000/channels/1234567890@newsletter/mute \
       -H "X-API-KEY: your-secure-api-key"
     ```

   - **Unmute Channel**
     - `POST /channels/:id/unmute`
     ```bash
     curl -X POST http://localhost:3000/channels/1234567890@newsletter/unmute \
       -H "X-API-KEY: your-secure-api-key"
     ```

   - **Get Channel Invite Link**
     - `GET /channels/:id/invite-link`
     ```bash
     curl -H "X-API-KEY: your-secure-api-key" http://localhost:3000/channels/1234567890@newsletter/invite-link
     ```

   - **Send Message to Channel**
     - `POST /channels/:id/send-message`
     ```bash
     curl -X POST http://localhost:3000/channels/1234567890@newsletter/send-message \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"message": "Check out our new feature!"}'
     ```

   - **Send Media to Channel**
     - `POST /channels/:id/send-media`
     ```bash
     curl -X POST http://localhost:3000/channels/1234567890@newsletter/send-media \
       -H "Content-Type: application/json" \
       -H "X-API-KEY: your-secure-api-key" \
       -d '{"url": "https://example.com/update.jpg", "caption": "Weekly Update", "filename": "update.jpg"}'
     ```

   - **Delete Channel**
     - `DELETE /channels/:id`
     ```bash
     curl -X DELETE http://localhost:3000/channels/1234567890@newsletter \
       -H "X-API-KEY: your-secure-api-key"
     ```

   ## 7. Webhooks
   When events occur, the server sends a POST request to your `WEBHOOK_URL`. The request includes the `X-API-KEY` header for verification.

   **Webhook Payload Format:**
   ```json
   {
     "event": "message",
     "data": { ... event details ... },
     "timestamp": 1234567890
   }
   ```

   **Supported events:**
   - `qr`: New QR code received.
   - `ready`: Client is authenticated and ready.
   - `message`: New message received.
   - `message_create`: Fired on all messages (including ones sent by the API).
   - `status_change`: Client state change (CONNECTED, DISCONNECTED, CONFLICT, etc.).
   - `contact_update`: Fired when a contact's profile info (status, name, etc.) changes.
   - `disconnected`: Client was logged out.

   ## 8. Troubleshooting
   - **QR Code not displaying properly?** Ensure your terminal supports UTF-8 and is wide enough.
   - **Unauthorized?** Double-check your `X-API-KEY` header and `.env` file.
   - **Session issues?** Delete the `.wwebjs_auth` folder and restart the server to re-authenticate.
   - **Puppeteer Errors?** The API will automatically retry most Puppeteer errors. Ensure `chromium-browser` is correctly installed.

