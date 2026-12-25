import { useEffect, useRef } from 'react';
import type { PlayerView } from '../../shared/types';
import type { PlayerClient } from '../../phone/client';
import { secondsLeft, useNow } from '../../lib/hooks';
import { vibrate } from '../../lib/sfx';
import { FinalButtons } from '../../phone/common';
import { Dice } from './Dice';
import { COLOURS, HOME } from './engine';

interface TeamV {
  c: number;
  members: { id: string; name: string; avatar: string }[];
  tokens: number[];
  home: number;
  cpu: boolean;
}

interface MoveV {
  tok: number;
  from: number;
  to: number;
  out: boolean;
  home: boolean;
  lane: boolean;
  safe: boolean;
  risk: boolean;
  hit: number[];
}

export function LudoPhone({ client, v, g }: { client: PlayerClient; v: PlayerView; g: any }) {
  const teams: TeamV[] = g.teams;
  const act = (a: any) => client.game(a);

  // buzz when it's my turn to roll
  const myRoll = g.mine && g.phase === 'roll' && !g.paused;
  const was = useRef(myRoll);
  useEffect(() => {
    if (myRoll && !was.current) vibrate([90, 60, 90]);
    was.current = myRoll;
  }, [myRoll]);

  return (
    <div className="ldp">
      <div className="ldp-scores">
        {teams.map((tm, i) => {
          const C = COLOURS[tm.c];
          return (
            <div key={i} className={'ldp-score' + (g.myTeam === i ? ' mine' : '') + (g.turn === i && g.phase !== 'teams' && g.phase !== 'final' ? ' turn' : '')} style={{ borderColor: C.color }}>
              <span>{C.emoji}</span>
              <b>
                {tm.home}/{tm.tokens.length}
              </b>
            </div>
          );
        })}
      </div>
      {g.phase === 'final' ? (
        <Final v={v} g={g} client={client} />
      ) : g.paused ? (
        <div className="card ldp-msg">⏸ Paused</div>
      ) : g.phase === 'teams' ? (
        <Teams v={v} g={g} act={act} />
      ) : (
        <Play client={client} g={g} act={act} />
      )}
    </div>
  );
}

function Teams({ v, g, act }: { v: PlayerView; g: any; act: (a: any) => void }) {
  const teams: TeamV[] = g.teams;
  return (
    <>
      <h2 className="blp-h">Pick your colour</h2>
      {teams.map((tm, i) => {
        const C = COLOURS[tm.c];
        return (
          <button key={i} className={'blp-team' + (g.myTeam === i ? ' sel' : '')} style={{ borderColor: C.color }} onClick={() => act({ k: 'team', team: i })}>
            <span className="blp-team-e">{C.emoji}</span>
            <span className="blp-team-n" style={{ color: C.color }}>
              Team {C.name}
              <small>{tm.members.length ? tm.members.map((m) => m.name).join(', ') : 'nobody yet (the computer will play it)'}</small>
            </span>
            {g.myTeam === i && <span className="blp-tick">✓</span>}
          </button>
        );
      })}
      {v.captain ? (
        <button className="btn primary big" onClick={() => act({ k: 'start' })}>
          ▶ Start Ludo
        </button>
      ) : (
        <p className="muted center-text">👑 {v.captainName || 'The Captain'} starts the game when everyone has a colour.</p>
      )}
    </>
  );
}

function label(m: MoveV): { main: string; sub: string } {
  const togo = (p: number) => HOME - p;
  const sub = m.out ? 'from base onto your start square' : `${togo(m.from)} to go → ${togo(m.to) === 0 ? 'home' : togo(m.to) + ' to go'}`;
  let main = `Move ${m.to - m.from}`;
  if (m.home) main = '🏁 Get it home!';
  else if (m.hit.length) main = `💥 Capture ${m.hit.map((h) => COLOURS[h] && COLOURS[h].name).join(' & ')}!`;
  else if (m.out) main = '🚪 Bring a token out';
  else if (m.lane) main = '🏠 Into the home lane';
  else if (m.safe) main = '⭐ Move to a safe square';
  return { main, sub: m.risk ? sub + ' · ⚠️ can be captured there' : sub };
}

