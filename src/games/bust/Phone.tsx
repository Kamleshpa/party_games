import { useEffect } from 'react';
import type { PlayerView } from '../../shared/types';
import type { PlayerClient } from '../../phone/client';
import { fmt, secondsLeft, useNow } from '../../lib/hooks';
import { vibrate } from '../../lib/sfx';
import { FinalButtons } from '../../phone/common';
import { GAME_META } from '../registry';
import { LAST_BONUS, type Card } from './engine';
import { CardFace } from './cards';

function riskColor(r: number): string {
  if (r < 0.2) return '#06d6a0';
  if (r < 0.4) return '#ffd23f';
  if (r < 0.6) return '#ff9f1c';
  return '#ef476f';
}

export function BustPhone({ client, v, g }: { client: PlayerClient; v: PlayerView; g: any }) {
  const now = useNow(200, client.offset);
  const meta = GAME_META.bust;
  const row = g.row as null | {
    cards: Card[];
    status: 'in' | 'banked' | 'bust';
    charm: boolean;
    fire: boolean;
    ready: boolean;
    pts: number;
    last: boolean;
    auto: boolean;
    risk: number;
  };
  const n = row ? row.cards.length : 0;
  const st = row ? row.status : '';

  // a buzz for every new card, a long one for a bust, a double tap for a bank
  useEffect(() => {
    if (n > 0) vibrate(st === 'bust' ? [220, 80, 320] : 25);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);
  useEffect(() => {
    if (st === 'banked') vibrate([40, 50, 40]);
  }, [st]);

  const secs = g.paused ? Math.ceil(g.pauseLeft / 1000) : secondsLeft(g.endsAt, now);
  const rankFull = g.rank ? `#${g.rank} of ${g.count}` : '';
  // no rank while you're still on 0 (everyone would be 'first')
  const rankLine = g.total > 0 ? rankFull : '';

  if (g.phase === 'intro') {
    return (
      <div className="qp center">
        <div className="ph-logo">{meta.icon}</div>
        <h1 className="ph-title small" style={{ color: meta.accent }}>
          {meta.title}
        </h1>
        <ul className="bbp-rules">
          <li>🃏 Number cards 1–10 add up</li>
          <li>💰 Tap BANK to keep your points</li>
          <li>💥 Same number twice = BUST</li>
          <li>⏳ No tap = you keep flipping!</li>
        </ul>
        <div className="countdown-ph">{g.paused ? '⏸' : secs}</div>
      </div>
    );
  }

  if (g.phase === 'final') {
    return (
      <div className="qp center">
        <div className="ph-logo">{g.total > 0 && g.rank === 1 ? '🏆' : g.total > 0 && g.rank === 2 ? '🥈' : g.total > 0 && g.rank === 3 ? '🥉' : '🎉'}</div>
        <h1 className="ph-title small">{g.rank === 1 && g.total > 0 ? 'You won!!' : rankFull ? `You finished ${rankFull}` : 'Game over!'}</h1>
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
      {g.phase === 'decide' && row && row.status === 'in' ? (
        <span className={'qp-secs' + (secs <= 3 ? ' hot' : '')}>{g.paused ? '⏸' : secs}</span>
      ) : (
        <span className="qp-secs off">🃏</span>
      )}
    </div>
  );

  if (g.phase === 'results') {
    const busted = row && row.status === 'bust';
    return (
      <div className="qp bbp">
        {header}
        <div className={'result-card ' + (!row ? '' : busted ? 'bad' : 'ok')}>
          <h2>{!row ? '👀 You sat this one out' : busted ? '💥 Bust this round' : row.last ? '🏆 Last one standing!' : '💰 Banked!'}</h2>
          <div className="gain">{row && !busted ? '+' + fmt(row.pts) : '+0'}</div>
        </div>
        <div className="score-line">
          Total <b>{fmt(g.total)}</b> · Rank <b>{rankLine || '—'}</b>
        </div>
        <p className="ph-sub center-text">
          📺 {g.round >= g.rounds ? 'Final scores' : `Round ${g.round + 1}`} in {secs}…
        </p>
      </div>
    );
  }

  if (g.phase === 'round' || !row) {
    return (
      <div className="qp center">
        <div className="ph-logo pulse">🃏</div>
        <h1 className="ph-title small">
          Round {Math.max(1, g.round)} of {g.rounds}
        </h1>
        <p className="ph-sub">{row ? 'Shuffling… your first card is coming!' : 'You’re in from the next round 👀 watch the TV!'}</p>
        <p className="score-line">
          Total <b>{fmt(g.total)}</b>
          {rankLine ? ` · ${rankLine}` : ''}
        </p>
      </div>
    );
  }

  const bustCard = row.cards.find((c) => c.x === 'bust');
  const risk = Math.round(row.risk * 100);
  const canAct = row.status === 'in' && !g.paused && (g.phase === 'decide' || g.phase === 'flip');

  return (
    <div className="qp bbp">
      {header}
      {g.paused && <div className="tp-paused">⏸ Game paused</div>}

      <div className={'bbp-hand st-' + row.status}>
        {row.cards.map((c, i) => (
          <CardFace key={i} c={c} w={54} />
        ))}
      </div>

      <div className={'bbp-pts st-' + row.status}>
        {row.status === 'bust' ? (
          '💥 BUST!'
        ) : (
          <>
            {row.status === 'banked' ? '💰 ' : ''}
            {fmt(row.pts)} <small>pts</small>
          </>
        )}
        {row.charm && <span className="bbp-badge">🍀</span>}
        {row.fire && <span className="bbp-badge">🔥 ×2</span>}
      </div>

      {row.status === 'in' && (
        <>
          {row.last && <div className="bbp-last">🏆 You're the last one flipping! BANK now for +{LAST_BONUS}</div>}
          <div className="bbp-risk">
            {row.charm ? (
              <span>🍀 Your lucky charm will save you from one bust</span>
            ) : (
              <span>
                Bust risk on the next card: <b style={{ color: riskColor(row.risk) }}>{risk}%</b>
              </span>
            )}
            <div className="bar">
              <div style={{ width: (row.charm ? 0 : Math.min(100, risk)) + '%', background: riskColor(row.risk) }} />
            </div>
          </div>
          <div className="bbp-btns">
            <button
              className="bbp-btn bank"
              disabled={!canAct || row.cards.length === 0}
              onClick={() => {
                vibrate(30);
                client.game({ k: 'bank' });
              }}
            >
              💰 BANK
              <small>
                keep {fmt(row.pts + (row.last ? LAST_BONUS : 0))} pts
              </small>
            </button>
            <button
              className={'bbp-btn flip' + (row.ready ? ' ready' : '')}
              disabled={!canAct || row.ready}
              onClick={() => {
                vibrate(15);
                client.game({ k: 'flip' });
              }}
            >
              {row.ready ? '✓ Ready' : '🃏 FLIP!'}
              <small>{row.ready ? 'waiting for the others' : 'one more card'}</small>
            </button>
          </div>
          <p className="bbp-note">
            {g.phase === 'flip' ? '👀 New card! Bank it or flip again?' : `No tap = you keep flipping · next card in ${secs}s`}
          </p>
        </>
      )}

      {row.status === 'banked' && (
        <div className="result-card ok">
          <h2>{row.auto ? '💤 We banked it for you' : row.last ? '🏆 Last one standing!' : '💰 Banked!'}</h2>
          <div className="gain">+{fmt(row.pts)}</div>
          <p>{g.inCount > 0 ? `📺 Watch the TV — ${g.inCount} still flipping` : '📺 Round over!'}</p>
        </div>
      )}

      {row.status === 'bust' && (
        <div className="result-card bad">
          <h2>{bustCard ? `Another ${bustCard.v}! 😱` : 'Bust! 😱'}</h2>
          <div className="gain">0</div>
          <p>Fresh start next round · 📺 {g.inCount > 0 ? `${g.inCount} still flipping` : 'round over'}</p>
        </div>
      )}
    </div>
  );
}
