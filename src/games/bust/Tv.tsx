import type { ReactNode } from 'react';
import type { Room } from '../../host/room';
import { fmt, secondsLeft, useNow } from '../../lib/hooks';
import { Emo } from '../../lib/Emo';
import { Avatar, PausedOverlay } from '../../tv/common';
import { GAME_META } from '../registry';
import { ranks } from '../common/quizRunner';
import { DECIDE_MS, bustChance, crowd, decider, rowScore, uniqueCount, hasX2, plusTotal, type BustState, type Card, type Ev, type Act } from './engine';
import { ACT_INFO, CardFace, aCard, cardName } from './cards';

const CARD_W = 128;
const ROW_W = 1040;
/** Events where the card just flipped is an action card that doesn't stay in the row. */
const DRAWN = ['lock', 'dare', 'extra', 'held', 'pick', 'cloverlost'];

export function riskColor(r: number): string {
  if (r < 0.2) return '#06d6a0';
  if (r < 0.4) return '#ffd23f';
  if (r < 0.6) return '#ff9f1c';
  return '#ef476f';
}

function nameOf(room: Room, id?: string | null): string {
  const p = id ? room.ctx.player(id) : undefined;
  return p ? p.name : '';
}

function evText(room: Room, ev: Ev): string {
  const who = nameOf(room, ev.pid);
  const by = nameOf(room, ev.by);
  const card = ev.v !== undefined ? cardName(ev.v) : '';
  switch (ev.k) {
    case 'num':
      return `${who} flips ${aCard(ev.v!)}`;
    case 'mod':
      return `${card} for ${who}!`;
    case 'clover':
      return `🍀 ${who} gets a Lucky Clover`;
    case 'saved':
      return `🍀 Saved! ${who} stays in`;
    case 'bust':
      return `💥 BUST! ${who} gets 0`;
    case 'seven':
      return `🎉 LUCKY 7! ${who} +15`;
    case 'lock':
    case 'dare':
    case 'extra':
    case 'pick':
      return `${who} flips ${aCard(ev.v!)}!`;
    case 'held':
      return `${card}: played after the 3 cards`;
    case 'bank':
      return `💰 ${who} banks ${fmt(ev.pts || 0)}`;
    case 'locked':
      return ev.by === ev.pid ? `🔒 ${who} locks in ${fmt(ev.pts || 0)}` : `🔒 ${by} locks in ${who}!`;
    case 'dared':
      return ev.by === ev.pid ? `🎯 ${who} takes the dare!` : `🎯 ${by} dares ${who}!`;
    case 'given':
      return `🍀 ${by} gives ${who} a clover`;
    case 'cloverlost':
      return '🍀 Nobody can take the clover';
  }
  return '';
}

function headline(room: Room, s: BustState): string {
  switch (s.phase) {
    case 'deal':
      return `🃏 Round ${s.round}: dealing everyone in`;
    case 'flip': {
      const f = s.flip;
      if (!f) return '';
      if (f.why === 'deal') return `🃏 Dealing to ${nameOf(room, f.pid)}`;
      if (f.why === 'dare' && s.dare) return `🎯 ${nameOf(room, f.pid)}: card ${4 - s.dare.left} of 3`;
      return `🥁 ${nameOf(room, f.pid)} flips…`;
    }
    case 'decide':
      return `🎤 ${nameOf(room, decider(s))}: FLIP or BANK?`;
    case 'target': {
      const p = s.pick;
      if (!p) return '';
      const what = p.card === 'lock' ? 'who to lock in' : p.card === 'dare' ? 'who takes 3 cards' : 'who gets the clover';
      return `${ACT_INFO[p.card].e} ${nameOf(room, p.from)} picks ${what}`;
    }
    case 'shown':
      return s.ev ? evText(room, s.ev) : '';
    case 'roundend':
      return `🏁 Round ${s.round} over!`;
  }
  return '';
}

