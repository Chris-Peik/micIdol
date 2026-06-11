#!/usr/bin/env node

/**
 * convert-midi.js
 * Converts a raw .mid MIDI file into an optimized chart.json for Voice Hero gameplay.
 *
 * Usage:
 *   node convert-midi.js <input.mid> <output.json>
 *
 * Processing Pipeline:
 *   1. Parse MIDI binary with @tonejs/midi
 *   2. Pass 1 — Monophonic Clamping: truncate overlapping notes
 *   3. Pass 2 — Gap Consolidation: merge same-pitch notes with short gaps
 *   4. Pass 3 — Noise Filtering: discard notes shorter than the minimum duration
 *   5. Write chart.json with { songName, totalDuration, notes[] }
 */

import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
// @tonejs/midi ships as CommonJS — use default import then destructure
import pkg from '@tonejs/midi';
const { Midi } = pkg;

// ─── Thresholds ────────────────────────────────────────────────────────────────
/** Maximum silent gap (seconds) between same-pitch notes that will be merged */
const GAP_CONSOLIDATION_THRESHOLD = 0.08;

/** Minimum note duration (seconds) a note must have to survive noise filtering */
const NOISE_FILTER_MIN_DURATION = 0.05;

// ─── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Calculates the standard equal-temperament frequency for a MIDI note number.
 * @param {number} midi - MIDI note number (0–127)
 * @returns {number} Frequency in Hz, rounded to 4 decimal places
 */
function midiToFrequency(midi) {
  return parseFloat((440 * Math.pow(2, (midi - 69) / 12)).toFixed(4));
}

/**
 * Extracts the best human-readable song name from a parsed Midi object and
 * falls back to the filename stem when no track name is available.
 * @param {Midi} midi - Parsed Midi instance
 * @param {string} inputPath - Original file path used as fallback
 * @returns {string}
 */
function extractSongName(midi, inputPath) {
  // Prefer the first non-empty track name across all tracks
  for (const track of midi.tracks) {
    if (track.name && track.name.trim().length > 0) {
      return track.name.trim();
    }
  }
  // Fall back to filename without extension
  return path.basename(inputPath, path.extname(inputPath));
}

/**
 * Flattens all note events across all tracks into a single array of plain
 * objects sorted by start time.
 * @param {Midi} midi - Parsed Midi instance
 * @returns {Array<{ time: number, duration: number, midi: number }>}
 */
function flattenNotes(midi) {
  const notes = [];

  for (const track of midi.tracks) {
    for (const note of track.notes) {
      notes.push({
        time: note.time,
        duration: note.duration,
        midi: note.midi,
      });
    }
  }

  // Primary sort by start time; break ties by ascending midi pitch
  notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
  return notes;
}

// ─── Processing Passes ─────────────────────────────────────────────────────────

/**
 * Pass 1 — Monophonic Clamping.
 * Voice is monophonic. If Note B starts before Note A ends, truncate Note A's
 * duration so its end aligns exactly with Note B's start time.
 *
 * @param {Array<{ time: number, duration: number, midi: number }>} notes - Sorted note list
 * @returns {{ notes: Array<{ time: number, duration: number, midi: number }>, clampedCount: number }}
 */
function passMonophonicClamping(notes) {
  let clampedCount = 0;

  for (let i = 0; i < notes.length - 1; i++) {
    const noteA = notes[i];
    const noteB = notes[i + 1];
    const noteAEnd = noteA.time + noteA.duration;

    if (noteB.time < noteAEnd) {
      // Truncate A so it ends exactly where B begins
      noteA.duration = noteB.time - noteA.time;
      clampedCount++;
    }
  }

  return { notes, clampedCount };
}

/**
 * Pass 2 — Gap Consolidation.
 * Merge consecutive notes of the exact same MIDI pitch when the silent gap
 * between them is less than GAP_CONSOLIDATION_THRESHOLD seconds.
 * The merged note inherits Note A's start time and Note B's end time.
 *
 * @param {Array<{ time: number, duration: number, midi: number }>} notes
 * @returns {{ notes: Array<{ time: number, duration: number, midi: number }>, mergedCount: number }}
 */
function passGapConsolidation(notes) {
  if (notes.length === 0) return { notes, mergedCount: 0 };

  const consolidated = [{ ...notes[0] }];
  let mergedCount = 0;

  for (let i = 1; i < notes.length; i++) {
    const prev = consolidated[consolidated.length - 1];
    const curr = notes[i];
    const gapSeconds = curr.time - (prev.time + prev.duration);

    const samePitch = prev.midi === curr.midi;
    const gapIsSmall = gapSeconds < GAP_CONSOLIDATION_THRESHOLD;

    if (samePitch && gapIsSmall) {
      // Extend the previous note to consume the gap and the current note
      prev.duration = curr.time + curr.duration - prev.time;
      mergedCount++;
    } else {
      consolidated.push({ ...curr });
    }
  }

  return { notes: consolidated, mergedCount };
}

