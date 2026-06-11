/**
 * Global game constants for Voice Hero.
 */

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

// Sandbox and visualization constants
export const SANDBOX_MIN_MIDI = 36; // C2 (~65.4 Hz)
export const SANDBOX_MAX_MIDI = 84; // C6 (~1046.5 Hz)
export const SANDBOX_CHART_POINTS = 200;
export const DEFAULT_NOISE_GATE_THRESHOLD = 50; // Hz

// ─── NoteRenderer / False-3D Perspective constants ────────────────────────────
/** Pixels per semitone — vertical scale for frequency-to-Y mapping */
export const K_SCALE = 30;

/** Pixels per second at z = 1.0 — horizontal scroll speed base */
export const NOTE_SPEED = 400;

/** Base height in pixels of a note bar at z = 1.0 (≈ 1 semitone) */
export const NOTE_HEIGHT_BASE = 24;

/**
 * Controls how aggressively notes foreshorten as they approach.
 * z = 1.0 + ((tNote - tNow) * DEPTH_FACTOR)
 * At DEPTH_FACTOR = 0.5, a note 4 seconds away has z ≈ 3.0.
 */
export const DEPTH_FACTOR = 0.5;

/** Seconds ahead of current playback time to process and render notes */
export const NOTE_LOOK_AHEAD_SEC = 4;

/** Minimum z clamp to prevent division-by-zero as a note crosses the hit line */
export const NOTE_MIN_Z = 0.15;

/** Note bar color when actively being hit perfectly (emerald) */
export const NOTE_COLOR_ACTIVE = 0x34d399;

/** Note bar color while approaching the hit line (cyan) */
export const NOTE_COLOR_PENDING = 0x22d3ee;

/** Note bar color after the hit line has been passed (dim slate) */
export const NOTE_COLOR_MISSED = 0x334155;

/** Rounded corner radius of rendered note bars in pixels */
export const NOTE_CORNER_RADIUS = 4;

/** Seconds past the hit line before a note is considered definitively missed */
export const NOTE_MISS_GRACE_SEC = 0.1;

// ─── Spec-required aliases for SandboxEngine ──────────────────────────────────
/** Alias for TARGET_LINE_X — pixels from left edge to the hit target line */
export const X_TARGET = TARGET_LINE_X;

/** Alias for NOTE_SPEED — pixels per second at z = 1.0 */
export const S_SPEED = NOTE_SPEED;

/** Alias for NOTE_HEIGHT_BASE — base height in pixels of a note bar at z = 1.0 */
export const HEIGHT_BASE = NOTE_HEIGHT_BASE;
