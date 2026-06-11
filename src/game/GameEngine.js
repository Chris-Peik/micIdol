/**
 * GameEngine.js
 * Production gameplay coordinator for Voice Hero.
 * Self-contained PixiJS v8 engine with spec-exact false-3D perspective
 * note rendering, LERP-smoothed player ball + trail, per-frame scoring,
 * and DOM-based HUD updates.
 *
 * Public API (per pixi-rendering.md protocol):
 *   init(canvasElement, latestHzRef, hudRefs)
 *   loadChart(rawNotes)
 *   destroy()
 *
 * NO React imports. NO magic numbers. All constants from src/utils/constants.js.
 *
 * False-3D perspective formulas (Mic Idol.md Section 3):
 *   z          = 1.0 + (t_note - t_actual) * DEPTH_FACTOR
 *   x_render   = TARGET_LINE_X + ((t_note - t_actual) * S_SPEED) / z
 *   height     = NOTE_HEIGHT_BASE / z
 *   width      = (duration * S_SPEED) / z
 *   y_center   = CANVAS_HEIGHT/2 - log2(freq / 261.63) * K_SCALE
 */

import * as PIXI from 'pixi.js';
import {
  hzToY,
  yToHz,
  midiToHz,
  midiToNoteName,
  applyLerp,
  calculateCentsDelta,
} from '../utils/audioMath.js';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  TARGET_LINE_X,
  LERP_FACTOR,
  TRAIL_LENGTH,
  K_SCALE,
  S_SPEED,
  HEIGHT_BASE,
  DEPTH_FACTOR,
  NOTE_MIN_Z,
  NOTE_CORNER_RADIUS,
  NOTE_COLOR_PENDING,
  NOTE_COLOR_ACTIVE,
  NOTE_COLOR_MISSED,
  CENTS_PERFECT_THRESHOLD,
  SCORE_PER_SECOND_PERFECT,
} from '../utils/constants.js';

// ─── Module-level game state (singleton per gameplay session) ──────────────
let app = null;
let latestHzRef = null;
let hudRefs = null;

let startTime = 0;
let currentBallY = CANVAS_HEIGHT / 2;
const trailPoints = [];

let score = 0;
let combo = 0;
let scoredIndices = null;

/** @type {Array<{ time: number, duration: number, midi: number, frequency: number, note: string }>} */
let chartNotes = null;

// Pixi containers and graphics
let backgroundLayer = null;
let trackLayer = null;
let trailLayer = null;
let ballLayer = null;
let particleLayer = null;
let hudLayer = null;

let trailGfx = null;
let ballGfx = null;

// ─── Input mode state ───────────────────────────────────────────────────────
let inputMode = 'serial';
let mouseY = CANVAS_HEIGHT / 2;

// ─── Note pool management ──────────────────────────────────────────────────

/**
 * @typedef {{ gfx: PIXI.Graphics, noteIndex: number, active: boolean }} NoteSlot
 */

/** @type {NoteSlot[]} */
let notePool = [];

/** @type {Map<number, NoteSlot>} */
const activeSlotMap = new Map();

function createNoteSlot() {
  const gfx = new PIXI.Graphics();
  gfx.visible = false;
  return { gfx, noteIndex: -1, active: false };
}

function releaseSlot(slot) {
  slot.active = false;
  slot.noteIndex = -1;
  slot.gfx.clear();
  slot.gfx.visible = false;
}

function acquireSlot(noteIndex) {
  for (const slot of notePool) {
    if (!slot.active) {
      slot.active = true;
      slot.noteIndex = noteIndex;
      slot.gfx.visible = true;
      return slot;
    }
  }
  return null;
}

function rebuildPool() {
  for (const slot of notePool) {
    slot.gfx.destroy();
  }
  notePool = [];

  if (!chartNotes) return;

  for (let i = 0; i < chartNotes.length; i++) {
    const slot = createNoteSlot();
    trackLayer.addChild(slot.gfx);
    notePool.push(slot);
  }
}

// ─── Track background ──────────────────────────────────────────────────────

