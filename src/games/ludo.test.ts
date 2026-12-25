import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CPU_ROLL_MS,
  DICE_MS,
  HOME,
  HOP_MS,
  PICK_MS,
  ROLL_MS,
  SAFE,
  TV_PID,
  absOf,
  atRisk,
  bestMove,
  legalMoves,
  ludo,
  seatsFor,
  teamOf,
  type LudoState,
} from './ludo/engine';
import type { Fx, GameCtx, Player } from './types';

/** p0 is the Captain. */
function fakeCtx(n = 4) {
  let now = 1_000_000;
  const players: Player[] = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: 'P' + i, avatar: '🦁', color: '#fff', joinedAt: i, connId: 'c' + i,
    connected: true, lastSeen: now, stars: 0,
  }));
  const fx: Fx[] = [];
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
  };
  return { ctx, advance: (ms: number) => (now += ms), fx, ended: () => ended, players };
}
type T = ReturnType<typeof fakeCtx>;

afterEach(() => vi.restoreAllMocks());

function run(t: T, s: LudoState, ms: number) {
  for (let i = 0; i < Math.ceil(ms / 100); i++) {
    t.advance(100);
    ludo.tick(t.ctx, s);
  }
}

/** Make the next random number(s) give this dice value (also picks team 0 to start). */
function nextDice(d: number) {
  vi.spyOn(Math, 'random').mockReturnValue((d - 1) / 6 + 0.01);
}

/** A game with fixed teams: team i gets the listed players. Team 0 starts. */
function game(n: number, members: string[][], settings: any = {}) {
  const t = fakeCtx(n);
  const s = ludo.create(t.ctx, { tokens: 2, teams: members.length, ...settings });
  s.teams.forEach((tm, i) => (tm.members = members[i] || []));
  vi.spyOn(Math, 'random').mockReturnValue(0); // team 0 starts
  expect(ludo.action(t.ctx, s, 'p0', { k: 'start' })).toBe(true);
  vi.restoreAllMocks();
  expect(s.phase).toBe('roll');
  expect(s.turn).toBe(0);
  return { t, s };
}

/** The roller rolls d; the dice animation finishes. */
function rollAs(t: T, s: LudoState, pid: string, d: number) {
  nextDice(d);
  expect(ludo.action(t.ctx, s, pid, { k: 'roll' })).toBe(true);
  vi.restoreAllMocks();
  expect(s.dice).toBe(d);
  run(t, s, DICE_MS + 100);
}

/** Let a move's hops and pause finish. */
function settle(t: T, s: LudoState) {
  if (s.phase === 'move' || s.phase === 'pass') run(t, s, s.endsAt - t.ctx.now() + 100);
}

