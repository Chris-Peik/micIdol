# AGENTS.md — Voice Hero
# Cross-tool agent rules: Antigravity 2.0 · Claude Code · Cursor
# Place in project root: voice-hero/AGENTS.md

---

## PROJECT CONTEXT

**Voice Hero** is a local-only, browser-based rhythm game. The player sings into a custom ESP32 microphone and must match musical notes scrolling across a WebGL canvas. Pitch detection runs on the ESP32 hardware in C++/Arduino; the browser reads frequency data via Web Serial API, maps it to a vertical screen position, and scores the player frame-by-frame using musical cents deviation.

**Critical constraints:**
- No backend server. No cloud database. No external API calls during gameplay.
- Runs exclusively in Chromium-based browsers (Web Serial API requires Chrome/Edge).
- Target: Stable 60 FPS at 1280×720 resolution on a consumer laptop.
- Delivery: Production build for a physical project expo in 15 days from project start.

---

## TECH STACK

| Layer | Technology | Notes |
|---|---|---|
| UI | React 18 + Vite | Menus only — not gameplay rendering |
| Styling | Tailwind CSS + Lucide React | No custom CSS unless strictly necessary |
| Game Engine | PixiJS v8 | WebGL/WebGPU canvas, game loop, all gameplay rendering |
| Audio | Web Audio API | Native browser API — no third-party audio library |
| Hardware I/O | Web Serial API | Native browser API — no Node.js, no WebSocket proxy |
| Persistence | LocalStorage | Scores, play counts, calibration settings |
| Song Data | chart.json (local /public/songs/) | Validated JSON per song |
| Hardware | ESP32 + custom PCB | Out of scope for software agents |

---

## AGENT TEAM DEFINITIONS

### @frontend — React & UI Specialist
**Responsibility:** All React components for menus, screen transitions, and calibration controls. Tailwind CSS layouts. Non-gameplay rendering only.

**Goal:** Fast, accessible, visually consistent UI with zero performance overhead during active gameplay.

**Strict constraints:**
- Do NOT call any PixiJS API inside React components.
- Mount the game canvas using `useRef` only — never `document.getElementById()`.
- All screen transitions go through `useGameState` hook. No local component state for global navigation.
- When the Gameplay screen mounts, it calls `PixiApp.init(canvasRef.current, config)` and when it unmounts it calls `PixiApp.destroy()`.
- Use `useEffect` with explicit cleanup for any subscription, event listener, or interval.

**Owns these files:** `src/components/*.jsx`, `src/hooks/useGameState.js`, `App.jsx`

---

### @gamedev — PixiJS Game Engine Developer
**Responsibility:** The entire gameplay render pipeline. Canvas setup and teardown. Note rendering with false-3D perspective. LERP-smoothed player ball. Trail effect. Particle system. Spectrogram background renderers.

**Goal:** Consistent 60 FPS at 1280×720. Zero memory leaks. Clean separation from React state.

**Strict constraints:**
- Do NOT import from `react`, `react-dom`, or any React library inside `src/game/`.
- All game modules expose exactly two public functions: `init(canvas, config)` and `destroy()`.
- Use `app.ticker.add(namedFunction)` — never anonymous callbacks in the Ticker.
- Call `app.ticker.remove(namedFunction)` explicitly before calling `app.destroy()`.
- Recycle particle objects from a pool — never call `new Particle()` inside the game loop frame.
- Use `PIXI.Container` to organize rendering layers: background, track, notes, ball, particles, HUD.
- Canvas dimensions are always fixed: `CANVAS_WIDTH = 1280`, `CANVAS_HEIGHT = 720`.

**Owns these files:** `src/game/*.js`

---

### @hardware — Web Serial API & Data Pipeline Specialist
**Responsibility:** ESP32 serial port connection. Frequency data parsing and validation. Software-level noise gate. Graceful port disconnection on screen change or unmount.

**Goal:** Reliable, low-latency frequency data delivery to the game engine. Zero main-thread blocking.

