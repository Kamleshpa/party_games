import { useEffect, useRef, useState } from 'react';
import type { PlayerView } from '../../shared/types';
import type { PlayerClient } from '../../phone/client';
import { vibrate } from '../../lib/sfx';
import { FinalButtons } from '../../phone/common';
import { STEPS } from './engine';

interface TeamV {
  name: string;
  emoji: string;
  color: string;
  score: number;
  members: { name: string; avatar: string }[];
}

interface Answer {
  t: string;
  y: number;
  cast: string[];
}

export function BlurPhone({ client, v, g }: { client: PlayerClient; v: PlayerView; g: any }) {
  const teams: TeamV[] = g.teams;
  const act = (a: any) => client.game(a);

  // buzz when it becomes my team's turn
  const myTurn = g.phase === 'show' && g.myTeam >= 0 && g.turn === g.myTeam;
  const was = useRef(myTurn);
  useEffect(() => {
    if (myTurn && !was.current) vibrate([80, 60, 80]);
    was.current = myTurn;
  }, [myTurn]);

  return (
    <div className="blp">
      <div className="blp-scores">
        {teams.map((tm, i) => (
          <div key={i} className={'blp-score' + (g.myTeam === i ? ' mine' : '')} style={{ borderColor: tm.color }}>
            <span>{tm.emoji}</span>
            <b style={{ color: tm.color }}>{tm.score}</b>
          </div>
        ))}
        <div className="blp-round">{g.phase === 'teams' ? 'Teams' : g.phase === 'final' ? 'Done' : `Picture ${g.idx + 1} / ${g.total}`}</div>
      </div>
      {g.phase === 'final' ? (
        <Final v={v} g={g} client={client} />
      ) : g.paused ? (
        <div className="card blp-msg">{g.netErr ? '📡 The TV can’t load the pictures. Check its internet, then the Captain taps Resume.' : '⏸ Paused'}</div>
      ) : g.judge ? (
        <Judge g={g} teams={teams} act={act} />
      ) : (
        <Player g={g} teams={teams} act={act} />
      )}
    </div>
  );
}