export function BustTv({ room, s }: { room: Room; s: BustState }) {
  const now = useNow(150);
  const meta = GAME_META.bust;
  const secs = s.paused ? Math.ceil(s.pauseLeft / 1000) : secondsLeft(s.endsAt, now);

  if (s.phase === 'intro') {
    return (
      <div className="bb">
        <div className="qz-intro">
          <Emo e={meta.icon} size={150} className="wobble" />
          <h1 style={{ color: meta.accent }}>{meta.title}</h1>
          <p className="qz-tag">{meta.tagline}</p>
          <ul className="qz-rules">
            {meta.rules.map((r, i) => (
              <li key={i} style={{ animationDelay: 0.3 + i * 0.4 + 's' }}>
                {r}
              </li>
            ))}
            <li style={{ animationDelay: 0.3 + meta.rules.length * 0.4 + 's' }}>
              🏁 First to <b>{s.settings.target}</b> points wins!
            </li>
          </ul>
          <div className="countdown">{s.paused ? '⏸' : secs}</div>
        </div>
        {s.paused && <PausedOverlay />}
      </div>
    );
  }
  if (s.phase === 'final') return <BustFinal room={room} s={s} />;

  const timed = s.phase === 'decide' || s.phase === 'target';
  const total = DECIDE_MS[s.settings.speed] || DECIDE_MS.normal;
  const frac = timed ? (s.paused ? 1 : Math.max(0, Math.min(1, (s.endsAt - now) / total))) : 0;
  const hl = headline(room, s);
  const bad = s.phase === 'shown' && s.ev && s.ev.k === 'bust';

  return (
    <div className="bb">
      <div className="bb-head">
        <h1>
          <Emo e="🃏" size={56} /> Bank or Bust
        </h1>
        <span className="bb-round">
          Round <b>{Math.max(1, s.round)}</b>
        </span>
        <span className="bb-round">
          <Emo e="🏁" size={32} /> <b>{s.settings.target}</b>
        </span>
        <span className={'bb-headline' + (bad ? ' boom' : '')} key={hl}>
          {hl}
        </span>
        <span className={'bb-clock' + (timed ? '' : ' off') + (timed && secs <= 5 ? ' hot' : '')}>{timed ? (s.paused ? '⏸' : secs) : '🃏'}</span>
      </div>
      <div className="bb-timer">
        <div style={{ width: frac * 100 + '%' }} />
      </div>

      <Spot room={room} s={s} />
      <Crowd room={room} s={s} />
      <Table room={room} s={s} />

      {s.phase === 'standings' && <Standings room={room} s={s} secs={secs} />}
      {s.paused && <PausedOverlay />}
    </div>
  );
}