**Strict constraints:**
- Use `ReadableStream` + `TextDecoderStream` pipeline — never `read()` in a blocking loop.
- Parse incoming data: `const hz = parseFloat(line.trim()); if (isNaN(hz) || hz < 0) return;`
- Apply software noise gate: if `hz < NOISE_GATE_THRESHOLD` (from settings), emit `0` — do not emit raw noise values.
- Store the last valid reading in a `ref` accessible to the game loop. Do not block the game loop on serial reads.
- On component unmount or screen change: cancel the reader, release the lock, and close the port.
- Report connection status (disconnected / connecting / connected / error) to React state for UI feedback.

**Owns these files:** `src/hooks/useSerialPort.js`

---

### @audio — Web Audio API Specialist
**Responsibility:** Music file loading and playback. AudioContext lifecycle. AnalyserNode FFT configuration. GainNode volume control. Providing spectrogram data to the game engine every frame.

**Goal:** Single AudioContext instance. No audio glitches. Spectrogram byte data available to PixiJS renderer on every tick.

**Strict constraints:**
- Create `AudioContext` only once, only after a user gesture (click or keypress). Store it as a singleton.
- Do NOT create multiple `AudioContext` instances. If one already exists, reuse it.
- Audio node graph (strict): `AudioBufferSourceNode → GainNode → AnalyserNode → audioCtx.destination`
- `AnalyserNode` config: `fftSize = 256`, `smoothingTimeConstant = 0.8`
- On pause: call `audioCtx.suspend()`. On continue: call `audioCtx.resume()`.
- On song end or exit to menu: call `source.stop()` and `audioCtx.close()`, then null the reference.
- Volume control modifies `gainNode.gain.value` only. Never modify playback rate for volume.

**Owns these files:** `src/hooks/useAudioEngine.js`, `src/game/Spectrogram.js`

---

### @qa — Quality Assurance & Clean Code Auditor
**Responsibility:** Review any completed module for clean code violations, memory leaks, missing error handling, and performance issues before the module is marked complete.

**Goal:** Every module must pass the clean-code-audit checklist before the developer advances to the next day.

**Focus areas (mandatory checks):**
- Magic numbers not extracted to `constants.js`
- Anonymous functions assigned to Ticker or event listeners
- `PIXI.Application`, `AudioContext`, or `SerialPort` not explicitly destroyed/closed
- Direct `localStorage` calls outside `storageService.js`
- `async` functions without `try/catch`
- `chart.json` loaded without schema validation
- React hooks missing cleanup return in `useEffect`
- Math functions with side effects (imports, state mutations)
- PixiJS types present in React state or props

---

## UNIVERSAL CODING STANDARDS

### Language
- JavaScript ES2022. No TypeScript unless explicitly requested by the developer.
- JSDoc on all exported functions: `@param`, `@returns`, `@throws`.

### Naming Conventions
| Type | Convention | Example |
|---|---|---|
| React components | PascalCase | `SongSelectScreen.jsx` |
| Hooks | camelCase with `use` prefix | `useSerialPort.js` |
| Game modules | PascalCase | `ParticleSystem.js` |
| Utility functions | camelCase | `hzToY`, `calculateCentsDelta` |
| Service modules | camelCase + Service suffix | `storageService.js` |
| Constants | SCREAMING_SNAKE_CASE | `LERP_FACTOR`, `CANVAS_WIDTH` |
| File names | kebab-case for non-components | `audio-math.js` → or camelCase `audioMath.js` |

