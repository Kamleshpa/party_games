import type { ReactNode } from 'react';
import type { Room } from '../../host/room';
import { fmt, secondsLeft, useNow } from '../../lib/hooks';
import { Emo } from '../../lib/Emo';
import { Avatar, PausedOverlay } from '../../tv/common';
import { GAME_META } from '../registry';
import { ranks } from '../common/quizRunner';
import { DECIDE_MS, bustChance, crowd, rowScore, straightBonus, type BustState } from './engine';
import { CardFace } from './cards';

const CARD_W = 150;
const ROW_W = 1760;

export function riskColor(r: number): string {
  if (r < 0.2) return '#06d6a0';
  if (r < 0.4) return '#ffd23f';
  if (r < 0.6) return '#ff9f1c';
  return '#ef476f';
}

export function BustTv({ room, s }: { room: Room; s: BustState }) {
  const now = useNow(150);
  const meta = GAME_META.bust;
  const secs = s.paused ? Math.ceil(s.pauseLeft / 1000) : secondsLeft(s.endsAt, now);

  if (s.phase === 'intro') {
    return (
      <div className="bb">
        <div className="qz-intro">
          <Emo e={meta.icon} size={170} className="wobble" />
          <h1 style={{ color: meta.accent }}>{meta.title}</h1>
          <p className="qz-tag">{meta.tagline}</p>
          <ul className="qz-rules">
            {meta.rules.map((r, i) => (
              <li key={i} style={{ animationDelay: 0.3 + i * 0.4 + 's' }}>
                {r}
              </li>
            ))}
          </ul>
          <div className="countdown">{s.paused ? '⏸' : secs}</div>
        </div>
        {s.paused && <PausedOverlay />}
      </div>
    );
  }
  if (s.phase === 'final') return <BustFinal room={room} s={s} />;

  const t = s.turn;
  const p = t ? room.ctx.player(t.pid) : undefined;
  const pts = t ? (t.status === 'in' ? rowScore(t) : t.pts) : 0;
  const straight = t && t.status !== 'bust' ? straightBonus(t) : 0;
  const risk = t && t.status === 'in' ? bustChance(t) : 0;
  const total = DECIDE_MS[s.settings.speed] || DECIDE_MS.normal;
  const frac = s.phase === 'decide' ? (s.paused ? 1 : Math.max(0, Math.min(1, (s.endsAt - now) / total))) : 0;

  let headline = '';
  if (p && t) {
    if (s.phase === 'turn') headline = `🎤 ${p.name}’s turn!`;
    else if (s.phase === 'flip') headline = '🥁 Flipping…';
    else if (s.phase === 'decide') headline = '💰 BANK it or 🃏 FLIP again?';
    else if (s.phase === 'result' && t.status === 'bust') headline = `💥 BUST! ${p.name} gets 0`;
    else if (s.phase === 'result') headline = t.auto ? `⏰ Time’s up! Banked ${fmt(t.pts)}` : `💰 ${p.name} banks ${fmt(t.pts)}!`;
  } else if (s.phase === 'standings') headline = `Round ${s.round} standings`;

  // face-down card while flipping, after the ones already showing
  const count = t ? t.cards.length + (s.phase === 'flip' ? 1 : 0) : 0;
  const step = count <= 1 || count * (CARD_W + 14) - 14 <= ROW_W ? CARD_W + 14 : Math.max(CARD_W * 0.35, (ROW_W - CARD_W) / (count - 1));
  const rowWidth = count ? (count - 1) * step + CARD_W : 0;

  return (
    <div className="bb">
      <div className="bb-head">
        <h1>
          <Emo e="🃏" size={60} /> Bank or Bust
        </h1>
        <span className="bb-round">
          Round <b>{Math.max(1, s.round)}</b>/{s.settings.turns}
        </span>
        <span className={'bb-headline' + (s.phase === 'result' && t && t.status === 'bust' ? ' boom' : '')} key={s.phase + ':' + s.round + ':' + s.ti + ':' + (t ? t.cards.length : 0)}>
          {headline}
        </span>
        <span className={'bb-clock' + (s.phase === 'decide' ? '' : ' off') + (s.phase === 'decide' && secs <= 5 ? ' hot' : '')}>
          {s.phase === 'decide' ? (s.paused ? '⏸' : secs) : '🃏'}
        </span>
      </div>
      <div className="bb-timer">
        <div style={{ width: frac * 100 + '%' }} />
      </div>

      {t && p && (
        <div className={'bb-spot st-' + t.status + ' ph-' + s.phase} style={{ borderColor: p.color }}>
          <div className="bb-spot-top">
            <Avatar p={p} size={150} />
            <div className="bb-spot-who">
              <h2 style={{ color: p.color }}>{p.name}</h2>
              <span>
                Total <b>{fmt(s.totals[t.pid] || 0)}</b>
              </span>
            </div>
            <div className="bb-spot-score">
              <div className={'bb-big st-' + t.status}>
                {t.status === 'bust' ? (
                  '💥 0'
                ) : (
                  <>
                    {t.status === 'banked' && <Emo e="💰" size={84} />}
                    {fmt(pts)}
                    <small> pts</small>
                  </>
                )}
              </div>
              <div className="bb-chips">
                {t.charm && t.status === 'in' && <span className="bb-chip charm">🍀 Bust shield</span>}
                {t.fire && t.status !== 'bust' && <span className="bb-chip fire">🔥 Double</span>}
                {straight > 0 && <span className="bb-chip straight">📈 Straight +{straight}</span>}
              </div>
            </div>
          </div>

          <div className="bb-spot-cards">
            <div className="bb-hand" style={{ width: rowWidth }}>
              {t.cards.map((c, i) => (
                <CardFace key={i} c={c} w={CARD_W} style={{ left: i * step, zIndex: i }} />
              ))}
              {s.phase === 'flip' && (
                <div className="bb-back big shake" style={{ left: t.cards.length * step, zIndex: 40 }}>
                  ?
                </div>
              )}
            </div>
            {s.phase === 'turn' && (
              <div className="bb-callout">
                <Emo e="🎤" size={90} /> {p.name}, you’re up!
              </div>
            )}
            {s.phase === 'result' && (
              <div className={'bb-stamp ' + (t.status === 'bust' ? 'bust' : 'bank')}>
                {t.status === 'bust' ? 'BUST!' : t.auto ? `TIME’S UP · +${fmt(t.pts)}` : `BANKED +${fmt(t.pts)}`}
              </div>
            )}
          </div>

          {t.status === 'in' && t.cards.length > 0 && (
            <div className="bb-risk">
              <span>
                Bust risk on the next card: <b style={{ color: riskColor(risk) }}>{t.charm ? 'shielded 🍀' : Math.round(risk * 100) + '%'}</b>
              </span>
              <div className="bar">
                <div style={{ width: (t.charm ? 0 : Math.min(100, risk * 100)) + '%', background: riskColor(risk) }} />
              </div>
            </div>
          )}
        </div>
      )}

      {s.phase !== 'standings' && (
        <div className="bb-bottom">
          <Crowd room={room} s={s} />
          <Side room={room} s={s} />
        </div>
      )}

      {s.phase === 'standings' && <Standings room={room} s={s} secs={secs} />}
      {s.paused && <PausedOverlay />}
    </div>
  );
}

