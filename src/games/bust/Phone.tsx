import { useEffect } from 'react';
import type { PlayerView } from '../../shared/types';
import type { PlayerClient } from '../../phone/client';
import { fmt, secondsLeft, useNow } from '../../lib/hooks';
import { vibrate } from '../../lib/sfx';
import { FinalButtons } from '../../phone/common';
import { GAME_META } from '../registry';
import type { Card } from './engine';
import { CardFace } from './cards';

interface TurnView {
  pid: string;
  name: string;
  avatar: string;
  color: string;
  cards: Card[];
  status: 'in' | 'banked' | 'bust';
  charm: boolean;
  fire: boolean;
  pts: number;
  straight: number;
  risk: number;
  auto: boolean;
}

function riskColor(r: number): string {
  if (r < 0.2) return '#06d6a0';
  if (r < 0.4) return '#ffd23f';
  if (r < 0.6) return '#ff9f1c';
  return '#ef476f';
}

export function BustPhone({ client, v, g }: { client: PlayerClient; v: PlayerView; g: any }) {
  const now = useNow(200, client.offset);
  const meta = GAME_META.bust;
  const t = g.turn as TurnView | null;
  const mine = !!g.mine;
  const n = t ? t.cards.length : 0;
  const st = t ? t.status : '';

  // a big buzz when your turn starts, a tap for each of your cards, a long one for your bust
  useEffect(() => {
    if (mine && g.phase === 'turn') vibrate([120, 60, 120]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine, g.phase === 'turn']);
  useEffect(() => {
    if (mine && n > 0) vibrate(st === 'bust' ? [220, 80, 320] : 25);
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
          <li>🎤 One player at a time, in the spotlight</li>
          <li>🃏 Cards 1–10 add up · 💰 BANK to keep them</li>
          <li>💥 Same number twice = BUST</li>
          <li>📣 Not your turn? Shout FLIP IT or BANK IT!</li>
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

  const header = (
    <div className="qp-head">
      <span>
        🃏 Round {Math.max(1, g.round)}/{g.rounds}
      </span>
      <span className="bbp-total">
        Total <b>{fmt(g.total)}</b>
        {rankLine ? ` · ${rankLine}` : ''}
      </span>
      {g.phase === 'decide' ? <span className={'qp-secs' + (secs <= 5 ? ' hot' : '')}>{g.paused ? '⏸' : secs}</span> : <span className="qp-secs off">🃏</span>}
    </div>
  );

  if (g.phase === 'standings' || !t) {
    return (
      <div className="qp bbp">
        {header}
        <div className="result-card">
          <h2>📊 Round {Math.max(1, g.round)} standings</h2>
          <div className="gain">{fmt(g.total)}</div>
          <p>{rankLine ? `You're ${rankLine}` : 'No points yet — next round is your chance!'}</p>
        </div>
        <p className="ph-sub center-text">📺 {g.round >= g.rounds ? 'Final scores' : 'Next round'} in {secs}… lowest score goes first!</p>
      </div>
    );
  }

  const hand = (w: number) => (
    <div className={'bbp-hand st-' + t.status}>
      {t.cards.map((c, i) => (
        <CardFace key={i} c={c} w={w} />
      ))}
      {g.phase === 'flip' && <div className="bb-back small shake">?</div>}
      {t.cards.length === 0 && g.phase !== 'flip' && <span className="bbp-wait">first card coming…</span>}
    </div>
  );

  const score = (
    <div className={'bbp-pts st-' + t.status}>
      {t.status === 'bust' ? '💥 BUST!' : (t.status === 'banked' ? '💰 ' : '') + fmt(t.pts)}
      {t.status !== 'bust' && <small> pts</small>}
      {t.charm && t.status === 'in' && <span className="bbp-badge">🍀 shield</span>}
      {t.fire && t.status !== 'bust' && <span className="bbp-badge">🔥 ×2</span>}
      {t.straight > 0 && <span className="bbp-badge">📈 +{t.straight}</span>}
    </div>
  );

  const risk = Math.round(t.risk * 100);
  const riskBox = t.status === 'in' && t.cards.length > 0 && (
    <div className="bbp-risk">
      {t.charm ? (
        <span>🍀 The clover will save {mine ? 'you' : t.name} from one bust</span>
      ) : (
        <span>
          Bust risk on the next card: <b style={{ color: riskColor(t.risk) }}>{risk}%</b>
        </span>
      )}
      <div className="bar">
        <div style={{ width: (t.charm ? 0 : Math.min(100, risk)) + '%', background: riskColor(t.risk) }} />
      </div>
    </div>
  );

  const outcome = t.status !== 'in' && (
    <div className={'result-card ' + (t.status === 'bust' ? 'bad' : 'ok')}>
      <h2>{t.status === 'bust' ? (mine ? '💥 Busted! So close…' : `💥 ${t.name} busted!`) : t.auto ? '⏰ Time’s up — banked!' : mine ? '💰 Banked!' : `💰 ${t.name} banked!`}</h2>
      <div className="gain">{t.status === 'bust' ? '0' : '+' + fmt(t.pts)}</div>
    </div>
  );

  // ----- my turn -----
  if (mine) {
    const canAct = g.phase === 'decide' && t.status === 'in' && !g.paused;
    return (
      <div className="qp bbp">
        {header}
        {g.paused && <div className="tp-paused">⏸ Game paused</div>}
        {t.status === 'in' && <div className={'bbp-spot' + (g.phase === 'turn' ? '' : ' calm')}>{g.phase === 'turn' ? '🎤 YOUR TURN! Everyone’s watching…' : '🎤 Your turn — everyone’s watching!'}</div>}
        {hand(54)}
        {score}
        {riskBox}
        {t.status === 'in' && (
          <>
            <div className="bbp-btns">
              <button
                className="bbp-btn bank"
                disabled={!canAct || t.cards.length === 0}
                onClick={() => {
                  vibrate(30);
                  client.game({ k: 'bank' });
                }}
              >
                💰 BANK
                <small>keep {fmt(t.pts)} pts</small>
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
              {g.phase === 'decide'
                ? `📣 Crowd: 🃏 ${g.votes.flip} say flip · 💰 ${g.votes.bank} say bank · ${secs}s left`
                : g.phase === 'flip'
                  ? '🥁 Flipping…'
                  : '📺 Look at the TV!'}
            </p>
          </>
        )}
        {outcome}
      </div>
    );
  }

  // ----- watching someone else -----
  const canVote = g.phase === 'decide' && t.status === 'in' && !g.paused;
  return (
    <div className="qp bbp">
      {header}
      {g.paused && <div className="tp-paused">⏸ Game paused</div>}
      <div className="bbp-watch" style={{ borderColor: t.color }}>
        <span className="bbp-watch-av" style={{ borderColor: t.color }}>
          {t.avatar}
        </span>
        <span>
          <b style={{ color: t.color }}>{t.name}</b> is playing
        </span>
      </div>
      {hand(42)}
      {score}
      {riskBox}
      {t.status === 'in' && (
        <>
          <p className="bbp-shout">📣 Shout it out! What should {t.name} do?</p>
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
      {outcome}
      <p className="bbp-note">
        {g.next === 1
          ? '⏭️ You’re next — get ready!'
          : g.next > 1
            ? `⏳ Your turn in ${g.next} players`
            : g.mineThisRound !== null && g.mineThisRound !== undefined
              ? `✅ Your turn this round: ${g.mineThisRound > 0 ? '+' + fmt(g.mineThisRound) : 'bust'}`
              : '👀 Enjoy the show!'}
      </p>
    </div>
  );
}
