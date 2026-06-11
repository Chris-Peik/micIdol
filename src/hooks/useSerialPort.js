import { useRef, useState, useCallback, useEffect } from 'react';
import { SERIAL_BAUD_RATE } from '../utils/constants.js';

/**
 * Manages Web Serial API connection to the ESP32 for the rhythm game.
 * Parses incoming byte streams into float Hz values and applies a software noise gate.
 * 
 * Strict sequential teardown:
 *   1. Set keepReading flag to false
 *   2. Cancel the text-decoder reader (aborts downstream consumers)
 *   3. Await the pipeTo promise (drains the port.readable → TextDecoder pipeline)
 *   4. Close the serial port (only after the stream lock is fully released)
 *   5. Null all refs
 * 
 * @param {number} noiseGateThreshold - Hz below which readings are treated as silence (0)
 * @returns {{
 *   latestHz: React.MutableRefObject<number>,
 *   status: string,
 *   connect: () => Promise<void>,
 *   disconnect: () => Promise<void>
 * }}
 */
export function useSerialPort(noiseGateThreshold = 50) {
  const latestHz = useRef(0);
  const [status, setStatus] = useState('disconnected');

  const portRef = useRef(null);
  const readerRef = useRef(null);
  const pipePromiseRef = useRef(null);
  const keepReadingRef = useRef(false);

  // Use a ref for the threshold so the read loop always uses the latest value
  // without needing to recreate the loop or update callbacks.
  const thresholdRef = useRef(noiseGateThreshold);
  useEffect(() => {
    thresholdRef.current = noiseGateThreshold;
  }, [noiseGateThreshold]);

  /**
   * The reading loop that consumes the stream from the serial port.
   * Runs asynchronously in the background.
   * 
   * @param {SerialPort} port - The opened serial port instance
   * @returns {Promise<void>}
   */
  const readLoop = useCallback(async (port) => {
    let textDecoderStream;
    let reader;

    try {
      textDecoderStream = new TextDecoderStream();

      // Capture the pipe promise so disconnect can await it
      pipePromiseRef.current = port.readable.pipeTo(textDecoderStream.writable);
      pipePromiseRef.current.catch((err) => {
        if (keepReadingRef.current) {
          console.error('Serial stream pipe failed:', err || 'Aborted pipeline');
        }
      });

      reader = textDecoderStream.readable.getReader();
      readerRef.current = reader;
    } catch (err) {
      console.error('Failed to initialize stream reader:', err || 'Init threw undefined');
      setStatus('error');
      return;
    }

    let buffer = '';

    while (keepReadingRef.current) {
      try {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        if (value) {
          buffer += value;
          const lines = buffer.split('\n');
          // Keep the last incomplete line in the buffer
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            const hz = parseFloat(trimmed);
            if (isNaN(hz) || hz < 0) continue;

            // Apply software noise gate using the latest threshold ref
            latestHz.current = hz < thresholdRef.current ? 0 : hz;
          }
        }
      } catch (err) {
        // Only report error if we didn't intentionally stop reading
        if (keepReadingRef.current) {
          console.error('Serial read loop error:', err || 'Read threw undefined');
          setStatus('error');
        }
        break;
      }
    }

    // Release the reader lock so the pipe can settle
    try {
      reader.releaseLock();
    } catch (err) {
      // Ignore if already released or closed
    }
  }, []);

  /**
   * Requests connection to the Web Serial port and begins reading stream.
   * @returns {Promise<void>}
   */
  const connect = useCallback(async () => {
    if (!('serial' in navigator)) {
      setStatus('error');
      console.warn('Web Serial API not supported in this browser. Use a Chromium-based browser like Chrome or Edge.');
      return;
    }

    try {
      setStatus('connecting');
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: SERIAL_BAUD_RATE });
      
      portRef.current = port;
      keepReadingRef.current = true;
      setStatus('connected');
      
      // Start background read loop without blocking
      readLoop(port);
    } catch (err) {
      setStatus('error');
      console.error('Serial connection failed:', err || 'Connect threw undefined');
    }
  }, [readLoop]);

  /**
   * Stops reading, cancels the stream, and closes the serial port.
   * Strict sequential teardown to prevent "Serial stream pipe failed" errors
   * and corrupt port state.
   * 
   * Order: cancel reader → await pipe → close port → null refs
   * 
   * @returns {Promise<void>}
   */
  const disconnect = useCallback(async () => {
    keepReadingRef.current = false;

    // Step 1: Cancel the text-decoder reader (aborts downstream consumers)
    if (readerRef.current) {
      try {
        await readerRef.current.cancel();
      } catch (err) {
        console.error('Failed to cancel stream reader:', err || 'Cancel reader threw undefined');
      }
      readerRef.current = null;
    }

    // Step 2: Await the pipeTo promise so the browser completely unwinds
    // the stream and releases the lock on port.readable
    if (pipePromiseRef.current) {
      try {
        await pipePromiseRef.current;
      } catch (_) {
        // The pipe always rejects after cancellation — this is expected
      }
      pipePromiseRef.current = null;
    }

    // Step 3: Close the serial port (only after the stream lock is released)
    if (portRef.current) {
      try {
        await portRef.current.close();
      } catch (err) {
        console.error('Failed to close serial port:', err || 'Close threw undefined');
      }
      portRef.current = null;
    }

    latestHz.current = 0;
    setStatus('disconnected');
  }, []);

  // Ensure systematic resource cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return { latestHz, status, connect, disconnect };
}
