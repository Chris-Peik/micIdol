/**
 * SandboxEngine.js
 * Dedicated PixiJS v8 game engine controller for the Serial Sandbox.
 * Exposes a clean lifecycle API: init, updateChart, and destroy.
 *
 * NO React imports. NO magic numbers. Decoupled architectural boundaries.
 *
 * Perspective projection (spec-exact):
 *   z          = 1.0 + ((tNote - tNow) * DEPTH_FACTOR)
 *   x_render   = X_TARGET + ((tNote - tNow) * S_SPEED) / z
 *   height     = HEIGHT_BASE / z
 *   width      = (duration * S_SPEED) / z
 *
 * Pool management:
 *   Notes with x_render < -200 are immediately deactivated and returned
 *   to the inactive pool. Dead notes are not processed in subsequent frames.
 */

import * as PIXI from 'pixi.js';
import {
  hzToY,
  midiToHz,
  applyLerp,
} from '../utils/audioMath.js';
import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  X_TARGET,
  S_SPEED,
  HEIGHT_BASE,
  DEPTH_FACTOR,
  NOTE_MIN_Z,
  LERP_FACTOR,
  TRAIL_LENGTH,
  NOTE_COLOR_PENDING,
  NOTE_COLOR_ACTIVE,
  NOTE_COLOR_MISSED,
  NOTE_CORNER_RADIUS,
  K_SCALE,
} from '../utils/constants.js';

// ─── Module-level game state (singleton per sandbox session) ─────────────────────
let app = null;
let latestHzRef = null;
let hzTextRef = null;
let chartNotes = [];
let tActual = 0;
let currentBallY = CANVAS_HEIGHT / 2;
const trailPoints = [];

// Pixi containers and graphics
let backgroundLayer = null;
let trackLayer = null;
let trailLayer = null;
let ballLayer = null;
let particleLayer = null;
let hudLayer = null;

let trackGfx = null;
let trailGfx = null;
let ballGfx = null;

// ─── Note pool management ─────────────────────────────────────────────────────

/** @typedef {{ gfx: PIXI.Graphics, noteIndex: number, active: boolean }} NoteSlot */

/** @type {NoteSlot[]} */
let notePool = [];

/** @type {Map<number, NoteSlot>} */
const activeSlotMap = new Map();

/**
 * Creates a single reusable NoteSlot containing a Graphics object.
 * @returns {NoteSlot}
 */
function createNoteSlot() {
  const gfx = new PIXI.Graphics();
  gfx.visible = false;
  return { gfx, noteIndex: -1, active: false };
}

/**
 * Resets a NoteSlot back to free state without destroying its Graphics.
 * @param {NoteSlot} slot
 */
function releaseSlot(slot) {
  slot.active = false;
  slot.noteIndex = -1;
  slot.gfx.clear();
  slot.gfx.visible = false;
}

/**
 * Finds a free slot in the pool and binds it to the given note index.
 * @param {number} noteIndex
 * @returns {NoteSlot|null}
 */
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

/**
 * Allocates a pool matching the current chart size.
 * Destroys any previous pool first.
 */
function rebuildPool() {
  // Destroy existing pool
  for (const slot of notePool) {
    slot.gfx.destroy();
  }
  notePool = [];

  const size = chartNotes.length;
  for (let i = 0; i < size; i++) {
    const slot = createNoteSlot();
    trackLayer.addChild(slot.gfx);
    notePool.push(slot);
  }
}

// ─── Game loop ─────────────────────────────────────────────────────────────────

/**
 * Named ticker loop update callback.
 * Implements the spec-exact false-3D perspective projection and pool culling.
 *
 * @param {PIXI.Ticker} ticker
 */
