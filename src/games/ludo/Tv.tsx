import { memo, useEffect, useRef } from 'react';
import type { Room } from '../../host/room';
import { secondsLeft, useNow } from '../../lib/hooks';
import { Emo } from '../../lib/Emo';
import { sfx } from '../../lib/sfx';
import { PausedOverlay, TimerBar } from '../../tv/common';
import { GAME_META } from '../registry';
import { Dice } from './Dice';
import { COLOURS, GAP, HOME, HOP_MS, LAST_TRACK, SAFE, TRACK, homeCount, type LTeam, type LudoState } from './engine';

// ---------- board geometry (in cells; the board is 15 x 15) ----------
const CELL = 56;
const SIZE = CELL * 15;

/** Track squares, clockwise from Red's start. */
const TRACK_CELLS: [number, number][] = (() => {
  const t: [number, number][] = [];
  for (let x = 1; x <= 5; x++) t.push([x, 6]);
  for (let y = 5; y >= 0; y--) t.push([6, y]);
  t.push([7, 0]);
  for (let y = 0; y <= 5; y++) t.push([8, y]);
  for (let x = 9; x <= 14; x++) t.push([x, 6]);
  t.push([14, 7]);
  for (let x = 14; x >= 9; x--) t.push([x, 8]);
  for (let y = 9; y <= 14; y++) t.push([8, y]);
  t.push([7, 14]);
  for (let y = 14; y >= 9; y--) t.push([6, y]);
  for (let x = 5; x >= 0; x--) t.push([x, 8]);
  t.push([0, 7]);
  t.push([0, 6]);
  return t;
})();

/** Each colour's 5-square home lane, from the track towards the centre. */
const LANES: [number, number][][] = [
  [1, 2, 3, 4, 5].map((x) => [x, 7] as [number, number]),
  [1, 2, 3, 4, 5].map((y) => [7, y] as [number, number]),
  [13, 12, 11, 10, 9].map((x) => [x, 7] as [number, number]),
  [13, 12, 11, 10, 9].map((y) => [7, y] as [number, number]),
];
const YARDS: [number, number][] = [
  [0, 0],
  [9, 0],
  [9, 9],
  [0, 9],
];
/** Token spots in a yard: in reading order for 4 tokens, on the diagonal for 2. */
const YARD4: [number, number][] = [
  [2, 2],
  [4, 2],
  [2, 4],
  [4, 4],
];
const YARD2: [number, number][] = [
  [2, 2],
  [4, 4],
];
const yardSpots = (n: number) => (n <= 2 ? YARD2 : YARD4);
/** Where finished tokens sit, in each colour's triangle in the middle. */
const HOME_SPOTS: [number, number][] = [
  [6.55, 7.5],
  [7.5, 6.55],
  [8.45, 7.5],
  [7.5, 8.45],
];
const TRIANGLES = ['6,6 6,9 7.5,7.5', '6,6 9,6 7.5,7.5', '9,6 9,9 7.5,7.5', '6,9 9,9 7.5,7.5'];

/** Centre of a token's square, in cells. */
function spot(c: number, p: number, tok: number, n: number): [number, number] {
  if (p < 0) {
    const [ox, oy] = YARDS[c];
    const [sx, sy] = yardSpots(n)[tok % n];
    return [ox + sx, oy + sy];
  }
  if (p <= LAST_TRACK) {
    const [x, y] = TRACK_CELLS[(c * GAP + p) % TRACK];
    return [x + 0.5, y + 0.5];
  }
  if (p < HOME) {
    const [x, y] = LANES[c][p - LAST_TRACK - 1];
    return [x + 0.5, y + 0.5];
  }
  return HOME_SPOTS[c];
}

