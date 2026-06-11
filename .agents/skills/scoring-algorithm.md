# Skill: Real-Time Scoring and Pure Audio Math — Voice Hero
# Location: .agents/skills/scoring-algorithm.md
# Activate with: @scoring-algorithm
# Relevant days: 12

---

## Objective
Implement pure, side-effect-free mathematical formulations for pitch mapping, musical cents deviation tracing, continuous delta time accumulation processing, and performance precision scaling calculations.

---

## Mathematical Formulations Formulaic Reference

### 1. Logarithmic Base Hertz-to-Pixel Projection Map
$$y_{\text{target}} = y_{\text{center}} - \left( \log_2\left(\frac{f_{\text{input}}}{f_{\text{ref}}}\right) \times K_{\text{scale}} \right)$$

### 2. Musical Cents Interval Transposition Deviation
$$\Delta_{\text{cents}} = 1200 \times \log_2\left(\frac{f_{\text{input}}}{f_{\text{target}}}\right)$$

---

## Rules of Engagement

- **Output locations:** Mathematical computational functions live in `src/utils/audioMath.js`, runtime scoring accumulators live in `src/utils/scoringEngine.js`.
- **Pure Architectural Context Execution:** Keep math functions completely isolated from references to window dimensions, canvas styles, rendering assets, or global instances.
- **Defensive Error Handling:** Handle input edge cases carefully. If inputs fall below thresholds or include zero data, step out immediately to avoid division by zero or negative mathematical logarithms (`NaN`/`-Infinity`).

---

## Audio Math & Performance Scoring Core Implementation

```javascript
import { REFERENCE_C4_HZ, CANVAS_HEIGHT } from './constants.js';

/**
 * Transforms standard frequency values into vertical target pixel positions log-scaled to music charts.
 * @param {number} fInput - Fundamental pitch input tracking in Hz
 * @param {number} kScale - Pixels per semitone mapping scaling index
 * @param {number} yCenter - The geometric midline height coordinates of the target visual layout zone
 * @returns {number} Pixel spatial coordinate coordinates representing target note alignments
 */
export function hzToY(fInput, kScale, yCenter = CANVAS_HEIGHT / 2) {
  if (fInput <= 0) return yCenter; // Return to midline if frequency tracker registers inactive values
  return yCenter - (Math.log2(fInput / REFERENCE_C4_HZ) * kScale);
}

/**
 * Compiles structural interval distance measured strictly across uniform musical cents definitions.
 * @param {number} fInput - Real-time active tracking pitch parameter read from stream
 * @param {number} fTarget - Nominal objective fundamental target assigned within historical charts definitions
 * @returns {number} Deviation value quantified in cents
 */
export function calculateCentsDelta(fInput, fTarget) {
  if (fInput <= 0 || fTarget <= 0) return 999; // Return extreme out-of-bounds deviation index if tracking fails
  return 1200 * Math.log2(fInput / fTarget);
}

/**
 * Evaluates instantaneous incremental telemetry, returning scores earned for a specific frame step duration.
 * @param {number} fInput - Stream measurement reading pitch metrics
 * @param {number} fTarget - Active note baseline target definition requirements
 * @param {number} dt - Normalized frame execution time segment metrics derived out of the rendering ticker loops
 * @returns {number} Instantaneous scoring delta captured inside active tracking frames evaluation
 */
export function evaluateFrameScore(fInput, fTarget, dt) {
  const centsDelta = Math.abs(calculateCentsDelta(fInput, fTarget));

  if (centsDelta <= 25) {
    return 1000 * dt; // Perfect Hit: Grants 100% score potential allocation
  } else if (centsDelta <= 50) {
    return 500 * dt;  // Partial Hit: Grants 50% score potential allocation
  }
  return 0;           // Miss: Outside accurate monitoring thresholds
}

/**
 * Tracks real-time performance accuracy percentages.
 * @param {number} totalScore - Accumulated scores achieved across active gameplay frames tracking
 * @param {number} maxPossibleScore - Maximum mathematical score achievable up to the current frame
 * @returns {number} Accuracy percentage capped strictly between 0.00 and 100.00
 */
export function calculateAccuracyPercentage(totalScore, maxPossibleScore) {
  if (maxPossibleScore <= 0) return 100;
  const accuracy = (totalScore / maxPossibleScore) * 100;
  return Math.min(100, Math.max(0, accuracy));
}
Verification Criteria
[ ] Unit-testing calculateCentsDelta(440, 440) returns exactly 0 cents.

[ ] Injecting a zero frequency input 0 returns default values instead of throwing fatal console crashes (NaN).

[ ] Real-time accuracy metrics never exceed 100% or drop below 0%, even under extreme framing stutter scenarios.