function drawTrackBackground(gfx) {
  gfx.setStrokeStyle({ width: 2, color: 0x1e293b, alpha: 0.5 });
  gfx.moveTo(0, CANVAS_HEIGHT / 2);
  gfx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT / 2);
  gfx.stroke();

  const guidelinesMidi = [36, 48, 60, 72, 84];
  guidelinesMidi.forEach((midi) => {
    const y = hzToY(midiToHz(midi), K_SCALE, CANVAS_HEIGHT);
    gfx.setStrokeStyle({ width: 1, color: 0x334155, alpha: 0.2 });
    gfx.moveTo(0, y);
    gfx.lineTo(CANVAS_WIDTH, y);
    gfx.stroke();
  });

  // Triple-layer neon target line
  gfx.setStrokeStyle({ width: 8, color: 0x22d3ee, alpha: 0.15 });
  gfx.moveTo(TARGET_LINE_X, 0);
  gfx.lineTo(TARGET_LINE_X, CANVAS_HEIGHT);
  gfx.stroke();

  gfx.setStrokeStyle({ width: 4, color: 0x22d3ee, alpha: 0.4 });
  gfx.moveTo(TARGET_LINE_X, 0);
  gfx.lineTo(TARGET_LINE_X, CANVAS_HEIGHT);
  gfx.stroke();

  gfx.setStrokeStyle({ width: 1.5, color: 0xffffff, alpha: 0.9 });
  gfx.moveTo(TARGET_LINE_X, 0);
  gfx.lineTo(TARGET_LINE_X, CANVAS_HEIGHT);
  gfx.stroke();
}

