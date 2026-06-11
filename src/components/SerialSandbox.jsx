import React, { useState, useEffect, useRef } from 'react';
import { useSerialPort } from '../hooks/useSerialPort.js';
import {
  hzToMidi,
  midiToNoteName,
  midiToHz,
  calculateCentsDelta,
} from '../utils/audioMath.js';
import {
  getStorageItem,
  setStorageItem,
  STORAGE_KEYS,
} from '../services/storageService.js';
import {
  SANDBOX_MIN_MIDI,
  SANDBOX_MAX_MIDI,
  SANDBOX_CHART_POINTS,
  DEFAULT_NOISE_GATE_THRESHOLD,
  CENTS_PERFECT_THRESHOLD,
  CENTS_PARTIAL_THRESHOLD,
} from '../utils/constants.js';
import {
  Play,
  Square,
  Activity,
  AlertCircle,
  Sliders,
  Settings,
  HelpCircle,
  Gamepad2,
} from 'lucide-react';
import * as SandboxEngine from '../game/SandboxEngine.js';



const MOCK_NOTES = [
  { time: 2.0, duration: 1.0, midi: 60 },  // C4
  { time: 4.0, duration: 0.8, midi: 62 },  // D4
  { time: 5.5, duration: 1.5, midi: 64 },  // E4
  { time: 7.5, duration: 1.0, midi: 67 },  // G4
  { time: 9.0, duration: 0.8, midi: 69 },  // A4
  { time: 10.5, duration: 1.2, midi: 72 }, // C5
  { time: 12.0, duration: 1.5, midi: 71 }, // B4
  { time: 14.0, duration: 1.0, midi: 67 }, // G4
  { time: 15.5, duration: 2.0, midi: 60 }, // C4
];

/**
 * SerialSandbox Component
 * Provides a highly-interactive, low-latency, and beautiful interface
 * to test Web Serial communication with the ESP32 microcontroller.
 * 
 * @returns {React.ReactElement}
 */