function gameLoop(ticker) {
  if (!app) return;

  const dt = ticker.deltaTime / 60;
  tActual += dt;

  // Loop chart every 20 seconds
  if (tActual > 20) {
    tActual = 0;
  }

  // ── 1. Render notes with perspective projection + pool management ──────────
  const visibleIndices = new Set();

  for (let i = 0; i < chartNotes.length; i++) {
    const note = chartNotes[i];
    const tDelta = note.time - tActual;

    // Wide cull: notes far outside the window are skipped entirely
    if (tDelta < -note.duration - 1.5 || tDelta > 5.0) {
      if (activeSlotMap.has(i)) {
        releaseSlot(activeSlotMap.get(i));
        activeSlotMap.delete(i);
      }
      continue;
    }

    // Spec-exact perspective projection
    let z = 1.0 + (tDelta * DEPTH_FACTOR);

    // Guard against negative z or infinite scaling artifacts
    if (z < NOTE_MIN_Z) z = NOTE_MIN_Z;

    const x = X_TARGET + (tDelta * S_SPEED) / z;
    const h = HEIGHT_BASE / z;
    const w = (note.duration * S_SPEED) / z;

    // Object pool culling: x < -200 → deactivate and return to pool
    if (x < -200) {
      if (activeSlotMap.has(i)) {
        releaseSlot(activeSlotMap.get(i));
        activeSlotMap.delete(i);
      }
      continue;
    }

    visibleIndices.add(i);

    // Acquire a slot if this note doesn't have one yet
    if (!activeSlotMap.has(i)) {
      const slot = acquireSlot(i);
      if (!slot) continue;
      activeSlotMap.set(i, slot);
    }

    const slot = activeSlotMap.get(i);

    // Logarithmic vertical frequency mapping
    const freq = midiToHz(note.midi);
    const yCenter = hzToY(freq, K_SCALE, CANVAS_HEIGHT);
    const y = yCenter - h / 2;

    // Resolve color: active / pending / missed
    let color = NOTE_COLOR_PENDING;
    if (tDelta <= 0 && tDelta >= -note.duration) {
      color = NOTE_COLOR_ACTIVE;
    } else if (tDelta < -note.duration) {
      color = NOTE_COLOR_MISSED;
    }

    // Dynamic alpha based on z depth
    const alpha = Math.min(1, Math.max(0.15, 1.3 - z * 0.3));

    // Draw note bar
    slot.gfx.clear();
    slot.gfx.roundRect(x, y, w, h, NOTE_CORNER_RADIUS);
    slot.gfx.fill({ color, alpha });

    slot.gfx.setStrokeStyle({ width: 1.5, color: 0xffffff, alpha: alpha * 0.25 });
    slot.gfx.roundRect(x, y, w, h, NOTE_CORNER_RADIUS);
    slot.gfx.stroke();
  }

  // Release slots for notes that are no longer visible
  for (const [idx, slot] of activeSlotMap.entries()) {
    if (!visibleIndices.has(idx)) {
      releaseSlot(slot);
      activeSlotMap.delete(idx);
    }
  }

  // ── 2. Read pitch stream and update player ball ──────────────────────────
  const f_input = latestHzRef ? latestHzRef.current : 0;

  // Direct DOM manipulation for HUD (bypasses React)
  if (hzTextRef && hzTextRef.current) {
    if (f_input > 0) {
      hzTextRef.current.textContent = `${f_input.toFixed(1)} Hz`;
      hzTextRef.current.className = 'text-cyan-400 font-extrabold font-mono';
    } else {
      hzTextRef.current.textContent = 'Silence';
      hzTextRef.current.className = 'text-slate-500 font-mono font-bold';
    }
  }

  // LERP-smoothed ball Y on the X_TARGET line
  const y_target = hzToY(f_input, K_SCALE, CANVAS_HEIGHT);
  currentBallY = applyLerp(currentBallY, y_target, LERP_FACTOR, dt);

  // Update trail buffer
  trailPoints.push({ x: X_TARGET, y: currentBallY });
  if (trailPoints.length > TRAIL_LENGTH) {
    trailPoints.shift();
  }

  // Draw trail
  trailGfx.clear();
  for (let i = 1; i < trailPoints.length; i++) {
    const alpha = i / trailPoints.length;
    const lineWidth = alpha * 6;
    trailGfx.setStrokeStyle({ width: lineWidth, color: 0x22d3ee, alpha: alpha * 0.4 });
    trailGfx.moveTo(trailPoints[i - 1].x, trailPoints[i - 1].y);
    trailGfx.lineTo(trailPoints[i].x, trailPoints[i].y);
    trailGfx.stroke();
  }

  // Draw player ball
  ballGfx.clear();
  if (f_input > 0) {
    ballGfx.circle(X_TARGET, currentBallY, 14);
    ballGfx.fill({ color: 0x22d3ee, alpha: 0.25 });
  }
  ballGfx.circle(X_TARGET, currentBallY, 8);
  ballGfx.fill({ color: 0xffffff });
  ballGfx.stroke({ width: 2, color: 0x22d3ee });
}

