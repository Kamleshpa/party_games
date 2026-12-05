import type { ReactNode } from 'react';
import type { Room } from '../../host/room';
import type { Player } from '../types';
import { fmt, secondsLeft, useNow } from '../../lib/hooks';
import { Emo } from '../../lib/Emo';
import { Avatar, PausedOverlay } from '../../tv/common';
import { GAME_META } from '../registry';
import { ranks } from '../common/quizRunner';
import { DECIDE_MS, LAST_BONUS, inPids, rowScore, type BustState, type Row } from './engine';
import { CardFace } from './cards';

interface Layout {
  cols: number;
  rows: number;
  cw: number;
  av: number;
  wide: boolean;
}

const GRID_W = 1800;
const GRID_H = 820;
const GAP = 16;

function layoutFor(n: number): Layout {
  if (n <= 4) return { cols: 1, rows: 4, cw: 108, av: 110, wide: true };
  if (n <= 8) return { cols: 2, rows: 4, cw: 78, av: 92, wide: true };
  if (n <= 12) return { cols: 3, rows: 4, cw: 60, av: 62, wide: false };
  return { cols: 4, rows: 5, cw: 48, av: 50, wide: false };
}

/** Fan the cards out so a long row still fits: later cards overlap the earlier ones. */
function fan(count: number, cw: number, room: number): number {
  const step = cw + 8;
  if (count <= 1 || count * step - 8 <= room) return step;
  return Math.max(cw * 0.3, (room - cw) / (count - 1));
}

function names(room: Room, pids: string[]): string {
  const ns = pids.map((id) => {
    const p = room.ctx.player(id);
    return p ? p.name : '?';
  });
  if (ns.length > 3) return `${ns.length} players`;
  return ns.join(', ');
}

export function BustTv({ room, s }: { room: Room; s: BustState }) {
  const now = useNow(150);
  const meta = GAME_META.bust;

  if (s.phase === 'intro') {
    return (
      <div className="bb">
        <div className="qz-intro">
          <Emo e={meta.icon} size={180} className="wobble" />
          <h1 style={{ color: meta.accent }}>{meta.title}</h1>
          <p className="qz-tag">{meta.tagline}</p>
          <ul className="qz-rules">
            {meta.rules.map((r, i) => (
              <li key={i} style={{ animationDelay: 0.3 + i * 0.4 + 's' }}>
                {r}
              </li>
            ))}
          </ul>
          <div className="countdown">{s.paused ? '⏸' : secondsLeft(s.endsAt, now)}</div>
        </div>
        {s.paused && <PausedOverlay />}
      </div>
    );
  }
  if (s.phase === 'final') return <BustFinal room={room} s={s} />;

  const shown = room.s.players.filter((p) => s.rows[p.id] || p.connected || p.bot);
  const L = layoutFor(shown.length);
  const colW = (GRID_W - (L.cols - 1) * GAP) / L.cols;
  const rowH = (GRID_H - (L.rows - 1) * GAP) / L.rows;
  const cardRoom = L.wide ? colW - (L.av + 60) - 170 - 44 : colW - 36;
  const secs = s.paused ? Math.ceil(s.pauseLeft / 1000) : secondsLeft(s.endsAt, now);
  const last = s.lastPid ? room.ctx.player(s.lastPid) : undefined;
  const ins = inPids(s);

  let headline: string;
  if (s.phase === 'round') headline = `🔀 Shuffling… round ${s.round} is coming`;
  else if (s.phase === 'results') headline = `Round ${s.round} done!`;
  else if (s.phase === 'flip' && s.news.busts.length) headline = `💥 BUST! ${names(room, s.news.busts)}`;
  else if (s.phase === 'flip' && s.news.saves.length) headline = `🍀 Saved by the charm: ${names(room, s.news.saves)}`;
  else if (last && ins.length === 1) headline = `🏆 Last one flipping: ${last.name} — bank for +${LAST_BONUS}!`;
  else if (s.phase === 'flip') headline = '🃏 Cards are out!';
  else if (ins.length === 0) headline = 'Everyone’s done!';
  else headline = `💰 BANK now — next card in ${secs}…`;

  const total = DECIDE_MS[s.settings.speed] || DECIDE_MS.normal;
  const frac = s.phase === 'decide' && !s.paused ? Math.max(0, Math.min(1, (s.endsAt - now) / total)) : s.phase === 'decide' ? 1 : 0;

  return (
    <div className="bb">
      <div className="bb-head">
        <h1>
          <Emo e="🃏" size={60} /> Bank or Bust
        </h1>
        <span className="bb-round">
          Round <b>{Math.max(1, s.round)}</b>/{s.settings.rounds}
        </span>
        <span className={'bb-headline' + (s.phase === 'flip' && s.news.busts.length ? ' boom' : '')} key={s.phase + ':' + s.round + ':' + s.flip + ':' + (s.lastPid || '')}>
          {headline}
        </span>
        <span className="bb-still">{(s.phase === 'decide' || s.phase === 'flip') && ins.length > 1 ? `${ins.length} still flipping` : ''}</span>
        <span className={'bb-clock' + (s.phase === 'decide' ? '' : ' off') + (s.phase === 'decide' && secs <= 3 ? ' hot' : '')}>
          {s.phase === 'decide' ? (s.paused ? '⏸' : secs) : '🃏'}
        </span>
      </div>
      <div className="bb-timer">
        <div style={{ width: frac * 100 + '%' }} />
      </div>

      <div
        className={'bb-grid' + (L.wide ? ' wide' : ' stack')}
        style={{ gridTemplateColumns: `repeat(${L.cols}, ${colW}px)`, gridAutoRows: rowH + 'px' }}
      >
        {shown.map((p) => (
          <Tile key={p.id} p={p} s={s} row={s.rows[p.id]} L={L} cardRoom={cardRoom} />
        ))}
      </div>

      {s.phase === 'round' && <RoundBanner s={s} />}
      {s.phase === 'results' && <Results room={room} s={s} now={now} />}
      {s.paused && <PausedOverlay />}
    </div>
  );
}