export default function SerialSandbox({ onNavigate }) {
  // Load persisted noise gate or fallback to default
  const [noiseGateThreshold, setNoiseGateThreshold] = useState(() => 
    getStorageItem(STORAGE_KEYS.NOISE_GATE, DEFAULT_NOISE_GATE_THRESHOLD)
  );

  // View state: 'diagnostics' | 'gameplay'
  const [view, setView] = useState('diagnostics');

  // Initialize the Web Serial Hook
  const { latestHz, status, connect, disconnect } = useSerialPort(noiseGateThreshold);

  // Component local refs for high-frequency direct DOM manipulation (avoids React re-renders)
  const canvasRef = useRef(null);
  const gameCanvasRef = useRef(null);
  const hzTextRef = useRef(null);
  const gameplayHzTextRef = useRef(null);

  const noteTextRef = useRef(null);
  const centsTextRef = useRef(null);
  const centsGaugeRef = useRef(null);
  const centsContainerRef = useRef(null);

  // Save noise gate threshold when modified
  const handleThresholdChange = (e) => {
    const value = parseInt(e.target.value, 10);
    setNoiseGateThreshold(value);
    setStorageItem(STORAGE_KEYS.NOISE_GATE, value);
  };

  // High-performance animation loop for real-time visualization
  useEffect(() => {
    let animationFrameId;
    const history = new Array(SANDBOX_CHART_POINTS).fill(0);
    
    const updateVisuals = () => {
      const currentHz = latestHz.current;
      
      // Update scrolling history
      history.shift();
      history.push(currentHz);

      // Perform note detection calculations
      let currentMidi = 0;
      let currentNoteName = '---';
      let centsDelta = 0;

      if (currentHz > 0) {
        currentMidi = hzToMidi(currentHz);
        const roundedMidi = Math.round(currentMidi);
        currentNoteName = midiToNoteName(currentMidi);
        const refHz = midiToHz(roundedMidi);
        centsDelta = calculateCentsDelta(currentHz, refHz);
      }

      // 1. Direct DOM Updates for Numerical & Text values (for 60 FPS update performance)
      if (hzTextRef.current) {
        if (currentHz > 0) {
          hzTextRef.current.textContent = `${currentHz.toFixed(1)} Hz`;
          hzTextRef.current.className = 'text-5xl font-extrabold tracking-tight text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.3)] font-mono';
        } else {
          hzTextRef.current.textContent = 'Silence';
          hzTextRef.current.className = 'text-5xl font-extrabold tracking-tight text-slate-500 font-mono';
        }
      }

      if (noteTextRef.current) {
        noteTextRef.current.textContent = currentNoteName;
      }

      if (centsTextRef.current) {
        if (currentHz > 0) {
          const centsSign = centsDelta >= 0 ? '+' : '';
          centsTextRef.current.textContent = `${centsSign}${centsDelta.toFixed(0)} cents`;
          
          const absCents = Math.abs(centsDelta);
          if (absCents <= CENTS_PERFECT_THRESHOLD) {
            centsTextRef.current.className = 'text-sm font-semibold text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.3)]';
          } else if (absCents <= CENTS_PARTIAL_THRESHOLD) {
            centsTextRef.current.className = 'text-sm font-semibold text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.3)]';
          } else {
            centsTextRef.current.className = 'text-sm font-semibold text-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.3)]';
          }
        } else {
          centsTextRef.current.textContent = 'No signal';
          centsTextRef.current.className = 'text-sm font-medium text-slate-500';
        }
      }

      // 2. Visual Tuner Cents Gauge updates
      if (centsGaugeRef.current && centsContainerRef.current) {
        if (currentHz > 0) {
          // Clamp cents between -50 and 50
          const clampedCents = Math.max(-50, Math.min(50, centsDelta));
          // Map -50 to 50 cents range -> 0% to 100% of container width
          const percent = ((clampedCents + 50) / 100) * 100;
          centsGaugeRef.current.style.left = `${percent}%`;

          // Adjust visual indicator color dynamically based on frequency accuracy
          const absCents = Math.abs(centsDelta);
          if (absCents <= CENTS_PERFECT_THRESHOLD) {
            centsGaugeRef.current.className = 'absolute top-0 bottom-0 w-1.5 bg-emerald-400 shadow-[0_0_10px_#34d399] transition-all duration-75';
            centsContainerRef.current.className = 'relative h-4 bg-slate-950 border border-slate-800 rounded-full overflow-hidden shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)] ring-1 ring-emerald-500/30';
          } else if (absCents <= CENTS_PARTIAL_THRESHOLD) {
            centsGaugeRef.current.className = 'absolute top-0 bottom-0 w-1.5 bg-amber-400 shadow-[0_0_10px_#fbbf24] transition-all duration-75';
            centsContainerRef.current.className = 'relative h-4 bg-slate-950 border border-slate-800 rounded-full overflow-hidden shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)] ring-1 ring-amber-500/20';
          } else {
            centsGaugeRef.current.className = 'absolute top-0 bottom-0 w-1.5 bg-rose-450 shadow-[0_0_10px_#f43f5e] transition-all duration-75';
            centsContainerRef.current.className = 'relative h-4 bg-slate-950 border border-slate-800 rounded-full overflow-hidden shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)]';
          }
        } else {
          centsGaugeRef.current.style.left = '50%';
          centsGaugeRef.current.className = 'absolute top-0 bottom-0 w-1 bg-slate-650 transition-all duration-75';
          centsContainerRef.current.className = 'relative h-4 bg-slate-950 border border-slate-800 rounded-full overflow-hidden shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)]';
        }
      }

      // 3. Draw Scrolling Frequency History on Canvas
      const canvas = canvasRef.current;
      const ctx = canvas ? canvas.getContext('2d') : null;
      if (canvas && ctx) {
        const width = canvas.width;
        const height = canvas.height;
        ctx.clearRect(0, 0, width, height);

        // Draw horizontal grid lines (octave guides)
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.2)';
        ctx.lineWidth = 1;
        const divisions = 4;
        for (let i = 1; i < divisions; i++) {
          const y = (height / divisions) * i;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        // Draw scale reference text
        ctx.fillStyle = 'rgba(148, 163, 184, 0.3)';
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
        ctx.fillText('C5 (~523 Hz)', 10, 30);
        ctx.fillText('C4 (~262 Hz)', 10, height / 2 + 4);
        ctx.fillText('C3 (~131 Hz)', 10, height - 20);

        // Map and plot points
        ctx.beginPath();
        let isDrawing = false;

        for (let i = 0; i < history.length; i++) {
          const hzVal = history[i];
          const x = (i / (history.length - 1)) * width;

          if (hzVal > 0) {
            const midiVal = hzToMidi(hzVal);
            const range = SANDBOX_MAX_MIDI - SANDBOX_MIN_MIDI;
            const pct = (midiVal - SANDBOX_MIN_MIDI) / range;
            // Clamp value percentage for screen bounds
            const clampedPct = Math.max(0, Math.min(1, pct));
            const y = height - (clampedPct * height);

            if (!isDrawing) {
              ctx.moveTo(x, y);
              isDrawing = true;
            } else {
              ctx.lineTo(x, y);
            }
          } else {
            // Cut path on silence to avoid joining disconnected notes
            if (isDrawing) {
              ctx.strokeStyle = 'rgba(6, 182, 212, 0.8)';
              ctx.lineWidth = 2.5;
              ctx.shadowBlur = 8;
              ctx.shadowColor = 'rgba(6, 182, 212, 0.4)';
              ctx.stroke();
              ctx.beginPath();
              isDrawing = false;
            }
          }
        }

        if (isDrawing) {
          ctx.strokeStyle = 'rgba(6, 182, 212, 0.8)';
          ctx.lineWidth = 2.5;
          ctx.shadowBlur = 8;
          ctx.shadowColor = 'rgba(6, 182, 212, 0.4)';
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Draw current pitch pointer node
        const latestVal = history[history.length - 1];
        if (latestVal > 0) {
          const midiVal = hzToMidi(latestVal);
          const range = SANDBOX_MAX_MIDI - SANDBOX_MIN_MIDI;
          const pct = (midiVal - SANDBOX_MIN_MIDI) / range;
          const clampedPct = Math.max(0, Math.min(1, pct));
          const y = height - (clampedPct * height);

          // Outer pulsing halo
          ctx.beginPath();
          ctx.arc(width - 5, y, 9, 0, 2 * Math.PI);
          ctx.fillStyle = 'rgba(34, 211, 238, 0.2)';
          ctx.fill();

          // Inner solid dot
          ctx.beginPath();
          ctx.arc(width - 5, y, 4, 0, 2 * Math.PI);
          ctx.fillStyle = '#22d3ee';
          ctx.fill();
        }
      }

      animationFrameId = requestAnimationFrame(updateVisuals);
    };

    animationFrameId = requestAnimationFrame(updateVisuals);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [latestHz]);

  // Dedicated game lifecycle connection block running the isolated SandboxEngine
  useEffect(() => {
    if (view !== 'gameplay') return;

    let active = true;

    const startEngine = async () => {
      if (!gameCanvasRef.current) return;
      try {
        await SandboxEngine.init(gameCanvasRef.current, latestHz, gameplayHzTextRef);
        if (active) {
          SandboxEngine.updateChart(MOCK_NOTES);
        }
      } catch (err) {
        console.error('Failed to initialize the Sandbox engine:', err);
      }
    };

    startEngine();

    return () => {
      active = false;
      SandboxEngine.destroy();
    };
  }, [view, latestHz]);

  // Map status labels to styling attributes & messages
  const getStatusConfig = () => {
    switch (status) {
      case 'connected':
        return {
          bg: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
          dot: 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]',
          label: 'Active Connection',
          desc: 'Reading ESP32 frequency stream in real-time.',
        };
      case 'connecting':
        return {
          bg: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
          dot: 'bg-amber-400 animate-ping',
          label: 'Connecting...',
          desc: 'Please select your microcontroller device.',
        };
      case 'error':
        return {
          bg: 'bg-rose-500/10 border-rose-500/30 text-rose-400',
          dot: 'bg-rose-500 shadow-[0_0_8px_#f43f5e]',
          label: 'Connection Error',
          desc: 'Failed to access COM port. Ensure browser matches permissions and COM is free.',
        };
      case 'disconnected':
      default:
        return {
          bg: 'bg-slate-800/40 border-slate-700 text-slate-400',
          dot: 'bg-slate-500',
          label: 'Microphone Disconnected',
          desc: 'Microphone is offline. Connect via Web Serial.',
        };
    }
  };

  const statusConfig = getStatusConfig();

  return (
    <div className="w-full max-w-5xl mx-auto p-4 md:p-8 text-slate-100 flex flex-col gap-6 select-none bg-slate-950/20 rounded-3xl border border-slate-900 shadow-3xl">
      {/* Dashboard Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-900 pb-6 text-left">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 border border-violet-500/30 rounded-xl">
              <Activity className="w-6 h-6 text-fuchsia-400 animate-pulse" />
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-400 m-0">
              Voice Hero Serial Sandbox
            </h1>
          </div>
          <p className="text-slate-400 text-sm max-w-2xl">
            Day 5 Sandbox: Calibrate, debug, and visualize pitch-frequency streams in real-time from the ESP32 hardware using native high-performance Web Serial interfaces.
          </p>
        </div>

        {/* Navigation + View Switcher */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Full-Game Arcade Navigation */}
          <button
            type="button"
            onClick={onNavigate}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl transition-all shadow-[0_0_15px_rgba(16,185,129,0.4)] flex items-center gap-2"
          >
            Ir a juego
          </button>

          {/* View Switcher Toggle Button */}
          <div className="flex items-center bg-slate-900/60 border border-slate-800/80 rounded-xl p-1 shadow-lg">
          <button
            type="button"
            onClick={() => setView('diagnostics')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
              view === 'diagnostics'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-4 h-4" />
            Diagnostics
          </button>
          <button
            type="button"
            onClick={() => setView('gameplay')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
              view === 'gameplay'
                ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
            3D Note Arena
          </button>
        </div>
      </div>
      </div>

      {/* Diagnostics Dashboard UI */}
      {view === 'diagnostics' ? (
        <>
          {/* Grid Panels */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Left Side: Controller & Status Panel */}
        <div className="md:col-span-5 flex flex-col gap-6">
          {/* Connection Status Card */}
          <div className="bg-slate-900/60 backdrop-blur-md border border-slate-900 rounded-2xl p-6 flex flex-col gap-5 shadow-xl hover:border-slate-800 transition-all duration-300">
            <h2 className="text-lg font-semibold text-slate-200 text-left flex items-center gap-2 m-0">
              Connection Control
            </h2>
            
            {/* Status Feedback Badge */}
            <div className={`flex items-start gap-4 p-4 rounded-xl border ${statusConfig.bg} transition-colors duration-300 text-left`}>
              <div className="mt-1.5 flex-shrink-0">
                <span className={`inline-block w-3 h-3 rounded-full ${statusConfig.dot}`} />
              </div>
              <div className="flex flex-col gap-0.5">
                <div className="font-bold text-sm leading-none">{statusConfig.label}</div>
                <div className="text-xs text-slate-400 leading-relaxed mt-1">{statusConfig.desc}</div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={connect}
                disabled={status === 'connected' || status === 'connecting'}
                className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold text-sm transition-all duration-200 shadow-md bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-white disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-600 disabled:shadow-none hover:scale-[1.02] active:scale-[0.98]"
              >
                <Play className="w-4 h-4 fill-current" />
                Connect
              </button>
              <button
                type="button"
                onClick={disconnect}
                disabled={status !== 'connected' && status !== 'connecting'}
                className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold text-sm transition-all duration-200 shadow-md bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-slate-600 text-slate-200 disabled:bg-slate-900 disabled:text-slate-700 disabled:border-slate-850 disabled:shadow-none hover:scale-[1.02] active:scale-[0.98]"
              >
                <Square className="w-4 h-4 fill-current" />
                Disconnect
              </button>
            </div>
          </div>

          {/* Software Calibration Rules */}
          <div className="bg-slate-900/60 backdrop-blur-md border border-slate-900 rounded-2xl p-6 flex flex-col gap-4 shadow-xl hover:border-slate-800 transition-all duration-300">
            <h2 className="text-lg font-semibold text-slate-200 text-left flex items-center gap-2 m-0">
              <Sliders className="w-4 h-4 text-violet-400" />
              Software Parameters
            </h2>
            
            <div className="flex flex-col gap-2">
              <div className="flex justify-between items-center text-sm">
                <span className="text-slate-400 font-medium">Noise Gate Threshold</span>
                <span className="text-cyan-400 font-bold font-mono">{noiseGateThreshold} Hz</span>
              </div>
              <input
                type="range"
                min="20"
                max="250"
                step="5"
                value={noiseGateThreshold}
                onChange={handleThresholdChange}
                className="w-full h-2 bg-slate-950 rounded-lg appearance-none cursor-pointer accent-cyan-400 border border-slate-800 focus:outline-none"
              />
              <div className="text-xs text-slate-500 leading-relaxed text-left mt-1">
                Ignores low-frequency background hum and fan noise. Frequency readings below this threshold are immediately flattened to 0 Hz (silence).
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Real-Time Tuning & Pitch Panel */}
        <div className="md:col-span-7 flex flex-col gap-6">
          {/* Tuning Feedback Box */}
          <div className="bg-slate-900/60 backdrop-blur-md border border-slate-900 rounded-2xl p-6 flex flex-col justify-between shadow-xl min-h-[300px] hover:border-slate-800 transition-all duration-300">
            <h2 className="text-lg font-semibold text-slate-200 text-left flex items-center gap-2 m-0 border-b border-slate-950 pb-3">
              Real-time Tuner
            </h2>

            {/* Numerical Displays */}
            <div className="flex flex-col md:flex-row items-center justify-around gap-6 my-4">
              {/* Frequency */}
              <div className="flex flex-col items-center md:items-start">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">FREQUENCY</span>
                <div ref={hzTextRef} className="text-5xl font-extrabold tracking-tight text-slate-500 font-mono mt-1">
                  Silence
                </div>
              </div>

              {/* Nearest Note */}
              <div className="flex flex-col items-center md:items-start border-t md:border-t-0 md:border-l border-slate-950 pt-4 md:pt-0 md:pl-8">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">DETECTED NOTE</span>
                <div ref={noteTextRef} className="text-5xl font-black text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.3)] tracking-tight font-mono mt-1">
                  ---
                </div>
              </div>
            </div>

            {/* Visual Tuning Gauge */}
            <div className="flex flex-col gap-2 mt-2">
              <div className="flex justify-between items-center text-xs font-semibold text-slate-500 px-1">
                <span>FLAT (-50c)</span>
                <span ref={centsTextRef} className="text-slate-500 font-medium">No signal</span>
                <span>SHARP (+50c)</span>
              </div>

              {/* Tuning Slide Container */}
              <div ref={centsContainerRef} className="relative h-4 bg-slate-950 border border-slate-800 rounded-full overflow-hidden shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)]">
                {/* Center Perfect Alignment Marker */}
                <div className="absolute top-0 bottom-0 left-1/2 w-0.5 bg-slate-800/80 -translate-x-1/2" />
                
                {/* Cents Perfect Range Highlight Overlay */}
                <div className="absolute top-0 bottom-0 left-[25%] right-[25%] bg-emerald-500/5 border-x border-slate-900" />
                
                {/* Real-time slider needle pointer */}
                <div ref={centsGaugeRef} className="absolute top-0 bottom-0 w-1 bg-slate-600 transition-all duration-75" style={{ left: '50%' }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scrolling Pitch Graph */}
      <div className="bg-slate-900/60 backdrop-blur-md border border-slate-900 rounded-2xl p-6 flex flex-col gap-4 shadow-xl hover:border-slate-800 transition-all duration-300">
        <h2 className="text-lg font-semibold text-slate-200 text-left flex items-center gap-2 m-0">
          <Activity className="w-4 h-4 text-cyan-400" />
          Real-time Pitch Track
        </h2>
        
        <div className="relative">
          <canvas
            ref={canvasRef}
            width={800}
            height={220}
            className="w-full h-44 bg-slate-950 border border-slate-850 rounded-xl shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)]"
          />
        </div>
        
        <div className="flex justify-between items-center text-xs text-slate-500 font-mono px-1">
          <span>Older Samples</span>
          <span>Pitch Detection History (MIDI scale)</span>
          <span>Live Reading</span>
        </div>
      </div>

      {/* Hardware Troubleshooting and Documentation Guide */}
      <div className="bg-slate-900/40 border border-slate-900 rounded-2xl p-6 text-left flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-slate-200 flex items-center gap-2 m-0">
          <HelpCircle className="w-5 h-5 text-violet-400" />
          Hardware & Setup Diagnostics
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-slate-400">
          <div className="flex flex-col gap-3">
            <h3 className="text-slate-300 font-semibold m-0 text-sm">Serial Stream Protocol</h3>
            <ul className="list-disc pl-4 space-y-1.5 leading-relaxed">
              <li>The ESP32 microcontroller must stream data over USB-UART as plain-text float numbers.</li>
              <li>Each message represents pitch in Hz and must end with a newline character (<code className="text-xs bg-slate-950 px-1 border border-slate-900 rounded">\n</code>).</li>
              <li>The pipeline processes partial stream chunks automatically to prevent reading breaks.</li>
              <li>Default baud rate is locked to <span className="font-semibold text-cyan-400 font-mono">115,200</span>.</li>
            </ul>
          </div>
          
          <div className="flex flex-col gap-3">
            <h3 className="text-slate-300 font-semibold m-0 text-sm">Common Troubleshooting Checklist</h3>
            <ul className="list-decimal pl-4 space-y-1.5 leading-relaxed">
              <li>Verify that you are using a Chromium browser (Chrome, Edge, Opera) as other browsers lack Web Serial.</li>
              <li>Ensure the ESP32 is not currently connected to the Arduino Serial Monitor or another software, as serial ports only accept one client at a time.</li>
              <li>If the connection fails or closes unexpectedly, unplug the microcontroller and plug it back in to reset the hardware UART controller.</li>
            </ul>
          </div>
        </div>
      </div>
      </>
      ) : (
        /* 3D Note Arena Gameplay View */
        <div className="relative w-full aspect-video border-2 border-slate-900 rounded-2xl bg-black shadow-[0_0_30px_rgba(0,0,0,0.8)] overflow-hidden flex items-center justify-center">
          <canvas
            ref={gameCanvasRef}
            className="w-full aspect-video border-2 border-slate-900 rounded-2xl bg-black shadow-[0_0_30px_rgba(0,0,0,0.8)]"
          />
          
          {/* Overlay HUD / Instructions */}
          <div className="absolute top-4 left-4 right-4 flex justify-between items-center pointer-events-none">
            <div className="bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-xl border border-slate-800 flex items-center gap-3">
              <span className={`inline-block w-2.5 h-2.5 rounded-full ${status === 'connected' ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]' : 'bg-slate-500'}`} />
              <span className="text-xs font-bold font-mono tracking-wide text-slate-300">
                {status === 'connected' ? 'ESP32 HARDWARE ACTIVE' : 'ESP32 DISCONNECTED'}
              </span>
            </div>
            
            <div className="bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-xl border border-slate-800 text-xs font-bold font-mono tracking-wide text-slate-300">
              PITCH: <span ref={gameplayHzTextRef} className="text-slate-500 font-mono">Silence</span>
            </div>
          </div>

          {/* Simple controls help */}
          <div className="absolute bottom-4 left-4 right-4 flex justify-between items-center pointer-events-none text-[10px] text-slate-500 font-mono">
            <span>Scroll Speed: 400 px/s</span>
            <span>Target Line X: 150</span>
            <span>Scale: 30 px/semitone</span>
          </div>
        </div>
      )}
    </div>
  );
}
