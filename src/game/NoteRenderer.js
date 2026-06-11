/**
 * NoteRenderer.js
 * PixiJS v8 module responsible for rendering scrolling notes on the gameplay
 * track using a false-3D perspective projection.
 *
 * Public API (matches all other game modules):
 *   init(container, chartData)  — Attaches sub-containers, builds the note pool
 *   update(currentTime)        — Called by the game loop each frame
 *   destroy()                  — Releases every PixiJS resource explicitly
 *
 * Perspective formulas (Section 3 of Mic Idol.md):
 *   z            = 1.0 + ((tNote - tNow) * DEPTH_FACTOR)
 *   x_render     = TARGET_LINE_X + ((tNote - tNow) * NOTE_SPEED) / z
 *   height_render = NOTE_HEIGHT_BASE / z
 *   width_render  = (duration * NOTE_SPEED) / z
 *   y_center      = CANVAS_HEIGHT/2 - log2(freq / REFERENCE_FREQUENCY) * K_SCALE
 *
 * NO React imports. NO magic numbers. All constants from src/utils/constants.js.
 */

import * as PIXI from 'pixi.js';
import {
  CANVAS_HEIGHT,
  TARGET_LINE_X,
  K_SCALE,
  NOTE_SPEED,
  NOTE_HEIGHT_BASE,
  DEPTH_FACTOR,
  NOTE_LOOK_AHEAD_SEC,
  NOTE_MIN_Z,
  NOTE_COLOR_ACTIVE,
  NOTE_COLOR_PENDING,
  NOTE_COLOR_MISSED,
  NOTE_CORNER_RADIUS,
  NOTE_MISS_GRACE_SEC,
  REFERENCE_FREQUENCY,
} from '../utils/constants.js';
import { hzToY } from '../utils/audioMath.js';

// ─── Module-level state ────────────────────────────────────────────────────────
// All state is kept in plain variables at module scope — there is exactly one
// NoteRenderer instance per gameplay session. destroy() resets everything.

/** @type {PIXI.Container|null} Parent container provided by the caller */
let parentContainer = null;

/** @type {PIXI.Container} Sub-container for all note graphics */
let noteLayer = null;

/**
 * Frozen chart data supplied via init().
 * @type {import('../services/songLoader.js').ChartData|null}
 */
let chart = null;

/**
 * Pre-allocated pool of NoteSlot objects.
 * Pool size equals the number of notes in the chart (bounded by look-ahead).
 * @type {NoteSlot[]}
 */
let notePool = [];

/** @type {boolean} Whether the renderer has been initialised */
let initialised = false;

// ─── NoteSlot (pool entry) ─────────────────────────────────────────────────────

/**
 * @typedef {Object} NoteSlot
 * @property {PIXI.Graphics}       gfx      - The reusable Graphics object
 * @property {PIXI.Text|null}      label    - Optional note-name label
 * @property {number}              noteIndex - Index into chart.notes (-1 = free)
 * @property {boolean}             active   - True while bound to a note
 */

/**
 * Allocates a single reusable NoteSlot containing a Graphics object and a
 * Text label. The label renders the note name (e.g. "G4") above each bar.
 *
 * @returns {NoteSlot}
 */
function createNoteSlot() {
  const gfx = new PIXI.Graphics();
  gfx.visible = false;

  const label = new PIXI.Text({
    text: '',
    style: {
      fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
      fontSize: 11,
      fill: 0xffffff,
      alpha: 0.8,
    },
  });
  label.visible = false;

  return { gfx, label, noteIndex: -1, active: false };
}

/**
 * Resets a NoteSlot back to the free state without destroying its Graphics.
 * @param {NoteSlot} slot
 */
function releaseSlot(slot) {
  slot.active = false;
  slot.noteIndex = -1;
  slot.gfx.clear();
  slot.gfx.visible = false;
  if (slot.label) {
    slot.label.text = '';
    slot.label.visible = false;
  }
}

// ─── Perspective projection ────────────────────────────────────────────────────

/**
 * Projects a chart note into 2-D screen coordinates using the false-3D
 * perspective formula from Section 3 of Mic Idol.md.
 *
 * @param {import('../services/songLoader.js').ChartNote} note - Frozen note entry
 * @param {number} tNow - Current playback time in seconds
 * @returns {{ x: number, y: number, w: number, h: number, z: number, alpha: number }|null}
 *   Null when the note is fully off-screen and should not be rendered.
 */
function projectNote(note, tNow) {
  const tDelta = note.time - tNow;

  // Cull notes that have already passed beyond the grace window or are too far ahead
  if (tDelta < -(note.duration + NOTE_MISS_GRACE_SEC)) return null;
  if (tDelta > NOTE_LOOK_AHEAD_SEC) return null;

  // z decreases linearly as the note approaches — causes visual expansion
  const rawZ = 1.0 + (Math.max(0, tDelta) * DEPTH_FACTOR);
  const z = Math.max(NOTE_MIN_Z, rawZ);

  const x = TARGET_LINE_X + (tDelta * NOTE_SPEED) / z;
  const h = NOTE_HEIGHT_BASE / z;
  const w = Math.max(4, (note.duration * NOTE_SPEED) / z);

  // Vertical position: logarithmic frequency mapping (Section 3, formula 1)
  // hzToY(hz, kScale, height) from audioMath.js
  const yCenter = hzToY(note.frequency, K_SCALE, CANVAS_HEIGHT);
  const y = yCenter - h / 2;

  // Fade in notes as they first appear; fully visible within look-ahead window
  const alpha = Math.min(1, (NOTE_LOOK_AHEAD_SEC - tDelta) / (NOTE_LOOK_AHEAD_SEC * 0.25));

  return { x, y, w, h, z, alpha: Math.max(0.1, alpha) };
}