// ─── Public API ────────────────────────────────────────────────────────────────

/**
 * Initializes the PixiJS Application sandbox engine on the specified canvas.
 *
 * @param {HTMLCanvasElement} canvasElement
 * @param {React.MutableRefObject<number>} latestHz
 * @param {React.MutableRefObject<HTMLSpanElement>} textRef
 * @returns {Promise<void>}
 */
export async function init(canvasElement, latestHz, textRef) {
  if (app) return;

  latestHzRef = latestHz;
  hzTextRef = textRef;
  tActual = 0;
  currentBallY = CANVAS_HEIGHT / 2;
  trailPoints.length = 0;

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

  // Layer stack: bottom to top
  backgroundLayer = new PIXI.Container();
  trackLayer = new PIXI.Container();
  trailLayer = new PIXI.Container();
  ballLayer = new PIXI.Container();
  particleLayer = new PIXI.Container();
  hudLayer = new PIXI.Container();
  app.stage.addChild(backgroundLayer, trackLayer, trailLayer, ballLayer, particleLayer, hudLayer);

  // Track background markings
  trackGfx = new PIXI.Graphics();
  trackLayer.addChild(trackGfx);

  // Horizontal center division
  trackGfx.setStrokeStyle({ width: 2, color: 0x1e293b, alpha: 0.5 });
  trackGfx.moveTo(0, CANVAS_HEIGHT / 2);
  trackGfx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT / 2);
  trackGfx.stroke();

  // Staff octave guidelines C2–C6
  const guidelinesMidi = [36, 48, 60, 72, 84];
  guidelinesMidi.forEach(midi => {
    const y = hzToY(midiToHz(midi), K_SCALE, CANVAS_HEIGHT);
    trackGfx.setStrokeStyle({ width: 1, color: 0x334155, alpha: 0.2 });
    trackGfx.moveTo(0, y);
    trackGfx.lineTo(CANVAS_WIDTH, y);
    trackGfx.stroke();
  });

  // Neon target line at X_TARGET
  trackGfx.setStrokeStyle({ width: 8, color: 0x22d3ee, alpha: 0.15 });
  trackGfx.moveTo(X_TARGET, 0);
  trackGfx.lineTo(X_TARGET, CANVAS_HEIGHT);
  trackGfx.stroke();

  trackGfx.setStrokeStyle({ width: 4, color: 0x22d3ee, alpha: 0.4 });
  trackGfx.moveTo(X_TARGET, 0);
  trackGfx.lineTo(X_TARGET, CANVAS_HEIGHT);
  trackGfx.stroke();

  trackGfx.setStrokeStyle({ width: 1.5, color: 0xffffff, alpha: 0.9 });
  trackGfx.moveTo(X_TARGET, 0);
  trackGfx.lineTo(X_TARGET, CANVAS_HEIGHT);
  trackGfx.stroke();

  // Dynamic graphics layers
  trailGfx = new PIXI.Graphics();
  trailLayer.addChild(trailGfx);

  ballGfx = new PIXI.Graphics();
  ballLayer.addChild(ballGfx);

  // Note pool (empty until updateChart is called)
  notePool = [];

  // Bind named ticker callback
  app.ticker.add(gameLoop);
}

/**
 * Feeds a new note chart array to the rendering pipeline and rebuilds
 * the object pool to match the chart size.
 *
 * @param {Array<{time: number, duration: number, midi: number}>} chart
 */
export function updateChart(chart) {
  chartNotes = chart || [];
  // Rebuild pool to match new chart size
  for (const [, slot] of activeSlotMap.entries()) {
    releaseSlot(slot);
  }
  activeSlotMap.clear();
  rebuildPool();
}

/**
 * Tears down and securely releases all PixiJS resources.
 */
export function destroy() {
  if (!app) return;

  app.ticker.remove(gameLoop);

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

  // Clear vectors
  chartNotes = [];
  trailPoints.length = 0;
  latestHzRef = null;
  hzTextRef = null;

  // Destroy Application and all children
  app.destroy(true, { children: true, texture: true });
  app = null;

  backgroundLayer = null;
  trackLayer = null;
  trailLayer = null;
  ballLayer = null;
  particleLayer = null;
  hudLayer = null;

  trackGfx = null;
  trailGfx = null;
  ballGfx = null;
}
