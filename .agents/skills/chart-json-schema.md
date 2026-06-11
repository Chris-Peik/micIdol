# Skill: Song Chart Data and Schema Validation — Voice Hero
# Location: .agents/skills/chart-json-schema.md
# Activate with: @chart-json-schema
# Relevant days: 7, 12, 14

---

## Objective
Govern song schema decoding parsing structures, data integrity sanitization rules for `chart.json`, and safe centralized operations reading/writing persistence blocks inside browser LocalStorage.

---

## Rules of Engagement

- **Output locations:** Persistence engine in `src/services/storageService.js`, dynamic chart ingester in `src/services/songLoader.js`.
- **Immutable Chart Array Strategy:** Treat the `notes` mapping array read from a chart file as structurally read-only. Never inject runtime runtime telemetry metadata variables directly inside the note elements.
- **Defensive LocalStorage Layout:** Wrap operations with safety hooks. Never run direct `localStorage.getItem` or `setItem` logic scattered across independent React modules.

---

## Storage Key & Schema Structure Protocols

```javascript
// Storage Schema Blueprint Architecture Definition
const STORAGE_PREFIX = 'VH_METRICS_v1';

export const STORAGE_KEYS = {
  CALIBRATION: `${STORAGE_PREFIX}_calibration`,
  HIGHSCORES: `${STORAGE_PREFIX}_leaderboards`
};

/**
 * Standalone LocalStorage service execution block.
 */
export const storageService = {
  getCalibration() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CALIBRATION);
      return data ? JSON.parse(data) : { audioOffset: 0, smoothing: 3, noiseGate: 15, masterVol: 0.8 };
    } catch (e) {
      return { audioOffset: 0, smoothing: 3, noiseGate: 15, masterVol: 0.8 };
    }
  },

  saveHighscore(songId, score, accuracy) {
    try {
      const records = this.getHighscores();
      if (!records[songId]) records[songId] = [];
      
      records[songId].push({
        score: Math.floor(score),
        accuracy: parseFloat(accuracy.toFixed(2)),
        timestamp: Date.now()
      });

      // Maintain descending score sequencing order, truncate below Top 5 records array layout
      records[songId].sort((a, b) => b.score - a.score);
      records[songId] = records[songId].slice(0, 5);

      localStorage.setItem(STORAGE_KEYS.HIGHSCORES, JSON.stringify(records));
    } catch (error) {
      console.error("Storage transactional write operation bottleneck detected:", error);
    }
  },

  getHighscores() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.HIGHSCORES);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      return {};
    }
  }
};
Chart Runtime Validation Engine
/**
 * Validates structural syntax configurations on raw incoming chart data packages.
 * @param {Object} rawChartDataData - Parsed JSON object fetched from public directory
 * @throws {TypeError} Explanatory specification error block detailing target parameter validation breaches
 * @returns {Object} Fully validated, sanitized read-only song chart layout data configuration
 */
export function validateAndSanitizeChart(rawChartDataData) {
  if (!rawChartDataData.songId || typeof rawChartDataData.songId !== 'string') {
    throw new TypeError("Schema Failure: Parameter structural node [songId] is missing or structurally corrupted.");
  }
  if (!Array.isArray(rawChartDataData.notes)) {
    throw new TypeError(`Schema Failure inside [${rawChartDataData.songId}]: The [notes] element must structure a valid array.`);
  }

  // Iterate checking inner operational elements
  const processedNotes = rawChartDataData.notes.map((note, index) => {
    if (typeof note.time !== 'number' || typeof note.duration !== 'number' || typeof note.frequency !== 'number') {
      throw new TypeError(`Schema Note Index Violation [${index}]: Properties 'time', 'duration', and 'frequency' must exist as numeric entities.`);
    }
    return {
      time: Math.max(0, note.time),
      duration: Math.max(0.01, note.duration),
      noteName: String(note.note || 'UNKN'),
      frequency: Math.max(20, note.frequency) // Constrain reading threshold below structural human thresholds
    };
  });

  return {
    songId: rawChartDataData.songId,
    title: rawChartDataData.title || 'Untitled Track',
    artist: rawChartDataData.artist || 'Unknown Artist',
    notes: processedNotes
  };
}
Verification Criteria
[ ] Corrupting a property value node within any local chart.json intentionally halts execution instantly with a descriptive error overlay in the UI.

[ ] Leaderboard list arrays accurately maintain the top 5 ranking scores in descending order.

[ ] Clearing runtime context structures leaves default local calibration profiles accessible.