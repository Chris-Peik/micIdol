import React, { useState } from 'react';
import SerialSandbox from './components/SerialSandbox.jsx';
import GameArena from './components/GameArena.jsx';

/**
 * App Component
 * State-based screen router that cleanly unmounts the previous screen
 * before mounting the next, ensuring Web Serial, PixiJS, and AudioContext
 * resources are fully torn down.
 * 
 * @returns {React.ReactElement}
 */
function App() {
  const [currentScreen, setCurrentScreen] = useState('sandbox');

  if (currentScreen === 'gameplay') {
    return <GameArena onBack={() => setCurrentScreen('sandbox')} />;
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <SerialSandbox onNavigate={() => setCurrentScreen('gameplay')} />
    </div>
  );
}

export default App;
