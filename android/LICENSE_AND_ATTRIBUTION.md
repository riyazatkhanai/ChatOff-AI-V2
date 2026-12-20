# License, API Terms & Attribution

## Application
- **App Name**: CHATOFF AI
- **Tagline**: Your Personal AI Education Assistant
- **Version**: 1.1.0 (Online Google Gemini AI Edition)
- **Developer**: Riyazat Khan Shaukat Khan

## Google Gemini API Notice
CHATOFF AI uses the **Google Gemini Developer API** via a secure server-side backend proxy (`server.ts` using the official `@google/genai` SDK).
- Use of the Gemini API is governed by the Google Gemini API Additional Terms of Service (`https://ai.google.dev/gemini-api/terms`).
- No Gemini API keys are embedded in the Android APK, Kotlin source code, `AndroidManifest.xml`, `BuildConfig`, or browser bundle. API credentials remain strictly in server-side environment secrets (`GEMINI_API_KEY`).
- Offline Gemma 3 / LiteRT-LM inference has been completely removed in v1.1.0.

## Open-Source Components
- **Google GenAI SDK** (`@google/genai`) — Apache License 2.0
- **AndroidX Jetpack Compose, Material 3, Room, DataStore, Lifecycle** — Apache License 2.0
- **Kotlin Coroutines** — Apache License 2.0
- **MathJax 3.2.2** (`tex-svg-full.js`, bundled locally offline in `app/src/main/assets/mathjax/`) — Apache License 2.0
- **Express & React** — MIT License
