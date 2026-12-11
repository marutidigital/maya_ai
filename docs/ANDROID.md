# Android and voice

Open the dedicated MAYA HTTPS deployment in Android Chrome. Use **Install app** or **Add to Home screen**. The PWA keeps the demonstration shell available offline. Live sign-in, transcription, answers and playback require a connection.

1. Sign in and open MAYA. Customer accounts land directly on the assistant.
2. Tap **Start microphone** and permit audio capture. Speak and tap **Finish recording**, or record until the 30-second limit.
3. MAYA shows the transcript and answer. It attempts to play the ElevenLabs audio. If the browser blocks autoplay, tap **Listen to answer**.
4. Tap **Stop audio** to interrupt playback. The conversation stays in the browser tab until cleared or signed out.

Live mode posts recorded audio to MAYA's authenticated server, which calls ElevenLabs. It uses an uploaded WebM, Ogg or MP4 clip depending on browser support. This is turn-by-turn voice. In demo mode the browser's recognition and speech synthesis are optional, and replies are scripted.

## Optional Android wrapper

Open `android/` in Android Studio with compatible Java, Gradle, SDK and WebView tooling. Set the Gradle property `mayaAppOrigin=https://YOUR-DEDICATED-HOST` in local Gradle properties or pass `-PmayaAppOrigin=https://YOUR-DEDICATED-HOST`. This is a bare HTTPS origin and contains no credentials. The default example origin is a placeholder.

The wrapper grants microphone access only to its configured origin after Android runtime permission and denies camera access, TLS errors and foreign WebView navigation. User-initiated external HTTPS navigation can open in the device browser. The application ID is preserved for compatibility. Build a debug APK in Android Studio and test capture, stops, playback, navigation and permission denial on a physical Android device before signing a release. This checkout has no built APK. The wrapper purpose is the shared MAYA client. Phone answering, WebRTC agents, push and native download handling remain separate work.
