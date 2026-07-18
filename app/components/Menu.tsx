'use client';

import { useMemo, useState } from 'react';
import { MAPS } from '@/game/sim/data/maps';
import { VEHICLES } from '@/game/sim/data/vehicles';
import type { MatchConfig, PlayerSlot, VehicleKind } from '@/game/sim/types';
import { TEAM_COLORS, TEAM_NAMES } from '@/game/sim/world';

const BOT_NAMES = [
  'Dr. Dead', 'Sir Hurt', 'Mr. Pain', 'PhD. Torture', 'Mrs. Chestwound',
  'Ms. Dismember', 'Don Lobotomy', 'Lt. Dead', 'Sgt. Dead', 'Private Dead',
  'Colonel Dead', 'Captain Dead', 'Major Dead', 'Commander Dead', 'President Dead',
  'Goldfinger', 'Silverfinger', 'Bronzefinger', 'Dëfötïr', 'Fireman',
];

const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;

export interface MenuProps {
  onStart: (config: MatchConfig, humanPlayerIds: number[]) => void;
}

export function Menu({ onStart }: MenuProps) {
  const [playerCount, setPlayerCount] = useState<1 | 2>(1);
  const [p1Name, setP1Name] = useState('Player 1');
  const [p2Name, setP2Name] = useState('Player 2');
  const [p1Vehicle, setP1Vehicle] = useState<VehicleKind>('tank');
  const [p2Vehicle, setP2Vehicle] = useState<VehicleKind>('hummer');
  const [p1Team, setP1Team] = useState(0);
  const [p2Team, setP2Team] = useState(0); // default: co-op same team
  const [mapId, setMapId] = useState('arena');
  const [botsPerTeam, setBotsPerTeam] = useState(3);
  const [cowLimit, setCowLimit] = useState(3);
  const [timeLimit, setTimeLimit] = useState(0);
  const [armorMul, setArmorMul] = useState(1);

  const map = useMemo(() => MAPS.find((m) => m.id === mapId) ?? MAPS[0], [mapId]);
  const teamCount = map.teamCount;

  const start = () => {
    const players: PlayerSlot[] = [];
    let nextId = 1;
    const humanIds: number[] = [];

    humanIds.push(nextId);
    players.push({ id: nextId++, name: p1Name || 'Player 1', isBot: false, team: p1Team, vehicleKind: p1Vehicle, botSkill: 0 });
    if (playerCount === 2) {
      humanIds.push(nextId);
      players.push({ id: nextId++, name: p2Name || 'Player 2', isBot: false, team: p2Team, vehicleKind: p2Vehicle, botSkill: 0 });
    }

    // bots per team, shuffled names, random vehicles
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const kinds = Object.keys(VEHICLES) as VehicleKind[];
    for (let team = 0; team < teamCount; team++) {
      for (let b = 0; b < botsPerTeam; b++) {
        const name = names.length > 0 ? names.pop()! : `Bot ${nextId}`;
        players.push({
          id: nextId++,
          name,
          isBot: true,
          team,
          vehicleKind: kinds[Math.floor(Math.random() * kinds.length)],
          botSkill: 0.5,
        });
      }
    }

    onStart(
      {
        mapId,
        seed: (Math.random() * 0xffffffff) >>> 0,
        cowLimit,
        timeLimitSec: timeLimit,
        armorMul,
        players,
      },
      humanIds,
    );
  };

  const vehicleSeg = (value: VehicleKind, set: (v: VehicleKind) => void) => (
    <div className="seg">
      {(Object.keys(VEHICLES) as VehicleKind[]).map((k) => (
        <button key={k} className={value === k ? 'active' : ''} onClick={() => set(k)}>
          {VEHICLES[k].name}
        </button>
      ))}
    </div>
  );

  const teamSeg = (value: number, set: (v: number) => void) => (
    <div className="seg">
      {Array.from({ length: teamCount }, (_, t) => (
        <button
          key={t}
          className={`team-btn ${value === t ? 'active' : ''}`}
          style={{ ['--team-color' as string]: css(TEAM_COLORS[t]) }}
          onClick={() => set(t)}
        >
          {TEAM_NAMES[t]}
        </button>
      ))}
    </div>
  );

  return (
    <div className="menu-screen">
      <div className="game-title">COW WAR</div>
      <div className="game-subtitle">CAPTURE THE COW — a loving remake of RecWar (2002)</div>

      <div className="menu-grid">
        <div className="panel">
          <h2>Players</h2>
          <div className="option-row">
            <label>Mode</label>
            <div className="seg">
              <button className={playerCount === 1 ? 'active' : ''} onClick={() => setPlayerCount(1)}>
                1 Player
              </button>
              <button className={playerCount === 2 ? 'active' : ''} onClick={() => setPlayerCount(2)}>
                2P Splitscreen
              </button>
            </div>
          </div>
          <div className="option-row">
            <label>P1 name</label>
            <input className="name-input" value={p1Name} maxLength={16} onChange={(e) => setP1Name(e.target.value)} />
          </div>
          <div className="option-row">
            <label>P1 vehicle</label>
            {vehicleSeg(p1Vehicle, setP1Vehicle)}
          </div>
          <div className="option-row">
            <label>P1 team</label>
            {teamSeg(p1Team, setP1Team)}
          </div>
          {playerCount === 2 && (
            <>
              <div className="option-row">
                <label>P2 name</label>
                <input className="name-input" value={p2Name} maxLength={16} onChange={(e) => setP2Name(e.target.value)} />
              </div>
              <div className="option-row">
                <label>P2 vehicle</label>
                {vehicleSeg(p2Vehicle, setP2Vehicle)}
              </div>
              <div className="option-row">
                <label>P2 team</label>
                {teamSeg(p2Team, setP2Team)}
              </div>
            </>
          )}
        </div>

        <div className="panel">
          <h2>Match</h2>
          <div className="option-row">
            <label>Map</label>
            <div className="seg">
              {MAPS.map((m) => (
                <button key={m.id} className={mapId === m.id ? 'active' : ''} onClick={() => setMapId(m.id)}>
                  {m.name}
                </button>
              ))}
            </div>
          </div>
          <div className="option-row">
            <label>Bots per team</label>
            <div className="seg">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <button key={n} className={botsPerTeam === n ? 'active' : ''} onClick={() => setBotsPerTeam(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="option-row">
            <label>Cow limit</label>
            <div className="seg">
              {[1, 2, 3, 5, 7, 10].map((n) => (
                <button key={n} className={cowLimit === n ? 'active' : ''} onClick={() => setCowLimit(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="option-row">
            <label>Time limit</label>
            <div className="seg">
              {[
                [0, 'None'],
                [180, '3 min'],
                [300, '5 min'],
                [600, '10 min'],
              ].map(([v, l]) => (
                <button key={v} className={timeLimit === v ? 'active' : ''} onClick={() => setTimeLimit(v as number)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="option-row">
            <label>Armor</label>
            <div className="seg">
              {[
                [0.5, '50%'],
                [1, '100%'],
                [1.5, '150%'],
                [2, '200%'],
              ].map(([v, l]) => (
                <button key={v} className={armorMul === v ? 'active' : ''} onClick={() => setArmorMul(v as number)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="panel">
          <h2>How to play</h2>
          <div style={{ fontSize: 13, color: '#b6bdc7', lineHeight: 1.7 }}>
            Steal the enemy <b style={{ color: '#ffd24d' }}>cow</b> and drive it back to your base.
            First team to the cow limit wins. Cows walk home on their own when dropped — a friendly
            touch sends them home instantly. The cow is <i>invulnerable</i>. Be nice.
          </div>
          <div style={{ marginTop: 12, fontSize: 13, color: '#9aa2ae', lineHeight: 1.8 }}>
            <b>P1:</b> arrows drive · R-Ctrl fire · R-Shift weapon · Enter mine · , . turret · 0 orders<br />
            <b>P2:</b> E/D + S/F drive · Z fire · A weapon · X mine · W/R turret · T orders
          </div>
        </div>
      </div>

      <button className="start-button" onClick={start}>
        START
      </button>

      <div className="credits-line">
        Inspired by Recreational Warfare (Willem Janssen, 2002). Why capture a cow? A banana wouldn&apos;t make sense.
      </div>
    </div>
  );
}
