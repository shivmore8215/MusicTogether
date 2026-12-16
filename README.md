# MusicTogether

A real-time collaborative music & watch-party web application with a Netflix-inspired dark UI, server-enforced Role-Based Access Control (RBAC), persistent room chat, and synchronized YouTube & uploaded audio streaming.

## Features
- **Role-Based Access Control (Host vs Listener):** Room creators hold exclusive control over loading tracks, play, pause, and seek. The backend verifies `socket.userId === room.ownerId` on every playback event.
- **Synchronized Media & Late-Joiner Hydration:** Instant `sync_load`, `sync_play`, `sync_pause`, and `sync_seek` broadcasts, plus automatic live-timestamp hydration (`sync_state`) for listeners joining mid-song.
- **YouTube + Server-Streamed Audio:** Stream YouTube links via the IFrame API or upload `.mp3`, `.wav`, `.ogg`, `.m4a` tracks so all listeners hear the exact same stream.
- **Conflict-Free Identity:** Supports Google OAuth (`GOOGLE_CLIENT_ID`) with a clean Display Name + persistent UUID fallback mode when OAuth is not configured.
- **MongoDB Persistence with Fallback:** Persists rooms, chat history, and playback state in MongoDB (`Room`, `Message`, `User`), with automatic in-memory fallback if MongoDB is temporarily unreachable.

## Quick Start

### 1. Backend
```bash
cd server
npm install
# Configure server/.env (optional MONGO_URI and GOOGLE_CLIENT_ID)
npm run dev
```

### 2. Frontend
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

## Deployment (Option 2: GitHub Pages + Render)

1. **Deploy Backend on Render:** Create a Blueprint or Web Service using `render.yaml` (`Root Directory: server`, `Start Command: npm start`, `Health Check: /api/health`), and set `MONGO_URI`, `YOUTUBE_API_KEY`, and `CLIENT_ORIGIN=https://shivmore8215.github.io`.
2. **Configure GitHub Repository:** In GitHub -> `Settings` -> `Secrets and variables` -> `Actions` -> `Variables`, add `VITE_API_URL=https://<your-render-service>.onrender.com`, and in `Settings` -> `Pages` set Source to **GitHub Actions**.
3. **Trigger Pages Build:** Run the **Deploy Client to GitHub Pages** action workflow (or push a change to `main`). Your frontend will be live at `https://shivmore8215.github.io/MusicTogether/`.
