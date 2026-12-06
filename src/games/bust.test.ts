import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCard, bust, bustChance, draw, longestRun, newTurn, rowScore, straightBonus, type BustState, type CardV } from './bust/engine';
import { BUST_LINES } from './bust/host';
import type { Fx, GameCtx, Player } from './types';

function fakeCtx(n = 3) {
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
    fx: (f) => fx.push(f),
    end: (s) => { ended = s; },
    voiceMs: () => 0,
  };
  return { ctx, advance: (ms: number) => (now += ms), fx, ended: () => ended, players };
}
type T = ReturnType<typeof fakeCtx>;

const voices = (t: T) => t.fx.filter((f) => f.t === 'voice').map((f) => (f as any).key as string);

/** Run the game clock forward in 200ms ticks. */
function run(t: T, s: BustState, ms: number) {
  for (let i = 0; i < ms / 200; i++) {
    t.advance(200);
    bust.tick(t.ctx, s);
  }
}

/** A random number that makes draw() give this card. */
function roll(v: CardV): number {
  if (typeof v === 'number') return ((v - 1) * 17 + 1) / 200;
  return { star: 0.86, charm: 0.92, fire: 0.97 }[v];
}

/** Turn the face-down card over, as this card. */
function deal(t: T, s: BustState, v: CardV) {
  expect(s.phase).toBe('flip');
  vi.spyOn(Math, 'random').mockReturnValueOnce(roll(v));
  bust.control(t.ctx, s, 'skip');
}

/** Play the current player's whole turn: flip these cards, then bank (unless busted). */
function playTurn(t: T, s: BustState, cards: CardV[]) {
  expect(s.phase).toBe('turn');
  const pid = s.turn!.pid;
  bust.control(t.ctx, s, 'skip'); // turn -> face-down card
  cards.forEach((c, i) => {
    deal(t, s, c);
    if (i < cards.length - 1) expect(bust.action(t.ctx, s, pid, { k: 'flip' })).toBe(true);
  });
  if (s.turn!.status === 'in') expect(bust.action(t.ctx, s, pid, { k: 'bank' })).toBe(true);
  expect(s.phase).toBe('result');
  bust.control(t.ctx, s, 'skip'); // result -> next player
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('bank or bust cards', () => {
  it('draws numbers 1–10 and the three specials with the right odds', () => {
    expect(draw(() => 0)).toBe(1);
    expect(draw(() => 0.8499)).toBe(10);
    expect(draw(() => 0.85)).toBe('star');
    expect(draw(() => 0.91)).toBe('charm');
    expect(draw(() => 0.9999)).toBe('fire');
    for (const v of [1, 5, 10, 'star', 'charm', 'fire'] as CardV[]) expect(draw(() => roll(v))).toBe(v);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 20000; i++) {
      const v = String(draw());
      counts[v] = (counts[v] || 0) + 1;
    }
    for (let n = 1; n <= 10; n++) expect(counts[n] / 20000).toBeCloseTo(0.085, 1);
    expect(counts.star / 20000).toBeCloseTo(0.06, 1);
  });

  it('adds up numbers and stars, doubles with fire, and busts on a double', () => {
    const r = newTurn('x');
    expect(applyCard(r, 3)).toBe('num');
    expect(applyCard(r, 7)).toBe('num');
    expect(applyCard(r, 'star')).toBe('special');
    expect(rowScore(r)).toBe(15);
    expect(bustChance(r)).toBeCloseTo(2 * 0.085);
    applyCard(r, 'fire');
    expect(rowScore(r)).toBe(30);
    expect(applyCard(r, 7)).toBe('bust');
    expect(r.status).toBe('bust');
    expect(rowScore(r)).toBe(0);
    expect(r.cards[r.cards.length - 1].x).toBe('bust');
  });

  it('a lucky charm throws away one double, then is used up', () => {
    const r = newTurn('x');
    applyCard(r, 5);
    applyCard(r, 'charm');
    expect(r.charm).toBe(true);
    expect(applyCard(r, 5)).toBe('saved');
    expect(r.status).toBe('in');
    expect(r.charm).toBe(false);
    expect(rowScore(r)).toBe(5);
    expect(r.cards.map((c) => c.x)).toEqual([undefined, 'used', 'saved']);
    expect(applyCard(r, 5)).toBe('bust');
  });

  it('a second charm or fire is worth +5 instead (no ×4)', () => {
    const r = newTurn('x');
    applyCard(r, 10);
    applyCard(r, 'fire');
    expect(applyCard(r, 'fire')).toBe('spare');
    applyCard(r, 'charm');
    expect(applyCard(r, 'charm')).toBe('spare');
    // (10 + 5 spare fire + 5 spare charm) x2
    expect(rowScore(r)).toBe(40);
    expect(r.charm).toBe(true);
  });

  it('numbers in a row earn a straight bonus: 3 = +10, 4 = +20', () => {
    const r = newTurn('x');
    for (const n of [4, 6, 5]) applyCard(r, n);
    expect(longestRun(r)).toBe(3);
    expect(straightBonus(r)).toBe(10);
    expect(rowScore(r)).toBe(15 + 10);
    applyCard(r, 7);
    expect(straightBonus(r)).toBe(20);
    expect(rowScore(r)).toBe(22 + 20);
    applyCard(r, 'fire'); // fire doubles the cards, not the bonus
    expect(rowScore(r)).toBe(44 + 20);

    const gaps = newTurn('y');
    for (const n of [1, 3, 5, 7]) applyCard(gaps, n);
    expect(straightBonus(gaps)).toBe(0);

    // a double the charm threw away doesn't count toward a run
    const saved = newTurn('z');
    for (const v of [2, 'charm', 2, 3] as CardV[]) applyCard(saved, v);
    expect(longestRun(saved)).toBe(2);
    applyCard(saved, 4);
    expect(rowScore(saved)).toBe(9 + 10);
  });
});

