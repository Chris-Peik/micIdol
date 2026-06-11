import { REFERENCE_FREQUENCY } from './constants.js';

/**
 * Maps a frequency in Hz to a vertical canvas position.
 * @param {number} hz - Frequency from ESP32 (0 = silent)
 * @param {number} kScale - Pixels per semitone (calibration constant)
 * @param {number} height - Canvas height
 * @returns {number} Y position in pixels, clamped to canvas bounds
 */
export function hzToY(hz, kScale, height) {
  if (hz <= 0) return height / 2;
  const yCenter = height / 2;
  // reference C4 frequency mapping
  const semitones = 12 * Math.log2(hz / REFERENCE_FREQUENCY);
  const targetY = yCenter - (semitones * kScale);
  return Math.max(0, Math.min(height, targetY));
}

/**
 * Calculates the deviation in musical cents between two frequencies.
 * @param {number} fInput - Detected frequency (Hz)
 * @param {number} fTarget - Target note frequency (Hz)
 * @returns {number} Deviation in cents (negative = below, positive = above)
 * @throws {Error} If fTarget is 0 (division by zero)
 */
export function calculateCentsDelta(fInput, fTarget) {
  if (fTarget === 0) {
    throw new Error('fTarget cannot be 0');
  }
  if (fInput <= 0) return Infinity;
  return 1200 * Math.log2(fInput / fTarget);
}

/**
 * Converts a frequency in Hz to a MIDI note number.
 * @param {number} hz - Frequency in Hz
 * @returns {number} Fractional MIDI note number (0 if frequency is 0 or negative)
 */
export function hzToMidi(hz) {
  if (hz <= 0) return 0;
  return 69 + 12 * Math.log2(hz / 440);
}

/**
 * Array of note names in an octave starting from C.
 */
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Converts a MIDI note number to its note name and octave.
 * @param {number} midi - Integer MIDI note number
 * @returns {string} Note name (e.g., "A4", "C#5") or "---" if invalid
 */
export function midiToNoteName(midi) {
  if (midi <= 0 || isNaN(midi)) return '---';
  const roundedMidi = Math.round(midi);
  const noteIndex = roundedMidi % 12;
  const octave = Math.floor(roundedMidi / 12) - 1;
  return `${NOTE_NAMES[noteIndex]}${octave}`;
}

/**
 * Converts a MIDI note number to its reference frequency in Hz.
 * @param {number} midi - Integer MIDI note number
 * @returns {number} Frequency in Hz
 */
export function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Applies frame-rate-independent linear interpolation (LERP) toward a target.
 * @param {number} current - Current value
 * @param {number} target  - Desired target value
 * @param {number} factor  - Smoothing constant (e.g. LERP_FACTOR = 0.25)
 * @param {number} dt      - Normalised delta time in seconds (ticker.deltaTime / 60)
 * @returns {number} Interpolated value
 */
export function applyLerp(current, target, factor, dt) {
  return current + (target - current) * factor * dt * 60;
}

/**
 * Inverse of hzToY. Maps a vertical canvas Y position back to a frequency in Hz.
 * Used by mouse input mode to derive a pitch for scoring.
 * @param {number} y - Y position in pixels
 * @param {number} kScale - Pixels per semitone (same constant as hzToY)
 * @param {number} height - Canvas height
 * @returns {number} Frequency in Hz
 */
export function yToHz(y, kScale, height) {
  const yCenter = height / 2;
  const semitones = (yCenter - y) / kScale;
  return REFERENCE_FREQUENCY * Math.pow(2, semitones / 12);
}