const tint = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** The board itself: drawn once, only the tokens move. */
const Board = memo(function Board({ playing, tokens }: { playing: string; tokens: number }) {
  const inPlay = (c: number) => playing.indexOf(String(c)) >= 0;
  const startOf = new Map<number, number>();
  for (let c = 0; c < 4; c++) startOf.set(c * GAP, c);
  return (
    <svg className="ld-svg" viewBox="0 0 15 15" width={SIZE} height={SIZE}>
      <rect x="0" y="0" width="15" height="15" rx="0.5" fill="#eef1ff" />
      {YARDS.map(([x, y], c) => {
        const col = COLOURS[c].color;
        const on = inPlay(c);
        return (
          <g key={c} opacity={on ? 1 : 0.28}>
            <rect x={x + 0.08} y={y + 0.08} width="5.84" height="5.84" rx="0.45" fill={col} />
            <rect x={x + 0.8} y={y + 0.8} width="4.4" height="4.4" rx="0.5" fill="#fff" />
            {yardSpots(on ? tokens : 4).map(([sx, sy], i) => (
              <circle key={i} cx={x + sx} cy={y + sy} r="0.62" fill={tint(col, 0.25)} stroke={col} strokeWidth="0.08" />
            ))}
          </g>
        );
      })}
      {TRACK_CELLS.map(([x, y], i) => {
        const c = startOf.get(i);
        return <rect key={i} x={x} y={y} width="1" height="1" fill={c === undefined ? '#fff' : COLOURS[c].color} stroke="#b9c0de" strokeWidth="0.04" />;
      })}
      {LANES.map((lane, c) =>
        lane.map(([x, y], i) => <rect key={c + '-' + i} x={x} y={y} width="1" height="1" fill={COLOURS[c].color} stroke="#b9c0de" strokeWidth="0.04" opacity={inPlay(c) ? 1 : 0.4} />),
      )}
      {TRIANGLES.map((pts, c) => (
        <polygon key={c} points={pts} fill={COLOURS[c].color} stroke="#eef1ff" strokeWidth="0.05" opacity={inPlay(c) ? 1 : 0.4} />
      ))}
      {SAFE.map((i) => {
        const [x, y] = TRACK_CELLS[i];
        const start = startOf.has(i);
        return (
          <text key={i} x={x + 0.5} y={y + 0.72} textAnchor="middle" fontSize="0.62" fill={start ? '#fff' : '#9aa3c7'}>
            ★
          </text>
        );
      })}
    </svg>
  );
});

function captainName(room: Room): string {
  const id = room.captainId;
  const p = id ? room.ctx.player(id) : undefined;
  return p ? p.name : '';
}

function teamName(t: LTeam) {
  return 'Team ' + COLOURS[t.c].name;
}

