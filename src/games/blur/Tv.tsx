import { useEffect } from 'react';
import type { Room } from '../../host/room';
import { useNow } from '../../lib/hooks';
import { Emo } from '../../lib/Emo';
import { PausedOverlay } from '../../tv/common';
import { GAME_META } from '../registry';
import { MAX_PTS, blurPx, current, focusAt, imgUrl, worthAt, type BlurState } from './engine';

// ---------- picture loading ----------
const cache = new Map<string, Promise<void>>();

/** Load (and decode) a picture once; later calls share the same promise. A failed load can be retried. */
function preload(src: string): Promise<void> {
  let p = cache.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        const d = im.decode ? im.decode().catch(() => {}) : Promise.resolve();
        d.then(() => resolve());
      };
      im.onerror = () => reject(new Error('load'));
      im.src = src;
    });
    p.catch(() => cache.delete(src));
    cache.set(src, p);
  }
  return p;
}

function esc(t: string): string {
  return t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Stand-in picture for testing before any TMDB stills have been looked up. */
function testPicture(title: string): string {
  let h = 7;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0;
  const a = h % 360;
  const b = (a + 140) % 360;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${a},70%,45%)"/><stop offset="1" stop-color="hsl(${b},70%,28%)"/></linearGradient></defs>` +
    `<rect width="1280" height="720" fill="url(#g)"/>` +
    `<circle cx="${280 + (h % 420)}" cy="300" r="170" fill="hsl(${(a + 60) % 360},80%,62%)"/>` +
    `<rect x="760" y="${150 + (h % 200)}" width="300" height="300" rx="40" fill="hsl(${(a + 200) % 360},80%,66%)"/>` +
    `<text x="640" y="650" font-family="sans-serif" font-size="70" font-weight="bold" fill="#fff" text-anchor="middle">TEST PICTURE · ${esc(title)}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function picSrc(img: string, size = 'w1280'): string {
  return img.startsWith('test:') ? testPicture(img.slice(5)) : imgUrl(img, size);
}

function judgeName(room: Room): string {
  const id = room.captainId;
  const p = id ? room.ctx.player(id) : undefined;
  return p ? p.name : '';
}

export function BlurTv({ room, s }: { room: Room; s: BlurState }) {
  const now = useNow(200);
  const pic = current(s);

  // Tell the game when the TV has the picture ready (it waits before starting the clock).
  const readyKey = s.phase === 'ready' && pic ? pic.img + '@' + s.startedAt : '';
  useEffect(() => {
    if (!readyKey || !pic) return;
    const img = pic.img;
    let live = true;
    preload(picSrc(img)).then(
      () => live && room.tvAct({ k: 'loaded', img }),
      () => live && room.tvAct({ k: 'failed', img }),
    );
    return () => {
      live = false;
    };
  }, [readyKey]);

  // Fetch the next picture while this one is on screen.
  useEffect(() => {
    const next = s.pics[s.idx + 1];
    if (next) preload(picSrc(next.img)).catch(() => {});
  }, [s.idx, s.pics.length]);

  if (s.phase === 'teams') return <BlurTeams room={room} s={s} />;
  if (s.phase === 'final') return <BlurFinal room={room} s={s} />;

  const secs = s.settings.secs;
  const t = s.paused ? s.pausedAt : now;
  const e = t - s.startedAt;
  const focus = s.phase === 'show' ? focusAt(e, secs) : s.phase === 'reveal' ? 1 : 0;
  const worth = s.phase === 'show' ? worthAt(e, secs) : MAX_PTS;
  const last = s.phase === 'show' && e >= secs * 1000;
  const r = s.result;
  const winner = r && r.team >= 0 ? s.teams[r.team] : null;

  let headline = '';
  let clock: string | number = '🖼️';
  let hot = false;
  if (s.phase === 'ready') headline = 'Get ready…';
  else if (s.phase === 'show') {
    headline = last ? '⏰ Last chance — the picture is clear!' : 'Shout the film’s name!';
    clock = last ? Math.max(0, Math.ceil((s.endsAt - t) / 1000)) : Math.max(0, Math.ceil((secs * 1000 - e) / 1000));
    hot = last;
  } else if (s.phase === 'reveal') {
    headline = winner ? `${winner.name} got it!` : 'Nobody got this one 😅';
    clock = winner ? '🎉' : '😅';
  }

  const readyLeft = Math.ceil((s.endsAt - t) / 1000);
  const loaded = !!pic && s.loaded === pic.img;
  const jn = judgeName(room);

  return (
    <div className="bl">
      <div className="bb-head">
        <h1>
          <Emo e="🖼️" size={62} /> Picture Abhi Baaki Hai
        </h1>
        <span className="bb-round">
          Picture <b>{s.idx + 1}</b> of {s.pics.length}
        </span>
        <div className="bb-headline" key={headline}>
          {headline}
        </div>
        <div className={'bb-clock' + (typeof clock === 'number' ? '' : ' off') + (hot ? ' hot' : '')}>{typeof clock === 'number' ? clock : <Emo e={clock} size={56} />}</div>
      </div>

      {s.teams.map((_, i) => (
        <TeamPanel key={i} room={room} s={s} i={i} now={t} />
      ))}

      <div className={'bl-frame' + (s.phase === 'reveal' ? ' revealed' : '')} style={winner ? { borderColor: winner.color } : undefined}>
        {pic && (s.phase === 'show' || s.phase === 'reveal') && (
          <img
            key={pic.img}
            className="bl-img"
            src={picSrc(pic.img)}
            alt=""
            style={{ filter: `blur(${blurPx(focus)}px)`, transform: `scale(${(1.06 + 0.14 * (1 - focus)).toFixed(3)})` }}
          />
        )}
        {s.phase === 'ready' && (
          <div className="bl-ready">
            <div className="bl-ready-n">Picture {s.idx + 1}</div>
            <div className="bl-ready-c" key={readyLeft}>
              {loaded && readyLeft > 0 ? readyLeft : loaded ? '🎬' : 'Loading the picture…'}
            </div>
          </div>
        )}
        {s.phase === 'reveal' && pic && (
          <div className="bl-answer">
            <div className="bl-answer-t">{pic.t}</div>
            <div className="bl-answer-s">
              {pic.y}
              {pic.cast.length > 0 && ' · ' + pic.cast.slice(0, 3).join(', ')}
            </div>
          </div>
        )}
      </div>

      <div className="bl-foot">
        {s.phase === 'show' && (
          <>
            <div className={'bl-worth' + (worth <= 3 ? ' low' : '')} key={worth}>
              Worth <b>{worth}</b> {worth === 1 ? 'point' : 'points'}
            </div>
            <div className="bl-focus">
              <div style={{ width: focus * 100 + '%' }} />
            </div>
            <div className={'bl-hint' + (s.hint ? ' on' : '')}>{s.hint && pic ? `📅 Released in ${pic.y}` : '📅 Year hint at halfway'}</div>
          </>
        )}
        {s.phase === 'reveal' && r && (
          <div className="bl-result" style={winner ? { color: winner.color } : undefined}>
            {winner ? (
              <>
                <Emo e={winner.emoji} size={64} /> {winner.name} <b>+{r.pts}</b>
              </>
            ) : (
              'No points this time'
            )}
          </div>
        )}
        {s.phase === 'ready' && <div className="bl-result dim">The picture starts blurry and comes into focus over {secs} seconds</div>}
      </div>

      <p className="bl-tip">
        🎬 {jn ? `${jn} is the Quizmaster` : 'The Captain is the Quizmaster'} · TV remote: ◀ / ▶ = that team got it · OK = show the answer
      </p>

      {s.paused && (s.netErr ? <NetError /> : <PausedOverlay />)}
    </div>
  );
}

function TeamPanel({ room, s, i, now }: { room: Room; s: BlurState; i: number; now: number }) {
  const t = s.teams[i];
  const wrong = !!s.wrong && s.wrong.team === i && now - s.wrong.at < 2500 && s.phase === 'show';
  const won = s.phase === 'reveal' && !!s.result && s.result.team === i;
  const lead = t.score > s.teams[1 - i].score;
  const members = t.members.map((id) => room.ctx.player(id)).filter(Boolean) as { name: string; avatar: string }[];
  return (
    <div className={'bl-team side-' + i + (wrong ? ' wrong' : '') + (won ? ' won' : '')} style={{ borderColor: t.color }}>
      <Emo e={t.emoji} size={80} />
      <div className="bl-tname" style={{ color: t.color }}>
        {t.name}
      </div>
      <div className="bl-tscore" key={t.score}>
        {t.score}
      </div>
      <div className="bl-tpts">{lead ? '👑 in the lead' : 'points'}</div>
      <div className="bl-tmembers">
        {members.slice(0, 8).map((p, k) => (
          <span key={k}>
            <Emo e={p.avatar} size={30} /> {p.name}
          </span>
        ))}
        {members.length > 8 && <span className="more">+{members.length - 8} more</span>}
      </div>
      {wrong && <div className="bl-wrong">❌ Wrong!</div>}
      {won && s.result && <div className="bl-plus">+{s.result.pts}</div>}
    </div>
  );
}

function BlurTeams({ room, s }: { room: Room; s: BlurState }) {
  const jn = judgeName(room);
  const meta = GAME_META.blur;
  return (
    <div className="bl">
      <div className="bb-head">
        <h1>
          <Emo e="🖼️" size={62} /> Picture Abhi Baaki Hai
        </h1>
        <div className="bb-headline">Pick your team on your phone!</div>
        <div className="bb-clock off">
          <Emo e="👥" size={56} />
        </div>
      </div>
      <div className="bl-pick">
        {s.teams.map((t, i) => {
          const members = t.members.map((id) => room.ctx.player(id)).filter(Boolean) as { name: string; avatar: string }[];
          return (
            <div key={i} className="bl-pcol" style={{ borderColor: t.color }}>
              <Emo e={t.emoji} size={100} />
              <h2 style={{ color: t.color }}>{t.name}</h2>
              <div className="bl-plist">
                {members.map((p, k) => (
                  <span key={k}>
                    <Emo e={p.avatar} size={40} /> {p.name}
                  </span>
                ))}
                {members.length === 0 && <p className="dim">No players yet — that's fine, just pick who's on which side!</p>}
              </div>
            </div>
          );
        })}
        <div className="bl-vs">VS</div>
      </div>
      <ul className="bl-rules">
        {meta.rules.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      <p className="bl-start">
        {jn ? (
          <>
            🎬 Quizmaster: <b>{jn}</b> — tap <b>Start</b> on your phone when the teams are ready
          </>
        ) : (
          <>Press OK on the TV remote to start</>
        )}
      </p>
      <p className="bl-credit">Movie stills from TMDB · This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </div>
  );
}

function BlurFinal({ room, s }: { room: Room; s: BlurState }) {
  const [a, b] = s.teams;
  const win = a.score === b.score ? -1 : a.score > b.score ? 0 : 1;
  const w = win >= 0 ? s.teams[win] : null;
  const got = s.teams.map((_, i) => s.log.filter((l) => l.team === i).length);
  return (
    <div className="bl">
      <h1 className="bl-final-title" style={w ? { color: w.color } : undefined}>
        {w ? (
          <>
            <Emo e={w.emoji} size={110} /> {w.name} wins!
          </>
        ) : (
          <>
            <Emo e="🤝" size={110} /> It's a tie!
          </>
        )}
      </h1>
      <div className="bl-final-scores">
        {s.teams.map((t, i) => {
          const members = t.members.map((id) => room.ctx.player(id)).filter(Boolean) as { name: string; avatar: string }[];
          return (
            <div key={i} className={'bl-fs' + (win === i ? ' win' : '')} style={{ borderColor: t.color }}>
              <div className="bl-fs-name" style={{ color: t.color }}>
                <Emo e={t.emoji} size={52} /> {t.name}
              </div>
              <div className="bl-fs-score">{t.score}</div>
              <div className="bl-fs-sub">
                {got[i]} {got[i] === 1 ? 'film' : 'films'} guessed · +⭐{win < 0 ? 5 : win === i ? 7 : 3} each
              </div>
              <div className="bl-fs-members">
                {members.slice(0, 10).map((p, k) => (
                  <Emo key={k} e={p.avatar} size={36} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="bl-strip">
        {s.log.slice(0, 20).map((l, i) => {
          const t = l.team >= 0 ? s.teams[l.team] : null;
          return (
            <div key={i} className="bl-thumb" style={{ borderColor: t ? t.color : 'var(--line)' }}>
              <img src={picSrc(l.img, 'w300')} alt="" />
              <span className="bl-thumb-t">{l.t}</span>
              <span className="bl-thumb-p">{t ? `${t.emoji} +${l.pts}` : '—'}</span>
            </div>
          );
        })}
      </div>
      <p className="final-hint">Captain — pick the next game on your phone! (TV remote: OK = lobby)</p>
    </div>
  );
}

function NetError() {
  return (
    <div className="paused-overlay">
      <Emo e="📡" size={160} />
      <h1>Can't load the pictures</h1>
      <p>Check the TV's internet connection, then the Captain taps Resume to try again</p>
    </div>
  );
}
