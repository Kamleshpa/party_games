import { useEffect } from 'react';
import type { PlayerView } from '../../shared/types';
import type { PlayerClient } from '../../phone/client';
import { fmt, secondsLeft, useNow } from '../../lib/hooks';
import { vibrate } from '../../lib/sfx';
import { FinalButtons } from '../../phone/common';
import { GAME_META } from '../registry';
import type { Act, Card, CardV, RowStatus } from './engine';
import { ACT_INFO, CardFace, aCard, cardName } from './cards';

interface RowV {
  pid: string;
  name: string;
  avatar: string;
  color: string;
  cards: Card[];
  status: RowStatus;
  clover: boolean;
  seven: boolean;
  pts: number;
  uniq: number;
  x2: boolean;
  plus: number;
  risk: number;
  auto: boolean;
  total: number;
}

function riskColor(r: number): string {
  if (r < 0.2) return '#06d6a0';
  if (r < 0.4) return '#ffd23f';
  if (r < 0.6) return '#ff9f1c';
  return '#ef476f';
}

/** One line about what just happened, from my point of view. */
function evLine(ev: any, me: string): string {
  if (!ev) return '';
  const who = ev.pid === me ? 'You' : ev.name;
  const by = ev.by === me ? 'You' : ev.byName;
  const card = ev.v !== undefined ? cardName(ev.v as CardV) : '';
  switch (ev.k) {
    case 'num':
      return `${who} flipped ${aCard(ev.v as CardV)}`;
    case 'mod':
      return `${card} for ${who === 'You' ? 'you' : who}!`;
    case 'clover':
      return `🍀 ${who} got a Lucky Clover`;
    case 'saved':
      return `🍀 The clover saved ${who === 'You' ? 'you' : who}!`;
    case 'bust':
      return `💥 ${who} busted!`;
    case 'seven':
      return `🎉 ${who} got LUCKY 7! +15`;
    case 'lock':
    case 'dare':
    case 'extra':
    case 'pick':
      return `${who} flipped ${aCard(ev.v as CardV)}!`;
    case 'held':
      return `${card}: played after the 3 cards`;
    case 'bank':
      return `💰 ${who} banked ${fmt(ev.pts || 0)}`;
    case 'locked':
      return ev.by === ev.pid ? `🔒 ${who} locked in ${fmt(ev.pts || 0)}` : `🔒 ${by} locked in ${who === 'You' ? 'you' : who}!`;
    case 'dared':
      return `🎯 ${by} dared ${who === 'You' ? 'you' : who}: 3 cards!`;
    case 'given':
      return `🍀 ${by} gave ${who === 'You' ? 'you' : who} a clover`;
    case 'cloverlost':
      return '🍀 Nobody could take the clover';
  }
  return '';
}

function Hand({ r, w, flipping }: { r: RowV; w: number; flipping?: boolean }) {
  return (
    <div className={'bbp-hand st-' + r.status}>
      {r.cards.map((c, i) => (
        <CardFace key={i} c={c} w={w} />
      ))}
      {flipping && <div className="bb-back small shake">?</div>}
      {r.cards.length === 0 && !flipping && <span className="bbp-wait">no cards yet</span>}
    </div>
  );
}

function Score({ r, you }: { r: RowV; you?: boolean }) {
  const label =
    r.status === 'bust' ? '💥 BUST' : r.status === 'banked' ? '💰 ' + fmt(r.pts) : r.status === 'locked' ? '🔒 ' + fmt(r.pts) : r.status === 'out' ? '—' : fmt(r.pts);
  return (
    <div className={'bbp-pts st-' + r.status}>
      {label}
      {r.status !== 'bust' && r.status !== 'out' && <small> pts</small>}
      <div className="bbp-badges">
        <span className="bbp-badge">{r.uniq} of 7 numbers</span>
        {r.seven && <span className="bbp-badge">🎉 Lucky 7 +15</span>}
        {r.clover && r.status === 'in' && <span className="bbp-badge">🍀 clover</span>}
        {r.x2 && r.status !== 'bust' && <span className="bbp-badge">×2</span>}
        {r.plus > 0 && r.status !== 'bust' && <span className="bbp-badge">+{r.plus}</span>}
        {r.auto && r.status === 'banked' && <span className="bbp-badge">{you ? 'auto-banked' : 'auto'}</span>}
      </div>
    </div>
  );
}

function Risk({ r, you }: { r: RowV; you?: boolean }) {
  if (r.status !== 'in' || r.cards.length === 0) return null;
  const pct = Math.round(r.risk * 100);
  return (
    <div className="bbp-risk">
      {r.clover ? (
        <span>🍀 The clover will save {you ? 'you' : r.name} from one bust</span>
      ) : (
        <span>
          Bust risk on the next card: <b style={{ color: riskColor(r.risk) }}>{pct}%</b>
        </span>
      )}
      <div className="bar">
        <div style={{ width: (r.clover ? 0 : Math.min(100, pct)) + '%', background: riskColor(r.risk) }} />
      </div>
    </div>
  );
}

