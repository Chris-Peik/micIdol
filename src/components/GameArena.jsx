import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, MousePointer, Play, Radio } from 'lucide-react';
import { useSerialPort } from '../hooks/useSerialPort.js';
import * as GameEngine from '../game/GameEngine.js';

/**
 * GameArena Component
 * Full-screen arcade gameplay view. Manages the lifecycle of the PixiJS
 * GameEngine, reads the real chart JSON, and renders a DOM-based HUD overlay.
 *
 * @param {{ onBack: () => void }} props
 * @returns {React.ReactElement}
 */
export default function GameArena({ onBack }) {
  const [stage, setStage] = useState('loading');
  const [error, setError] = useState(null);
  const [inputMode, setInputMode] = useState('serial');

  const canvasRef = useRef(null);
  const scoreRef = useRef(null);
  const timeRef = useRef(null);
  const hzRef = useRef(null);

  const { latestHz, status, connect } = useSerialPort(50);

  const toggleMode = useCallback(() => {
    setInputMode((prev) => {
      const next = prev === 'serial' ? 'mouse' : 'serial';
      GameEngine.setInputMode(next);
      return next;
    });
  }, []);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      let notesArray = null;

      try {
        const res = await fetch('/songs/halo/chart.json');
        if (res.ok) {
          const json = await res.json();
          notesArray = json.notes || json.chart;
        }
      } catch (_) {
        // Fetch failed — will use mock data below
      }

      // Fallback to mock data if chart fetch failed or returned empty
      if (!Array.isArray(notesArray) || notesArray.length === 0) {
        notesArray = [
          { time: 1.0, duration: 1.0, midi: 60, frequency: 261.63 },
          { time: 2.5, duration: 0.8, midi: 64, frequency: 329.63 },
          { time: 3.8, duration: 1.2, midi: 67, frequency: 391.99 },
          { time: 5.5, duration: 0.6, midi: 72, frequency: 523.25 },
          { time: 6.5, duration: 1.0, midi: 71, frequency: 493.88 },
          { time: 8.0, duration: 0.8, midi: 69, frequency: 440.00 },
          { time: 9.2, duration: 1.5, midi: 67, frequency: 391.99 },
          { time: 11.0, duration: 0.5, midi: 65, frequency: 349.23 },
          { time: 12.0, duration: 0.7, midi: 64, frequency: 329.63 },
          { time: 13.5, duration: 2.0, midi: 60, frequency: 261.63 },
        ];
      }

      if (!mounted) return;

      try {
        await GameEngine.init(canvasRef.current, latestHz, {
          scoreRef,
          timeRef,
          hzRef,
        }, inputMode);
        GameEngine.loadChart(notesArray);
        if (mounted) setStage('playing');
      } catch (err) {
        if (mounted) setError(err.message);
      }
    }

    bootstrap();

    return () => {
      mounted = false;
      GameEngine.destroy();
    };
  }, []);

  // M keybind to toggle input mode
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'm' || e.key === 'M') {
        toggleMode();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleMode]);

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 select-none">
      <div className="relative w-full max-w-[1280px] aspect-video bg-black rounded-3xl border-4 border-cyan-500 shadow-[0_0_50px_rgba(6,182,212,0.5)] overflow-hidden">
        {/* PixiJS Canvas — always mounted so ref is stable */}
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Loading overlay */}
        {stage === 'loading' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/90 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-6">
              <div className="w-16 h-16 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-slate-400 text-lg font-mono">Loading game arena...</p>
            </div>
          </div>
        )}

        {/* Error overlay */}
        {stage === 'error' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/90 backdrop-blur-sm p-8">
            <div className="bg-slate-900/80 border border-rose-500/30 rounded-2xl p-8 max-w-lg text-center flex flex-col gap-6">
              <div className="text-rose-400 text-lg font-bold">Failed to load</div>
              <p className="text-slate-400 text-sm font-mono">{error}</p>
              <div className="flex gap-4 justify-center">
                <button
                  onClick={() => window.location.reload()}
                  className="bg-cyan-600 hover:bg-cyan-500 text-white px-6 py-2 rounded-xl font-semibold transition-all"
                >
                  Retry
                </button>
                <button
                  onClick={onBack}
                  className="bg-slate-700 hover:bg-slate-600 text-slate-200 px-6 py-2 rounded-xl font-semibold transition-all"
                >
                  Back to Sandbox
                </button>
              </div>
            </div>
          </div>
        )}

        {/* HUD Overlay — visible only during playing */}
        {stage === 'playing' && (
          <>
            <div className="absolute inset-0 z-10 pointer-events-none">
              <div className="absolute top-4 left-4 bg-slate-950/70 backdrop-blur-md border border-slate-800/80 rounded-xl px-5 py-3 shadow-lg">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">
                  Score
                </div>
                <div
                  ref={scoreRef}
                  className="text-2xl font-extrabold font-mono text-cyan-300 drop-shadow-[0_0_10px_rgba(34,211,238,0.3)]"
                >
                  Score: 0
                </div>
              </div>

              <div className="absolute top-4 right-4 bg-slate-950/70 backdrop-blur-md border border-slate-800/80 rounded-xl px-5 py-3 shadow-lg">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">
                  Time
                </div>
                <div
                  ref={timeRef}
                  className="text-2xl font-extrabold font-mono text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.3)]"
                >
                  00:00.0
                </div>
              </div>

              <div className="absolute bottom-4 left-4 bg-slate-950/70 backdrop-blur-md border border-slate-800/80 rounded-xl px-5 py-3 shadow-lg flex items-center gap-3">
                <span
                  className={`inline-block w-2.5 h-2.5 rounded-full ${
                    status === 'connected'
                      ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]'
                      : 'bg-slate-600'
                  }`}
                />
                <div>
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-0.5">
                    Pitch
                  </div>
                  <div
                    ref={hzRef}
                    className="text-lg font-bold font-mono text-cyan-400 drop-shadow-[0_0_6px_rgba(34,211,238,0.2)]"
                  >
                    0.0 Hz
                  </div>
                </div>
                {status !== 'connected' && (
                  <button
                    onClick={connect}
                    className="pointer-events-auto ml-2 bg-slate-700 hover:bg-slate-600 text-slate-300 p-1.5 rounded-lg transition-all"
                    title="Connect ESP32"
                  >
                    <Play className="w-4 h-4 fill-current" />
                  </button>
                )}
              </div>
            </div>

            <button
              onClick={onBack}
              className="absolute top-4 left-1/2 -translate-x-1/2 z-20 bg-slate-800/80 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl border border-slate-700/80 transition-all text-sm font-semibold flex items-center gap-2 shadow-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al Sandbox
            </button>

            {/* Input Mode Toggle — bottom-right */}
            <button
              onClick={toggleMode}
              className="absolute bottom-4 right-4 z-20 bg-slate-800/80 hover:bg-slate-700 text-slate-300 px-3 py-2 rounded-xl border border-slate-700/80 transition-all text-xs font-semibold flex items-center gap-2 shadow-lg pointer-events-auto"
              title="Press M to toggle input mode"
            >
              {inputMode === 'mouse' ? (
                <MousePointer className="w-3.5 h-3.5" />
              ) : (
                <Radio className="w-3.5 h-3.5" />
              )}
              {inputMode === 'mouse' ? 'Mouse' : 'Serial'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