export function LudoTv({ room, s }: { room: Room; s: LudoState }) {
  const fast = s.phase === 'move' ? 40 : s.phase === 'rolling' ? 90 : 250;
  const now = useNow(fast);
  const t = s.paused ? s.pausedAt : now;

  // a tap for each square a token hops
  const mv = s.mv;
  const hop = mv && s.phase === 'move' ? Math.min(mv.path.length - 1, Math.floor((t - mv.at) / HOP_MS)) : -1;
  const hopKey = mv ? mv.at + ':' + hop : '';
  const lastHop = useRef('');
  useEffect(() => {
    if (hop >= 0 && hopKey !== lastHop.current) {
      lastHop.current = hopKey;
      sfx('hop');
    }
  }, [hopKey]);

  if (s.phase === 'teams') return <LudoTeams room={room} s={s} />;
  if (s.phase === 'final') return <LudoFinal room={room} s={s} />;

  const cur = s.teams[s.turn];
  const C = COLOURS[cur.c];
  const roller = s.roller ? room.ctx.player(s.roller) : undefined;
  const person = !!roller && (roller.connected || !!roller.bot);
  const who = person ? roller!.name : C.name;
  const ev = s.ev;
  const evC = ev ? COLOURS[s.teams[ev.team].c] : C;

  const landed = !mv || t - mv.at >= mv.path.length * HOP_MS;
  let headline = '';
  let boom = false;
  if (s.phase === 'roll') headline = ev && ev.again && ev.team === s.turn ? `🎲 ${evC.name} rolls again!` : person ? `${C.name}'s turn — ${who}, roll the dice!` : `${C.name}'s turn (computer)`;
  else if (s.phase === 'rolling') headline = `🎲 ${who} is rolling…`;
  else if (s.phase === 'pick') headline = `${who} rolled a ${s.dice} — pick a token`;
  else if (ev && s.phase === 'move' && !landed && ev.k !== 'out') headline = `${evC.name} moves ${ev.dice}…`;
  else if (ev && (s.phase === 'move' || s.phase === 'pass')) {
    if (ev.k === 'hit') {
      boom = true;
      headline = `💥 ${evC.name} captured ${(ev.hit || []).map((h) => COLOURS[s.teams[h].c].name).join(' & ')}!`;
    } else if (ev.k === 'home') headline = `🏁 ${evC.name} got a token home!`;
    else if (ev.k === 'out') headline = `${evC.name} brings a token out!`;
    else if (ev.k === 'six3') {
      boom = true;
      headline = 'Three 6s in a row — turn over! 😅';
    } else if (ev.k === 'stuck') headline = ev.again ? `No move with a 6 — but a 6 rolls again!` : `No move with a ${ev.dice} 😬`;
    else headline = `${evC.name} moves ${ev.dice}`;
  }

  // where every token sits (the hopping one follows its path; captured ones wait for it to land)
  const items: { key: string; c: number; tok: number; x: number; y: number; cls: string }[] = [];
  s.teams.forEach((tm, ti) => {
    tm.tokens.forEach((p, tok) => {
      let pos = p;
      let cls = '';
      if (mv && mv.team === ti && mv.tok === tok && hop >= 0) {
        pos = mv.path[hop];
        cls = ' moving';
      }
      const hit = mv && mv.hits.find((h) => h.team === ti && h.tok === tok);
      if (hit) {
        if (!landed) pos = hit.from;
        else cls = ' fly';
      }
      const [x, y] = spot(tm.c, pos, tok, tm.tokens.length);
      items.push({ key: ti + '-' + tok, c: tm.c, tok, x, y, cls });
    });
  });
  // tokens sharing a square huddle together
  const groups = new Map<string, number[]>();
  items.forEach((it, i) => {
    const k = it.x.toFixed(2) + ',' + it.y.toFixed(2);
    const g = groups.get(k) || [];
    g.push(i);
    groups.set(k, g);
  });
  const OFF2 = [[-0.2, 0], [0.2, 0]];
  const OFF4 = [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]];
  const scale: number[] = items.map(() => 1);
  groups.forEach((g) => {
    if (g.length < 2) return;
    const offs = g.length === 2 ? OFF2 : g.length <= 4 ? OFF4 : null;
    g.forEach((i, k) => {
      if (offs) {
        items[i].x += offs[k][0];
        items[i].y += offs[k][1];
        scale[i] = 0.7;
      } else {
        items[i].x += ((k % 3) - 1) * 0.26;
        items[i].y += (Math.floor(k / 3) - 1) * 0.26;
        scale[i] = 0.55;
      }
    });
  });

  // the tokens that can move, and the one the remote has chosen
  const pick = s.phase === 'pick' && !s.paused;
  const can = new Set<string>();
  if (pick) s.moves.forEach((m) => can.add(s.turn + '-' + m.tok));
  const chosen = pick ? s.moves[s.cursor] : null;
  const ghost = chosen ? spot(cur.c, chosen.to, chosen.tok, cur.tokens.length) : null;

  const secs = secondsLeft(s.endsAt, t);
  const timed = person && (s.phase === 'roll' || s.phase === 'pick');
  const playing = s.teams.map((x) => x.c).join('');

  return (
    <div className="ld">
      <div className="bb-head">
        <h1>
          <Emo e="🎲" size={62} /> Ludo
        </h1>
        <div className={'bb-headline' + (boom ? ' boom' : '')} key={headline} style={{ color: boom ? undefined : evC.color }}>
          {headline}
        </div>
        <div className={'bb-clock' + (timed ? (secs <= 5 ? ' hot' : '') : ' off')}>{timed ? secs : <Emo e={C.emoji} size={60} />}</div>
      </div>

      {s.teams.map((tm, ti) => (
        <TeamPanel key={ti} room={room} s={s} ti={ti} now={t} landed={landed} />
      ))}

      <div className="ld-board" style={{ width: SIZE, height: SIZE }}>
        <Board playing={playing} tokens={s.settings.tokens} />
        {ghost && <div className="ld-ghost" style={{ left: ghost[0] * CELL, top: ghost[1] * CELL, borderColor: C.color }} />}
        {items.map((it, i) => {
          const key = it.key;
          const isChosen = !!chosen && key === s.turn + '-' + chosen.tok;
          return (
            <div
              key={key}
              className={'ld-tok' + it.cls + (can.has(key) ? ' can' : '') + (isChosen ? ' sel' : '')}
              style={{ left: it.x * CELL, top: it.y * CELL, background: COLOURS[it.c].color, transform: `translate(-50%, -50%) scale(${isChosen ? 1.15 : scale[i]})` }}
            >
              <span>{it.tok + 1}</span>
            </div>
          );
        })}
      </div>

      <p className="ld-tip">🎮 TV remote: OK = roll · ◀ ▶ = choose a token · OK = move</p>
      {s.paused && <PausedOverlay />}
    </div>
  );
}