function Crowd({ room, s }: { room: Room; s: BustState }) {
  const c = crowd(s);
  const n = c.flip.length + c.bank.length;
  const bar = (label: ReactNode, ids: string[], cls: string) => (
    <div className={'bb-vote ' + cls}>
      <span className="bb-vote-label">{label}</span>
      <div className="bb-vote-bar">
        <div style={{ width: (n ? (ids.length / n) * 100 : 0) + '%' }} />
        <span className="bb-vote-who">
          {ids.slice(0, 12).map((id) => {
            const p = room.ctx.player(id);
            return p ? <Emo key={id} e={p.avatar} size={40} /> : null;
          })}
        </span>
      </div>
      <b>{ids.length}</b>
    </div>
  );
  return (
    <div className="bb-crowd">
      <h3>
        <Emo e="📣" size={40} /> The crowd says…
      </h3>
      {bar('🃏 FLIP IT', c.flip, 'flip')}
      {bar('💰 BANK IT', c.bank, 'bank')}
      <p>
        {s.phase === 'decide'
          ? n
            ? ''
            : 'Everyone else: shout FLIP IT or BANK IT from your phone!'
          : s.phase === 'flip'
            ? 'Votes open when the next card lands'
            : s.phase === 'turn'
              ? 'Get ready to shout from your phone!'
              : ''}
      </p>
    </div>
  );
}