function Tile({ p, s, row, L, cardRoom }: { p: Player; s: BustState; row?: Row; L: Layout; cardRoom: number }) {
  const total = s.totals[p.id] || 0;
  if (!row) {
    return (
      <div className="bb-tile wait">
        <div className="bb-who">
          <Avatar p={p} size={L.av} dim />
          <span className="bb-name" style={{ color: p.color }}>
            {p.name}
          </span>
        </div>
        <span className="bb-waitmsg">joins next round 👀</span>
      </div>
    );
  }
  const step = fan(row.cards.length, L.cw, cardRoom);
  const isLast = s.lastPid === p.id && (row.status === 'in' || row.last);
  const pts = row.status === 'in' ? rowScore(row) : row.pts;
  const cls = 'bb-tile st-' + row.status + (isLast ? ' last' : '') + (row.ready && row.status === 'in' ? ' ready' : '');
  const badge = row.status === 'banked' ? '💰' : row.ready && row.status === 'in' ? '⚡' : undefined;

  const cards = (
    <div className="bb-cards" style={{ height: Math.round(L.cw * 1.38) + 8 }}>
      {row.cards.map((c, i) => (
        <CardFace key={i} c={c} w={L.cw} style={{ left: i * step, zIndex: i }} />
      ))}
      {row.cards.length === 0 && <span className="bb-empty">dealing…</span>}
    </div>
  );

  const score = (
    <div className="bb-score">
      {row.status === 'bust' ? (
        <span className="bb-pts bust">💥 BUST</span>
      ) : row.status === 'banked' ? (
        <span className="bb-pts banked">
          💰 {fmt(pts)}
          {row.last && <small> 🏆+{LAST_BONUS}</small>}
        </span>
      ) : (
        <span className="bb-pts">
          {fmt(pts)} <small>pts</small>
        </span>
      )}
      <span className="bb-badges">
        {row.charm && <Emo e="🍀" size={L.wide ? 40 : 28} />}
        {row.fire && <Emo e="🔥" size={L.wide ? 40 : 28} />}
      </span>
    </div>
  );

  if (L.wide) {
    return (
      <div className={cls} style={{ borderColor: isLast ? undefined : p.color + '66' }}>
        <div className="bb-who" style={{ width: L.av + 40 }}>
          <Avatar p={p} size={L.av} badge={badge} />
          <span className="bb-name" style={{ color: p.color }}>
            {p.name}
          </span>
        </div>
        {cards}
        <div className="bb-side">
          {score}
          <span className="bb-total">Total {fmt(total)}</span>
        </div>
        {isLast && row.status === 'in' && <span className="bb-ribbon">🏆 Last one flipping</span>}
      </div>
    );
  }
  return (
    <div className={cls} style={{ borderColor: isLast ? undefined : p.color + '66' }}>
      <div className="bb-top">
        <Avatar p={p} size={L.av} />
        <span className="bb-name" style={{ color: p.color }}>
          {p.name}
          <small>Total {fmt(total)}</small>
        </span>
        {score}
      </div>
      {cards}
      {isLast && row.status === 'in' && <span className="bb-ribbon">🏆 Last one flipping</span>}
    </div>
  );
}

function RoundBanner({ s }: { s: BustState }) {
  return (
    <div className="bb-banner">
      <div className="bb-backs">
        {[-12, 0, 12].map((deg, i) => (
          <div key={i} style={{ transform: `rotate(${deg}deg)` }}>
            <div className="bb-back" style={{ animationDelay: i * 0.15 + 's' }}>
              ?
            </div>
          </div>
        ))}
      </div>
      <h1>Round {s.round}</h1>
      <p>{s.round === s.settings.rounds ? 'Last round — go big or go home! 🔥' : `of ${s.settings.rounds} · get ready to flip!`}</p>
    </div>
  );
}

