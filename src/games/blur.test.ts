import { describe, expect, it } from 'vitest';
import {
  GRACE_MS,
  LOAD_WAIT_MS,
  READY_MS,
  REVEAL_MS,
  TV_PID,
  blur,
  blurPx,
  buildPics,
  current,
  focusAt,
  teamOf,
  worthAt,
  type BlurState,
} from './blur/engine';
import { BLUR_MOVIES, movieId } from './blur/movies';
import type { Fx, GameCtx, Player } from './types';

/** p0 is the Captain (the Quizmaster); p1.. are players. */
function fakeCtx(n = 5) {
  let now = 1_000_000;
  const players: Player[] = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: 'P' + i, avatar: '🦁', color: '#fff', joinedAt: i, connId: 'c' + i,
    connected: true, lastSeen: now, stars: 0,
  }));
  const fx: Fx[] = [];
  const seen: string[] = [];
  let ended: Record<string, number> | null = null;
  const ctx: GameCtx = {
    now: () => now,
    players: () => players,
    active: () => players.filter((p) => p.connected),
    player: (id) => players.find((p) => p.id === id),
    captainId: () => 'p0',
    fx: (f) => fx.push(f),
    end: (s) => { ended = s; },
    voiceMs: () => 0,
    seen: () => seen,
    markSeen: (_g, id) => seen.push(id),
  };
  return { ctx, advance: (ms: number) => (now += ms), fx, ended: () => ended, players, seen };
}
type T = ReturnType<typeof fakeCtx>;

function run(t: T, s: BlurState, ms: number) {
  for (let i = 0; i < ms / 200; i++) {
    t.advance(200);
    blur.tick(t.ctx, s);
  }
}

const QM = 'p0';

function newGame(n = 5, settings: any = {}) {
  const t = fakeCtx(n);
  const s = blur.create(t.ctx, { rounds: 5, era: 'mix', secs: 30, ...settings });
  return { t, s };
}

/** Start the game and bring the first picture up (the TV reports it loaded). */
function toShow(t: T, s: BlurState) {
  if (s.phase === 'teams') expect(blur.action(t.ctx, s, QM, { k: 'next' })).toBe(true);
  expect(s.phase).toBe('ready');
  blur.action(t.ctx, s, TV_PID, { k: 'loaded', img: current(s)!.img });
  run(t, s, READY_MS + 200);
  expect(s.phase).toBe('show');
}