function Spot({ room, s }: { room: Room; s: BustState }) {
  const r = s.focus ? s.rows[s.focus] : undefined;
  const p = s.focus ? room.ctx.player(s.focus) : undefined;
  if (s.phase === 'deal' || !r || !p) {
    return (
      <div className="bb-spot bb-spot-deal">
        <Emo e="🃏" size={150} className="wobble" />
        <h2>Round {s.round}</h2>
        <p>
          {s.order.length} players · first to <b>{s.settings.target}</b>
        </p>
      </div>
    );
  }
  const ev = s.ev && s.ev.pid === s.focus ? s.ev : null;
  const pts = r.status === 'in' ? rowScore(r) : r.pts;
  const risk = r.status === 'in' ? bustChance(r, s.pile) : 0;
  const drawn = ev && DRAWN.indexOf(ev.k) >= 0 && ev.v !== undefined ? ev.v : undefined;
  const flipping = s.phase === 'flip' && s.flip && s.flip.pid === s.focus;
  const shown: { c: Card; cls?: string }[] = r.cards.map((c) => ({ c }));
  if (drawn !== undefined) shown.push({ c: { v: drawn }, cls: 'drawn' });
  const count = shown.length + (flipping ? 1 : 0);
  const step = count <= 1 || count * (CARD_W + 12) - 12 <= ROW_W ? CARD_W + 12 : Math.max(CARD_W * 0.3, (ROW_W - CARD_W) / (count - 1));
  const rowWidth = count ? (count - 1) * step + CARD_W : 0;
  const dare = s.dare && s.dare.pid === s.focus ? s.dare : null;
  const plus = plusTotal(r);

  let stamp: ReactNode = null;
  if (s.phase === 'shown' && ev) {
    if (ev.k === 'bust') stamp = <div className="bb-stamp bust">BUST!</div>;
    else if (ev.k === 'seven') stamp = <div className="bb-stamp bank">LUCKY 7!</div>;
    else if (ev.k === 'bank') stamp = <div className="bb-stamp bank">{r.auto ? 'TIME’S UP' : 'BANKED'} +{fmt(r.pts)}</div>;
    else if (ev.k === 'locked') stamp = <div className="bb-stamp lock">LOCKED IN +{fmt(r.pts)}</div>;
    else if (ev.k === 'dared') stamp = <div className="bb-stamp dare">TRIPLE DARE!</div>;
  }

  let callout: ReactNode = null;
  if (s.phase === 'target' && s.pick && s.pick.from === s.focus) {
    const what = s.pick.card === 'lock' ? 'Who gets locked in?' : s.pick.card === 'dare' ? 'Who must flip 3 cards?' : 'Who gets the spare clover?';
    callout = (
      <div className="bb-callout small">
        <Emo e={ACT_INFO[s.pick.card as Act].e} size={64} /> {what} {p.name} picks on their phone…
      </div>
    );
  }

  return (
    <div className={'bb-spot st-' + r.status + ' ph-' + s.phase} style={{ borderColor: p.color }}>
      <div className="bb-spot-top">
        <Avatar p={p} size={130} />
        <div className="bb-spot-who">
          <h2 style={{ color: p.color }}>{p.name}</h2>
          <span>
            Total <b>{fmt(s.totals[r.pid] || 0)}</b> · {uniqueCount(r)} of 7 numbers
          </span>
        </div>
        <div className="bb-spot-score">
          <div className={'bb-big st-' + r.status}>
            {r.status === 'bust' ? (
              '💥 0'
            ) : (
              <>
                {r.status === 'banked' && <Emo e="💰" size={76} />}
                {r.status === 'locked' && <Emo e="🔒" size={76} />}
                {fmt(pts)}
                <small> pts</small>
              </>
            )}
          </div>
          <div className="bb-chips">
            {s.phase === 'roundend' && <span className="bb-chip best">👑 Best this round</span>}
            {r.seven && <span className="bb-chip seven">🎉 Lucky 7 +15</span>}
            {dare && <span className="bb-chip dare">🎯 {dare.left} left</span>}
            {r.clover && r.status === 'in' && <span className="bb-chip charm">🍀 Clover</span>}
            {hasX2(r) && r.status !== 'bust' && <span className="bb-chip fire">×2</span>}
            {plus > 0 && r.status !== 'bust' && <span className="bb-chip plus">+{plus}</span>}
          </div>
        </div>
      </div>

      <div className="bb-spot-cards">
        <div className="bb-hand" style={{ width: rowWidth }}>
          {shown.map((x, i) => (
            <CardFace key={i + ':' + String(x.c.v)} c={x.c} w={CARD_W} cls={x.cls} style={{ left: i * step, zIndex: i }} />
          ))}
          {flipping && (
            <div className="bb-back big shake" style={{ left: shown.length * step, zIndex: 40 }}>
              ?
            </div>
          )}
        </div>
        {callout}
        {stamp}
      </div>

      {r.status === 'in' && r.cards.length > 0 && (
        <div className="bb-risk">
          <span>
            Bust risk on the next card: <b style={{ color: riskColor(risk) }}>{r.clover ? 'shielded 🍀' : Math.round(risk * 100) + '%'}</b>
          </span>
          <div className="bar">
            <div style={{ width: (r.clover ? 0 : Math.min(100, risk * 100)) + '%', background: riskColor(risk) }} />
          </div>
        </div>
      )}
    </div>
  );
}

function Crowd({ room, s }: { room: Room; s: BustState }) {
  const c = crowd(s);
  const n = c.flip.length + c.bank.length;
  const live = s.phase === 'decide';
  const bar = (label: ReactNode, ids: string[], cls: string) => (
    <div className={'bb-vote ' + cls}>
      <span className="bb-vote-label">{label}</span>
      <div className="bb-vote-bar">
        <div style={{ width: (live && n ? (ids.length / n) * 100 : 0) + '%' }} />
        <span className="bb-vote-who">
          {(live ? ids : []).slice(0, 14).map((id) => {
            const p = room.ctx.player(id);
            return p ? <Emo key={id} e={p.avatar} size={40} /> : null;
          })}
        </span>
      </div>
      <b>{live ? ids.length : 0}</b>
    </div>
  );
  let note = '';
  if (live) note = n ? '' : 'Everyone else: shout FLIP IT or BANK IT from your phone!';
  else if (s.phase === 'target') note = 'Waiting for a pick…';
  else if (s.phase === 'deal' || (s.flip && s.flip.why === 'deal')) note = 'Dealing one card to everyone first';
  else if (s.dare) note = `🎯 ${nameOf(room, s.dare.pid)} must flip ${s.dare.left} more`;
  else if (s.phase === 'roundend') note = 'Scores are in!';
  return (
    <div className="bb-crowd">
      <h3>
        <Emo e="📣" size={40} /> The crowd says…
      </h3>
      {bar('🃏 FLIP IT', c.flip, 'flip')}
      {bar('💰 BANK IT', c.bank, 'bank')}
      <p>{note}</p>
    </div>
  );
}

