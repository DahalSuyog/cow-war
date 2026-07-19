'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MatchConfig, Role } from '@/game/sim/types';
import { WEAPONS } from '@/game/sim/data/weapons';
import type { GameClient } from '@/game/client/GameClient';
import type { HudState, HudVehicle } from '@/game/client/hud';

interface GameViewProps {
  config: MatchConfig;
  humanPlayerIds: number[];
  onRestart: () => void;
  onExitToMenu: () => void;
}

const hpColor = (ratio: number) => (ratio > 0.5 ? '#6ddf6d' : ratio > 0.25 ? '#ffd24d' : '#ff5a5a');

interface IndicatorDot {
  id: string;
  x: number;
  y: number;
  angle: number;
  color: string;
  alpha: number;
}

function edgeIntersection(
  sx: number,
  sy: number,
  w: number,
  h: number,
  margin: number,
): { x: number; y: number; angle: number } | null {
  const dx = sx - w / 2;
  const dy = sy - h / 2;
  if (dx === 0 && dy === 0) return null;
  const halfW = w / 2 - margin;
  const halfH = h / 2 - margin;
  const tX = dx === 0 ? Infinity : halfW / Math.abs(dx);
  const tY = dy === 0 ? Infinity : halfH / Math.abs(dy);
  const t = Math.min(tX, tY);
  if (t >= 1) return null;
  return {
    x: w / 2 + dx * t,
    y: h / 2 + dy * t,
    angle: Math.atan2(dy, dx),
  };
}

function computeIndicators(
  hud: HudState,
  viewportIndex: number,
  viewW: number,
  viewH: number,
): IndicatorDot[] {
  const cam = hud.cameras[viewportIndex];
  if (!cam || hud.mapWidth <= 0 || hud.mapHeight <= 0) return [];
  const humanV = hud.vehicles.find((v) => v.playerId === hud.humans[viewportIndex]);
  if (!humanV) return [];
  const humanTeam = humanV.team;
  const dots: IndicatorDot[] = [];

  for (const v of hud.vehicles) {
    if (!v.alive || v.id === humanV.id) continue;
    const sx = (v.x - cam.x) * cam.zoom + viewW / 2;
    const sy = (v.y - cam.y) * cam.zoom + viewH / 2;
    const edge = edgeIntersection(sx, sy, viewW, viewH, 28);
    if (!edge) continue;
    const isEnemy = v.team !== humanTeam;
    dots.push({
      id: `v-${v.id}`,
      x: edge.x,
      y: edge.y,
      angle: edge.angle,
      color: hud.teams[v.team]?.color ?? '#fff',
      alpha: isEnemy ? 1 : 0.55,
    });
  }

  for (const c of hud.cows) {
    if (c.state === 'carried' && humanV.carryingCow === c.id) continue;
    const sx = (c.x - cam.x) * cam.zoom + viewW / 2;
    const sy = (c.y - cam.y) * cam.zoom + viewH / 2;
    const edge = edgeIntersection(sx, sy, viewW, viewH, 28);
    if (!edge) continue;
    dots.push({
      id: `c-${c.id}`,
      x: edge.x,
      y: edge.y,
      angle: edge.angle,
      color: '#ffffff',
      alpha: 1,
    });
  }

  return dots;
}

function Indicators({
  hud,
  viewportIndex,
  viewW,
  viewH,
  left,
}: {
  hud: HudState;
  viewportIndex: number;
  viewW: number;
  viewH: number;
  left: number;
}) {
  const dots = computeIndicators(hud, viewportIndex, viewW, viewH);
  return (
    <div className="indicator-layer" style={{ left, width: viewW, height: viewH }}>
      {dots.map((d) => (
        <div
          key={d.id}
          className="indicator-arrow"
          style={{
            left: d.x,
            top: d.y,
            transform: `translate(-50%, -50%) rotate(${d.angle}rad)`,
            color: d.color,
            opacity: d.alpha,
          }}
        >
          ▲
        </div>
      ))}
    </div>
  );
}

function Minimap({ hud }: { hud: HudState }) {
  if (hud.mapWidth <= 0 || hud.mapHeight <= 0) return null;
  return (
    <div className="minimap">
      {hud.minimap && <img src={hud.minimap} alt="" draggable={false} />}
      {hud.vehicles
        .filter((v) => v.alive)
        .map((v) => (
          <div
            key={v.id}
            className="minimap-dot"
            style={{
              left: `${(v.x / hud.mapWidth) * 100}%`,
              top: `${(v.y / hud.mapHeight) * 100}%`,
              background: hud.teams[v.team]?.color ?? '#fff',
            }}
          />
        ))}
      {hud.cows.map((c) => (
        <div
          key={c.id}
          className="minimap-dot cow"
          style={{
            left: `${(c.x / hud.mapWidth) * 100}%`,
            top: `${(c.y / hud.mapHeight) * 100}%`,
          }}
        />
      ))}
    </div>
  );
}