function Play({ client, g, act }: { client: PlayerClient; g: any; act: (a: any) => void }) {
  const now = useNow(250, client.offset);
  const teams: TeamV[] = g.teams;
  const my = g.myTeam >= 0 ? teams[g.myTeam] : null;
  const myC = my ? COLOURS[my.c] : null;
  const cur = teams[g.turn];
  const C = COLOURS[cur.c];
  const secs = secondsLeft(g.endsAt, now);
  const ev = g.ev;

  let status = '';
  if (ev && (g.phase === 'move' || g.phase === 'pass')) {
    const E = COLOURS[teams[ev.team].c];
    if (g.phase === 'move' && now < g.landAt && ev.k !== 'out') status = `${E.name} moves ${ev.dice}…`;
    else if (ev.k === 'hit') status = `💥 ${E.name} captured ${(ev.hit || []).map((h: number) => COLOURS[teams[h].c].name).join(' & ')}!`;
    else if (ev.k === 'home') status = `🏁 ${E.name} got a token home!`;
    else if (ev.k === 'six3') status = 'Three 6s in a row — turn over!';
    else if (ev.k === 'stuck') status = ev.again ? 'No move — but a 6 rolls again!' : `No move with a ${ev.dice}`;
    else if (ev.k === 'out') status = `${E.name} brings a token out`;
    else status = `${E.name} moves ${ev.dice}`;
  }

  // my team's own turn, and I'm the one rolling
  let body;
  if (g.mine && g.phase === 'roll') {
    body = (
      <>
        <button className="ldp-roll" style={{ background: C.color }} onClick={() => act({ k: 'roll' })}>
          <span className="ldp-roll-dice">🎲</span>
          ROLL!
        </button>
        <p className="ldp-secs">
          {ev && ev.again && ev.team === g.turn ? 'Roll again! ' : 'Your turn to roll for the team. '}
          <b>{secs}s</b>
        </p>
      </>
    );
  } else if (g.mine && g.phase === 'pick') {
    const moves: MoveV[] = g.moves || [];
    body = (
      <>
        <div className="ldp-rolled">
          <Dice v={g.dice} size={64} color={C.color} />
          <span>
            You rolled a <b>{g.dice}</b> — pick a token <small>({secs}s)</small>
          </span>
        </div>
        {moves.map((m, i) => {
          const l = label(m);
          return (
            <button key={i} className={'ldp-move' + (m.risk ? ' risk' : '')} style={{ borderColor: C.color }} onClick={() => act({ k: 'move', i })}>
              <span className="ldp-tok" style={{ background: C.color }}>
                {m.tok + 1}
              </span>
              <span className="ldp-move-t">
                {l.main}
                <small>{l.sub}</small>
              </span>
            </button>
          );
        })}
      </>
    );
  } else {
    const rolled = (g.phase === 'pick' || g.phase === 'move' || g.phase === 'pass') && g.dice > 0;
    body = (
      <div className="card ldp-look" style={{ borderColor: C.color }}>
        <div className="ldp-who" style={{ color: C.color }}>
          {C.emoji} {C.name}'s turn
        </div>
        <div className="ldp-sub">
          {cur.cpu ? '🤖 The computer is playing' : g.rollerName ? `${g.rollerName} ${g.phase === 'roll' ? 'is about to roll' : 'rolled'}` : ''}
          {g.myTeam === g.turn && !g.mine && !cur.cpu ? ' — shout your advice!' : ''}
        </div>
        {g.phase === 'rolling' ? <Dice v={g.dice} size={80} rolling color={C.color} key={g.rolls} /> : rolled ? <Dice v={g.dice} size={80} color={C.color} /> : null}
        {status && <div className="ldp-status">{status}</div>}
      </div>
    );
  }

  return (
    <>
      <div className="blp-me" style={myC ? { borderColor: myC.color } : undefined}>
        {my && myC ? (
          <>
            You're on <b style={{ color: myC.color }}>{myC.emoji} Team {myC.name}</b>
          </>
        ) : (
          'You’re watching this one'
        )}
      </div>
      {body}
      {my && myC && (
        <div className="ldp-mine">
          {my.tokens.map((p, i) => (
            <div key={i} className="ldp-mtok">
              <span className="ldp-tok small" style={{ background: myC.color }}>
                {i + 1}
              </span>
              <span className="ldp-bar">
                <i style={{ width: `${p < 0 ? 0 : Math.round(((p + 1) / (HOME + 1)) * 100)}%`, background: myC.color }} />
              </span>
              <span className="ldp-where">{p < 0 ? 'in base' : p === HOME ? 'home ✓' : `${HOME - p} to go`}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Final({ v, g, client }: { v: PlayerView; g: any; client: PlayerClient }) {
  const teams: TeamV[] = g.teams;
  const w = teams[g.winner];
  const W = COLOURS[w.c];
  const place = (g.ranks as number[]).indexOf(g.myTeam);
  return (
    <div className="card blp-final">
      <div className="ph-logo">{W.emoji}</div>
      <h1 className="ph-title small" style={{ color: W.color }}>
        Team {W.name} wins!
      </h1>
      {g.myTeam >= 0 && <p>{place === 0 ? '🎉 Your team won!' : `Your team came ${['1st', '2nd', '3rd', '4th'][place]} — next time! 💪`}</p>}
      {g.stars > 0 && <p className="big-stars">Party ⭐ +{g.stars}</p>}
      <FinalButtons client={client} v={v} />
    </div>
  );
}