/**
 * Pass 3 — Noise Filtering.
 * Discard any note whose final duration is below NOISE_FILTER_MIN_DURATION.
 *
 * @param {Array<{ time: number, duration: number, midi: number }>} notes
 * @returns {{ notes: Array<{ time: number, duration: number, midi: number }>, discardedCount: number }}
 */
function passNoiseFilter(notes) {
  const filtered = notes.filter(n => n.duration >= NOISE_FILTER_MIN_DURATION);
  const discardedCount = notes.length - filtered.length;
  return { notes: filtered, discardedCount };
}

// ─── Output Builder ────────────────────────────────────────────────────────────

/**
 * Builds the final chart.json payload from the cleaned note list.
 * @param {string} songName
 * @param {Array<{ time: number, duration: number, midi: number }>} notes
 * @returns {{ songName: string, totalDuration: number, notes: Array<{ time: number, duration: number, midi: number, frequency: number }> }}
 */
function buildChartJson(songName, notes) {
  const totalDuration =
    notes.length > 0
      ? parseFloat((Math.max(...notes.map(n => n.time + n.duration))).toFixed(4))
      : 0;

  const chartNotes = notes.map(n => ({
    time: parseFloat(n.time.toFixed(4)),
    duration: parseFloat(n.duration.toFixed(4)),
    midi: n.midi,
    frequency: midiToFrequency(n.midi),
  }));

  return { songName, totalDuration, notes: chartNotes };
}

// ─── Main ──────────────────────────────────────────────────────────────────────

/**
 * Entry point. Reads CLI arguments, runs the processing pipeline, and writes
 * the chart.json output file.
 * @throws {Error} On missing arguments, unreadable MIDI file, or write failure
 */
function main() {
  // ── Argument validation ────────────────────────────────────────────────────
  const [,, inputPath, outputPath] = process.argv;

  if (!inputPath || !outputPath) {
    console.error('Usage: node convert-midi.js <input.mid> <output.json>');
    process.exit(1);
  }

  console.log(`\n🎵 Voice Hero MIDI Converter`);
  console.log(`   Input  : ${inputPath}`);
  console.log(`   Output : ${outputPath}\n`);

  // ── Read & parse MIDI ──────────────────────────────────────────────────────
  let midiBuffer;
  try {
    midiBuffer = readFileSync(inputPath);
  } catch (err) {
    console.error(`❌ Failed to read MIDI file: ${err.message}`);
    process.exit(1);
  }

  let midi;
  try {
    midi = new Midi(midiBuffer);
  } catch (err) {
    console.error(`❌ Failed to parse MIDI data: ${err.message}`);
    process.exit(1);
  }

  const songName = extractSongName(midi, inputPath);
  console.log(`📄 Song name     : "${songName}"`);
  console.log(`🎹 MIDI tracks   : ${midi.tracks.length}`);

  // ── Flatten notes ──────────────────────────────────────────────────────────
  let notes = flattenNotes(midi);
  console.log(`🗒️  Raw notes     : ${notes.length}`);

  // ── Pass 1: Monophonic Clamping ────────────────────────────────────────────
  const pass1 = passMonophonicClamping(notes);
  notes = pass1.notes;
  console.log(`✂️  Pass 1 (Clamp): ${pass1.clampedCount} note(s) truncated for monophonic overlap`);

  // ── Pass 2: Gap Consolidation ──────────────────────────────────────────────
  const pass2 = passGapConsolidation(notes);
  notes = pass2.notes;
  console.log(`🔗 Pass 2 (Glue) : ${pass2.mergedCount} same-pitch note pair(s) merged (gap < ${GAP_CONSOLIDATION_THRESHOLD * 1000}ms)`);

  // ── Pass 3: Noise Filtering ────────────────────────────────────────────────
  const pass3 = passNoiseFilter(notes);
  notes = pass3.notes;
  console.log(`🔇 Pass 3 (Noise): ${pass3.discardedCount} note(s) discarded (duration < ${NOISE_FILTER_MIN_DURATION * 1000}ms)`);

  console.log(`\n✅ Final notes   : ${notes.length}`);

  // ── Build & write output ───────────────────────────────────────────────────
  const chart = buildChartJson(songName, notes);

  try {
    writeFileSync(outputPath, JSON.stringify(chart, null, 2), 'utf-8');
  } catch (err) {
    console.error(`❌ Failed to write output file: ${err.message}`);
    process.exit(1);
  }

  console.log(`💾 chart.json written → ${outputPath}`);
  console.log(`⏱️  Total duration : ${chart.totalDuration}s\n`);
}

main();
