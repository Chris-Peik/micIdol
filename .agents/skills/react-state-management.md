# Skill: React Architecture & Canvas Boundary — Voice Hero
# Location: .agents/skills/react-state-management.md
# Activate with: @react-state-management
# Relevant days: 6, 13

---

## Objective
Enforce screen state transitions, view layouts, and user inputs using React 18 and Tailwind CSS v3. Keep a rigid boundary separating React state rendering loops from the high-frequency PixiJS WebGL canvas loop to guarantee zero frame rate stuttering.

---

## Rules of Engagement

- **Output locations:** Screens in `src/components/`, structural router in `src/App.jsx`, global views state tracking hook in `src/hooks/useGameState.js`.
- **UI Styling Execution:** Use Tailwind CSS utility classes exclusively. No global custom stylesheet hacks allowed.
- **Canvas Mount Boundary:** React mounts the `<canvas>` DOM element exactly once using a standard `useRef`. React never passes variables down into the internal tickers directly.
- **No Inline State for Hot Paths:** Do not link high-frequency parameters like `latestHz`, `currentScore`, or `frameAccuracy` to typical React `useState` configurations during gameplay. Use shared native memory variables or event systems instead.

---

## Game Views State Machine Protocol

```javascript
import { useState, useCallback } from 'react';

export const SCREENS = {
  MAIN_MENU: 'MAIN_MENU',
  SONG_SELECT: 'SONG_SELECT',
  SETTINGS: 'SETTINGS',
  GAMEPLAY: 'GAMEPLAY'
};

/**
 * Custom hook managing clean view progression with state machine isolation.
 */
export function useGameState() {
  const [currentScreen, setCurrentScreen] = useState(SCREENS.MAIN_MENU);
  const [activeSong, setActiveSong] = useState(null);

  const navigateTo = useCallback((screen, songData = null) => {
    if (!Object.values(SCREENS).includes(screen)) {
      throw new Error(`Invalid view navigation state requirement: ${screen}`);
    }
    setActiveSong(songData);
    setCurrentScreen(screen);
  }, []);

  return { currentScreen, activeSong, navigateTo };
}
Canvas Mounting and Isolation Bridge
import React, { useEffect, useRef } from 'react';
import { init, destroy } from '../game/PixiApp.js';

export function GameplayArena({ songData, onGameExit }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let isMounted = true;

    async function bootstrapCanvas() {
      if (!canvasRef.current) return;
      try {
        // Exclusively initialize PixiJS via target mounting reference
        await init(canvasRef.current, {
          song: songData,
          kScale: Number(localStorage.getItem('VH_SMOOTHING')) || 30
        });
      } catch (error) {
        console.error("Failed to boot canvas rendering architecture:", error);
      }
    }

    bootstrapCanvas();

    return () => {
      isMounted = false;
      // Guarantee systematic execution tear down on component unmount
      destroy();
    };
  }, [songData]);

  return (
    <div className="relative w-full h-full bg-black flex items-center justify-center">
      <canvas ref={canvasRef} className="w-[1280px] h-[720px] shadow-2xl border border-gray-800" />
    </div>
  );
}
Verification Criteria
[ ] Screen tracking transitions execute with zero lingering canvas context remnants.

[ ] Component re-renders do not recreate or reset the PIXI.Application pipeline instance.

[ ] Tailoring volume slider components in UI alters the GainNode context without forcing a component tree re-render.