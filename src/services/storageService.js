/**
 * Service to manage local storage access for Voice Hero.
 * Centralizes all persistence logic to avoid direct localStorage calls.
 */

const STORAGE_KEYS = {
  NOISE_GATE: 'VH_NOISE_GATE_THRESHOLD',
  SMOOTHING: 'VH_SMOOTHING',
  VOLUME: 'VH_VOLUME',
  AUDIO_OFFSET: 'VH_AUDIO_OFFSET',
  SCORES: 'VH_HIGH_SCORES'
};

/**
 * Gets an item from localStorage with a fallback value.
 * @param {string} key - The storage key (from STORAGE_KEYS)
 * @param {any} fallback - The fallback value if key does not exist
 * @returns {any} The parsed value or fallback
 */
export function getStorageItem(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    if (value === null) {
      return fallback;
    }
    
    // Attempt parsing as JSON in case of objects/arrays/booleans/numbers
    try {
      return JSON.parse(value);
    } catch (_) {
      return value; // Return raw string if JSON parsing fails
    }
  } catch (err) {
    console.error(`Error reading key "${key}" from localStorage:`, err);
    return fallback;
  }
}

/**
 * Sets an item in localStorage.
 * @param {string} key - The storage key (from STORAGE_KEYS)
 * @param {any} value - The value to store
 */
export function setStorageItem(key, value) {
  try {
    const stringValue = typeof value === 'string' ? value : JSON.stringify(value);
    localStorage.setItem(key, stringValue);
  } catch (err) {
    console.error(`Error writing key "${key}" to localStorage:`, err);
  }
}

/**
 * Removes an item from localStorage.
 * @param {string} key - The storage key (from STORAGE_KEYS)
 */
export function removeStorageItem(key) {
  try {
    localStorage.removeItem(key);
  } catch (err) {
    console.error(`Error removing key "${key}" from localStorage:`, err);
  }
}

export { STORAGE_KEYS };
