# AETHER HUD — Customizable Cardboard AR HUD Platform

An immensely customizable AR/VR heads-up display platform designed for **Google Cardboard camera passthrough**, combining a **Desktop Customizer Studio**, a **Mobile WebGL2 Cardboard PWA**, and a **Native Android (<30ms) Companion App** that all share the exact same copy-and-paste text preset format.

> **Live Web App (GitHub Pages):** [https://applejuice7867.github.io/ironman-hud/](https://applejuice7867.github.io/ironman-hud/)
> - Open on **Desktop / Non-Mobile** → launches **HUD Studio Customizer**
> - Open on **Phone** → auto-launches **Google Cardboard Stereo Passthrough Mode**

![Iron Man Studio Preset](docs/images/ironman-studio.jpg)

---

## Key Features

### Built-in Presets & Mix-and-Match Styles
- **Iron Man (Mark LXXXV)** — Arc-cyan & gold tactical brackets, radial optical reticle, J.A.R.V.I.S. core, and target-lock scanner.
- **Halo (MJOLNIR Mk.VI)** — UNSC Spartan chamfered visor panels, top shield/battery bar, and bottom-left motion tracker radar.
- **Modern (Aero Minimal)** — Clean, high-contrast cockpit overlays engineered for real-world passthrough legibility.
- **Liquid Glass (Spatial)** — Refractive translucent glass cards with specular rim lighting and depth blur.
- **Per-Widget Style Overrides** — Mix styles freely (e.g., a **Liquid Glass AI orb** inside an **Iron Man** or **Halo** layout).

![Liquid Glass Cardboard Stereo Preview](docs/images/cardboard-liquid-glass.jpg)
![Halo MJOLNIR Preset](docs/images/halo-mjolnir.jpg)

### Addable, Subtractable, Draggable & Resizable Widgets
- **YouTube Player** — Paste any YouTube URL or video ID; stereo-safe audio (muted in right eye to prevent echo).
- **Battery Percentage Shower** — Real `navigator.getBattery()` & native Android `BatteryManager` readout with theme-matched bars/rings.
- **Notifications Feed** — Live alerts with gesture swipe-to-dismiss and native Android `NotificationListenerService` bridge.
- **Texting / SMS** — Multi-thread messaging, quick-reply chips, Web Speech voice dictation, and Android SMS integration.
- **Phone Calls** — Incoming/active call HUD with live timer, waveform, and hands-free gesture Answer (`Pinch`) / Decline (`Swipe Left`).
- **Image Recognition** — Instant `<3ms` on-device Edge-CV target scanner with stereo HUD bounding boxes plus 1-click **TensorFlow.js COCO-SSD** 80-class neural detection upgrade.
- **Built-in AI Assistant** — Voice (STT/TTS) + text AI in Iron Man, Liquid Glass, Halo, or Modern styles. Works offline out of the box for HUD commands (*"Switch to Halo"*, *"What do you see?"*, *"Read battery"*, *"Add YouTube"*, *"Answer call"*) and optionally connects to OpenAI-compatible or local Ollama endpoints.
- **Visor Reticle & Gyro**, **Gesture Radar**, **Latency & Optics Telemetry**, and **Custom HUD Cards**.

### Text-Based Copy & Paste Preset Sharing (`AETHER1`)
- Export your entire customized HUD (preset theme, colors, widget positions/sizes/stereo Z-depth, and Cardboard optics) as a single checksummed text string: `AETHER1:<base64url>.<crc4>` (or direct `#hud=...` URL).
- Share via Discord, SMS, or notes — anyone can paste it into Desktop Studio, Mobile Web VR, or the Native Android App to load your exact layout instantly.

### Camera Selection & Gesture Controls
- **Camera Selector**: Pick any available phone or desktop camera (Rear Wide, Ultrawide, Telephoto, Front) and resolution/FPS profile (`480p@120`, `720p@60`, `1080p@60`).
- **Gesture Controls**: `<2ms` optical-flow camera hand tracking supporting **Pinch / Air-Tap**, **Swipe Left / Right**, **Open Palm** (wake AI), **Fist** (dim HUD for clean passthrough), and **Peace Sign** (vision scan), plus built-in Studio gesture test buttons.

---

## Minimal-Latency Architecture (<50ms)

| Mode | Camera & Render Pipeline | Typical Glass-to-Glass Latency |
|---|---|---|
| **Web App (`web/`)** | `getUserMedia` + WebGL2 (`desynchronized: true`) + `requestVideoFrameCallback` + single-pass Brown-Conrady barrel distortion | **~45–75ms** (limited by mobile browser compositor buffering) |
| **Native Android App (`android/`)** | `Camera2` (`NOISE_REDUCTION_MODE_OFF`, `EDGE_MODE_OFF`, `OIS_OFF`, 60/120fps) → zero-copy `SurfaceTexture` (`GL_TEXTURE_EXTERNAL_OES`) → OpenGL ES 3.0 stereo warp + 90/120Hz display mode | **~18–30ms (reliably <50ms)** |

Both modes render the exact same HUD themes and import the exact same `AETHER1:...` text preset codes. See [docs/LOW_LATENCY_ARCHITECTURE.md](docs/LOW_LATENCY_ARCHITECTURE.md) for the full technical breakdown.

---

## Project Structure

```text
.
├── index.html                           # GitHub Pages entry (auto-switches Desktop Studio / Mobile VR)
├── web/                                 # Modular Web Studio & WebGL2 Cardboard Passthrough app
│   ├── index.html
│   ├── manifest.json                    # Fullscreen landscape PWA manifest
│   └── src/
│       ├── core/                        # Presets, AETHER1 codec, store, AI & Vision/Gesture engines
│       ├── vr/passthrough.js            # WebGL2 Brown-Conrady stereo passthrough renderer
│       ├── widgets/renderer.js          # Stereo-synchronized draggable/resizable widget engine
│       └── styles/                      # Studio CAD chrome & 4 HUD themes
├── android/                             # Native Kotlin Android app (<30ms Camera2 + OpenGL ES 3.0)
│   └── app/src/main/
│       ├── java/com/aetherhud/vr/       # MainActivity, Camera2LowLatencyController, CardboardGLRenderer, HudNotificationListener
│       └── assets/hud/index.html        # Self-contained offline HUD overlay bundle
├── scripts/bundle-single-html.mjs       # Rebuilds android/app/src/main/assets/hud/index.html from web/
├── docs/
│   ├── LOW_LATENCY_ARCHITECTURE.md      # Detailed latency budget & build instructions
│   └── images/                          # Studio & Cardboard screenshots
└── legacy/                              # Backup of the previous single-file JARVIS VR HUD (index.html & README.md)
```

---

## Running Locally & Building

### Web Customizer / Mobile PWA
```bash
npx serve .
```
Open over `localhost` or HTTPS so mobile browsers allow camera, gyroscope, and microphone access.

### Re-bundle Offline Android Overlay
```bash
node scripts/bundle-single-html.mjs
```

### Build Native Android APK (<30ms Passthrough)
Open `android/` in Android Studio or run:
```bash
cd android
gradle assembleDebug
```
Install on an Android phone, grant Camera & Notification Listener permissions, and paste your `AETHER1:...` preset code from the Web Studio.