function Table({ room, s }: { room: Room; s: BustState }) {
  const ids = s.order.filter((id) => s.rows[id] && room.ctx.player(id));
  const n = ids.length || 1;
  const rowH = Math.min(66, Math.floor(760 / n));
  const cw = Math.max(14, Math.round(rowH * 0.5));
  const space = 296;
  const cur = decider(s);
  const left = ids.filter((id) => s.rows[id].status === 'in').length;
  return (
    <div className="bb-table">
      <h3>
        This round <span>{left ? `${left} still in` : 'all done'}</span>
      </h3>
      {ids.map((id) => {
        const r = s.rows[id];
        const p = room.ctx.player(id)!;
        const pts = r.status === 'in' ? rowScore(r) : r.pts;
        const k = r.cards.length;
        const step = k <= 1 ? cw + 3 : Math.min(cw + 3, (space - cw) / (k - 1));
        const icon = r.status === 'bust' ? '💥' : r.status === 'locked' ? '🔒' : r.status === 'banked' ? '💰' : '';
        return (
          <div
            key={id}
            className={'bb-trow st-' + r.status + (id === cur ? ' cur' : '') + (id === s.focus ? ' focus' : '')}
            style={{ height: rowH - 6, borderColor: id === cur || id === s.focus ? p.color : undefined }}
          >
            <Emo e={p.avatar} size={Math.round(rowH * 0.58)} />
            <div className="bb-tname">
              <b style={{ color: p.color }}>{p.name}</b>
              {rowH >= 44 && <small>{fmt(s.totals[id] || 0)} total</small>}
            </div>
            <div className="bb-tcards" style={{ width: space }}>
              {r.cards.map((c, i) => (
                <CardFace key={i} c={c} w={cw} cls="mini" style={{ marginRight: i < k - 1 ? step - cw : 0 }} />
              ))}
            </div>
            <span className="bb-tpts">
              {icon && <Emo e={icon} size={Math.round(rowH * 0.42)} />}
              {r.status === 'bust' ? '0' : fmt(pts)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Standings({ room, s, secs }: { room: Room; s: BustState; secs: number }) {
  const ids = Object.keys(s.totals).filter((id) => room.ctx.player(id) && s.played[id]);
  const r = ranks(s.totals, ids);
  const sorted = ids.slice().sort((a, b) => r[a] - r[b]);
  const cols = sorted.length > 10 ? [sorted.slice(0, 10), sorted.slice(10, 20)] : [sorted];
  const best = s.best ? room.ctx.player(s.best.pid) : undefined;
  return (
    <div className="bb-results">
      <h1>
        <Emo e="📊" size={64} /> Scores after round {s.round}
      </h1>
      <div className="bb-res-cols">
        {cols.map((col, ci) => (
          <div key={ci} className="bb-res-col">
            {col.map((id, i) => {
              const p = room.ctx.player(id)!;
              const got = (s.history[id] || [])[s.round - 1];
              const tot = s.totals[id] || 0;
              return (
                <div key={id} className="bb-res-row" style={{ animationDelay: (ci * 10 + i) * 0.05 + 's' }}>
                  <span className="bb-rank">{r[id]}</span>
                  <Emo e={p.avatar} size={44} />
                  <span className="bb-res-name" style={{ color: p.color }}>
                    {p.name}
                  </span>
                  <span className="bb-res-got">{got === undefined ? '' : got > 0 ? '+' + fmt(got) : '💥 0'}</span>
                  <span className="bb-res-bar">
                    <span style={{ width: Math.min(100, (tot / s.settings.target) * 100) + '%', background: p.color }} />
                  </span>
                  <b>{fmt(tot)}</b>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="bb-res-foot">
        {best && (
          <span>
            🏆 Best round: <b>{best.name}</b> +{fmt(s.best!.pts)}
          </span>
        )}
        <span>
          🏁 First to {s.settings.target} · round {s.round + 1} in {secs}…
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
            🏆 Best round of the game: <b style={{ color: best.color }}>{best.name}</b> +{fmt(s.best!.pts)} · {s.round} rounds played
          </p>
        )}
        <p className="final-hint">Captain — pick the next game on your phone! (TV remote: OK = lobby)</p>
      </div>
    </div>
  );
}
