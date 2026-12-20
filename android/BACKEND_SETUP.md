# CHATOFF AI — Public HTTPS Gemini Backend Setup & Free-Tier Deployment Guide

## Architecture

```text
Android App (CHATOFF AI v1.1.0)
   │  HTTPS POST /api/chat/stream (SSE)
   │  No API key in APK, Kotlin source, AndroidManifest, or BuildConfig
   ▼
Secure Node.js / Express Backend Proxy (server.ts)
   │  Server-side GEMINI_API_KEY secret (Free Tier)
   │  Input validation · 64 KB limit · 12 RPM rate limit · 7 isolated system prompts
   ▼
Google Gemini Developer API (@google/genai)
   │  Verified free-tier Flash model: gemini-3.1-flash-lite
   ▼
Streaming SSE tokens → Android App → Saved locally in Room SQLite
```

## Automatic Free-Tier Configuration

The backend automatically enforces verified **Google Gemini Developer API free-tier Flash models only** (`gemini-3.1-flash-lite` default; paid-only and deprecated models are blocked) and a safe free-tier rate limit (`12` requests/minute per client IP). Only `GEMINI_API_KEY` is required as a server-side secret:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes | — | Server-side Google Gemini Developer API key (Free Tier) |
| `PORT` | No | `3000` | Server listening port (auto-provided by Render / Cloud Run) |

## Deploying to Public HTTPS Hosting (Free Tier — No Credit Card Required)

> **Why an external public HTTPS host is required for standalone Android phones**:
> The Google AI Studio preview URL requires an interactive Google browser login session cookie and redirects unauthenticated mobile HTTP clients (`HTTP 302`). A standalone Android phone needs a publicly reachable HTTPS backend URL.

### Option A: Render Free Web Service (Recommended — $0/month, No Credit Card)
A ready-to-use `render.yaml` blueprint, `.node-version` (`22`), and `Dockerfile` are included in the project root:
1. Push this repository (containing `server.ts`, `package.json`, `tsconfig.json`, `render.yaml`, `.node-version`, and `src/`) to GitHub or GitLab.
2. In [Render](https://render.com), click **New → Blueprint** and select your repository (or **New → Web Service** with Runtime `Node`, Env `NODE_VERSION=22`, Build Command `npm install --include=dev && npm run build`, Start Command `node server.ts`, Health Check Path `/api/health`, Plan **Free**).
3. When prompted for `GEMINI_API_KEY`, enter your free-tier Google Gemini Developer API key from Google AI Studio (stored securely as a Render server secret — never committed to Git or placed in the APK).
4. Wait for Render's deploy status to turn **Live** and copy your public HTTPS URL (e.g., `https://chatoff-ai-gemini-backend.onrender.com`).
5. Verify both health and real streaming from any terminal or browser:
   - Health check: `curl https://your-service.onrender.com/api/health` → must return `HTTP 200` with `"status":"online"`, `"model":"gemini-3.1-flash-lite"`, `"tier":"free"`.
   - Streaming check: `curl -N -X POST https://your-service.onrender.com/api/chat/stream -H "Content-Type: application/json" -d '{"chatType":"blank_chat","message":"Hi"}'` → must stream real `delta` tokens and `"done":true`.

**Render Free-Tier Limitations (Honest Notes)**:
- **Idle Sleep**: Free instances spin down after 15 minutes of inactivity; the first request after sleep can take ~30–50 seconds to wake up.
- **Monthly Quota**: 750 free instance hours/month and 100 GB/month outbound bandwidth across your account.
- **No Persistent Disk**: Not needed here because all CHATOFF AI chat history lives locally in Room SQLite on the user's Android device.

### Option B: Google Cloud Run (Free Tier — Requires Google Cloud Project)
Deploy using the included `Dockerfile`:
```bash
gcloud run deploy chatoff-ai-backend \
  --source . \
  --region asia-northeast1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest
```
*(Note: Cloud Run offers a generous free tier—2M requests/month—but requires a Google Cloud billing account to be linked, so billing alerts should be configured to avoid accidental charges.)*

## Connecting the Android APK to Your Public HTTPS Backend

1. Open **CHATOFF AI** (`CHATOFF-AI-v1.1-debug.apk`) on your Android phone.
2. Open **Settings → Gemini AI Service → Secure Backend Proxy URL**.
3. Paste your deployed HTTPS URL (e.g. `https://chatoff-ai-gemini-backend.onrender.com`) and tap **Save & Verify**.
4. Confirm status switches to **Gemini AI Online** (`gemini-3.1-flash-lite`).

Or bake the HTTPS URL into a new build without touching code:
```bash
cd android
./gradlew assembleDebug -PchatoffBackendUrl="https://your-service.onrender.com"
```