export function GameView({ config, humanPlayerIds, onRestart, onExitToMenu }: GameViewProps) {
  const holderRef = useRef<HTMLDivElement>(null);
  const clientRef = useRef<GameClient | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [menuFor, setMenuFor] = useState<number | null>(null); // viewport index
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [dims, setDims] = useState({ w: 1920, h: 1080 });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const update = () => setDims({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    let client: GameClient | null = null;
    let cancelled = false;

    (async () => {
      const { GameClient } = await import('@/game/client/GameClient');
      if (cancelled || !holderRef.current) return;
      client = new GameClient(config, humanPlayerIds, {
        onHud: (h) => {
          setHud(h);
          setPaused(h.paused);
        },
        onMenuKey: (pi) => {
          if (pausedRef.current) return; // command menu is disabled while paused
          setMenuFor((cur) => (cur === pi ? null : pi));
        },
      });
      clientRef.current = client;
      await client.init(holderRef.current);
    })();

    return () => {
      cancelled = true;
      client?.destroy();
      clientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keyboard for pause menu + command menu + mute
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') {
        setMuted((m) => {
          clientRef.current?.setMuted(!m);
          return !m;
        });
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        setPaused((p) => {
          const next = !p;
          clientRef.current?.setPaused(next);
          return next;
        });
        setMenuFor(null); // ESC always prioritizes pause menu
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuFor]);

  const orderBot = useCallback(
    (viewportIndex: number, botVehicleId: number, role: Role) => {
      const humanPlayerId = humanPlayerIds[viewportIndex];
      clientRef.current?.issueOrder(humanPlayerId, botVehicleId, role);
    },
    [humanPlayerIds],
  );

  const humanVehicle = (idx: number): HudVehicle | undefined =>
    hud?.vehicles.find((v) => v.playerId === hud.humans[idx]);

  const viewportLeft = (idx: number) => (humanPlayerIds.length > 1 ? idx * 50 : 0);

  return (
    <div className="game-root">
      <div ref={holderRef} className="game-canvas-holder" />

      {hud && (
        <div className="hud-layer">
          {/* team scores */}
          <div className="score-strip">
            {hud.teams.map((t) => (
              <div key={t.id} className="score-chip">
                <span className="team-dot" style={{ background: t.color }} />
                {t.name} <span style={{ color: t.color }}>{t.captures}</span>
                <span style={{ color: '#77808c', fontSize: 12 }}>/ {hud.cowLimit}</span>
              </div>
            ))}
            {hud.timeLeftSec >= 0 && (
              <div className="score-chip timer-chip">
                {Math.floor(hud.timeLeftSec / 60)}:{String(hud.timeLeftSec % 60).padStart(2, '0')}
              </div>
            )}
          </div>

          {/* kill feed */}
          <div className="feed">
            {hud.feed.map((f) => (
              <div key={f.id} style={{ color: f.color, opacity: Math.min(1, (6 - f.age) / 2) }}>
                {f.text}
              </div>
            ))}
          </div>

          {/* cow status */}
          <div className="cow-status">
            {hud.cows.map((c) => {
              const team = hud.teams[c.team];
              const label =
                c.state === 'atBase'
                  ? 'at base'
                  : c.state === 'carried'
                    ? `STOLEN by ${c.carrierName}`
                    : c.state === 'dropped'
                      ? 'dropped!'
                      : 'walking home';
              return (
                <div key={c.id} className="cow-line" style={{ color: team?.color }}>
                  🐄 {team?.name}: <b style={{ color: c.state === 'atBase' ? '#9aa2ae' : '#fff' }}>{label}</b>
                </div>
              );
            })}
          </div>

          {/* center messages */}
          <div className="center-msgs">
            {hud.center.map((m) => (
              <div key={m.id} className="center-msg" style={{ opacity: Math.min(1, (4.5 - m.age) / 1.5) }}>
                <div className="big" style={{ color: m.color }}>{m.text}</div>
                {m.sub && <div className="sub">{m.sub}</div>}
              </div>
            ))}
          </div>

          {/* countdown */}
          {hud.phase === 'countdown' && (
            <div className="countdown">{hud.countdownSec > 0 ? hud.countdownSec : 'GO!'}</div>
          )}

          {/* off-screen indicators per viewport */}
          {hud.humans.map((_, idx) => {
            const split = hud.humans.length > 1;
            const viewW = split ? dims.w / 2 : dims.w;
            const viewH = dims.h;
            return (
              <Indicators
                key={idx}
                hud={hud}
                viewportIndex={idx}
                viewW={viewW}
                viewH={viewH}
                left={idx * viewW}
              />
            );
          })}

          {/* minimap */}
          <Minimap hud={hud} />

          {/* per-human corners */}
          {hud.humans.map((pid, idx) => {
            const v = humanVehicle(idx);
            if (!v) return null;
            const ratio = v.hp / v.maxHp;
            const left = viewportLeft(idx);
            return (
              <div key={pid}>
                <div className="hud-corner" style={{ left: `calc(${left}% + 14px)` }}>
                  {v.alive ? (
                    <>
                      <div className="hud-row">
                        <span><b>{v.name}</b> · {v.kind}</span>
                        <span>{v.kills}💀 {v.captures}🐄</span>
                      </div>
                      <div className="hp-bar">
                        <div className="hp-fill" style={{ width: `${ratio * 100}%`, background: hpColor(ratio) }} />
                      </div>
                      <div className="hud-row">
                        <span>🔫 <b>{WEAPONS[v.weapon].name}</b></span>
                        <span>mines <b>{v.mines}/10</b></span>
                      </div>
                      {v.carryingCow >= 0 && <div className="cow-carrier-badge">🐄 YOU HAVE THE COW — GO HOME!</div>}
                    </>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '8px 0', color: '#ff8a8a', fontWeight: 700 }}>
                      Wasted — respawn in {v.respawnIn.toFixed(1)}s
                    </div>
                  )}
                </div>
                {humanPlayerIds.length > 1 && (
                  <div className="viewport-divider-label" style={{ left: `calc(${left}% + 14px)` }}>
                    {v.name}
                  </div>
                )}
              </div>
            );
          })}

          {/* command menu */}
          {menuFor !== null && (
            <div
              className="command-menu"
              style={{ left: `calc(${viewportLeft(menuFor)}% + 14px)` }}
            >
              <h3>Squad orders — {humanVehicle(menuFor)?.name}</h3>
              {hud.vehicles
                .filter((v) => v.isBot && v.team === humanVehicle(menuFor)?.team)
                .map((b) => (
                  <div key={b.id} className="bot-line">
                    <span>
                      {b.name}{' '}
                      <span style={{ color: '#77808c', fontSize: 11 }}>
                        ({b.botOrderedRole ?? b.botRole})
                      </span>
                    </span>
                    <span>
                      <button onClick={() => orderBot(menuFor, b.id, 'defend')}>Defend</button>
                      <button onClick={() => orderBot(menuFor, b.id, 'retrieve')}>Retrieve</button>
                      <button onClick={() => orderBot(menuFor, b.id, 'freelance')}>Freelance</button>
                    </span>
                  </div>
                ))}
              <div className="hint">
                Press {menuFor === 0 ? '0' : 'T'} or Esc to close. Orders apply instantly.
              </div>
            </div>
          )}

          {/* pause menu */}
          {paused && (
            <div className="win-overlay">
              <div className="win-title" style={{ color: '#ffd24d' }}>PAUSED</div>
              <div className="win-buttons">
                <button
                  className="big-btn"
                  onClick={() => {
                    setPaused(false);
                    clientRef.current?.setPaused(false);
                  }}
                >
                  RESUME
                </button>
                <button className="big-btn" onClick={onRestart}>
                  RESTART
                </button>
                <button className="big-btn secondary" onClick={onExitToMenu}>
                  QUIT TO MENU
                </button>
              </div>
            </div>
          )}

          {/* win overlay */}
          {hud.phase === 'over' && (
            <div className="win-overlay">
              <div className="win-title" style={{ color: hud.winner !== null ? hud.teams[hud.winner]?.color : '#dfe3e8' }}>
                {hud.winner !== null ? `${hud.teams[hud.winner]?.name.toUpperCase()} ARE THE WINNERS` : "IT'S A DRAW"}
              </div>
              <div className="win-sub">
                Final score: {hud.teams.map((t) => `${t.name} ${t.captures}`).join(' · ')}
              </div>
              <div className="scoreboard">
                <table>
                  <thead>
                    <tr>
                      <th>Player</th><th>Team</th><th>Kills</th><th>Deaths</th><th>Captures</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...hud.vehicles]
                      .sort((a, b) => b.captures - a.captures || b.kills - a.kills)
                      .map((v) => (
                        <tr key={v.id}>
                          <td>{v.name}{v.isBot ? '' : ' 👤'}</td>
                          <td style={{ color: hud.teams[v.team]?.color }}>{hud.teams[v.team]?.name}</td>
                          <td>{v.kills}</td>
                          <td>{v.deaths}</td>
                          <td>{v.captures}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <div className="win-buttons">
                <button className="big-btn" onClick={onRestart}>REMATCH</button>
                <button className="big-btn secondary" onClick={onExitToMenu}>MAIN MENU</button>
              </div>
            </div>
          )}

          <button className="mute-btn" onClick={() => { setMuted(!muted); clientRef.current?.setMuted(!muted); }}>
            {muted ? '🔇 muted (M)' : '🔊 sound (M)'}
          </button>
        </div>
      )}
    </div>
  );
}