function Player({ g, teams, act }: { g: any; teams: TeamV[]; act: (a: any) => void }) {
  const my: TeamV | null = g.myTeam >= 0 ? teams[g.myTeam] : null;
  if (g.phase === 'teams') {
    return (
      <>
        <h2 className="blp-h">Pick your team</h2>
        {teams.map((tm, i) => (
          <button key={i} className={'blp-team' + (g.myTeam === i ? ' sel' : '')} style={{ borderColor: tm.color }} onClick={() => act({ k: 'team', team: i })}>
            <span className="blp-team-e">{tm.emoji}</span>
            <span className="blp-team-n" style={{ color: tm.color }}>
              {tm.name}
              <small>{tm.members.length ? tm.members.map((m) => m.name).join(', ') : 'nobody yet'}</small>
            </span>
            {g.myTeam === i && <span className="blp-tick">✓</span>}
          </button>
        ))}
        <p className="muted center-text">🎬 {g.judgeName || 'The Captain'} is the Quizmaster and starts the game.</p>
      </>
    );
  }
  const r = g.result;
  const onTurn = teams[g.turn];
  const mine = g.myTeam >= 0 && g.turn === g.myTeam;
  const wrongBefore = g.wrong && g.wrong.team !== g.turn;
  return (
    <>
      <div className="blp-me" style={my ? { borderColor: my.color } : undefined}>
        {my ? (
          <>
            You're on <b style={{ color: my.color }}>{my.emoji} {my.name}</b>
          </>
        ) : (
          'You’re watching this one'
        )}
      </div>
      {g.phase === 'reveal' && r ? (
        <div className="card blp-reveal">
          <div className="blp-big">
            {r.team < 0 ? '😅 Nobody got it' : r.team === g.myTeam ? `🎉 Your team got it! +${r.pts}` : `😬 ${teams[r.team].name} got it`}
          </div>
          {g.answer && (
            <div className="blp-answer">
              It was <b>{g.answer.t}</b> ({g.answer.y})
            </div>
          )}
        </div>
      ) : g.phase === 'ready' ? (
        <div className="card blp-look">
          <div className="blp-tv">📺</div>
          <div className="blp-big">Next picture coming up…</div>
          <div className="blp-worth">{mine ? 'Your team goes first!' : `${onTurn.name} goes first`}</div>
        </div>
      ) : mine ? (
        <div className="card blp-look blp-myturn" style={{ borderColor: onTurn.color }}>
          {wrongBefore && <div className="blp-wrongnote">❌ {teams[g.wrong.team].name} guessed wrong!</div>}
          <div className="blp-tv">🎯</div>
          <div className="blp-big">Your team's turn!</div>
          <div className="blp-sub">Tell the Quizmaster the film's name — or ask to reveal more.</div>
          <div className="blp-worth">
            Worth <b>{g.worth}</b> {g.worth === 1 ? 'point' : 'points'} right now
          </div>
          {g.hint > 0 && <div className="blp-hint">📅 Hint: released in {g.hint}</div>}
        </div>
      ) : (
        <div className="card blp-look">
          <div className="blp-tv">⏳</div>
          <div className="blp-big" style={{ color: onTurn.color }}>
            {onTurn.emoji} {onTurn.name}'s turn
          </div>
          {g.myTeam >= 0 && <div className="blp-sub">If they guess wrong, it's your turn — keep thinking!</div>}
          <div className="blp-worth">
            Worth <b>{g.worth}</b> {g.worth === 1 ? 'point' : 'points'}
          </div>
          {g.hint > 0 && <div className="blp-hint">📅 Hint: released in {g.hint}</div>}
        </div>
      )}
    </>
  );
}

function AnswerCard({ a, shown, onToggle }: { a?: Answer; shown: boolean; onToggle: () => void }) {
  if (!a) return null;
  return (
    <button className={'blp-ans' + (shown ? ' shown' : '')} onClick={onToggle}>
      {shown ? (
        <>
          <span className="blp-ans-t">{a.t}</span>
          <span className="blp-ans-s">
            {a.y}
            {a.cast.length > 0 && ' · ' + a.cast.slice(0, 3).join(', ')}
          </span>
          <small>tap to hide</small>
        </>
      ) : (
        <>
          <span className="blp-ans-t">👀 Tap to see the answer</span>
          <small>Keep your phone away from the teams!</small>
        </>
      )}
    </button>
  );
}

function Judge({ g, teams, act }: { g: any; teams: TeamV[]; act: (a: any) => void }) {
  const [shown, setShown] = useState(false);
  const toggle = () => setShown(!shown);
  if (g.phase === 'teams') {
    return (
      <>
        <h2 className="blp-h">🎬 You're the Quizmaster</h2>
        <div className="card blp-qm">
          <p>Your phone shows each film's name. The teams take turns: the team on turn tells you its answer, or asks you to reveal more of the picture.</p>
          {teams.map((tm, i) => (
            <p key={i} style={{ color: tm.color }}>
              {tm.emoji} <b>{tm.name}</b>: {tm.members.length ? tm.members.map((m) => m.name).join(', ') : 'nobody on a phone yet'}
            </p>
          ))}
        </div>
        <button className="btn primary big" onClick={() => act({ k: 'next' })}>
          ▶ Start the game
        </button>
      </>
    );
  }
  if (g.phase === 'ready') {
    return (
      <>
        <AnswerCard a={g.answer} shown={shown} onToggle={toggle} />
        <div className="card blp-msg">Picture {g.idx + 1} is coming up… {teams[g.turn].name} goes first.</div>
      </>
    );
  }
  if (g.phase === 'show') {
    const tm = teams[g.turn];
    const other = teams[1 - g.turn];
    const last = g.step >= STEPS;
    return (
      <>
        <AnswerCard a={g.answer} shown={shown} onToggle={toggle} />
        <div className="blp-turnbar" style={{ borderColor: tm.color }}>
          <b style={{ color: tm.color }}>
            {tm.emoji} {tm.name}'s turn
          </b>
          <span>
            <b>{g.worth}</b> pts
          </span>
        </div>
        <button className="blp-got" style={{ background: tm.color }} onClick={() => act({ k: 'right' })}>
          ✅ Right! +{g.worth}
        </button>
        <button className="blp-no" onClick={() => act({ k: 'wrong' })}>
          ❌ Wrong → {other.emoji} {other.name}
        </button>
        <button className="blp-more" disabled={last} onClick={() => act({ k: 'more' })}>
          {last ? '🖼️ Fully revealed' : `🔍 Reveal more → ${g.worth - 1} pts`}
        </button>
        <button className="btn blp-nobody" onClick={() => act({ k: 'nobody' })}>
          🙈 Nobody — show the answer
        </button>
        <button className="link blp-switch" onClick={() => act({ k: 'turn', team: 1 - g.turn })}>
          ↔ Oops — it's {other.name}'s turn
        </button>
      </>
    );
  }
  // reveal
  const r = g.result;
  const others = [0, 1, -1].filter((x) => !r || x !== r.team);
  return (
    <>
      <div className="card blp-reveal">
        <div className="blp-big">{!r || r.team < 0 ? '😅 Nobody got it' : `${teams[r.team].emoji} ${teams[r.team].name} +${r.pts}`}</div>
        {g.answer && (
          <div className="blp-answer">
            <b>{g.answer.t}</b> ({g.answer.y})
          </div>
        )}
      </div>
      <button className="btn primary big" onClick={() => act({ k: 'next' })}>
        Next picture ▶
      </button>
      <p className="muted center-text">Tapped the wrong one? Fix it:</p>
      <div className="blp-fix">
        {others.map((x) => (
          <button key={x} className="btn" onClick={() => act({ k: 'fix', team: x })}>
            {x < 0 ? '🙈 Nobody' : `${teams[x].emoji} ${teams[x].name}`}
          </button>
        ))}
      </div>
    </>
  );
}

function Final({ v, g, client }: { v: PlayerView; g: any; client: PlayerClient }) {
  const teams: TeamV[] = g.teams;
  const win = teams[0].score === teams[1].score ? -1 : teams[0].score > teams[1].score ? 0 : 1;
  const w = win >= 0 ? teams[win] : null;
  return (
    <div className="card blp-final">
      <div className="ph-logo">{w ? w.emoji : '🤝'}</div>
      <h1 className="ph-title small" style={w ? { color: w.color } : undefined}>
        {w ? `${w.name} wins!` : "It's a tie!"}
      </h1>
      <p className="big-score">
        {teams[0].score} – {teams[1].score}
      </p>
      {g.myTeam >= 0 && <p>{win < 0 ? 'Nobody lost tonight 😄' : win === g.myTeam ? '🎉 Your team won!' : 'So close! Next time 💪'}</p>}
      {g.stars > 0 && <p className="big-stars">Party ⭐ +{g.stars}</p>}
      <FinalButtons client={client} v={v} />
    </div>
  );
}