/**
 * Determines the fill colour of a note bar based on its state relative to tNow.
 * @param {import('../services/songLoader.js').ChartNote} note
 * @param {number} tNow
 * @returns {number} PixiJS hex colour integer
 */
function resolveNoteColor(note, tNow) {
  const tDelta = note.time - tNow;

  if (tDelta < -(note.duration + NOTE_MISS_GRACE_SEC)) {
    return NOTE_COLOR_MISSED; // Passed the hit line — missed
  }
  if (Math.abs(tDelta) <= NOTE_MISS_GRACE_SEC) {
    return NOTE_COLOR_ACTIVE; // At the hit line — active
  }
  return NOTE_COLOR_PENDING; // Still approaching
}

// ─── Pool management ───────────────────────────────────────────────────────────

/**
 * Finds a free slot in the pool and binds it to the given note index.
 * @param {number} noteIndex
 * @returns {NoteSlot|null} Null if pool is exhausted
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
  return null; // Pool exhausted — note is silently skipped this frame
}

/**
 * Redraws the Graphics of a bound NoteSlot based on the current projection.
 * @param {NoteSlot} slot
 * @param {{ x, y, w, h, z, alpha }} proj - Output from projectNote()
 * @param {number}  color
 * @param {string}  noteName - Musical note name for the label
 */
function drawSlot(slot, proj, color, noteName) {
  const { gfx, label } = slot;
  const { x, y, w, h, alpha } = proj;

  gfx.clear();

  // Outer glow (semi-transparent wide border)
  gfx.roundRect(x - 2, y - 2, w + 4, h + 4, NOTE_CORNER_RADIUS + 2);
  gfx.fill({ color, alpha: alpha * 0.25 });

  // Main bar body
  gfx.roundRect(x, y, w, h, NOTE_CORNER_RADIUS);
  gfx.fill({ color, alpha });

  // Top-edge highlight (simulate lit surface)
  gfx.roundRect(x + 2, y + 1, Math.max(0, w - 4), Math.max(1, h * 0.25), NOTE_CORNER_RADIUS);
  gfx.fill({ color: 0xffffff, alpha: alpha * 0.3 });

  gfx.alpha = 1; // alpha is baked into fill calls above

  // Update label
  if (label) {
    label.text = noteName;
    label.x = x + 4;
    label.y = y - 14;
    label.alpha = Math.min(1, alpha * 1.5);
    label.visible = h > 8; // Only show label if bar is tall enough to be legible
  }
}

// ─── Per-frame update ──────────────────────────────────────────────────────────

// Tracks which note indices are currently bound to pool slots.
// Key: noteIndex, Value: NoteSlot
const activeSlotMap = new Map();

/**
 * Called every frame by the game loop. Projects all notes within the look-ahead
 * window and draws them onto their pooled Graphics objects.
 *
 * @param {number} currentTime - Audio playback position in seconds
 */
function update(currentTime) {
  if (!initialised || !chart) return;

  const notes = chart.notes;
  const visibleIndices = new Set();

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const proj = projectNote(note, currentTime);

    if (!proj) {
      // Note is off-screen — release its slot if it was active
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
      if (!slot) continue; // Pool exhausted — skip silently
      activeSlotMap.set(i, slot);
    }

    const slot = activeSlotMap.get(i);
    const color = resolveNoteColor(note, currentTime);
    drawSlot(slot, proj, color, note.note);
  }

  // Release any slot whose note is no longer in the visible set
  for (const [idx, slot] of activeSlotMap.entries()) {
    if (!visibleIndices.has(idx)) {
      releaseSlot(slot);
      activeSlotMap.delete(idx);
    }
  }
}

// ─── Public API ────────────────────────────────────────────────────────────────

/**
 * Initialises the NoteRenderer, builds the note pool, and attaches all graphics
 * to the provided PixiJS Container.
 *
 * Must be called before update(). Calling init() a second time without an
 * intervening destroy() is a no-op.
 *
 * @param {PIXI.Container} container - The PixiJS Container that owns this renderer
 *   (typically the `track` layer from the layer setup).
 * @param {import('../services/songLoader.js').ChartData} chartData - Frozen chart
 *   object returned by loadChart().
 */
function init(container, chartData) {
  if (initialised) return;

  parentContainer = container;
  chart = chartData;

  noteLayer = new PIXI.Container();
  parentContainer.addChild(noteLayer);

  // Allocate one pool slot per note. The look-ahead window means only a small
  // fraction will be active simultaneously, but having one per note guarantees
  // no pool exhaustion regardless of chart density.
  const poolSize = chart.notes.length;
  notePool = [];

  for (let i = 0; i < poolSize; i++) {
    const slot = createNoteSlot();
    noteLayer.addChild(slot.gfx);
    if (slot.label) noteLayer.addChild(slot.label);
    notePool.push(slot);
  }

  initialised = true;
}

/**
 * Destroys all PixiJS resources owned by NoteRenderer and resets module state.
 * Must be called on gameplay screen unmount to prevent texture/GPU memory leaks.
 */
function destroy() {
  if (!initialised) return;

  // Release all active slots (clears Graphics, hides labels)
  for (const [, slot] of activeSlotMap.entries()) {
    releaseSlot(slot);
  }
  activeSlotMap.clear();

  // Destroy Graphics and Text objects inside the pool
  for (const slot of notePool) {
    slot.gfx.destroy();
    if (slot.label) slot.label.destroy();
  }
  notePool = [];

  // Remove and destroy the note sub-container
  if (noteLayer) {
    noteLayer.destroy({ children: true });
    noteLayer = null;
  }

  parentContainer = null;
  chart = null;
  initialised = false;
}

export { init, update, destroy };
