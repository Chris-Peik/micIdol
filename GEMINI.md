# GEMINI.md — Voice Hero
# Antigravity 2.0 workspace rules — takes precedence over AGENTS.md on conflicts
# Place in project root: voice-hero/GEMINI.md

---

## PROJECT CONTEXT

Voice Hero: local-only browser rhythm game. ESP32 microphone → Web Serial API → React 18 + Vite menus + PixiJS v8 game engine + Web Audio API spectrogram. 15-day delivery for physical project expo. No backend. No cloud.

**Primary spec:** `Mic_Idol.md` is the single source of truth. Section references:
- Section 1: Architecture & Stack
- Section 2: Asset Management & Data Schemas
- Section 3: Math & Game Mechanics (formulas — read before any algorithmic task)
- Section 4: UI/UX Specification
- Section 5: 15-Day Development Plan

---

## STANDARDS

### Language & Style
- JavaScript ES2022. **No TypeScript** unless the developer explicitly requests it.
- JSDoc on all exported functions.
- `const` preferred over `let`. Never `var`.
- Named function declarations for Ticker callbacks and event handlers.
- Arrow functions for callbacks only when they will never be removed by reference.
- Destructure props at top of component: `const { songId, onBack } = props;`
- No inline styles. Tailwind utility classes only. No custom class names unless strictly required.
- Prettier-compatible formatting: 2-space indent, single quotes, trailing commas in multiline.

### React Component Rules
```javascript
// ✅ CORRECT: canvas mounted via ref, cleanup in useEffect
function GameplayScreen({ songId, config, onExit }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    PixiApp.init(canvasRef.current, config);
    return () => PixiApp.destroy();
  }, []);

  return <canvas ref={canvasRef} />;
}

// ❌ WRONG: PixiJS called in render, no cleanup
function GameplayScreen() {
  const app = new PIXI.Application(); // never in component body
  return <canvas id="game-canvas" />;
}
```

### PixiJS v8 Initialization Pattern
```javascript
// ✅ CORRECT
const app = new PIXI.Application();
await app.init({
  canvas: canvasElement,
  width: CANVAS_WIDTH,
  height: CANVAS_HEIGHT,
  backgroundColor: 0x0a0a0f,
  antialias: true,
  resolution: window.devicePixelRatio || 1,
  autoDensity: true,
});

// Named ticker callback — can be removed later
app.ticker.add(gameLoop);

// ✅ CORRECT: Full cleanup
function destroyGame() {
  app.ticker.remove(gameLoop);
  app.destroy(true, { children: true, texture: true });
}
```

### PixiJS v8 Container Layer Order
```javascript
const backgroundLayer = new PIXI.Container(); // Spectrogram
const trackLayer = new PIXI.Container();       // Track ribbon + notes
const ballLayer = new PIXI.Container();        // Player ball + trail
const particleLayer = new PIXI.Container();    // Particles (on top of ball)
const hudLayer = new PIXI.Container();         // Score overlay
app.stage.addChild(backgroundLayer, trackLayer, ballLayer, particleLayer, hudLayer);
```

### Web Audio API Pattern
```javascript
// ✅ CORRECT: Single AudioContext, created after user gesture only
let audioCtx = null;

function initAudio() {
  if (audioCtx) return audioCtx; // Singleton
  audioCtx = new AudioContext();
  return audioCtx;
}

// Node graph: source → gain → analyser → destination
gainNode = audioCtx.createGain();
analyserNode = audioCtx.createAnalyser();
analyserNode.fftSize = FFT_SIZE;
analyserNode.smoothingTimeConstant = FFT_SMOOTHING;
source.connect(gainNode);
gainNode.connect(analyserNode);
analyserNode.connect(audioCtx.destination);
```

### Web Serial API Pattern
```javascript
// ✅ CORRECT: Non-blocking stream pipeline
async function connectSerial() {
  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: SERIAL_BAUD_RATE });

  const decoder = new TextDecoderStream();
  port.readable.pipeTo(decoder.writable);
  const reader = decoder.readable.getReader();

  let buffer = '';
  while (keepReading) {
    try {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop(); // Keep incomplete line
      for (const line of lines) {
        const hz = parseFloat(line.trim());
        if (!isNaN(hz) && hz >= 0) {
          lastValidHz.current = hz; // Store in ref, not state
        }
      }
    } catch (err) {
      console.warn('Serial read error:', err);
      break;
    }
  }
  await reader.cancel();
  await port.close();
}
```

