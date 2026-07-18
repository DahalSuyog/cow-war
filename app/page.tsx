'use client';

import { useState } from 'react';
import type { MatchConfig } from '@/game/sim/types';
import { Menu } from './components/Menu';
import { GameView } from './components/GameView';

export default function Home() {
  const [game, setGame] = useState<{ config: MatchConfig; humanIds: number[]; session: number } | null>(null);

  if (!game) {
    return (
      <Menu
        onStart={(config, humanIds) => setGame({ config, humanIds, session: Date.now() })}
      />
    );
  }

  return (
    <GameView
      key={game.session}
      config={game.config}
      humanPlayerIds={game.humanIds}
      onRestart={() => setGame({ ...game, config: { ...game.config, seed: (Math.random() * 0xffffffff) >>> 0 }, session: Date.now() })}
      onExitToMenu={() => setGame(null)}
    />
  );
}