function Results({ room, s, now }: { room: Room; s: BustState; now: number }) {
  const dealt = Object.keys(s.rows).filter((id) => room.ctx.player(id));
  const byRound = dealt.slice().sort((a, b) => s.rows[b].pts - s.rows[a].pts || (s.totals[b] || 0) - (s.totals[a] || 0)).slice(0, 10);
  const played = Object.keys(s.played).filter((id) => room.ctx.player(id));
  const r = ranks(s.totals, played);
  const board = played.slice().sort((a, b) => r[a] - r[b]).slice(0, 10);
  const lastWin = dealt.find((id) => s.rows[id].last);
  const busts = dealt.filter((id) => s.rows[id].status === 'bust').length;
  const final = s.round >= s.settings.rounds;
  const left = s.paused ? Math.ceil(s.pauseLeft / 1000) : secondsLeft(s.endsAt, now);
  const line = (id: string, value: ReactNode, i: number, rank?: number) => {
    const p = room.ctx.player(id)!;
    return (
      <div key={id} className="bb-res-row" style={{ animationDelay: i * 0.06 + 's' }}>
        {rank !== undefined && <span className="bb-rank">{rank}</span>}
        <Emo e={p.avatar} size={44} />
        <span className="bb-res-name" style={{ color: p.color }}>
          {p.name}
        </span>
        <b>{value}</b>
      </div>
    );
  };
  return (
    <div className="bb-results">
      <h1>
        <Emo e="📊" size={64} /> Round {s.round} results
      </h1>
      <div className="bb-res-cols">
        <div className="bb-res-col">
          <h2>This round</h2>
          {byRound.map((id, i) => {
            const row = s.rows[id];
            return line(id, row.status === 'bust' ? '💥 0' : '+' + fmt(row.pts) + (row.last ? ' 🏆' : ''), i);
          })}
        </div>
        <div className="bb-res-col">
          <h2>Leaderboard</h2>
          {board.map((id, i) => line(id, fmt(s.totals[id] || 0), i, r[id]))}
        </div>
      </div>
      <p className="bb-res-foot">
        {lastWin && (
          <span>
            🏆 Last one flipping: <b>{room.ctx.player(lastWin)!.name}</b> +{LAST_BONUS}
          </span>
        )}
        <span>💥 {busts === 0 ? 'Nobody bust!' : busts === 1 ? '1 bust' : `${busts} busts`}</span>
        <span>
          {final ? 'Final scores' : `Round ${s.round + 1}`} in {left}…
        </span>
      </p>
    </div>
  );
}

function BustFinal({ room, s }: { room: Room; s: BustState }) {
  const pids = Object.keys(s.played).filter((id) => room.ctx.player(id));
  const r = ranks(s.totals, pids);
  const sorted = pids.slice().sort((a, b) => r[a] - r[b]);
  const top = sorted.slice(0, 3);
  const rest = sorted.slice(3, 14);
  const order = [top[1], top[0], top[2]];
  const heights = [220, 290, 170];
  const medals = ['🥈', '🥇', '🥉'];
  return (
    <div className="bb">
      <div className="podium-wrap">
        <h1>
          <Emo e="🃏" size={86} /> Bank or Bust champions
        </h1>
        <div className="podium">
          {order.map((pid, i) => {
            const p = pid ? room.ctx.player(pid) : undefined;
            if (!p) return <div key={i} className="pod empty" />;
            return (
              <div key={pid} className={'pod pod-' + i} style={{ animationDelay: [0.8, 1.6, 0.2][i] + 's' }}>
                <Avatar p={p} size={i === 1 ? 170 : 130} crown={i === 1} />
                <div className="pod-name" style={{ color: p.color }}>
                  {p.name}
                </div>
                <div className="pod-score">{fmt(s.totals[pid] || 0)} pts</div>
                <div className="pod-block" style={{ height: heights[i], borderColor: p.color }}>
                  <span>{medals[i]}</span>
                  <small>+⭐{s.stars[pid] || 0}</small>
                </div>
              </div>
            );
          })}
        </div>
        {rest.length > 0 && (
          <div className="rest">
            {rest.map((pid) => {
              const p = room.ctx.player(pid)!;
              return (
                <span key={pid}>
                  {r[pid]}. <Emo e={p.avatar} size={36} /> {p.name} <b>{fmt(s.totals[pid] || 0)}</b>
                </span>
              );
            })}
          </div>
        )}
        <p className="final-hint">Captain — pick the next game on your phone! (TV remote: OK = lobby)</p>
      </div>
    </div>
  );
}
