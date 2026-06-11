# Skill: Web Audio API Engine — Voice Hero
# Location: .agents/skills/web-audio-api.md
# Activate with: @web-audio-api
# Relevant days: 10, 11

---

## Objective
Manage the unified audio graph, audio file decoding, real-time frequency analysis via `AnalyserNode`, and master volume settings. Ensure full audio resource garbage collection on screen changes to avoid hardware execution drift.

---

## Rules of Engagement

- **Output location:** Centralized audio controller in `src/hooks/useAudioEngine.js`.
- **Singleton Constraint:** Only one instance of `AudioContext` must exist across the application runtime.
- **User Gesture Rule:** `AudioContext` initialization or resumption must occur strictly inside a callback triggered by a user click (e.g., "Start Game", "Play Song"). Never auto-play on mount.
- **Explicit Node Teardown:** When stopping a track or exiting to the menu, disconnect every node in the graph (`source.disconnect()`) and stop the source to release memory.
- **FFT Configuration:** Enforce `fftSize = 256` on the `AnalyserNode`. This yields a 128-bin array, from which the game uses the lowest 64 bins for rendering to ensure real-time rendering synchronization.

---

## Audio Graph Architecture (Mandatory)

```javascript
/*
  Graph layout:
  [Audio Element Source] -> [AnalyserNode (FFT 256)] -> [GainNode (Volume)] -> [audioCtx.destination]
*/

let audioCtx = null;
let audioSource = null;
let analyserNode = null;
let gainNode = null;

export function getAudioEngine() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return { audioCtx };
}

export function setupAudioGraph(audioElement) {
  const { audioCtx } = getAudioEngine();
  
  // Disconnect existing graph if active
  if (audioSource) {
    try { audioSource.disconnect(); } catch(e) {}
  }

  audioSource = audioCtx.createMediaElementSource(audioElement);
  analyserNode = audioCtx.createAnalyser();
  analyserNode.fftSize = 256;
  analyserNode.smoothingTimeConstant = 0.4;

  gainNode = audioCtx.createGain();

  // Connect graph
  audioSource.connect(analyserNode);
  analyserNode.connect(gainNode);
  gainNode.connect(audioCtx.destination);

  return { analyserNode, gainNode };
}
 Audio Analytical Data Extraction

/**
 * Retrieves raw structural data arrays from the active analyzer node.
 * @returns {{ frequencyData: Uint8Array, waveformData: Uint8Array }|null}
 */
export function getAnalyzerData() {
  if (!analyserNode) return null;

  const frequencyData = new Uint8Array(analyserNode.frequencyBinCount); // 128 bins
  const waveformData = new Uint8Array(analyserNode.fftSize);            // 256 samples

  analyserNode.getByteFrequencyData(frequencyData);
  analyserNode.getByteTimeDomainData(waveformData);

  return { frequencyData, waveformData };
}

/**
 * Updates global master gain dynamically without breaking audio graphing structures.
 * @param {number} volumeValue - Floating point number between 0.0 and 1.0
 */
export function setMasterVolume(volumeValue) {
  if (!gainNode) return;
  gainNode.gain.setValueAtTime(Math.max(0, Math.min(1, volumeValue)), audioCtx.currentTime);
}

Common Pitfalls — Do NOT Do TheseAnti-patternProblemCorrect approachnew AudioContext() inline in ReactAudio execution exhaustion, crashesEnforce a Singleton retrieval functionLeaving MediaElement open on exitBuffer overlap, background track ghostingCall .pause(), clear .src and disconnect graph nodesHigh FFT size (fftSize = 2048)High frequency processing overheadStick to fftSize = 256 for 64-bar mapping

Verification Criteria
[ ] Chrome DevTools Console shows no "AudioContext was not allowed to start" warnings.

[ ] Changing songs or entering pause menu disconnects nodes without generating audio popping artifacts.

[ ] Adjusting Master Volume slider mutes audio output perfectly at 0% without breaking spectrum analysis feed.