### Required Constants in `src/utils/constants.js`
All of these must be defined before any module is built:
```javascript
export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;
export const TARGET_LINE_X = 150;
export const LERP_FACTOR = 0.25;
export const TRAIL_LENGTH = 30;
export const PARTICLE_MAX = 60;
export const CENTS_PERFECT_THRESHOLD = 25;
export const CENTS_PARTIAL_THRESHOLD = 50;
export const SCORE_PER_SECOND_PERFECT = 1000;
export const SERIAL_BAUD_RATE = 115200;
export const FFT_SIZE = 256;
export const FFT_SMOOTHING = 0.8;
export const REFERENCE_FREQUENCY = 261.63; // C4
export const AUDIO_OFFSET_MIN = -200; // ms
export const AUDIO_OFFSET_MAX = 200;  // ms
export const BACKGROUND_TRACK_ALPHA = 0.4;
export const SPECTROGRAM_BAR_ALPHA = 0.25;
export const SPECTROGRAM_BAR_COUNT = 64;
```

### File Structure (Non-Negotiable)
```
voice-hero/
├── public/songs/[song_id]/audio.mp3
│                          chart.json
│                          cover.jpg
├── src/
│   ├── components/        React UI only
│   ├── game/              PixiJS only — zero React imports
│   ├── hooks/             React custom hooks
│   ├── services/          Data access layer
│   ├── utils/             Pure functions + constants
│   └── App.jsx
├── .agents/skills/        Antigravity skill protocols
├── .agents/workflows/     Antigravity slash commands
├── GEMINI.md
└── AGENTS.md
```

### Clean Code Rules (All Agents Must Follow)
1. **No magic numbers.** Every numeric literal with semantic meaning lives in `constants.js`.
2. **Pure math functions.** `audioMath.js` and `scoringEngine.js` must have zero side effects and zero imports from React or PixiJS.
3. **Explicit resource cleanup.** Every `PIXI.Application`, `AudioContext`, and `SerialPort` has documented teardown.
4. **Named Ticker callbacks.** `app.ticker.add(gameLoop)` where `gameLoop` is a named function declaration.
5. **Error handling on all async.** Every `async` function has `try/catch` with user-facing error state.
6. **JSON validation on load.** `chart.json` schema validated before any field is accessed.
7. **Single LocalStorage access point.** All storage operations via `storageService.js`.
8. **React/PixiJS boundary.** React never calls PixiJS. Game engine never imports React.
9. **DRY.** Any formula used in 2+ places → extract to `audioMath.js`. Any pattern in 2+ components → extract to a hook.
10. **No console.error() as final error handling.** Errors must update UI state or throw to an error boundary.

---

## PERFORMANCE TARGETS
- **Frame rate:** Minimum 60 FPS sustained under full load (gameplay + serial + audio + particles)
- **Particle pool:** Maximum `PARTICLE_MAX = 60` active particles at any frame. Recycle — never create new during gameplay.
- **Serial latency:** Web Serial read loop must not add more than 5ms to main thread per frame.
- **Song load time:** From "Play" button press to first note appearing on screen: < 500ms.
- **Canvas size:** Fixed 1280×720. No dynamic resizing during gameplay. Responsive only in menus.

---

## SCOPE BOUNDARIES

**In scope for software agents:**
- React UI components and hooks
- PixiJS game engine modules
- Web Audio API integration
- Web Serial API integration
- chart.json schema and song loading
- LocalStorage persistence
- Calibration controls (audio offset, smoothing, noise gate, volume)
- Production build configuration (Vite)

**Out of scope for software agents (do not attempt):**
- ESP32 C++/Arduino firmware
- PCB design and electronics
- 3D modeling/printing of the microphone chassis
- Audio processing of source songs (vocal isolation, MIDI transcription)
- Deployment to any server or cloud platform

---

## ANTI-HALLUCINATION DIRECTIVES (All Agents)
- Do not create files that were not explicitly requested.
- Do not install npm packages without listing them explicitly in the task.
- Do not assume a function, hook, component, or service exists unless its file content was provided.
- Do not implement features not described in the Voice Hero spec (`Mic_Idol.md`).
- If two requirements conflict, report the conflict — do not silently pick one.
- If a requirement is ambiguous, stop and request clarification. Do not guess and proceed.
- "It seems like you also need X" is not acceptable unless explicitly asked for suggestions.
