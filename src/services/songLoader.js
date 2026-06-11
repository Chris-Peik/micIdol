/**
 * songLoader.js
 * Service responsible for fetching, validating, and deep-freezing song chart
 * data from the local /public/songs/ directory.
 *
 * Expected chart.json schema (Section 2 of Mic Idol.md):
 * {
 *   "meta": { "songId", "title", "artist", "difficulty", "bpm" },
 *   "chart": [
 *     { "time": Number, "duration": Number, "note": String, "frequency": Number }
 *   ]
 * }
 *
 * NOTE: The spec uses the key "chart" for the notes array. The task description
 * calls it "notes". This loader accepts BOTH and normalises the result to a
 * unified shape that exposes both `chart` (spec-canonical) and `notes` (alias).
 * All code that consumes the returned object should use `chartData.notes`.
 */

// ─── Schema validation ─────────────────────────────────────────────────────────

/**
 * Required top-level keys in a chart.json document.
 * @type {string[]}
 */
const REQUIRED_TOP_LEVEL_KEYS = ['meta'];

/**
 * Required keys for each note entry inside the notes / chart array.
 * @type {string[]}
 */
const REQUIRED_NOTE_KEYS = ['time', 'duration', 'note', 'frequency'];

/**
 * Required keys inside the `meta` object.
 * @type {string[]}
 */
const REQUIRED_META_KEYS = ['songId', 'title', 'artist'];

/**
 * Validates the top-level structure and every individual note entry.
 *
 * @param {unknown} data - Raw parsed JSON value
 * @param {string}  songId - Song ID used for clearer error messages
 * @throws {Error} If any required field is absent or has the wrong type
 */
function validateChart(data, songId) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(`[songLoader] chart.json for "${songId}" is not a JSON object`);
  }

  // Validate top-level required keys
  for (const key of REQUIRED_TOP_LEVEL_KEYS) {
    if (!(key in data)) {
      throw new Error(`[songLoader] chart.json for "${songId}" is missing top-level key: "${key}"`);
    }
  }

  // Validate meta sub-object
  const { meta } = data;
  if (typeof meta !== 'object' || meta === null) {
    throw new Error(`[songLoader] "meta" in chart.json for "${songId}" must be an object`);
  }
  for (const key of REQUIRED_META_KEYS) {
    if (!(key in meta)) {
      throw new Error(`[songLoader] chart.json meta for "${songId}" is missing key: "${key}"`);
    }
  }

  // Resolve the notes array — accept either "chart" (spec) or "notes" (task alias)
  const notesArray = Array.isArray(data.chart)
    ? data.chart
    : Array.isArray(data.notes)
      ? data.notes
      : null;

  if (notesArray === null) {
    throw new Error(
      `[songLoader] chart.json for "${songId}" must have a "chart" or "notes" array`
    );
  }

  if (notesArray.length === 0) {
    throw new Error(`[songLoader] chart.json for "${songId}" contains an empty notes array`);
  }

  // Validate every note entry
  notesArray.forEach((noteEntry, index) => {
    if (typeof noteEntry !== 'object' || noteEntry === null) {
      throw new Error(
        `[songLoader] Note at index ${index} in "${songId}" is not an object`
      );
    }

    for (const key of REQUIRED_NOTE_KEYS) {
      if (!(key in noteEntry)) {
        throw new Error(
          `[songLoader] Note[${index}] in "${songId}" is missing required key: "${key}"`
        );
      }
    }

    const { time, duration, note, frequency } = noteEntry;

    if (typeof time !== 'number' || time < 0) {
      throw new Error(
        `[songLoader] Note[${index}].time in "${songId}" must be a non-negative number`
      );
    }
    if (typeof duration !== 'number' || duration <= 0) {
      throw new Error(
        `[songLoader] Note[${index}].duration in "${songId}" must be a positive number`
      );
    }
    if (typeof note !== 'string' || note.trim().length === 0) {
      throw new Error(
        `[songLoader] Note[${index}].note in "${songId}" must be a non-empty string`
      );
    }
    if (typeof frequency !== 'number' || frequency <= 0) {
      throw new Error(
        `[songLoader] Note[${index}].frequency in "${songId}" must be a positive number`
      );
    }
  });
}