export function BustPhone({ client, v, g }: { client: PlayerClient; v: PlayerView; g: any }) {
  const now = useNow(200, client.offset);
  const meta = GAME_META.bust;
  const me = g.me as RowV | null;
  const focus = g.focus as RowV | null;
  const myId = me ? me.pid : '';
  const n = me ? me.cards.length : 0;
  const st = me ? me.status : '';

  // a buzz when it's your turn or your pick, a tap for each of your cards, a long one for your bust
  useEffect(() => {
    if (g.mine || g.pick) vibrate([120, 60, 120]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.mine, !!g.pick]);
  useEffect(() => {
    if (n > 0) vibrate(st === 'bust' ? [220, 80, 320] : 25);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  const secs = g.paused ? Math.ceil(g.pauseLeft / 1000) : secondsLeft(g.endsAt, now);
  const rankFull = g.rank ? `#${g.rank} of ${g.count}` : '';
  const rankLine = g.total > 0 ? rankFull : '';

  if (g.phase === 'intro') {
    return (
      <div className="qp center">
        <div className="ph-logo">{meta.icon}</div>
        <h1 className="ph-title small" style={{ color: meta.accent }}>
          {meta.title}
        </h1>
        <ul className="bbp-rules">
          <li>🃏 Your turn: FLIP a card or BANK your points</li>
          <li>💥 Same number twice = BUST (0 this round)</li>
          <li>🎉 7 different numbers = +15 and the round ends</li>
          <li>🔒 locks someone in · 🎯 makes someone flip 3 · 🍀 saves a bust</li>
          <li>🏁 First to {g.target} wins</li>
        </ul>
        <div className="countdown-ph">{g.paused ? '⏸' : secs}</div>
      </div>
    );
  }

  if (g.phase === 'final') {
    const top = g.total > 0;
    return (
      <div className="qp center">
        <div className="ph-logo">{top && g.rank === 1 ? '🏆' : top && g.rank === 2 ? '🥈' : top && g.rank === 3 ? '🥉' : '🎉'}</div>
        <h1 className="ph-title small">{top && g.rank === 1 ? 'You won!!' : rankFull ? `You finished ${rankFull}` : 'Game over!'}</h1>
        <p className="big-score">{fmt(g.total)} pts</p>
        {g.stars ? <p className="big-stars">Party ⭐ +{g.stars}</p> : null}
        <FinalButtons client={client} v={v} />
      </div>
    );
  }

  const myClock = g.mine || !!g.pick;
  const header = (
    <div className="qp-head">
      <span>🃏 Round {Math.max(1, g.round)}</span>
      <span className="bbp-total">
        Total <b>{fmt(g.total)}</b>
        {rankLine ? ` · ${rankLine}` : ''}
      </span>
      {myClock ? <span className={'qp-secs' + (secs <= 5 ? ' hot' : '')}>{g.paused ? '⏸' : secs}</span> : <span className="qp-secs off">🃏</span>}
    </div>
  );

  if (g.phase === 'standings' || g.phase === 'roundend') {
    const got = g.got;
    return (
      <div className="qp bbp">
        {header}
        <div className={'result-card ' + (got > 0 ? 'ok' : got === 0 ? 'bad' : '')}>
          <h2>🏁 Round {g.round} {got > 0 ? 'banked!' : got === 0 ? '— no points' : 'over'}</h2>
          <div className="gain">{got > 0 ? '+' + fmt(got) : '0'}</div>
          <p>
            Total {fmt(g.total)}
            {rankLine ? ` · you're ${rankLine}` : ''} · first to {g.target}
          </p>
        </div>
        {me && me.cards.length > 0 && <Hand r={me} w={40} />}
        <p className="ph-sub center-text">📺 {g.phase === 'standings' ? `Next round in ${secs}…` : 'Look at the TV!'}</p>
      </div>
    );
  }

  const paused = g.paused && <div className="tp-paused">⏸ Game paused</div>;
  const happened = evLine(g.ev, myId);

  // ----- I flipped an action card: pick who gets it -----
  if (g.pick) {
    const card = g.pick.card as Act;
    const info = ACT_INFO[card];
    return (
      <div className="qp bbp">
        {header}
        {paused}
        <div className="bbp-spot calm">
          {info.e} You flipped a {info.name}!
        </div>
        <p className="bbp-shout">
          {card === 'lock' ? 'Who gets locked in? They keep their points but are out of the round.' : card === 'dare' ? 'Who must flip 3 cards in a row?' : 'You already have a clover. Who gets this one?'}
        </p>
        <div className="bbp-picks">
          {(g.pick.options as RowV[]).map((o) => (
            <button
              key={o.pid}
              className="bbp-pick"
              style={{ borderColor: o.color }}
              disabled={g.paused}
              onClick={() => {
                vibrate(30);
                client.game({ k: 'pick', to: o.pid });
              }}
            >
              <span className="bbp-pick-av">{o.avatar}</span>
              <span className="bbp-pick-name">
                <b style={{ color: o.color }}>{o.pid === myId ? 'Me' : o.name}</b>
                <small>
                  {fmt(o.pts)} this round · {o.uniq} of 7{o.clover ? ' · 🍀' : ''} · total {fmt(o.total)}
                </small>
              </span>
            </button>
          ))}
        </div>
        <p className="bbp-note">If time runs out, the game picks for you.</p>
      </div>
    );
  }

  // ----- my turn: FLIP or BANK -----
  if (g.mine && me) {
    const canAct = g.phase === 'decide' && !g.paused;
    return (
      <div className="qp bbp">
        {header}
        {paused}
        <div className="bbp-spot">🎤 YOUR TURN! Everyone’s watching…</div>
        <Hand r={me} w={50} />
        <Score r={me} you />
        <Risk r={me} you />
        <div className="bbp-btns">
          <button
            className="bbp-btn bank"
            disabled={!canAct}
            onClick={() => {
              vibrate(30);
              client.game({ k: 'bank' });
            }}
          >
            💰 BANK
            <small>keep {fmt(me.pts)} pts</small>
          </button>
          <button
            className="bbp-btn flip"
            disabled={!canAct}
            onClick={() => {
              vibrate(15);
              client.game({ k: 'flip' });
            }}
          >
            🃏 FLIP!
            <small>one more card</small>
          </button>
        </div>
        <p className="bbp-note">
          📣 Crowd: 🃏 {g.votes.flip} say flip · 💰 {g.votes.bank} say bank · {secs}s left
        </p>
      </div>
    );
  }

  // ----- everyone else: my cards, who's up, and shout -----
  const myFlip = g.flipping && g.flipping === myId;
  const other = focus && focus.pid !== myId ? focus : null;
  const deciding = g.phase === 'decide' && g.deciding && g.deciding !== myId;
  const canVote = deciding && !g.paused;
  let status = '';
  if (!me || me.status === 'out') status = '⏳ You’ll play from the next round';
  else if (myFlip) status = '🥁 Flipping a card for you…';
  else if (g.dare && g.dare.pid === myId) status = `🎯 You must flip ${g.dare.left} more card${g.dare.left === 1 ? '' : 's'}!`;
  else if (me.status === 'in') status = '✋ Still in — wait for your turn';
  else if (me.status === 'banked') status = me.auto ? '💰 Banked for you — waiting for the round to end' : '💰 Banked — waiting for the round to end';
  else if (me.status === 'locked') status = '🔒 Locked in — waiting for the round to end';
  else if (me.status === 'bust') status = '💥 Busted — better luck next round';

  return (
    <div className="qp bbp">
      {header}
      {paused}
      {me && me.status !== 'out' && (
        <div className="bbp-mine">
          <Hand r={me} w={other ? 36 : 46} flipping={myFlip} />
          <Score r={me} you />
          {!other && <Risk r={me} you />}
        </div>
      )}
      <p className="bbp-status">{status}</p>
      {happened && <p className="bbp-ev">{happened}</p>}
      {other && (
        <div className="bbp-other" style={{ borderColor: other.color }}>
          <div className="bbp-watch">
            <span className="bbp-watch-av" style={{ borderColor: other.color }}>
              {other.avatar}
            </span>
            <span>
              <b style={{ color: other.color }}>{other.name}</b>
              {g.picking && g.picking.pid === other.pid
                ? ` is picking who gets the ${ACT_INFO[g.picking.card as Act].name}…`
                : g.phase === 'decide' && g.deciding === other.pid
                  ? ' is deciding…'
                  : ''}
            </span>
            <span className="bbp-watch-pts">{other.status === 'bust' ? '💥' : fmt(other.pts)}</span>
          </div>
          <Hand r={other} w={34} flipping={g.flipping === other.pid} />
          <Risk r={other} />
        </div>
      )}
      {deciding && (
        <>
          <p className="bbp-shout">📣 Shout it out! FLIP or BANK?</p>
          <div className="bbp-btns">
            <button
              className={'bbp-btn flip' + (g.vote === 'flip' ? ' picked' : '')}
              disabled={!canVote}
              onClick={() => {
                vibrate(15);
                client.game({ k: 'vote', v: 'flip' });
              }}
            >
              🃏 FLIP IT!
              <small>{g.votes.flip} say flip</small>
            </button>
            <button
              className={'bbp-btn bank' + (g.vote === 'bank' ? ' picked' : '')}
              disabled={!canVote}
              onClick={() => {
                vibrate(15);
                client.game({ k: 'vote', v: 'bank' });
              }}
            >
              💰 BANK IT!
              <small>{g.votes.bank} say bank</small>
            </button>
          </div>
        </>
      )}
      <p className="bbp-note">
        {g.left > 0 ? `${g.left} still in this round · ` : ''}🏁 first to {g.target}
      </p>
    </div>
  );
}
