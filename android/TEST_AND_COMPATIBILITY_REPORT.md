# CHATOFF AI — Test, Compatibility & Limitations Report

## 1. Execution Honesty Statement
In accordance with strict engineering verification rules:
- **Android APK / AAB compilation**: **NOT EXECUTED** in this cloud workspace (JDK, Gradle, Android SDK, and `adb` are absent in this Node.js container).
- **Stage 7 Physical Airplane-Mode Test**: **PENDING ON-DEVICE EXECUTION** on target Android 16 hardware. **CHATOFF AI must NOT be declared airplane-mode verified until all 11 checklist steps below pass on a physical Android device.**

## 2. Target Mid-Range Hardware Profile & Mitigations
Target device profile: **Android 16 · UNISOC T7250 Octa-Core · Mali-G57 GPU · 6 GB RAM · 128 GB Storage**

| Potential Risk | Engineering Mitigation Implemented |
| :--- | :--- |
| Mali-G57 OpenCL/Vulkan driver instability on UNISOC T7250 | `LocalLlmEngine` attempts `Backend.GPU()` first and automatically falls back to `Backend.CPU()` without crashing. Users can also force **CPU Only** in Settings. |
| 6 GB RAM contention with Android 16 OS | `android:largeHeap="true"`, INT4 quantized Gemma 3 1B (~555 MB weights), bounded 12-turn KV replay window, explicit `OutOfMemoryError` catch + graceful recovery message. |
| Force-close / thermal kill mid-generation | Streaming tokens are flushed incrementally to Room SQLite; `ChatoffApplication.onCreate()` marks incomplete `STREAMING` messages as `INTERRUPTED` so partial explanations are never lost. |
| Text-only model vision limitation | Gemma 3 1B is text-only; image attachment is intentionally omitted rather than faked. |
| Offline speech recognition variability | Android `SpeechRecognizer` requests `EXTRA_PREFER_OFFLINE`, displays an honest offline notice if unavailable, and never blocks offline text chatting. |

## 3. Mandatory Stage 7 Airplane-Mode Verification Protocol (Run on Device)
Execute in order after downloading/importing and initializing `gemma3-1b-it-int4.litertlm`:
- [ ] 1. Verify Settings displays **Offline AI Ready**.
- [ ] 2. Enable **Airplane Mode** (Wi-Fi and mobile data completely OFF).
- [ ] 3. Force-close CHATOFF AI from Android App Info.
- [ ] 4. Relaunch CHATOFF AI and confirm model re-initializes from internal storage without network access.
- [ ] 5. Reopen an existing saved conversation and verify all prior messages load intact.
- [ ] 6. Send a new Mathematics question (e.g., `Solve 4x - 5 = 19 step by step`).
- [ ] 7. Verify streaming step-by-step response completes locally, and test Stop + Retry.
- [ ] 8. Navigate to **Science** and start a new conversation.
- [ ] 9. Confirm strict subject context isolation (Science prompt active, zero Mathematics bleed).
- [ ] 10. Create a third conversation in another subject, rename it, and search for it in History/Sidebar.
- [ ] 11. Force-close and restart CHATOFF AI again; verify every conversation and message persists permanently.

## 4. Known Limitations
1. **Model Accuracy**: Gemma 3 1B is a compact on-device model and can occasionally make arithmetic or factual errors; students should double-check critical exam calculations.
2. **Context Window**: Long conversations are windowed to the most recent 12 turns in the active KV cache to prevent memory exhaustion on 6 GB RAM devices.
3. **Thermal & Battery Behavior**: Sustained CPU/GPU token generation warms mid-range devices and uses more battery than lightweight apps.
4. **Local Data Permanence**: Clearing Android App Data or uninstalling CHATOFF AI permanently erases the local Room SQLite database and downloaded model file.