// ─── Deep freeze ───────────────────────────────────────────────────────────────

/**
 * Recursively deep-freezes an object so no game module can mutate chart data
 * at runtime. Arrays and nested objects are all frozen.
 *
 * @template T
 * @param {T} obj - The object to freeze
 * @returns {Readonly<T>}
 */
function deepFreeze(obj) {
  Object.freeze(obj);

  Object.getOwnPropertyNames(obj).forEach((name) => {
    const value = obj[name];
    if (
      value !== null &&
      typeof value === 'object' &&
      !Object.isFrozen(value)
    ) {
      deepFreeze(value);
    }
  });

  return obj;
}

// ─── Public API ────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} ChartNote
 * @property {number} time      - Note start time in seconds
 * @property {number} duration  - Note duration in seconds
 * @property {string} note      - Musical note name (e.g. "G4", "A#3")
 * @property {number} frequency - Theoretical fundamental frequency in Hz
 */

/**
 * @typedef {Object} ChartMeta
 * @property {string} songId     - Unique song identifier matching the folder name
 * @property {string} title      - Human-readable song title
 * @property {string} artist     - Artist or band name
 * @property {string} [difficulty] - Optional difficulty label (e.g. "Normal")
 * @property {number} [bpm]       - Optional beats per minute
 */

/**
 * @typedef {Object} ChartData
 * @property {ChartMeta}   meta  - Song metadata
 * @property {ChartNote[]} notes - Ordered array of target notes (sorted by time)
 * @property {ChartNote[]} chart - Alias for notes (spec-canonical key)
 */

/**
 * Fetches, validates, and returns a deep-frozen chart object for the given songId.
 *
 * The chart is loaded from `/songs/${songId}/chart.json` (served from /public).
 * The returned object is immutable — Object.isFrozen() returns true for all
 * nested properties. Game engine modules must treat it as read-only.
 *
 * @param {string} songId - The song folder name inside /public/songs/
 * @returns {Promise<ChartData>} The validated, frozen chart object
 * @throws {Error} If the fetch fails, the response is not OK, the JSON is
 *                 malformed, or any required field fails validation
 */
export async function loadChart(songId) {
  if (!songId || typeof songId !== 'string' || songId.trim().length === 0) {
    throw new Error('[songLoader] loadChart() requires a non-empty songId string');
  }

  const url = `/songs/${songId}/chart.json`;

  let response;
  try {
    response = await fetch(url);
  } catch (networkErr) {
    throw new Error(
      `[songLoader] Network error fetching "${url}": ${networkErr.message}`
    );
  }

  if (!response.ok) {
    throw new Error(
      `[songLoader] Failed to load "${url}": HTTP ${response.status} ${response.statusText}`
    );
  }

  let rawData;
  try {
    rawData = await response.json();
  } catch (parseErr) {
    throw new Error(
      `[songLoader] chart.json for "${songId}" contains invalid JSON: ${parseErr.message}`
    );
  }

  // Structural validation — throws descriptively on any violation
  validateChart(rawData, songId);

  // Normalise: expose notes under BOTH "chart" (spec key) and "notes" (alias)
  const notesArray = Array.isArray(rawData.chart) ? rawData.chart : rawData.notes;

  // Sort by time ascending to guarantee the renderer can rely on order
  const sortedNotes = [...notesArray].sort((a, b) => a.time - b.time);

  /** @type {ChartData} */
  const chartData = {
    meta: rawData.meta,
    notes: sortedNotes,
    chart: sortedNotes, // canonical spec alias
  };

  return deepFreeze(chartData);
}
