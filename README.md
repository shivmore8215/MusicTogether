# MusicTogether

A real-time collaborative music & watch-party web application with a Netflix-inspired dark UI, server-enforced Role-Based Access Control (RBAC), persistent room chat, live reactions, queue management, and synchronized YouTube & uploaded audio streaming.

## Features
- **Role-Based Access Control (Host vs Listener):** Room creators hold exclusive control over loading tracks, play, pause, seek, and queue order. The backend verifies `socket.userId === room.ownerId` on every playback command.
- **Synchronized Media & Late-Joiner Hydration:** Instant `sync_load`, `sync_play`, `sync_pause`, and `sync_seek` broadcasts, plus automatic live-timestamp hydration (`sync_state`) for listeners joining mid-song.
- **YouTube Discovery + Server-Streamed Audio:** Search YouTube via YouTube Data API v3, manage a synchronized room queue, stream via the YouTube IFrame Player API with error fallback/quality controls, or upload `.mp3`, `.wav`, `.ogg`, `.m4a` tracks.
- **Conflict-Free Identity:** Supports Google OAuth (`GOOGLE_CLIENT_ID`) with a clean Display Name + persistent UUID fallback mode when OAuth is not configured.
- **MongoDB Persistence with Fallback:** Persists rooms, chat history, and playback state in MongoDB (`Room`, `Message`, `User`), with automatic in-memory fallback if MongoDB is temporarily unreachable.

---

## Prerequisites
- **Node.js** and **npm**
- **MongoDB** (optional — local MongoDB or MongoDB Atlas URI; falls back to in-memory storage if unreachable)
- **YouTube Data API v3 key** (optional — enables in-app YouTube search & video metadata validation)
- **Google OAuth Client ID** (optional — enables Google sign-in alongside the Display Name mode)

---

## 1. First-Time Setup

Clone the repository and enter the project folder:

```bash
git clone https://github.com/shivmore8215/MusicTogether.git
cd MusicTogether
```

### Install Dependencies

There is no root `package.json`; install packages inside both `server/` and `client/`.

**Backend dependencies:**
```bash
cd server
npm install
```

**Frontend dependencies:**
```bash
cd client
npm install
```

### Configure Environment Variables

Create `server/.env` from `server/.env.example` (and optionally `client/.env` from `client/.env.example`):

**PowerShell (Windows):**
```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

**Bash (macOS / Linux / Git Bash):**
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

#### Backend Environment Variables (`server/.env`)

| Variable | Default / Example | Purpose |
|---|---|---|
| `PORT` | `5000` | Express & Socket.IO server port |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin(s) for frontend requests |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/musictogether` | Local MongoDB or `mongodb+srv://` Atlas URI |
| `YOUTUBE_API_KEY` | *(optional)* | YouTube Data API v3 key for search & validation |
| `GOOGLE_CLIENT_ID` | *(optional)* | Google OAuth Client ID for verified sign-in |

#### Frontend Environment Variables (`client/.env`, optional)

| Variable | Default / Example | Purpose |
|---|---|---|
| `VITE_API_URL` | *(empty in local/proxy mode)* | Explicit backend URL (set for separated production deploys like GitHub Pages + Render) |
| `VITE_GOOGLE_CLIENT_ID` | *(optional)* | Google OAuth Client ID exposed to the browser |
| `VITE_BASE_PATH` | `/` | Public base path (set to `/MusicTogether/` when building for GitHub Pages) |
| `VITE_PROXY_TARGET` | `http://127.0.0.1:5000` | Target backend URL used by the Vite `/api`, `/uploads`, and `/socket.io` proxy |

---

## 2. Run Locally (Development Mode — 2 Terminals)

Open two terminals from the project root (`MusicTogether`).

**Terminal 1 — Start Backend (`http://localhost:5000`):**
```bash
cd server
npm run dev
```
*(Uses `nodemon` for auto-reload. Use `npm start` instead to run `node index.js` without watching files.)*

**Terminal 2 — Start Frontend (`http://localhost:5173`):**
```bash
cd client
npm run dev
```

Open **`http://localhost:5173/`** in your browser.

> **Tips for local testing:**
> - **Health check:** `http://localhost:5000/api/health` (or `http://localhost:5173/api/health` via the Vite proxy).
> - **YouTube embeds:** Always open `http://localhost:5173/` (not a raw IP like `127.0.0.1`), because YouTube restricts embedded playback on raw IP origins.
> - **Multi-user testing on one machine:** Open another browser window at a `.localhost` subdomain such as `http://listener1.localhost:5173/` so each window has isolated local session storage while still sharing the same backend.

---

## 3. Single-Port Mode (VS Code Port Forwarding / Dev Tunnels)

When sharing your local server through VS Code **Ports** (for example `https://...-5173.inc1.devtunnels.ms`), running `vite preview` serves the prebuilt static bundle from port `5173` and proxies `/api`, `/uploads`, and `/socket.io` to `http://127.0.0.1:5000`. This requires forwarding **only one port (`5173`)** and avoids `504 Gateway Timeout` throttling caused by unbundled dev module requests over Dev Tunnels.

**Terminal 1 — Start Backend:**
```bash
cd server
npm run dev
```

**Terminal 2 — Build & Serve Single-Port Frontend (`5173`):**

**PowerShell (Windows):**
```powershell
cd client
npm run build
if ($?) { npm run preview }
```

**Bash (macOS / Linux / Git Bash):**
```bash
cd client && npm run build && npm run preview
```

Then in VS Code's **Ports** panel, forward port **`5173`** and set visibility to **Public** to share the tunnel URL with friends.

---

## 4. Testing, Linting & Building

**Run backend tests (`node --test tests/server.test.js`):**
```bash
cd server
npm test
```

**Run frontend ESLint check:**
```bash
cd client
npm run lint
```

**Build production frontend bundle:**
```bash
cd client
npm run build
```

**Build frontend for GitHub Pages subpath (`/MusicTogether/`):**

**PowerShell (Windows):**
```powershell
cd client
$env:VITE_BASE_PATH="/MusicTogether/"
npm run build
```

**Bash (macOS / Linux / Git Bash):**
```bash
cd client && VITE_BASE_PATH=/MusicTogether/ npm run build
```

---

## 5. Deployment (Option 2: GitHub Pages + Render)

1. **Deploy Backend on Render:** Create a Blueprint or Web Service using `render.yaml` (`Root Directory: server`, `Start Command: npm start`, `Health Check: /api/health`), and set `MONGO_URI`, `YOUTUBE_API_KEY`, and `CLIENT_ORIGIN=https://shivmore8215.github.io`.
2. **Configure GitHub Repository:** In GitHub -> `Settings` -> `Secrets and variables` -> `Actions` -> `Variables`, add `VITE_API_URL=https://<your-render-service>.onrender.com`, and in `Settings` -> `Pages` set Source to **GitHub Actions**.
3. **Trigger Pages Build:** Run the **Deploy Client to GitHub Pages** workflow in `.github/workflows/deploy-pages.yml` (or push a change to `main`). Your frontend will be live at `https://shivmore8215.github.io/MusicTogether/`.
