# Skill: Quality Assurance & Code Cleanliness Audit — Voice Hero
# Location: .agents/skills/clean-code-audit.md
# Activate with: @clean-code-audit
# Relevant days: Active across all development checkpoints

---

## Objective
Enforce the technical quality standards of Voice Hero. Audit modules systematically to catch memory leaks, eliminate structural anti-patterns, move hardcoded variables to central files, and keep architectural layers cleanly decoupled.

---

## Core Quality Metrics Checklist (Mandatory Validation)

Every module review must pass these criteria before it can be marked complete:

### 1. Zero Magic Numbers Rule
- All numeric and string configuration values must live inside `src/utils/constants.js`.
- No hardcoded numbers or inline values are allowed in algorithms, styling hooks, or view components.

### 2. Explicit Structural Memory Cleanups
- WebGL contexts, Audio assets, and Hardware communication streams must implement explicit lifecycle teardown paths.
- Components using event listeners or loops must unregister them completely on unmount to prevent leaks.

### 3. Asynchronous Operational Fault Isolations
- Asynchronous data paths (`fetch`, `requestPort`, `decodeAudioData`) must use explicit `try/catch` safety blocks.
- Caught errors must propagate up and display helpful troubleshooting details in the UI, rather than just writing silent warnings to `console.error()`.

---

## Anti-Pattern Detection Matrix

When analyzing code patterns, verify and replace bad approaches with the approved clean implementations:

```javascript
// ❌ WRONG: Inline hardcoded magic numbers inside functional transformations
const targetY = 360 - (Math.log2(hz / 261.63) * 30);

//  CORRECT: Clean extraction utilizing named references mapped from central constants
import { REFERENCE_C4_HZ, DEFAULT_SCALING_CONSTANT } from '../utils/constants.js';
const targetY = yCenter - (Math.log2(hz / REFERENCE_C4_HZ) * DEFAULT_SCALING_CONSTANT);


// ❌ WRONG: Leaving open subscription contexts or memory references dangling on unmount
useEffect(() => {
  window.addEventListener('keydown', handlePauseToggle);
}, []);

//  CORRECT: Clean execution layer registration tracking explicit resource teardowns
useEffect(() => {
  window.addEventListener('keydown', handlePauseToggle);
  return () => {
    window.removeEventListener('keydown', handlePauseToggle);
  };
}, [handlePauseToggle]);
Required Documentation Standards
All exported methods must follow clean ES2022 JavaScript design patterns and include descriptive JSDoc block annotations:
/**
 * Evaluates performance metrics and processes state mutations for high score tracking.
 * @param {string} trackIdentifier - Unique string key of the song chart file being checked
 * @param {number} sessionFinalScore - Total cumulative score points achieved during the session
 * @param {number} sessionFinalAccuracy - Calculated precision percentage value recorded at completion
 * @throws {ReferenceError} Thrown if storage keys fail to mount cleanly across global contexts
 * @returns {boolean} Status flag indicating if the session score set a new personal record
 */

Verification Criteria
[ ] Global search over codebases finds zero occurrences of inline magic parameters or hardcoded frequency references.

[ ] Running code validation tests shows zero memory bloat or growing heap allocations when cycling screens back and forth.

[ ] Forcing an asynchronous load failure gracefully shows an error message in the UI instead of rendering a blank screen.