const CORNER = ['tl', 'tr', 'br', 'bl'];

function TeamPanel({ room, s, ti, now, landed }: { room: Room; s: LudoState; ti: number; now: number; landed: boolean }) {
  const tm = s.teams[ti];
  const C = COLOURS[tm.c];
  const active = ti === s.turn;
  const members = tm.members.map((id) => ({ id, p: room.ctx.player(id) })).filter((x) => x.p) as { id: string; p: { name: string; avatar: string; connected: boolean; bot?: boolean } }[];
  const here = members.filter((m) => m.p.connected || m.p.bot);
  const n = tm.tokens.length;
  const home = homeCount(tm);
  const rolling = active && s.phase === 'rolling';
  const showDice = active && s.phase !== 'roll' && s.dice > 0;
  const lastHit = s.ev && s.ev.k === 'hit' && (s.ev.hit || []).indexOf(ti) >= 0 && ((s.phase === 'move' && landed) || s.phase === 'roll');
  return (
    <div className={'ld-team ' + CORNER[tm.c] + (active ? ' turn' : '') + (lastHit ? ' hit' : '')} style={{ borderColor: C.color, boxShadow: active ? `0 0 0 6px ${tint(C.color, 0.35)}, 0 0 70px ${tint(C.color, 0.6)}` : undefined }}>
      <div className="ld-team-top">
        <Emo e={C.emoji} size={54} />
        <span className="ld-team-name" style={{ color: C.color }}>
          {C.name}
        </span>
        <span className="ld-home">
          🏁 <b>{home}</b>/{n}
        </span>
      </div>
      <div className="ld-progress">
        {tm.tokens.map((p, i) => (
          <span key={i} className={p === HOME ? 'done' : p < 0 ? 'base' : ''} style={{ background: p === HOME ? C.color : undefined }}>
            <i style={{ width: `${p < 0 ? 0 : Math.round(((p + 1) / (HOME + 1)) * 100)}%`, background: C.color }} />
          </span>
        ))}
      </div>
      <div className="ld-members">
        {here.length === 0 && <span className="cpu">🤖 The computer plays {C.name}</span>}
        {members.slice(0, 7).map((m) => (
          <span key={m.id} className={(m.id === s.roller && active ? 'roller' : '') + (m.p.connected || m.p.bot ? '' : ' away')} style={m.id === s.roller && active ? { background: C.color } : undefined}>
            <Emo e={m.p.avatar} size={30} /> {m.p.name}
          </span>
        ))}
        {members.length > 7 && <span className="more">+{members.length - 7} more</span>}
      </div>
      {active && (
        <div className="ld-act">
          {showDice || rolling ? (
            <Dice v={s.dice} size={120} rolling={rolling} color={C.color} key={s.rolls} />
          ) : (
            <div className="ld-dice-wait" style={{ borderColor: C.color }}>
              🎲
            </div>
          )}
          {(s.phase === 'roll' || s.phase === 'pick') && s.endsAt > 0 && (
            <div className="ld-timer">
              <TimerBar startedAt={s.startedAt} endsAt={s.endsAt} now={now} paused={s.paused} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LudoTeams({ room, s }: { room: Room; s: LudoState }) {
  const cn = captainName(room);
  const meta = GAME_META.ludo;
  return (
    <div className="ld">
      <div className="bb-head">
        <h1>
          <Emo e="🎲" size={62} /> Ludo
        </h1>
        <div className="bb-headline">Pick your colour on your phone!</div>
        <div className="bb-clock off">
          <Emo e="👥" size={56} />
        </div>
      </div>
      <div className={'ld-pick n' + s.teams.length}>
        {s.teams.map((tm, i) => {
          const C = COLOURS[tm.c];
          const members = tm.members.map((id) => room.ctx.player(id)).filter(Boolean) as { name: string; avatar: string }[];
          return (
            <div key={i} className="ld-pcol" style={{ borderColor: C.color }}>
              <Emo e={C.emoji} size={90} />
              <h2 style={{ color: C.color }}>{teamName(tm)}</h2>
              <div className="ld-plist">
                {members.map((p, k) => (
                  <span key={k}>
                    <Emo e={p.avatar} size={36} /> {p.name}
                  </span>
                ))}
                {members.length === 0 && <p className="dim">🤖 The computer plays this colour</p>}
              </div>
            </div>
          );
        })}
      </div>
      <ul className="ld-rules">
        {meta.rules.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      <p className="ld-start">
        {cn ? (
          <>
            👑 Captain <b>{cn}</b> — tap <b>Start</b> on your phone when everyone has a colour
          </>
        ) : (
          <>Press OK on the TV remote to start</>
        )}
        {' · '}
        {s.settings.tokens === 4 ? 'Classic: 4 tokens each' : 'Quick: 2 tokens each'}
      </p>
    </div>
  );
}

const MEDALS = ['🥇', '🥈', '🥉', '4️⃣'];
const STARS = [7, 5, 3, 3];

function LudoFinal({ room, s }: { room: Room; s: LudoState }) {
  const w = s.teams[s.winner];
  const W = COLOURS[w.c];
  return (
    <div className="ld">
      <h1 className="ld-final-title" style={{ color: W.color }}>
        <Emo e={W.emoji} size={110} /> {teamName(w)} wins!
      </h1>
      <div className="ld-ranks">
        {s.ranks.map((ti, r) => {
          const tm = s.teams[ti];
          const C = COLOURS[tm.c];
          const members = tm.members.map((id) => room.ctx.player(id)).filter(Boolean) as { name: string; avatar: string }[];
          return (
            <div key={ti} className={'ld-rank' + (r === 0 ? ' win' : '')} style={{ borderColor: C.color }}>
              <Emo e={MEDALS[r]} size={64} />
              <span className="ld-rank-name" style={{ color: C.color }}>
                {teamName(tm)}
              </span>
              <span className="ld-rank-members">
                {members.slice(0, 8).map((p, k) => (
                  <Emo key={k} e={p.avatar} size={40} />
                ))}
                {members.length === 0 && '🤖'}
              </span>
              <span className="ld-rank-home">
                🏁 {homeCount(tm)}/{tm.tokens.length}
              </span>
              <span className="ld-rank-stars">{members.length ? `+⭐${STARS[Math.min(r, 3)]} each` : ''}</span>
            </div>
          );
        })}
      </div>
      <p className="final-hint">Captain — pick the next game on your phone! (TV remote: OK = lobby)</p>
    </div>
  );
}
