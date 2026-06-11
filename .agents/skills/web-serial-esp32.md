# Skill: Web Serial API + ESP32 Integration — Voice Hero
# Location: .agents/skills/web-serial-esp32.md
# Activate with: @web-serial-esp32
# Relevant days: 5, 8

---

## Objective
Implement the Web Serial API data pipeline that reads frequency data from the ESP32 microphone over USB-UART. The pipeline must be non-blocking, fault-tolerant, and provide clean teardown. It outputs a continuously updated frequency value (Hz) accessible to the PixiJS game engine on every render frame.

---

## Rules of Engagement

- **Output location:** `src/hooks/useSerialPort.js`
- **Non-blocking only.** Serial reads happen in an async loop using `ReadableStream`. Never `await reader.read()` inside the PixiJS game loop.
- **Latest value in a ref.** Store the most recent valid Hz reading in a `useRef` — not in `useState`. State updates would cause React re-renders; the game loop reads the ref directly.
- **Noise gate at software level.** If `hz < noiseGateThreshold`, emit `0` — do not pass noise to the game engine.
- **Always close.** On unmount, screen change, or error: cancel the reader, release the lock, close the port.
- **Status feedback.** Report connection state to React via `useState`: `'disconnected' | 'connecting' | 'connected' | 'error'`
- **Browser compatibility check.** Always check `'serial' in navigator` before attempting to connect.
- **Constants from file.** `SERIAL_BAUD_RATE` must come from `src/utils/constants.js`.
- **No mock data.** Never generate fake Hz values. If hardware is unavailable, report status as `'disconnected'` and let the UI inform the user.

---

## ESP32 Output Format

The ESP32 firmware sends data over USB-UART as:
- A single float string terminated by newline: `"440.23\n"`
- If below the hardware noise threshold: `"0\n"`
- The baud rate is fixed at 115200

The browser must parse this stream correctly — lines may arrive split across multiple chunks.

---

## Complete `useSerialPort` Hook

```javascript
import { useRef, useState, useCallback } from 'react';
import { SERIAL_BAUD_RATE } from '../utils/constants.js';

/**
 * Manages Web Serial API connection to the ESP32.
 * @param {number} noiseGateThreshold - Hz below which readings are treated as silence
 * @returns {{ latestHz, status, connect, disconnect }}
 */
export function useSerialPort(noiseGateThreshold = 50) {
  const latestHz = useRef(0);
  const [status, setStatus] = useState('disconnected');

  const portRef = useRef(null);
  const readerRef = useRef(null);
  const keepReadingRef = useRef(false);

  const connect = useCallback(async () => {
    if (!('serial' in navigator)) {
      setStatus('error');
      console.warn('Web Serial API not supported. Use Chrome or Edge.');
      return;
    }

    try {
      setStatus('connecting');
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: SERIAL_BAUD_RATE });
      portRef.current = port;
      setStatus('connected');
      keepReadingRef.current = true;
      readLoop(port);
    } catch (err) {
      setStatus('error');
      console.warn('Serial connection failed:', err.message);
    }
  }, [noiseGateThreshold]);

  async function readLoop(port) {
    const textDecoder = new TextDecoderStream();
    const readable = port.readable.pipeTo(textDecoder.writable);
    const reader = textDecoder.readable.getReader();
    readerRef.current = reader;

    let buffer = '';

    while (keepReadingRef.current) {
      try {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop(); // Keep last incomplete line in buffer

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          const hz = parseFloat(trimmed);
          if (isNaN(hz) || hz < 0) continue;

          // Apply software noise gate
          latestHz.current = hz < noiseGateThreshold ? 0 : hz;
        }
      } catch (err) {
        if (keepReadingRef.current) {
          console.warn('Serial read error:', err.message);
          setStatus('error');
        }
        break;
      }
    }

    // Cleanup reader
    try {
      reader.releaseLock();
    } catch (_) {}
  }

  const disconnect = useCallback(async () => {
    keepReadingRef.current = false;

    if (readerRef.current) {
      try {
        await readerRef.current.cancel();
      } catch (_) {}
      readerRef.current = null;
    }

    if (portRef.current) {
      try {
        await portRef.current.close();
      } catch (_) {}
      portRef.current = null;
    }

    latestHz.current = 0;
    setStatus('disconnected');
  }, []);

  return { latestHz, status, connect, disconnect };
}
```

---

## Integration with React Component

```javascript
import { useEffect } from 'react';
import { useSerialPort } from '../hooks/useSerialPort.js';

function GameplayScreen({ noiseGateThreshold }) {
  const { latestHz, status, connect, disconnect } = useSerialPort(noiseGateThreshold);

  // Pass latestHz ref to PixiApp — the game loop reads it directly
  useEffect(() => {
    PixiApp.init(canvasRef.current, { hzRef: latestHz });
    return () => {
      PixiApp.destroy();
      disconnect();
    };
  }, []);

  // ...
}
```

---

## Connection Status UI Reference

Map `status` values to user-facing messages:
```javascript
const STATUS_MESSAGES = {
  disconnected: 'Micrófono no conectado',
  connecting:   'Conectando...',
  connected:    'Micrófono activo',
  error:        'Error de conexión — usa Chrome/Edge y verifica el cable',
};
```

---

## Common Pitfalls — Do NOT Do These

| Anti-pattern | Problem | Correct approach |
|---|---|---|
| `await reader.read()` in game loop | Blocks rendering | Async loop in hook, ref for game loop |
| `setHz(hz)` on every reading | React re-render every serial tick | `latestHz.current = hz` (useRef) |
| Not releasing reader lock | Port stays locked | `reader.releaseLock()` in cleanup |
| Not checking `'serial' in navigator` | Chrome-only API — crashes in Firefox | Guard check on connect |
| Parsing without `trim()` | Newline/whitespace in float string | Always `line.trim()` before `parseFloat` |
| Not handling split chunks | Lines can arrive split | Accumulate buffer, split on `\n` |
| Multiple `requestPort()` calls | Browser shows picker each time | Store port in ref, only request once |

---

## Verification Criteria

After implementing the serial hook, verify:
- [ ] Connecting in Chrome shows the browser's port selector dialog
- [ ] Connection status updates correctly: `disconnected → connecting → connected`
- [ ] `latestHz.current` updates continuously while singing (visible in React DevTools or console.log)
- [ ] Silent input (not singing) results in `latestHz.current === 0` when above noise gate
- [ ] Disconnecting calls `port.close()` — no "port in use" errors on reconnect
- [ ] Attempting to use in Firefox shows status `'error'` with a warning, not a crash
- [ ] Multiple connect/disconnect cycles work without errors
