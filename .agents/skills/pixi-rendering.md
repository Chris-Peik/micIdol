# Skill: PixiJS v8 Rendering — Voice Hero
# Location: .agents/skills/pixi-rendering.md
# Activate with: @pixi-rendering
# Relevant days: 6, 7, 8, 9, 11

---

## Objective
Implement all PixiJS v8 game rendering code for Voice Hero following strict protocols for initialization, game loop management, memory cleanup, and layer organization. The target is 60 FPS sustained at 1280×720 with zero memory leaks.

---

## Rules of Engagement

- **Output location:** All game modules go in `src/game/`. No React imports inside this directory.
- **Public interface:** Every game module exposes only `init(canvas, config)` and `destroy()` as public functions.
- **No anonymous Ticker callbacks.** Use named function declarations that can be removed by reference.
- **Always destroy.** Every PixiJS resource allocated must be explicitly freed in `destroy()`.
- **Particle pool required.** Never call `new Particle()` inside the game loop. Allocate a fixed pool and recycle.
- **Delta time always.** All movement calculations must multiply by `delta` (Ticker's dt). Never assume 60 FPS.
- **Constants from file.** Import all constants from `src/utils/constants.js`. No magic numbers.
- **Pure math from utilities.** Import `hzToY`, `applyLerp` from `src/utils/audioMath.js`.

---

## PixiJS v8 Initialization Protocol

```javascript
import * as PIXI from 'pixi.js';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../utils/constants.js';

let app = null;

export async function init(canvasElement, config) {
  app = new PIXI.Application();
  await app.init({
    canvas: canvasElement,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    backgroundColor: 0x0a0a0f,
    antialias: true,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });
  // Setup layers, start loop, etc.
  setupLayers();
  app.ticker.add(gameLoop);
}

export function destroy() {
  if (!app) return;
  app.ticker.remove(gameLoop);
  // Destroy all containers and their children
  app.destroy(true, { children: true, texture: true });
  app = null;
}
```

---

## Layer Organization (Mandatory)

Create layers in this exact order (bottom to top):
```javascript
function setupLayers() {
  const layers = {
    background: new PIXI.Container(), // Spectrogram visualizer
    track: new PIXI.Container(),      // Track ribbon + scrolling notes
    trail: new PIXI.Container(),      // Player ball trail (drawn with Graphics)
    ball: new PIXI.Container(),       // Player ball sprite/graphic
    particles: new PIXI.Container(), // Neon explosion particles (above ball)
    hud: new PIXI.Container(),        // Score/accuracy HUD overlay
  };
  Object.values(layers).forEach(l => app.stage.addChild(l));
  return layers;
}
```

---

## Game Loop Pattern

```javascript
// ✅ CORRECT: Named function, uses delta time
function gameLoop(ticker) {
  const dt = ticker.deltaTime / 60; // Normalize to seconds

  updatePlayerBall(dt);
  updateNotes(dt);
  updateParticles(dt);
  updateTrail();
}
// Register:  app.ticker.add(gameLoop);
// Unregister: app.ticker.remove(gameLoop);
```

---

## Player Ball: LERP + Trail Protocol

```javascript
import { LERP_FACTOR, TRAIL_LENGTH, TARGET_LINE_X } from '../utils/constants.js';
import { hzToY, applyLerp } from '../utils/audioMath.js';

let currentY = CANVAS_HEIGHT / 2;
const trailPoints = []; // Fixed-size circular buffer

function updatePlayerBall(dt) {
  const targetY = hzToY(latestHz, config.kScale);
  currentY = applyLerp(currentY, targetY, LERP_FACTOR, dt);

  // Update trail buffer
  trailPoints.push({ x: TARGET_LINE_X, y: currentY });
  if (trailPoints.length > TRAIL_LENGTH) trailPoints.shift();

  // Draw trail using PIXI.Graphics — clear and redraw each frame
  trailGraphics.clear();
  for (let i = 1; i < trailPoints.length; i++) {
    const alpha = i / trailPoints.length; // 0→1 from tail to head
    const lineWidth = alpha * 3;
    trailGraphics.setStrokeStyle({ width: lineWidth, color: 0x00ffff, alpha });
    trailGraphics.moveTo(trailPoints[i - 1].x, trailPoints[i - 1].y);
    trailGraphics.lineTo(trailPoints[i].x, trailPoints[i].y);
    trailGraphics.stroke();
  }
}
```

---

## False-3D Note Perspective Rendering

Notes approach from right (x=1280) to left (x=TARGET_LINE_X=150), expanding in size:

```javascript
import { TARGET_LINE_X, CANVAS_HEIGHT } from '../utils/constants.js';

/**
 * Calculates the screen position and dimensions of a note given current playback time.
 * @param {Object} note - chart.json note: { time, duration, frequency }
 * @param {number} tCurrent - audio.currentTime in seconds
 * @param {number} speed - Pixels per second at z=1
 * @param {number} kScale - Pixels per semitone
 * @returns {{ x, y, width, height, alpha }} Render params, or null if off-screen
 */
export function calculateNoteRender(note, tCurrent, speed, kScale) {
  const tDelta = note.time - tCurrent;
  if (tDelta < -note.duration || tDelta > 3) return null; // Off-screen culling

  const z = Math.max(0.2, tDelta / 3); // z decreases as note approaches
  const x = TARGET_LINE_X + (tDelta * speed) / z;
  const baseHeight = kScale * 0.8; // Height = ~1 semitone
  const height = baseHeight / z;
  const width = (note.duration * speed) / z;
  const yCenter = hzToY(note.frequency, kScale);

  return { x, y: yCenter - height / 2, width, height, z, alpha: Math.min(1, z + 0.3) };
}
```

---

## Particle System Protocol

Pre-allocate a fixed pool. Recycle particles; never instantiate during gameplay.

```javascript
import { PARTICLE_MAX } from '../utils/constants.js';

const FIRE_PALETTE = [0xFFD700, 0xFF8C00, 0xFF4500]; // Yellow, orange, red

class Particle {
  constructor() {
    this.gfx = new PIXI.Graphics();
    this.reset();
  }

  reset() {
    this.active = false;
    this.alpha = 0;
    this.vx = 0;
    this.vy = 0;
    this.radius = 0;
    this.gfx.visible = false;
  }

  spawn(x, y) {
    this.active = true;
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 120;
    this.vy = (Math.random() - 1.5) * 80;
    this.radius = 2 + Math.random() * 4;
    this.alpha = 1.0;
    this.color = FIRE_PALETTE[Math.floor(Math.random() * FIRE_PALETTE.length)];
    this.gfx.visible = true;
  }

  update(dt) {
    if (!this.active) return;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.alpha -= 2.0 * dt;
    this.gfx.alpha = Math.max(0, this.alpha);
    this.gfx.clear();
    this.gfx.circle(this.x, this.y, this.radius);
    this.gfx.fill({ color: this.color });
    if (this.alpha <= 0) this.reset();
  }
}

// Pool initialization (call once in init)
const particlePool = Array.from({ length: PARTICLE_MAX }, () => new Particle());

export function emitParticleBurst(x, y, count = 4) {
  let emitted = 0;
  for (const p of particlePool) {
    if (!p.active && emitted < count) {
      p.spawn(x, y);
      emitted++;
    }
  }
}

export function updateParticles(dt) {
  for (const p of particlePool) p.update(dt);
}
```

---

## Spectrogram Background: 3 Modes

Three rendering modes — switch with a `mode` variable, do not create separate loops:

### Mode A: Classic Bars
```javascript
function drawBarsMode(dataArray, graphics) {
  graphics.clear();
  const barCount = SPECTROGRAM_BAR_COUNT;
  const barWidth = CANVAS_WIDTH / barCount;
  for (let i = 0; i < barCount; i++) {
    const height = dataArray[i] * 1.8;
    const hue = (i / barCount) * 60; // Cyan to violet
    graphics.rect(i * barWidth, CANVAS_HEIGHT - height, barWidth - 2, height);
    graphics.fill({ color: PIXI.Color.fromHSL(hue / 360, 1, 0.6), alpha: SPECTROGRAM_BAR_ALPHA });
  }
}
```

### Mode B: Neon Wave
```javascript
function drawWaveMode(waveformArray, graphics) {
  graphics.clear();
  const sliceWidth = CANVAS_WIDTH / waveformArray.length;
  graphics.setStrokeStyle({ width: 2, color: 0x00ffff, alpha: 0.6 });
  graphics.moveTo(0, CANVAS_HEIGHT / 2);
  for (let i = 0; i < waveformArray.length; i++) {
    const y = (waveformArray[i] / 128.0) * (CANVAS_HEIGHT / 2);
    graphics.lineTo(i * sliceWidth, y);
  }
  graphics.stroke();
  // Apply BlurFilter for neon glow effect
  graphics.filters = [new PIXI.BlurFilter({ strength: 3 })];
}
```

### Mode C: Radial Pulse
```javascript
function drawRadialMode(dataArray, graphics) {
  graphics.clear();
  const cx = CANVAS_WIDTH / 2, cy = CANVAS_HEIGHT / 2;
  const baseRadius = 60 + (dataArray[2] / 255) * 80; // Bass drives center radius
  const total = dataArray.length;
  for (let i = 0; i < total; i++) {
    const angle = (i / total) * Math.PI * 2;
    const r = baseRadius + (dataArray[i] / 255) * 120;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    graphics.setStrokeStyle({ width: 1.5, color: 0x8800ff, alpha: 0.4 });
    graphics.moveTo(cx + Math.cos(angle) * baseRadius * 0.5, cy + Math.sin(angle) * baseRadius * 0.5);
    graphics.lineTo(x, y);
    graphics.stroke();
  }
}
```

---

## Pause/Resume Protocol

```javascript
export function pauseGame() {
  app.ticker.stop(); // Freezes the entire render loop
}

export function resumeGame() {
  app.ticker.start(); // Resumes from exact same state
}
```

---

## Common Pitfalls — Do NOT Do These

| Anti-pattern | Problem | Correct approach |
|---|---|---|
| `app.ticker.add(() => { ... })` | Cannot be removed — memory leak | Use named function |
| `new PIXI.Graphics()` per frame | GC pressure, FPS drops | Create once, `clear()` and redraw |
| `new Particle()` in game loop | Object creation in hot path | Pre-allocated pool |
| `PIXI.Application` in React state | React re-renders destroy it | Use `useRef` + `useEffect` |
| Forgetting `app.destroy(true, ...)` | Texture memory leak | Always call on unmount |
| Not using `delta` in movement math | Frame-rate dependent | Always multiply by `delta` |
| Multiple `PIXI.Application` instances | GPU context exhaustion | Singleton per canvas |

---

## Verification Criteria

After implementing any PixiJS module, verify:
- [ ] Canvas renders at 1280×720 in Chrome/Edge
- [ ] Opening Chrome DevTools Memory tab: no growing heap during 60-second gameplay
- [ ] `destroy()` called on screen exit → canvas goes blank, no console errors
- [ ] Frame rate counter (DevTools FPS) stays ≥ 55 FPS during particle burst
- [ ] Trail visually renders 30 points with fading opacity
- [ ] Spectrogram mode switch has no visual artifacts or flicker