function Side({ room, s }: { room: Room; s: BustState }) {
  const upNext = s.order.slice(s.ti + 1).filter((id) => room.ctx.player(id)).slice(0, 4);
  const played = Object.keys(s.played).filter((id) => room.ctx.player(id));
  const r = ranks(s.totals, played);
  const top = played.slice().sort((a, b) => r[a] - r[b]).slice(0, 4);
  return (
    <div className="bb-sidebox">
      <div className="bb-next">
        <h3>Up next</h3>
        {upNext.length === 0 ? (
          <p className="dim">{s.round >= s.settings.turns ? 'Last turn of the game!' : 'Last turn this round'}</p>
        ) : (
          upNext.map((id, i) => {
            const p = room.ctx.player(id)!;
            return (
              <span key={id} className="bb-next-chip" style={{ borderColor: p.color, opacity: 1 - i * 0.15 }}>
                <Emo e={p.avatar} size={36} /> {p.name}
              </span>
            );
          })
        )}
      </div>
      <div className="bb-mini">
        <h3>Leaderboard</h3>
        {top.length === 0 && <p className="dim">No points yet</p>}
        {top.map((id) => {
          const p = room.ctx.player(id)!;
          return (
            <div key={id} className="bb-mini-row">
              <span className="bb-rank">{r[id]}</span>
              <Emo e={p.avatar} size={36} />
              <span className="bb-mini-name" style={{ color: p.color }}>
                {p.name}
              </span>
              <b>{fmt(s.totals[id] || 0)}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Standings({ room, s, secs }: { room: Room; s: BustState; secs: number }) {
  const ids = Object.keys(s.totals).filter((id) => room.ctx.player(id) && (s.played[id] || s.order.indexOf(id) >= 0));
  const r = ranks(s.totals, ids);
  const sorted = ids.slice().sort((a, b) => r[a] - r[b]);
  const cols = sorted.length > 10 ? [sorted.slice(0, 10), sorted.slice(10, 20)] : [sorted];
  const best = s.best ? room.ctx.player(s.best.pid) : undefined;
  const last = s.round + 1 >= s.settings.turns;
  return (
    <div className="bb-results">
      <h1>
        <Emo e="📊" size={64} /> Round {s.round} standings
      </h1>
      <div className="bb-res-cols">
        {cols.map((col, ci) => (
          <div key={ci} className="bb-res-col">
            {col.map((id, i) => {
              const p = room.ctx.player(id)!;
              const got = (s.history[id] || [])[s.round - 1];
              return (
                <div key={id} className="bb-res-row" style={{ animationDelay: (ci * 10 + i) * 0.05 + 's' }}>
                  <span className="bb-rank">{r[id]}</span>
                  <Emo e={p.avatar} size={44} />
                  <span className="bb-res-name" style={{ color: p.color }}>
                    {p.name}
                  </span>
                  <span className="bb-res-got">{got === undefined ? '' : got > 0 ? '+' + fmt(got) : '💥 0'}</span>
                  <b>{fmt(s.totals[id] || 0)}</b>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="bb-res-foot">
        {best && (
          <span>
            🏆 Biggest bank: <b>{best.name}</b> +{fmt(s.best!.pts)}
          </span>
        )}
        <span>
          {last ? 'Final round' : `Round ${s.round + 1}`} in {secs}… lowest score goes first!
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
  const best = s.best ? room.ctx.player(s.best.pid) : undefined;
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
        {best && (
          <p className="final-hint">
            🏆 Biggest bank of the game: <b style={{ color: best.color }}>{best.name}</b> +{fmt(s.best!.pts)}
          </p>
        )}
        <p className="final-hint">Captain — pick the next game on your phone! (TV remote: OK = lobby)</p>
      </div>
    </div>
  );
}