describe('bank or bust engine', () => {
  it('one player at a time: flip, bank, then the next player', () => {
    const t = fakeCtx(3);
    const s = bust.create(t.ctx, { turns: 2, speed: 'normal', voice: 'on' });
    expect(s.phase).toBe('intro');
    expect(voices(t)).toEqual(['bb:start']);
    bust.control(t.ctx, s, 'skip');
    expect(s.phase).toBe('turn');
    expect(s.round).toBe(1);
    expect(s.order.slice().sort()).toEqual(['p0', 'p1', 'p2']);
    const me = s.order[0];
    const them = s.order[1];
    expect(s.turn!.pid).toBe(me);
    expect(voices(t)).toContain('bb:turn');
    // nobody acts until the first card is up
    expect(bust.action(t.ctx, s, me, { k: 'flip' })).toBe(false);
    run(t, s, 2600);
    expect(s.phase).toBe('flip');
    deal(t, s, 5);
    expect(s.phase).toBe('decide');
    expect(s.turn!.cards).toEqual([{ v: 5 }]);
    expect(voices(t)).toContain('bb:n5');

    // the others can't play, only shout
    expect(bust.action(t.ctx, s, them, { k: 'flip' })).toBe(false);
    expect(bust.action(t.ctx, s, them, { k: 'bank' })).toBe(false);
    expect(bust.action(t.ctx, s, them, { k: 'vote', v: 'flip' })).toBe(true);
    expect(bust.action(t.ctx, s, them, { k: 'vote', v: 'flip' })).toBe(false);
    expect(bust.action(t.ctx, s, me, { k: 'vote', v: 'bank' })).toBe(false);
    const watcher = bust.view(t.ctx, s, them);
    expect(watcher.mine).toBe(false);
    expect(watcher.vote).toBe('flip');
    expect(watcher.votes).toEqual({ flip: 1, bank: 0 });
    expect(watcher.next).toBe(1);
    expect(watcher.turn.pid).toBe(me);
    expect(watcher.turn.pts).toBe(5);
    expect(bust.view(t.ctx, s, me).mine).toBe(true);

    expect(bust.action(t.ctx, s, me, { k: 'flip' })).toBe(true);
    expect(s.phase).toBe('flip');
    expect(s.votes).toEqual({}); // a fresh shout for every card
    deal(t, s, 6);
    expect(bust.view(t.ctx, s, me).turn.pts).toBe(11);
    expect(bust.action(t.ctx, s, me, { k: 'bank' })).toBe(true);
    expect(s.turn!.status).toBe('banked');
    expect(s.totals[me]).toBe(11);
    expect(s.history[me]).toEqual([11]);
    expect(s.best).toEqual({ pid: me, pts: 11 });
    expect(s.phase).toBe('result');
    expect(bust.action(t.ctx, s, me, { k: 'bank' })).toBe(false);

    run(t, s, 3200);
    expect(s.phase).toBe('turn');
    expect(s.turn!.pid).toBe(them);
    const after = bust.view(t.ctx, s, me);
    expect(after.mineThisRound).toBe(11);
    expect(after.next).toBe(-1);
  });

  it('a double busts the turn to zero', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { turns: 1, speed: 'normal', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    const me = s.turn!.pid;
    bust.control(t.ctx, s, 'skip');
    deal(t, s, 8);
    bust.action(t.ctx, s, me, { k: 'flip' });
    deal(t, s, 8);
    expect(s.phase).toBe('result');
    expect(s.turn!.status).toBe('bust');
    expect(s.totals[me]).toBe(0);
    expect(s.history[me]).toEqual([0]);
    expect(voices(t)).toContain('bb:bust');
    expect(bust.view(t.ctx, s, me).turn.pts).toBe(0);
  });

  it('banks for you when the clock runs out', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { turns: 1, speed: 'fast', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    const me = s.turn!.pid;
    bust.control(t.ctx, s, 'skip');
    deal(t, s, 7);
    run(t, s, 9800);
    expect(s.phase).toBe('decide');
    run(t, s, 400);
    expect(s.phase).toBe('result');
    expect(s.turn!.status).toBe('banked');
    expect(s.turn!.auto).toBe(true);
    expect(s.totals[me]).toBe(7);
    expect(voices(t)).toContain('bb:timeout');
  });

  it('banks a straight with its bonus, and the host calls it', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { turns: 1, speed: 'normal', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    const me = s.turn!.pid;
    playTurn(t, s, [4, 5, 6]);
    expect(s.totals[me]).toBe(25);
    expect(voices(t)).toContain('bb:straight');
  });

  it('the host reacts once when the crowd clearly agrees', () => {
    const t = fakeCtx(5);
    const s = bust.create(t.ctx, { turns: 1, speed: 'normal', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    bust.control(t.ctx, s, 'skip');
    deal(t, s, 3);
    run(t, s, 400);
    const crowd = s.order.slice(1);
    bust.action(t.ctx, s, crowd[0], { k: 'vote', v: 'flip' });
    bust.action(t.ctx, s, crowd[1], { k: 'vote', v: 'flip' });
    run(t, s, 400);
    expect(voices(t)).not.toContain('bb:crowdflip'); // only 2 shouts so far
    bust.action(t.ctx, s, crowd[2], { k: 'vote', v: 'flip' });
    run(t, s, 2000);
    expect(voices(t).filter((k) => k === 'bb:crowdflip').length).toBe(1);
  });

  it('round 2 goes lowest score first, and the leader goes last', () => {
    const t = fakeCtx(3);
    const s = bust.create(t.ctx, { turns: 2, speed: 'normal', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    const r1 = s.order.slice();
    playTurn(t, s, [10]);
    playTurn(t, s, [2]);
    playTurn(t, s, [6]);
    expect(s.phase).toBe('standings');
    expect(s.turn).toBe(null);
    expect(voices(t)).toContain('bb:round');
    run(t, s, 8200);
    expect(s.round).toBe(2);
    expect(s.order).toEqual([r1[1], r1[2], r1[0]]);
    expect(voices(t)).toContain('bb:lastround');
    playTurn(t, s, [1]);
    playTurn(t, s, [1]);
    playTurn(t, s, [1]);
    expect(s.phase).toBe('final');
    expect(t.ended()![r1[0]]).toBe(10);
    expect(voices(t)).toContain('bb:winner');
  });

  it('skips a player who is away when their turn comes', () => {
    const t = fakeCtx(3);
    const s = bust.create(t.ctx, { turns: 1, speed: 'normal', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    const [a, away, c] = s.order;
    t.players.find((p) => p.id === away)!.connected = false;
    playTurn(t, s, [5]);
    expect(s.turn!.pid).toBe(c);
    expect(s.history[away]).toEqual([0]);
    expect(s.history[a]).toEqual([5]);
  });

  it('a latecomer gets a turn at the end of this round', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { turns: 1, speed: 'normal', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    t.players.push({ ...t.players[0], id: 'late', name: 'Late' });
    expect(bust.join!(t.ctx, s, 'late')).toBe(true);
    expect(s.order[2]).toBe('late');
    expect(s.totals.late).toBe(0);
    expect(bust.view(t.ctx, s, 'late').next).toBe(2);
    playTurn(t, s, [3]);
    playTurn(t, s, [3]);
    expect(s.turn!.pid).toBe('late');
  });

  it('pausing freezes the clock and the buttons', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { turns: 1, speed: 'normal', voice: 'on' });
    bust.control(t.ctx, s, 'skip');
    const [me, them] = s.order;
    bust.control(t.ctx, s, 'skip');
    deal(t, s, 4);
    run(t, s, 2000);
    const left = s.endsAt - t.ctx.now();
    bust.control(t.ctx, s, 'pause');
    expect(bust.view(t.ctx, s, me).paused).toBe(true);
    expect(bust.action(t.ctx, s, me, { k: 'bank' })).toBe(false);
    expect(bust.action(t.ctx, s, them, { k: 'vote', v: 'bank' })).toBe(false);
    run(t, s, 30000);
    expect(s.phase).toBe('decide');
    bust.control(t.ctx, s, 'resume');
    expect(s.endsAt - t.ctx.now()).toBe(Math.max(1500, left));
    expect(bust.action(t.ctx, s, me, { k: 'bank' })).toBe(true);
  });

  it('stays quiet with the host voice off', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { turns: 1, speed: 'normal', voice: 'off' });
    bust.control(t.ctx, s, 'skip');
    playTurn(t, s, [2, 9]);
    playTurn(t, s, [3, 3]);
    expect(s.phase).toBe('final');
    expect(voices(t)).toEqual([]);
  });

  it('plays whole games with bots, hands out party stars, and only says recorded lines', () => {
    for (let g = 0; g < 10; g++) {
      const t = fakeCtx(6);
      const s = bust.create(t.ctx, { turns: 3, speed: 'fast', voice: 'on' });
      for (let i = 0; i < 20000 && s.phase !== 'final'; i++) {
        t.advance(200);
        bust.tick(t.ctx, s);
        for (const p of t.players) bust.bot!(t.ctx, s, p.id);
        // a turn always ends: nobody can hold more than 10 different numbers
        if (s.turn) expect(s.turn.cards.length).toBeLessThanOrEqual(20);
      }
      expect(s.phase).toBe('final');
      const stars = t.ended()!;
      expect(Object.keys(stars).length).toBe(6);
      const best = Object.keys(s.totals).sort((a, b) => s.totals[b] - s.totals[a])[0];
      expect(stars[best]).toBe(10);
      for (const pid in s.history) {
        expect(s.history[pid].length).toBe(3);
        expect(s.history[pid].reduce((a, b) => a + b, 0)).toBe(s.totals[pid]);
      }
      for (const key of voices(t)) {
        expect(key.indexOf('bb:')).toBe(0);
        expect(BUST_LINES[key.slice(3)], key).toBeTruthy();
      }
    }
  });
});
