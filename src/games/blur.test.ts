import { describe, expect, it } from 'vitest';
import {
  HINT_STEP,
  LOAD_WAIT_MS,
  PIXELS,
  READY_MS,
  REVEAL_MS,
  STEPS,
  TV_PID,
  blur,
  buildPics,
  current,
  teamOf,
  worthOf,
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
const qm = (t: T, s: BlurState, a: any) => blur.action(t.ctx, s, QM, a);

function newGame(n = 5, settings: any = {}) {
  const t = fakeCtx(n);
  const s = blur.create(t.ctx, { rounds: 5, era: 'mix', ...settings });
  return { t, s };
}

/** Start the game (or move on) and bring the next picture up (the TV reports it loaded). */
function toShow(t: T, s: BlurState) {
  if (s.phase === 'teams' || s.phase === 'reveal') expect(qm(t, s, { k: 'next' })).toBe(true);
  expect(s.phase).toBe('ready');
  blur.action(t.ctx, s, TV_PID, { k: 'loaded', img: current(s)!.img });
  run(t, s, READY_MS + 200);
  expect(s.phase).toBe('show');
}

describe('Picture Abhi Baaki Hai', () => {
  it('5 reveal steps, worth 10, 8, 6, 4 and 2 points', () => {
    expect(STEPS).toBe(5);
    expect(PIXELS.length).toBe(STEPS);
    expect(PIXELS[STEPS - 1]).toBe(0); // the last step is the clear picture
    for (let i = 1; i < STEPS - 1; i++) expect(PIXELS[i]).toBeGreaterThan(PIXELS[i - 1]);
    expect([1, 2, 3, 4, 5].map(worthOf)).toEqual([10, 8, 6, 4, 2]);
  });

  it('every film has a unique id, and the era filter works', () => {
    const ids = BLUR_MOVIES.map(movieId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('don-1978');
    expect(ids).toContain('don-2006');
    expect(BLUR_MOVIES.filter((m) => m.y < 1990).length).toBeLessThanOrEqual(12); // mostly 90s onwards
    const old = buildPics({ rounds: 20, era: 'old' });
    expect(old.every((p) => p.y < 2000)).toBe(true);
    const fresh = buildPics({ rounds: 20, era: 'new' });
    expect(fresh.every((p) => p.y >= 2000)).toBe(true);
  });

  it('uses only films with stills, and picks one of their stills', () => {
    const films = {
      'sholay-1975': { tmdb: 1, b: ['/a.jpg', '/b.jpg'], c: ['Amitabh Bachchan'] },
      'lagaan-2001': { tmdb: 2, b: ['/c.jpg'], c: [] },
      'khalnayak-1993': { tmdb: 3, b: [], c: [] }, // every still shows the title: sits out
    };
    const pics = buildPics({ rounds: 10, era: 'mix' }, [], films);
    expect(pics.map((p) => p.id).sort()).toEqual(['lagaan-2001', 'sholay-1975']);
    const sholay = pics.find((p) => p.id === 'sholay-1975')!;
    expect(['/a.jpg', '/b.jpg']).toContain(sholay.img);
    expect(sholay.cast).toEqual(['Amitabh Bachchan']);
    expect(buildPics({ rounds: 10, era: 'old' }, [], films).map((p) => p.id)).toEqual(['sholay-1975']);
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

  it('waits for the TV to load the picture before it shows', () => {
    const { t, s } = newGame();
    qm(t, s, { k: 'next' });
    run(t, s, READY_MS + 2000);
    expect(s.phase).toBe('ready'); // still loading
    const img = current(s)!.img;
    expect(blur.action(t.ctx, s, 'p1', { k: 'loaded', img })).toBe(false); // only the TV can say so
    blur.action(t.ctx, s, TV_PID, { k: 'loaded', img });
    run(t, s, 400);
    expect(s.phase).toBe('show');
    expect(s.step).toBe(1);
    expect(t.seen).toEqual([current(s)!.id]);
  });

  it('swaps in another film when a picture will not load, and pauses if the internet is down', () => {
    const { t, s } = newGame();
    qm(t, s, { k: 'next' });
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

  it('there is no clock: the picture waits for the Quizmaster', () => {
    const { t, s } = newGame();
    toShow(t, s);
    run(t, s, 10 * 60 * 1000);
    expect(s.phase).toBe('show');
    expect(s.step).toBe(1);
  });

  it('the team on turn asks to reveal more: clearer but worth less, and it keeps the turn', () => {
    const { t, s } = newGame();
    toShow(t, s);
    expect(s.turn).toBe(0); // Team Chai starts picture 1
    expect(blur.action(t.ctx, s, 'p1', { k: 'more' })).toBe(false); // players can't press it
    for (let i = 0; i < 3; i++) expect(qm(t, s, { k: 'more' })).toBe(true);
    expect(s.step).toBe(4);
    expect(s.turn).toBe(0);
    expect(blur.view(t.ctx, s, 'p1').worth).toBe(4);
    expect(qm(t, s, { k: 'right' })).toBe(true);
    expect(s.phase).toBe('reveal');
    expect(s.teams[0].score).toBe(4);
    expect(s.result).toEqual({ team: 0, pts: 4, worth: 4 });
    expect(t.fx.some((f) => f.t === 'confetti')).toBe(true);
  });

  it('a wrong answer hands the same picture to the other team', () => {
    const { t, s } = newGame();
    toShow(t, s);
    qm(t, s, { k: 'more' }); // worth 8
    expect(qm(t, s, { k: 'wrong' })).toBe(true);
    expect(s.phase).toBe('show');
    expect(s.turn).toBe(1);
    expect(s.step).toBe(2); // same picture, same step
    expect(s.wrong!.team).toBe(0);
    expect(t.fx.some((f) => f.t === 'sfx' && f.name === 'wrong')).toBe(true);
    qm(t, s, { k: 'right' });
    expect(s.teams[1].score).toBe(8);
    expect(s.teams[0].score).toBe(0);
  });

  it('wrong answers keep passing the turn back and forth', () => {
    const { t, s } = newGame();
    toShow(t, s);
    qm(t, s, { k: 'wrong' });
    qm(t, s, { k: 'wrong' });
    expect(s.turn).toBe(0);
    expect(s.misses).toBe(2);
  });

  it('the starting team alternates picture by picture', () => {
    const { t, s } = newGame();
    toShow(t, s);
    expect(s.turn).toBe(0);
    qm(t, s, { k: 'wrong' }); // Samosa's turn now
    qm(t, s, { k: 'nobody' });
    toShow(t, s);
    expect(s.turn).toBe(1); // picture 2: Samosa starts
    expect(s.step).toBe(1);
    expect(s.misses).toBe(0);
    qm(t, s, { k: 'right' });
    toShow(t, s);
    expect(s.turn).toBe(0);
  });

  it('the year hint shows from halfway; the last step is the clear picture, worth 2', () => {
    const { t, s } = newGame();
    toShow(t, s);
    for (let i = 1; i < HINT_STEP - 1; i++) qm(t, s, { k: 'more' });
    expect(blur.view(t.ctx, s, 'p1').hint).toBe(0);
    qm(t, s, { k: 'more' });
    expect(s.step).toBe(HINT_STEP);
    expect(blur.view(t.ctx, s, 'p1').hint).toBe(current(s)!.y);
    while (s.step < STEPS) qm(t, s, { k: 'more' });
    expect(qm(t, s, { k: 'more' })).toBe(false);
    expect(blur.view(t.ctx, s, 'p1').worth).toBe(2);
    qm(t, s, { k: 'right' });
    expect(s.teams[0].score).toBe(2);
  });

  it('nobody: the answer shows with no points, and the game moves on by itself after a while', () => {
    const { t, s } = newGame();
    toShow(t, s);
    qm(t, s, { k: 'nobody' });
    expect(s.result).toEqual({ team: -1, pts: 0, worth: 10 });
    run(t, s, REVEAL_MS + 200);
    expect(s.phase).toBe('ready');
    expect(s.idx).toBe(1);
  });

  it('the TV remote can judge too', () => {
    const { t, s } = newGame();
    toShow(t, s);
    expect(blur.action(t.ctx, s, TV_PID, { k: 'more' })).toBe(true);
    expect(blur.action(t.ctx, s, TV_PID, { k: 'wrong' })).toBe(true);
    expect(blur.action(t.ctx, s, TV_PID, { k: 'right' })).toBe(true);
    expect(s.teams[1].score).toBe(8);
  });

  it('the Quizmaster can put the turn right, and fix a mis-tap after the reveal', () => {
    const { t, s } = newGame();
    toShow(t, s);
    qm(t, s, { k: 'wrong' }); // oops
    expect(qm(t, s, { k: 'turn', team: 0 })).toBe(true);
    expect(s.turn).toBe(0);
    qm(t, s, { k: 'more' }); // worth 8
    qm(t, s, { k: 'right' });
    expect(qm(t, s, { k: 'fix', team: 1 })).toBe(true);
    expect(s.teams[0].score).toBe(0);
    expect(s.teams[1].score).toBe(8);
    expect(qm(t, s, { k: 'fix', team: -1 })).toBe(true);
    expect(s.teams[1].score).toBe(0);
    expect(s.log[0].team).toBe(-1);
  });

  it('pausing blocks the buttons', () => {
    const { t, s } = newGame();
    toShow(t, s);
    blur.control(t.ctx, s, 'pause');
    expect(qm(t, s, { k: 'more' })).toBe(false);
    expect(qm(t, s, { k: 'right' })).toBe(false);
    blur.control(t.ctx, s, 'resume');
    expect(qm(t, s, { k: 'right' })).toBe(true);
  });

  it('only the Quizmaster sees the answer before the reveal', () => {
    const { t, s } = newGame();
    toShow(t, s);
    const pic = current(s)!;
    expect(blur.view(t.ctx, s, QM).answer.t).toBe(pic.t);
    expect(blur.view(t.ctx, s, QM).judge).toBe(true);
    expect(blur.view(t.ctx, s, 'p1').answer).toBeUndefined();
    expect(JSON.stringify(blur.view(t.ctx, s, 'p1'))).not.toContain(pic.img);
    qm(t, s, { k: 'nobody' });
    expect(blur.view(t.ctx, s, 'p1').answer.t).toBe(pic.t);
  });

  it('latecomers join the smaller team', () => {
    const t = fakeCtx(4); // Quizmaster + 3 players: 2 vs 1
    const s = blur.create(t.ctx, { rounds: 5, era: 'mix' });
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
    toShow(t, s);
    qm(t, s, { k: 'right' }); // Chai +10
    toShow(t, s);
    qm(t, s, { k: 'wrong' }); // Samosa wrong, over to Chai
    qm(t, s, { k: 'more' });
    qm(t, s, { k: 'right' }); // Chai +8
    toShow(t, s);
    qm(t, s, { k: 'more' });
    qm(t, s, { k: 'more' });
    qm(t, s, { k: 'right' }); // Chai's turn again (picture 3): +6
    qm(t, s, { k: 'next' });
    expect(s.phase).toBe('final');
    expect(s.log.length).toBe(3);
    expect(s.teams[0].score).toBe(24);
    expect(s.teams[1].score).toBe(0);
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