describe('Picture Abhi Baaki Hai', () => {
  it('points drop from 10 to 1 as the picture comes into focus', () => {
    expect(worthAt(0, 30)).toBe(10);
    expect(worthAt(2999, 30)).toBe(10);
    expect(worthAt(3000, 30)).toBe(9);
    expect(worthAt(15000, 30)).toBe(5);
    expect(worthAt(29999, 30)).toBe(1);
    expect(worthAt(60000, 30)).toBe(1);
    expect(worthAt(2000, 20)).toBe(9);
    expect(focusAt(15000, 30)).toBe(0.5);
    expect(blurPx(0)).toBeGreaterThan(50);
    expect(blurPx(0.5)).toBeLessThan(blurPx(0.25));
    expect(blurPx(1)).toBe(0);
  });

  it('every film has a unique id, and the era filter works', () => {
    const ids = BLUR_MOVIES.map(movieId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('don-1978');
    expect(ids).toContain('don-2006');
    const old = buildPics({ rounds: 20, era: 'old', secs: 30 });
    expect(old.every((p) => p.y < 2000)).toBe(true);
    const fresh = buildPics({ rounds: 20, era: 'new', secs: 30 });
    expect(fresh.every((p) => p.y >= 2000)).toBe(true);
  });

  it('uses only films with stills, and picks one of their stills', () => {
    const films = { 'sholay-1975': { tmdb: 1, b: ['/a.jpg', '/b.jpg'], c: ['Amitabh Bachchan'] }, 'lagaan-2001': { tmdb: 2, b: ['/c.jpg'], c: [] } };
    const pics = buildPics({ rounds: 10, era: 'mix', secs: 30 }, [], films);
    expect(pics.map((p) => p.id).sort()).toEqual(['lagaan-2001', 'sholay-1975']);
    const sholay = pics.find((p) => p.id === 'sholay-1975')!;
    expect(['/a.jpg', '/b.jpg']).toContain(sholay.img);
    expect(sholay.cast).toEqual(['Amitabh Bachchan']);
    expect(buildPics({ rounds: 10, era: 'old', secs: 30 }, [], films).map((p) => p.id)).toEqual(['sholay-1975']);
  });

  it('splits the players into two teams, without the Quizmaster', () => {
    const { s } = newGame(6);
    expect(s.phase).toBe('teams');
    const all = s.teams[0].members.concat(s.teams[1].members);
    expect(all.sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(Math.abs(s.teams[0].members.length - s.teams[1].members.length)).toBeLessThanOrEqual(1);
    expect(teamOf(s, QM)).toBe(-1);
  });

  it('players can switch teams before the start, but not after', () => {
    const { t, s } = newGame(5);
    const from = teamOf(s, 'p1');
    expect(blur.action(t.ctx, s, 'p1', { k: 'team', team: 1 - from })).toBe(true);
    expect(teamOf(s, 'p1')).toBe(1 - from);
    expect(blur.action(t.ctx, s, QM, { k: 'team', team: 0 })).toBe(false); // the Quizmaster stays out
    expect(blur.action(t.ctx, s, 'p1', { k: 'next' })).toBe(false); // only the Quizmaster starts
    toShow(t, s);
    expect(blur.action(t.ctx, s, 'p1', { k: 'team', team: from })).toBe(false);
  });

  it('waits for the TV to load the picture before the clock starts', () => {
    const { t, s } = newGame();
    blur.action(t.ctx, s, QM, { k: 'next' });
    run(t, s, READY_MS + 2000);
    expect(s.phase).toBe('ready'); // still loading
    const img = current(s)!.img;
    expect(blur.action(t.ctx, s, 'p1', { k: 'loaded', img })).toBe(false); // only the TV can say so
    blur.action(t.ctx, s, TV_PID, { k: 'loaded', img });
    run(t, s, 400);
    expect(s.phase).toBe('show');
    expect(t.seen).toEqual([current(s)!.id]);
  });

  it('swaps in another film when a picture will not load, and pauses if the internet is down', () => {
    const { t, s } = newGame();
    blur.action(t.ctx, s, QM, { k: 'next' });
    const first = current(s)!.id;
    blur.action(t.ctx, s, TV_PID, { k: 'failed', img: current(s)!.img });
    expect(current(s)!.id).not.toBe(first);
    expect(s.phase).toBe('ready');
    run(t, s, LOAD_WAIT_MS + 400); // times out too
    blur.action(t.ctx, s, TV_PID, { k: 'failed', img: current(s)!.img });
    expect(s.netErr).toBe(true);
    expect(s.paused).toBe(true);
    blur.control(t.ctx, s, 'resume');
    expect(s.netErr).toBe(false);
    expect(s.phase).toBe('ready');
    blur.action(t.ctx, s, TV_PID, { k: 'loaded', img: current(s)!.img });
    run(t, s, READY_MS + 200);
    expect(s.phase).toBe('show');
  });

  it('the Quizmaster gives the points to the team that guessed first', () => {
    const { t, s } = newGame();
    toShow(t, s);
    run(t, s, 7000); // two steps down: worth 8
    expect(blur.action(t.ctx, s, 'p1', { k: 'judge', team: 0 })).toBe(false); // players can't judge
    expect(blur.action(t.ctx, s, QM, { k: 'judge', team: 0 })).toBe(true);
    expect(s.phase).toBe('reveal');
    expect(s.teams[0].score).toBe(8);
    expect(s.result).toEqual({ team: 0, pts: 8, worth: 8 });
    expect(t.fx.some((f) => f.t === 'confetti')).toBe(true);
    run(t, s, REVEAL_MS + 200);
    expect(s.phase).toBe('ready');
    expect(s.idx).toBe(1);
  });

  it('the TV remote can judge too', () => {
    const { t, s } = newGame();
    toShow(t, s);
    expect(blur.action(t.ctx, s, TV_PID, { k: 'judge', team: 1 })).toBe(true);
    expect(s.teams[1].score).toBe(10);
  });

  it('a wrong guess just buzzes; the picture keeps going', () => {
    const { t, s } = newGame();
    toShow(t, s);
    expect(blur.action(t.ctx, s, QM, { k: 'wrong', team: 1 })).toBe(true);
    expect(s.wrong!.team).toBe(1);
    expect(s.phase).toBe('show');
    expect(t.fx.some((f) => f.t === 'sfx' && f.name === 'wrong')).toBe(true);
  });

  it('the year hint shows halfway, and nobody scores if time runs out', () => {
    const { t, s } = newGame();
    toShow(t, s);
    run(t, s, 14000);
    expect(s.hint).toBe(false);
    run(t, s, 1200);
    expect(s.hint).toBe(true);
    expect(blur.view(t.ctx, s, 'p1').hint).toBe(current(s)!.y);
    run(t, s, 15000);
    expect(s.phase).toBe('show'); // clear now: last chance, worth 1
    expect(s.worth).toBe(1);
    run(t, s, GRACE_MS);
    expect(s.phase).toBe('reveal');
    expect(s.result).toEqual({ team: -1, pts: 0, worth: 1 });
    expect(s.teams[0].score + s.teams[1].score).toBe(0);
  });

  it('the Quizmaster can fix a mis-tap', () => {
    const { t, s } = newGame();
    toShow(t, s);
    run(t, s, 3200); // worth 9
    blur.action(t.ctx, s, QM, { k: 'judge', team: 0 });
    expect(blur.action(t.ctx, s, QM, { k: 'fix', team: 1 })).toBe(true);
    expect(s.teams[0].score).toBe(0);
    expect(s.teams[1].score).toBe(9);
    expect(blur.action(t.ctx, s, QM, { k: 'fix', team: -1 })).toBe(true);
    expect(s.teams[1].score).toBe(0);
    expect(s.log[0].team).toBe(-1);
    // and the other way: "nobody" by mistake, then the right team
    run(t, s, REVEAL_MS + 200);
    blur.action(t.ctx, s, TV_PID, { k: 'loaded', img: current(s)!.img });
    run(t, s, READY_MS + 200);
    blur.action(t.ctx, s, QM, { k: 'nobody' });
    blur.action(t.ctx, s, QM, { k: 'fix', team: 0 });
    expect(s.teams[0].score).toBe(10);
  });

  it('pausing freezes the clock and the points', () => {
    const { t, s } = newGame();
    toShow(t, s);
    run(t, s, 4000); // worth 9
    blur.control(t.ctx, s, 'pause');
    run(t, s, 60000);
    expect(s.phase).toBe('show');
    expect(blur.action(t.ctx, s, QM, { k: 'judge', team: 0 })).toBe(false); // no judging while paused
    blur.control(t.ctx, s, 'resume');
    blur.action(t.ctx, s, QM, { k: 'judge', team: 0 });
    expect(s.teams[0].score).toBe(9);
  });

  it('only the Quizmaster sees the answer before the reveal', () => {
    const { t, s } = newGame();
    toShow(t, s);
    const pic = current(s)!;
    expect(blur.view(t.ctx, s, QM).answer.t).toBe(pic.t);
    expect(blur.view(t.ctx, s, QM).judge).toBe(true);
    expect(blur.view(t.ctx, s, 'p1').answer).toBeUndefined();
    expect(JSON.stringify(blur.view(t.ctx, s, 'p1'))).not.toContain(pic.img);
    blur.action(t.ctx, s, QM, { k: 'nobody' });
    expect(blur.view(t.ctx, s, 'p1').answer.t).toBe(pic.t);
  });

  it('latecomers join the smaller team', () => {
    const t = fakeCtx(4); // Quizmaster + 3 players: 2 vs 1
    const s = blur.create(t.ctx, { rounds: 5, era: 'mix', secs: 30 });
    const small = s.teams[0].members.length < s.teams[1].members.length ? 0 : 1;
    t.players.push({ id: 'late', name: 'Late', avatar: '🐢', color: '#fff', joinedAt: 9, connId: 'x', connected: true, lastSeen: 0, stars: 0 });
    expect(blur.join!(t.ctx, s, 'late')).toBe(true);
    expect(teamOf(s, 'late')).toBe(small);
    expect(s.teams[0].members.length).toBe(2);
    expect(s.teams[1].members.length).toBe(2);
    expect(blur.join!(t.ctx, s, 'late')).toBe(false);
  });

  it('plays a whole game; the winning team gets the most stars', () => {
    const { t, s } = newGame(5, { rounds: 3 });
    for (let i = 0; i < 3; i++) {
      toShow(t, s);
      blur.action(t.ctx, s, QM, { k: 'judge', team: i === 2 ? 1 : 0 });
      blur.action(t.ctx, s, QM, { k: 'next' });
    }
    expect(s.phase).toBe('final');
    expect(s.log.length).toBe(3);
    expect(s.teams[0].score).toBe(20);
    expect(s.teams[1].score).toBe(10);
    const stars = t.ended()!;
    for (const pid of s.teams[0].members) expect(stars[pid]).toBe(7);
    for (const pid of s.teams[1].members) expect(stars[pid]).toBe(3);
    expect(stars[QM]).toBe(5);
    expect(blur.view(t.ctx, s, 'p1').log.length).toBe(3);
  });

  it('skip moves things along', () => {
    const { t, s } = newGame();
    blur.control(t.ctx, s, 'skip'); // teams -> picture 1
    expect(s.phase).toBe('ready');
    const first = current(s)!.id;
    blur.control(t.ctx, s, 'skip'); // a different film
    expect(current(s)!.id).not.toBe(first);
    blur.action(t.ctx, s, TV_PID, { k: 'loaded', img: current(s)!.img });
    run(t, s, READY_MS + 200);
    blur.control(t.ctx, s, 'skip'); // show the answer
    expect(s.phase).toBe('reveal');
    blur.control(t.ctx, s, 'skip');
    expect(s.idx).toBe(1);
  });
});