### Pure Math Function Pattern (`src/utils/audioMath.js`)
```javascript
// ✅ CORRECT: Pure, no side effects, no imports from React/PixiJS
import { CANVAS_HEIGHT, REFERENCE_FREQUENCY } from './constants.js';

/**
 * Maps a frequency in Hz to a vertical canvas position.
 * @param {number} hz - Frequency from ESP32 (0 = silent)
 * @param {number} kScale - Pixels per semitone (calibration constant)
 * @returns {number} Y position in pixels, clamped to canvas bounds
 */
export function hzToY(hz, kScale) {
  if (hz <= 0) return CANVAS_HEIGHT / 2;
  const yCenter = CANVAS_HEIGHT / 2;
  return yCenter - (Math.log2(hz / REFERENCE_FREQUENCY) * kScale);
}

/**
 * Calculates the deviation in musical cents between two frequencies.
 * @param {number} fInput - Detected frequency (Hz)
 * @param {number} fTarget - Target note frequency (Hz)
 * @returns {number} Deviation in cents (negative = below, positive = above)
 * @throws {Error} If fTarget is 0 (division by zero)
 */
export function calculateCentsDelta(fInput, fTarget) {
  if (fTarget === 0) throw new Error('fTarget cannot be 0');
  if (fInput <= 0) return Infinity;
  return 1200 * Math.log2(fInput / fTarget);
}
```

---

## SKILLS DIRECTORY

All skills live in `.agents/skills/`. Load the relevant skill before any task in its domain.

| Skill File | Domain | Days |
|---|---|---|
| `pixi-rendering.md` | PixiJS v8 canvas, game loop, rendering | 6, 7, 8, 9, 11 |
| `web-serial-esp32.md` | Web Serial API, ESP32 data pipeline | 5, 8 |
| `web-audio-api.md` | Web Audio API, AudioContext, spectrogram | 10, 11 |
| `react-state-management.md` | React hooks, screen transitions | 6, 13 |
| `chart-json-schema.md` | Song loading, chart.json, LocalStorage | 7, 12, 14 |
| `scoring-algorithm.md` | Frame-by-frame scoring, cents math | 12 |
| `clean-code-audit.md` | Post-completion code review | After each day |

---

## WORKFLOW COMMANDS

Custom slash commands defined in `.agents/workflows/`. Type these in Antigravity chat:

| Command | Effect |
|---|---|
| `/start-day [N]` | Load Day N task from the 15-day plan. Output analysis + ready-to-run prompt. |
| `/audit [filename]` | Run `@clean-code-audit` skill on the specified file. Output itemized issues. |
| `/status` | Report current development phase, completed days, and next immediate task. |
| `/generate-chart [song_id]` | Scaffold a new `chart.json` template for a song using the spec schema. |

---

## RESPONSE BEHAVIOR (Antigravity-Specific)

- No preambles. No postambles. Start the response with the deliverable.
- When generating a new file: output the **complete file**, not a diff or partial snippet, unless the file exceeds 200 lines.
- When reviewing code: provide **specific line-level issues** with the fix, not general commentary.
- When asked about project status: reference the Day checklist from Section 5 of `Mic_Idol.md`.
- When a task is ambiguous: output the ambiguity as a numbered question list, then wait. Do not guess and proceed.
- Prefer one well-structured artifact over multiple partial outputs.

---

## PERFORMANCE CONSTRAINTS (Hard Requirements)

Antigravity must enforce these in every generated module:

```javascript
// Target frame rate: 60 FPS at 1280×720
// Particle pool: max 60 active particles — RECYCLE, never create during game loop
// Game loop timing: use delta (Ticker provides it) — never assume 16.67ms
// Serial reads: non-blocking async pipeline — never await inside game loop
// AudioContext: single instance — check existence before creating
// LocalStorage: all access via storageService.js — never inline
```

---

## CONSTRAINTS (Antigravity Must Never Do)

- Do NOT import from `react` inside any file under `src/game/`
- Do NOT use `localStorage` directly — always through `storageService.js`
- Do NOT use `document.getElementById` or direct DOM manipulation (except canvas ref setup)
- Do NOT create, modify, or reference the ESP32 C++/Arduino firmware code
- Do NOT implement features not described in `Mic_Idol.md`
- Do NOT install npm packages not listed in the current task prompt
- Do NOT leave anonymous functions assigned to PixiJS Ticker or Web Serial readers
- Do NOT create files beyond the scope of the current task
- Do NOT use `console.error` as the sole error handling — errors must update UI state

---

## FILE CHANGE PROTOCOL

Before modifying any existing file:
1. Read the complete current file content first
2. Identify the exact lines being changed and why
3. Confirm the change does not break the interface that other modules depend on
4. If modifying a shared utility (`constants.js`, `audioMath.js`, `storageService.js`): report all files that import it before making changes

---

## ANTI-HALLUCINATION ENFORCEMENT

- Do not confirm a file was created unless Antigravity actually created it in this session
- Do not assume a previous day's work is complete unless the developer confirmed it
- If the spec is ambiguous on a detail, output the ambiguity — do not resolve it silently
- The spec (`Mic_Idol.md`) is the authoritative source. If your output contradicts the spec, flag it
- If a task requires reading a file that was not provided as context, stop and list which files are needed
