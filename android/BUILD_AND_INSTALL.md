# CHATOFF AI — Build & Install Guide (v1.1.0 Online Gemini)

## Prerequisites

- JDK 17 (Temurin / OpenJDK 17)
- Android SDK Platform 36 (`compileSdk = 36`) and Build-Tools 35.0.0
- Gradle 8.14.4 (included via `./gradlew`)

## Building the Debug APK

```bash
cd android
./gradlew assembleDebug
```

Optional custom backend URL override (no API key is embedded in the APK):

```bash
./gradlew assembleDebug -PchatoffBackendUrl="https://your-backend-url.example.com"
```

Output APK:
- `android/app/build/outputs/apk/debug/app-debug.apk`
- Copied to project root as `CHATOFF-AI-v1.1-debug.apk`

## Running JVM Unit & Room Database Tests

```bash
cd android
./gradlew testDebugUnitTest
```

## Installing on an Android Device

1. Copy `CHATOFF-AI-v1.1-debug.apk` to your Android device (Android 8.0 / API 26 or newer).
2. Enable **Install unknown apps** for your file manager or browser when prompted.
3. Tap the APK to install. Existing v1.0 Room SQLite conversations are preserved seamlessly (schema version 1 is unchanged).