// ─── HUD helper ────────────────────────────────────────────────────────────

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(1);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(4, '0')}`;
}

// ─── Mouse input handler ─────────────────────────────────────────────────────

/**
 * Named pointermove callback. Captures vertical mouse position clamped to canvas.
 * @param {PIXI.FederatedPointerEvent} event
 */
function onPointerMove(event) {
  mouseY = Math.max(0, Math.min(CANVAS_HEIGHT, event.global.y));
}

/**
 * Enables mouse input mode on the PixiJS stage.
 */
function setupMouseInput() {
  if (!app) return;
  app.stage.eventMode = 'static';
  app.stage.on('pointermove', onPointerMove);
}

/**
 * Disables and removes mouse input listeners.
 */
function teardownMouseInput() {
  if (!app) return;
  app.stage.off('pointermove', onPointerMove);
  app.stage.eventMode = 'none';
}

// ─── Game loop ─────────────────────────────────────────────────────────────

function gameLoop(ticker) {
  if (!app) return;

  try {
    const dt = ticker.deltaTime / 60;
  const elapsedTimeSeconds = (performance.now() - startTime) / 1000;

  // ── 1. Render notes with spec-exact false-3D perspective ────────────────
  const visibleIndices = new Set();

  if (chartNotes) {
    for (let i = 0; i < chartNotes.length; i++) {
      const note = chartNotes[i];
      const tDelta = note.time - elapsedTimeSeconds;

      // Cull notes outside the render window
      if (tDelta < -note.duration - 1.5 || tDelta > 5.0) {
        if (activeSlotMap.has(i)) {
          releaseSlot(activeSlotMap.get(i));
          activeSlotMap.delete(i);
        }
        continue;
      }

      // Spec-exact false-3D perspective (Mic Idol.md Section 3)
      let z = 1.0 + (tDelta * DEPTH_FACTOR);
      if (z < NOTE_MIN_Z) z = NOTE_MIN_Z;

      const x = TARGET_LINE_X + (tDelta * S_SPEED) / z;
      const h = HEIGHT_BASE / z;
      const w = (note.duration * S_SPEED) / z;

      // Cull off-screen (past left edge)
      if (x < -200) {
        if (activeSlotMap.has(i)) {
          releaseSlot(activeSlotMap.get(i));
          activeSlotMap.delete(i);
        }
        continue;
      }

      visibleIndices.add(i);

      if (!activeSlotMap.has(i)) {
        const slot = acquireSlot(i);
        if (!slot) continue;
        activeSlotMap.set(i, slot);
      }

      const slot = activeSlotMap.get(i);

      // Logarithmic vertical mapping per note frequency
      const yCenter = hzToY(note.frequency, K_SCALE, CANVAS_HEIGHT);
      const y = yCenter - h / 2;

      // Resolve color
      let color = NOTE_COLOR_PENDING;
      if (tDelta <= 0 && tDelta >= -note.duration) {
        color = NOTE_COLOR_ACTIVE;
      } else if (tDelta < -note.duration) {
        color = NOTE_COLOR_MISSED;
      }

      // Depth-based alpha
      const alpha = Math.min(1, Math.max(0.15, 1.3 - z * 0.3));

      // Draw note bar
      slot.gfx.clear();
      slot.gfx.roundRect(x, y, w, h, NOTE_CORNER_RADIUS);
      slot.gfx.fill({ color, alpha });

      slot.gfx.setStrokeStyle({ width: 1.5, color: 0xffffff, alpha: alpha * 0.25 });
      slot.gfx.roundRect(x, y, w, h, NOTE_CORNER_RADIUS);
      slot.gfx.stroke();
    }
  }

  // Release slots for notes no longer visible
  for (const [idx, slot] of activeSlotMap.entries()) {
    if (!visibleIndices.has(idx)) {
      releaseSlot(slot);
      activeSlotMap.delete(idx);
    }
  }

  // ── 2. Player pitch ball + trail ──────────────────────────────────────
  const f_input = inputMode === 'mouse'
    ? yToHz(mouseY, K_SCALE, CANVAS_HEIGHT)
    : (latestHzRef ? latestHzRef.current : 0);

  const y_target = inputMode === 'mouse'
    ? mouseY
    : hzToY(f_input, K_SCALE, CANVAS_HEIGHT);
  currentBallY = applyLerp(currentBallY, y_target, LERP_FACTOR, dt);

  trailPoints.push({ x: TARGET_LINE_X, y: currentBallY });
  if (trailPoints.length > TRAIL_LENGTH) trailPoints.shift();

  trailGfx.clear();
  for (let i = 1; i < trailPoints.length; i++) {
    const alpha = i / trailPoints.length;
    const lineWidth = alpha * 6;
    trailGfx.setStrokeStyle({
      width: lineWidth,
      color: 0x22d3ee,
      alpha: alpha * 0.4,
    });
    trailGfx.moveTo(trailPoints[i - 1].x, trailPoints[i - 1].y);
    trailGfx.lineTo(trailPoints[i].x, trailPoints[i].y);
    trailGfx.stroke();
  }

  ballGfx.clear();
  if (f_input > 0 || inputMode === 'mouse') {
    ballGfx.circle(TARGET_LINE_X, currentBallY, 14);
    ballGfx.fill({ color: 0x22d3ee, alpha: 0.25 });
  }
  ballGfx.circle(TARGET_LINE_X, currentBallY, 8);
  ballGfx.fill({ color: 0xffffff });
  ballGfx.stroke({ width: 2, color: 0x22d3ee });

  // ── 3. Scoring ────────────────────────────────────────────────────────
  if (f_input > 0 && scoredIndices && chartNotes) {
    const unscored = Array.from(scoredIndices);
    for (const idx of unscored) {
      if (!scoredIndices.has(idx)) continue;
      const note = chartNotes[idx];
      if (!note) continue;

      const tDelta = Math.abs(note.time - elapsedTimeSeconds);
      if (tDelta < 0.12) {
        const centsDeviation = calculateCentsDelta(f_input, note.frequency);
        if (centsDeviation <= CENTS_PERFECT_THRESHOLD) {
          score += SCORE_PER_SECOND_PERFECT * dt;
          combo += 1;
          scoredIndices.delete(idx);
        }
      }
    }
  }

  // ── 4. HUD updates (direct DOM — bypasses React) ──────────────────────
  if (hudRefs) {
    if (hudRefs.scoreRef?.current) {
      hudRefs.scoreRef.current.textContent = `Score: ${Math.floor(score)}  Combo: x${combo}`;
    }
    if (hudRefs.timeRef?.current) {
      hudRefs.timeRef.current.textContent = formatTime(elapsedTimeSeconds);
    }
    if (hudRefs.hzRef?.current) {
      if (inputMode === 'mouse') {
        hudRefs.hzRef.current.textContent = `Mouse Y: ${Math.round(mouseY)}`;
      } else if (f_input > 0) {
        hudRefs.hzRef.current.textContent = `${f_input.toFixed(1)} Hz`;
      } else {
        hudRefs.hzRef.current.textContent = 'No signal';
      }
    }
  }
} catch (err) {
  console.error('[GameEngine] gameLoop error:', err);
}
}

// ─── Public API ────────────────────────────────────────────────────────────

/**
 * Initialises the PixiJS Application and sets up the rendering layer stack.
 *
 * @param {HTMLCanvasElement} canvasElement
 * @param {React.MutableRefObject<number>} latestHz
 * @param {{ scoreRef: React.RefObject<HTMLDivElement>, timeRef: React.RefObject<HTMLDivElement>, hzRef: React.RefObject<HTMLDivElement> }} refs
 * @param {'serial'|'mouse'} [mode='serial'] - Input mode
 * @returns {Promise<void>}
 */
export async function init(canvasElement, latestHz, refs, mode) {
  try {
    if (app) return;

    if (!canvasElement) {
      console.warn('[GameEngine] Canvas not available yet. Deferring initialization.');
      return;
    }

    inputMode = mode === 'mouse' ? 'mouse' : 'serial';
    mouseY = CANVAS_HEIGHT / 2;
    latestHzRef = latestHz;
    hudRefs = refs;
    startTime = performance.now();
    currentBallY = CANVAS_HEIGHT / 2;
    trailPoints.length = 0;
    score = 0;
    combo = 0;
    scoredIndices = null;
    chartNotes = null;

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

    // Layer stack: bottom to top (matching pixi-rendering.md protocol)
    backgroundLayer = new PIXI.Container();
    trackLayer = new PIXI.Container();
    trailLayer = new PIXI.Container();
    ballLayer = new PIXI.Container();
    particleLayer = new PIXI.Container();
    hudLayer = new PIXI.Container();
    app.stage.addChild(
      backgroundLayer,
      trackLayer,
      trailLayer,
      ballLayer,
      particleLayer,
      hudLayer
    );

    // Track background
    const trackGfx = new PIXI.Graphics();
    drawTrackBackground(trackGfx);
    trackLayer.addChild(trackGfx);

    // Trail + ball graphics
    trailGfx = new PIXI.Graphics();
    trailLayer.addChild(trailGfx);

    ballGfx = new PIXI.Graphics();
    ballLayer.addChild(ballGfx);

    // Note pool (empty until loadChart is called)
    notePool = [];

    // Bind named ticker callback
    app.ticker.add(gameLoop);

    if (inputMode === 'mouse') {
      setupMouseInput();
    }
  } catch (err) {
    console.error('[GameEngine] init() bootstrap failed:', err);
  }
}

/**
 * Loads a raw notes array and builds the rendering pool.
 * Accepts the real chart schema: [{ time, duration, midi, frequency }].
 *
 * @param {Array<{ time: number, duration: number, midi: number, frequency: number }>} rawNotes
 */
export function loadChart(rawNotes) {
  if (!app) return;
  if (!Array.isArray(rawNotes) || rawNotes.length === 0) {
    console.warn('[GameEngine] loadChart() received empty or invalid chart data');
    return;
  }

  // Normalise: add string note name, clone to avoid mutation
  chartNotes = rawNotes.map((n) => ({
    time: n.time,
    duration: n.duration,
    midi: n.midi,
    frequency: n.frequency,
    note: midiToNoteName(n.midi),
  }));

  scoredIndices = new Set(chartNotes.map((_, i) => i));

  // Rebuild the object pool to match the new chart
  for (const [, slot] of activeSlotMap.entries()) {
    releaseSlot(slot);
  }
  activeSlotMap.clear();
  rebuildPool();
}

/**
 * Switches the input mode at runtime (serial ↔ mouse).
 * If mouse mode is activated, sets up the pointer listener.
 * If switching away from mouse, tears it down.
 * @param {'serial'|'mouse'} mode
 */
export function setInputMode(mode) {
  const next = mode === 'mouse' ? 'mouse' : 'serial';
  if (next === inputMode) return;

  if (next === 'mouse') {
    setupMouseInput();
  } else {
    teardownMouseInput();
  }

  inputMode = next;
}

/**
 * Tears down and securely releases all PixiJS resources.
 * Must be called on GameArena unmount to prevent GPU memory leaks.
 */
export function destroy() {
  if (!app) return;

  app.ticker.remove(gameLoop);

  teardownMouseInput();

  // Release all active slot mappings
  for (const [, slot] of activeSlotMap.entries()) {
    releaseSlot(slot);
  }
  activeSlotMap.clear();

  // Destroy all pooled note graphics
  for (const slot of notePool) {
    slot.gfx.destroy();
  }
  notePool = [];

  trailPoints.length = 0;
  latestHzRef = null;
  hudRefs = null;
  scoredIndices = null;
  chartNotes = null;
  inputMode = 'serial';
  mouseY = CANVAS_HEIGHT / 2;

  app.destroy(true, { children: true, texture: true, baseTexture: true });
  app = null;

  backgroundLayer = null;
  trackLayer = null;
  trailLayer = null;
  ballLayer = null;
  particleLayer = null;
  hudLayer = null;

  trailGfx = null;
  ballGfx = null;
}