describe('Ludo', () => {
  it('the board: start squares 13 apart, safe squares, opposite seats for two teams', () => {
    expect([0, 1, 2, 3].map((c) => absOf(c, 0))).toEqual([0, 13, 26, 39]);
    expect(absOf(0, 50)).toBe(50);
    expect(absOf(1, 50)).toBe(11); // Green turns into its lane just before its own start
    expect(absOf(0, -1)).toBe(-1);
    expect(absOf(0, 51)).toBe(-1); // home lane is off the shared track
    for (const c of [0, 1, 2, 3]) expect(SAFE).toContain(absOf(c, 0));
    expect(seatsFor(2)).toEqual([0, 2]);
    expect(seatsFor(3)).toEqual([0, 1, 2]);
    expect(seatsFor(4)).toEqual([0, 1, 2, 3]);
  });

  it('auto teams: one colour per player up to 4, everyone (Captain too) on a team, sizes even', () => {
    const t = fakeCtx(10);
    const s = ludo.create(t.ctx, { tokens: 2, teams: 'auto' });
    expect(s.teams.length).toBe(4);
    const all = s.teams.flatMap((x) => x.members).sort();
    expect(all.length).toBe(10);
    expect(all).toContain('p0');
    const sizes = s.teams.map((x) => x.members.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    expect(s.teams.every((x) => x.tokens.length === 2 && x.tokens.every((p) => p === -1))).toBe(true);
    const two = ludo.create(fakeCtx(2).ctx, { tokens: 4, teams: 'auto' });
    expect(two.teams.map((x) => x.c)).toEqual([0, 2]);
    expect(two.teams[0].tokens.length).toBe(4);
  });

  it('players switch colour before the start; only the Captain or the TV starts', () => {
    const t = fakeCtx(5);
    const s = ludo.create(t.ctx, { tokens: 2, teams: 2 });
    const from = teamOf(s, 'p3');
    expect(ludo.action(t.ctx, s, 'p3', { k: 'team', team: 1 - from })).toBe(true);
    expect(teamOf(s, 'p3')).toBe(1 - from);
    expect(ludo.action(t.ctx, s, 'p3', { k: 'start' })).toBe(false);
    expect(ludo.action(t.ctx, s, TV_PID, { k: 'start' })).toBe(true);
    expect(s.phase).toBe('roll');
    expect(ludo.action(t.ctx, s, 'p3', { k: 'team', team: from })).toBe(false);
  });

  it('a 6 brings a token out; tokens in base or on the same square count as one move', () => {
    const t = fakeCtx(2);
    const s = ludo.create(t.ctx, { tokens: 4, teams: 2 });
    expect(legalMoves(s, 0, 5)).toEqual([]);
    const six = legalMoves(s, 0, 6);
    expect(six.length).toBe(1);
    expect(six[0]).toMatchObject({ from: -1, to: 0, out: true, safe: true });
    s.teams[0].tokens = [10, 10, -1, -1];
    expect(legalMoves(s, 0, 3).map((m) => m.from)).toEqual([10]);
    expect(legalMoves(s, 0, 6).map((m) => m.from)).toEqual([10, -1]);
  });

  it('a token needs the exact number to get home', () => {
    const t = fakeCtx(2);
    const s = ludo.create(t.ctx, { tokens: 2, teams: 2 });
    s.teams[0].tokens = [53, HOME];
    expect(legalMoves(s, 0, 4)).toEqual([]);
    const m = legalMoves(s, 0, 3);
    expect(m.length).toBe(1);
    expect(m[0]).toMatchObject({ to: HOME, home: true });
    s.teams[0].tokens = [48, -1];
    expect(legalMoves(s, 0, 4)[0]).toMatchObject({ to: 52, lane: true });
  });

  it('landing on another colour sends it back to base and rolls again', () => {
    const { t, s } = game(2, [['p0'], ['p1']]); // Red vs Yellow
    s.teams[0].tokens = [5, -1];
    s.teams[1].tokens = [(10 - 26 + 52) % 52, -1]; // Yellow token on track square 10
    rollAs(t, s, 'p0', 5);
    expect(s.phase).toBe('move');
    expect(s.teams[0].tokens[0]).toBe(10);
    expect(s.teams[1].tokens[0]).toBe(-1);
    expect(s.ev).toMatchObject({ k: 'hit', hit: [1], again: true });
    // the bang waits for the token to land
    expect(t.fx.some((f) => f.t === 'sfx' && f.name === 'boom')).toBe(false);
    run(t, s, 5 * HOP_MS + 100);
    expect(t.fx.some((f) => f.t === 'sfx' && f.name === 'boom')).toBe(true);
    settle(t, s);
    expect(s.phase).toBe('roll');
    expect(s.turn).toBe(0); // extra roll
  });

  it('no capture on a safe square: both tokens share it', () => {
    const { t, s } = game(2, [['p0'], ['p1']]);
    s.teams[0].tokens = [3, -1];
    s.teams[1].tokens = [(8 - 26 + 52) % 52, -1]; // Yellow on the star at square 8
    rollAs(t, s, 'p0', 5);
    expect(absOf(0, s.teams[0].tokens[0])).toBe(8);
    expect(s.teams[1].tokens[0]).toBe(34);
    settle(t, s);
    expect(s.turn).toBe(1); // no extra roll
  });

  it('a 6 rolls again, but the third 6 in a row ends the turn', () => {
    const { t, s } = game(2, [['p0'], ['p1']]);
    s.teams[0].tokens = [10, 20];
    rollAs(t, s, 'p0', 6);
    ludo.action(t.ctx, s, 'p0', { k: 'move', i: 0 });
    settle(t, s);
    expect(s.turn).toBe(0);
    rollAs(t, s, 'p0', 6);
    ludo.action(t.ctx, s, 'p0', { k: 'move', i: 0 });
    settle(t, s);
    expect(s.turn).toBe(0);
    const before = s.teams[0].tokens.slice();
    rollAs(t, s, 'p0', 6);
    expect(s.phase).toBe('pass');
    expect(s.ev!.k).toBe('six3');
    expect(s.teams[0].tokens).toEqual(before);
    settle(t, s);
    expect(s.turn).toBe(1);
    expect(s.sixes).toBe(0);
  });

  it('no move: the turn passes (or rolls again on a 6)', () => {
    const { t, s } = game(2, [['p0'], ['p1']]);
    rollAs(t, s, 'p0', 4); // everything in base
    expect(s.phase).toBe('pass');
    expect(s.ev).toMatchObject({ k: 'stuck', again: false });
    settle(t, s);
    expect(s.turn).toBe(1);
    s.teams[1].tokens = [54, 55];
    rollAs(t, s, 'p1', 6);
    expect(s.ev).toMatchObject({ k: 'stuck', again: true });
    settle(t, s);
    expect(s.turn).toBe(1);
  });

  it('only the roller (or the TV, or a teammate when the roller has gone) can roll', () => {
    const { t, s } = game(4, [['p0', 'p2'], ['p1', 'p3']]);
    expect(s.roller).toBe('p0');
    expect(ludo.action(t.ctx, s, 'p1', { k: 'roll' })).toBe(false);
    expect(ludo.action(t.ctx, s, 'p2', { k: 'roll' })).toBe(false);
    expect(ludo.view(t.ctx, s, 'p0').mine).toBe(true);
    expect(ludo.view(t.ctx, s, 'p2').mine).toBe(false);
    t.players[0].connected = false;
    expect(ludo.view(t.ctx, s, 'p2').mine).toBe(true);
    expect(ludo.action(t.ctx, s, 'p2', { k: 'roll' })).toBe(true);
  });

  it('the roller rotates through the team, turn by turn', () => {
    const { t, s } = game(5, [['p0', 'p2', 'p4'], ['p1', 'p3']]);
    const rollers: string[] = [];
    for (let i = 0; i < 6; i++) {
      rollers.push(s.roller!);
      rollAs(t, s, s.roller!, 3); // no move: next team
      settle(t, s);
    }
    expect(rollers).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p1']);
  });

  it('when time runs out the TV rolls, then makes the best move', () => {
    const { t, s } = game(2, [['p0'], ['p1']]);
    s.teams[0].tokens = [5, 30];
    s.teams[1].tokens = [(9 - 26 + 52) % 52, -1]; // a Yellow token on square 9, 4 ahead of Red's first token
    vi.spyOn(Math, 'random').mockReturnValue(3 / 6 + 0.01); // a 4
    run(t, s, ROLL_MS + 100);
    vi.restoreAllMocks();
    expect(s.phase).toBe('rolling');
    run(t, s, DICE_MS + 100);
    expect(s.phase).toBe('pick');
    run(t, s, PICK_MS + 100);
    expect(s.phase).toBe('move');
    expect(s.teams[0].tokens[0]).toBe(9); // it chose the capture
    expect(s.teams[1].tokens[0]).toBe(-1);
  });

  it('a colour with nobody playing is played by the computer, quickly', () => {
    const { t, s } = game(1, [['p0'], []]);
    rollAs(t, s, 'p0', 2);
    settle(t, s);
    expect(s.turn).toBe(1);
    expect(s.roller).toBeNull();
    expect(ludo.view(t.ctx, s, 'p0').teams[1].cpu).toBe(true);
    run(t, s, CPU_ROLL_MS + DICE_MS + 300);
    expect(s.rolls).toBe(2);
  });

  it('the TV remote picks a token with the cursor', () => {
    const { t, s } = game(2, [['p0'], ['p1']]);
    s.teams[0].tokens = [10, 20];
    rollAs(t, s, 'p0', 2);
    expect(s.phase).toBe('pick');
    expect(s.moves.length).toBe(2);
    const first = s.cursor;
    expect(ludo.action(t.ctx, s, 'p0', { k: 'cursor', d: 1 })).toBe(false); // phones tap a move instead
    expect(ludo.action(t.ctx, s, TV_PID, { k: 'cursor', d: 1 })).toBe(true);
    expect(s.cursor).toBe(1 - first);
    const tok = s.moves[s.cursor].tok;
    const from = s.teams[0].tokens[tok];
    expect(ludo.action(t.ctx, s, TV_PID, { k: 'move' })).toBe(true);
    expect(s.teams[0].tokens[tok]).toBe(from + 2);
  });

  it('the best move: home and captures first, and stay out of reach', () => {
    const t = fakeCtx(2);
    const s = ludo.create(t.ctx, { tokens: 2, teams: 2 });
    s.teams[0].tokens = [53, 10];
    expect(legalMoves(s, 0, 3)[bestMove(s, 0, legalMoves(s, 0, 3))].home).toBe(true);
    s.teams[0].tokens = [20, 30];
    s.teams[1].tokens = [(30 - 26 + 52) % 52 - 3, -1]; // Yellow 3 squares behind Red's token on 30
    expect(atRisk(s, 0, 30)).toBe(true);
    const m = legalMoves(s, 0, 4);
    expect(m[bestMove(s, 0, m)].from).toBe(30); // runs from Yellow to the star on 34
  });

  it('the first team with every token home wins; stars by place', () => {
    const { t, s } = game(5, [['p0', 'p4'], ['p1'], ['p2'], ['p3']], { teams: 4 });
    s.teams[0].tokens = [HOME, 55];
    s.teams[1].tokens = [40, 30];
    s.teams[2].tokens = [5, -1];
    s.teams[3].tokens = [HOME, -1];
    rollAs(t, s, 'p0', 1);
    expect(s.winner).toBe(0);
    settle(t, s);
    expect(s.phase).toBe('final');
    expect(s.ranks).toEqual([0, 3, 1, 2]); // a token home beats more steps
    const stars = t.ended()!;
    expect(stars.p0).toBe(7);
    expect(stars.p4).toBe(7);
    expect(stars.p3).toBe(5);
    expect(stars.p1).toBe(3);
    expect(stars.p2).toBe(3);
    expect(ludo.view(t.ctx, s, 'p0').stars).toBe(7);
  });

  it('pause stops the clock; skip rolls for the team', () => {
    const { t, s } = game(2, [['p0'], ['p1']]);
    ludo.control(t.ctx, s, 'pause');
    run(t, s, ROLL_MS * 2);
    expect(s.phase).toBe('roll');
    expect(ludo.action(t.ctx, s, 'p0', { k: 'roll' })).toBe(false);
    ludo.control(t.ctx, s, 'resume');
    expect(s.endsAt - t.ctx.now()).toBeGreaterThan(ROLL_MS - 1000);
    expect(ludo.control(t.ctx, s, 'skip')).toBe(true);
    expect(s.phase).toBe('rolling');
  });

  it('latecomers join the smallest team; the moves list is only sent while picking', () => {
    const t = fakeCtx(3);
    const s = ludo.create(t.ctx, { tokens: 2, teams: 2 });
    const small = s.teams[0].members.length < s.teams[1].members.length ? 0 : 1;
    t.players.push({ id: 'late', name: 'Late', avatar: '🐢', color: '#fff', joinedAt: 9, connId: 'x', connected: true, lastSeen: 0, stars: 0 });
    expect(ludo.join!(t.ctx, s, 'late')).toBe(true);
    expect(teamOf(s, 'late')).toBe(small);
    expect(ludo.join!(t.ctx, s, 'late')).toBe(false);
    expect(ludo.view(t.ctx, s, 'p0').moves).toBeUndefined();
  });

  it('bots play a whole game to the end', () => {
    const t = fakeCtx(0);
    for (let i = 0; i < 4; i++) t.players.push({ id: 'b' + i, name: 'B' + i, avatar: '🤖', color: '#fff', joinedAt: i, connId: null, connected: true, lastSeen: 0, stars: 0, bot: true });
    const s = ludo.create(t.ctx, { tokens: 2, teams: 'auto' });
    expect(s.teams.length).toBe(4);
    ludo.action(t.ctx, s, TV_PID, { k: 'start' });
    for (let i = 0; i < 60000 && s.phase !== 'final'; i++) {
      t.advance(100);
      ludo.tick(t.ctx, s);
      for (const p of t.players) ludo.bot!(t.ctx, s, p.id);
    }
    expect(s.phase).toBe('final');
    expect(s.teams[s.winner].tokens.every((p) => p === HOME)).toBe(true);
  });
});
