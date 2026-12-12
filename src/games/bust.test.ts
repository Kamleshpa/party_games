import { describe, expect, it } from 'vitest';
import {
  applyCard,
  bust,
  bustChance,
  decider,
  decksFor,
  makeDeck,
  newRow,
  rowScore,
  uniqueCount,
  type BustState,
  type CardV,
} from './bust/engine';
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
const skip = (t: T, s: BustState) => bust.control(t.ctx, s, 'skip');

function run(t: T, s: BustState, ms: number) {
  for (let i = 0; i < ms / 200; i++) {
    t.advance(200);
    bust.tick(t.ctx, s);
  }
}

function newGame(n: number, settings: any = {}) {
  const t = fakeCtx(n);
  const s = bust.create(t.ctx, { target: 200, speed: 'normal', voice: 'on', ...settings });
  skip(t, s); // intro -> round 1
  expect(s.phase).toBe('deal');
  return { t, s };
}

/** The face-down card turns over as this card, and its result is shown. */
function card(t: T, s: BustState, v: CardV) {
  expect(s.phase).toBe('flip');
  s.pile.push(v); // the top of the pile is the end
  skip(t, s);
  expect(s.phase).toBe('shown');
}

/** Deal one card to each player (no action cards), ending on the first player's turn. */
function dealAll(t: T, s: BustState, vals: CardV[]) {
  skip(t, s); // first face-down card
  for (const v of vals) {
    card(t, s, v);
    skip(t, s);
  }
  expect(s.phase).toBe('decide');
}

/** The player whose turn it is banks, or flips this card. */
function turn(t: T, s: BustState, what: 'bank' | CardV) {
  const pid = decider(s)!;
  expect(pid).toBeTruthy();
  if (what === 'bank') {
    expect(bust.action(t.ctx, s, pid, { k: 'bank' })).toBe(true);
  } else {
    expect(bust.action(t.ctx, s, pid, { k: 'flip' })).toBe(true);
    card(t, s, what);
  }
  skip(t, s);
  return pid;
}

describe('bank or bust cards', () => {
  it('has the classic deck: 0–12 (twelve 12s), six bonus cards, three of each action', () => {
    const d = makeDeck();
    expect(d.length).toBe(94);
    const count = (v: CardV) => d.filter((x) => x === v).length;
    expect(count(0)).toBe(1);
    expect(count(1)).toBe(1);
    expect(count(7)).toBe(7);
    expect(count(12)).toBe(12);
    for (const m of ['p2', 'p4', 'p6', 'p8', 'p10', 'x2'] as CardV[]) expect(count(m)).toBe(1);
    for (const a of ['lock', 'dare', 'clover'] as CardV[]) expect(count(a)).toBe(3);
    expect(decksFor(6)).toBe(1);
    expect(decksFor(7)).toBe(2);
    expect(decksFor(15)).toBe(3);
  });

  it('scores numbers ×2, then bonus cards, then +15 for seven different numbers', () => {
    const r = newRow('x');
    for (const v of [1, 2, 3, 4, 5, 6] as CardV[]) expect(applyCard(r, v)).toBe('num');
    expect(rowScore(r)).toBe(21);
    expect(applyCard(r, 'x2')).toBe('mod');
    expect(applyCard(r, 'p4')).toBe('mod');
    expect(rowScore(r)).toBe(21 * 2 + 4);
    expect(uniqueCount(r)).toBe(6);
    expect(applyCard(r, 7)).toBe('seven');
    expect(r.seven).toBe(true);
    expect(rowScore(r)).toBe(28 * 2 + 4 + 15);
  });

  it('a double busts you to zero, bonus cards and all', () => {
    const r = newRow('x');
    applyCard(r, 9);
    applyCard(r, 'p10');
    expect(applyCard(r, 9)).toBe('bust');
    expect(r.status).toBe('bust');
    expect(rowScore(r)).toBe(0);
    expect(r.cards[r.cards.length - 1].x).toBe('bust');
  });

  it('a clover throws away one double; a second clover is handed on', () => {
    const r = newRow('x');
    applyCard(r, 5);
    expect(applyCard(r, 'clover')).toBe('clover');
    expect(applyCard(r, 'clover')).toBe('extra');
    expect(applyCard(r, 5)).toBe('saved');
    expect(r.status).toBe('in');
    expect(r.clover).toBe(false);
    expect(rowScore(r)).toBe(5);
    expect(r.cards.map((c) => c.x)).toEqual([undefined, 'used', 'saved']);
    expect(applyCard(r, 5)).toBe('bust');
    // action cards never sit in the row
    const q = newRow('y');
    expect(applyCard(q, 'lock')).toBe('lock');
    expect(applyCard(q, 'dare')).toBe('dare');
    expect(q.cards).toEqual([]);
  });

  it('bust risk comes from what is left in the pile', () => {
    const r = newRow('x');
    expect(bustChance(r, [5])).toBe(0);
    applyCard(r, 5);
    expect(bustChance(r, [5, 5, 1, 'lock'])).toBe(0.5);
    expect(bustChance(r)).toBeCloseTo(5 / 94);
  });
});

describe('bank or bust engine', () => {
  it('deals one card each, then turns go around: one card per turn', () => {
    const { t, s } = newGame(3);
    const [a, b, c] = s.order;
    expect(voices(t)).toContain('bb:deal');
    dealAll(t, s, [3, 5, 7]);
    expect(s.rows[a].cards).toEqual([{ v: 3 }]);
    expect(decider(s)).toBe(a);

    // only the player whose turn it is can play; the others shout
    expect(bust.action(t.ctx, s, b, { k: 'flip' })).toBe(false);
    expect(bust.action(t.ctx, s, b, { k: 'vote', v: 'flip' })).toBe(true);
    expect(bust.action(t.ctx, s, b, { k: 'vote', v: 'flip' })).toBe(false);
    const view = bust.view(t.ctx, s, b);
    expect(view.mine).toBe(false);
    expect(view.deciding).toBe(a);
    expect(view.vote).toBe('flip');
    expect(view.votes).toEqual({ flip: 1, bank: 0 });
    expect(view.me.cards).toEqual([{ v: 5 }]);
    expect(bust.view(t.ctx, s, a).mine).toBe(true);

    turn(t, s, 9); // a flips a 9, and the turn moves on
    expect(voices(t)).toContain('bb:n9');
    expect(decider(s)).toBe(b);
    turn(t, s, 'bank');
    expect(s.rows[b].status).toBe('banked');
    expect(s.rows[b].pts).toBe(5);
    expect(decider(s)).toBe(c);
    turn(t, s, 7); // a double: bust
    expect(s.rows[c].status).toBe('bust');
    expect(voices(t)).toContain('bb:bust');
    expect(decider(s)).toBe(a); // b banked and c busted, so it's a again
    turn(t, s, 'bank');
    expect(s.phase).toBe('roundend');
    expect(s.totals).toEqual({ [a]: 12, [b]: 5, [c]: 0 });
    expect(s.history[c]).toEqual([0]);
    expect(bust.view(t.ctx, s, a).got).toBe(12);

    skip(t, s); // standings
    expect(s.phase).toBe('standings');
    skip(t, s); // round 2: the first player moves one seat
    expect(s.round).toBe(2);
    expect(s.order).toEqual([b, c, a]);
    expect(voices(t)).toContain('bb:nextround');
  });

  it('seven different numbers ends the round at once: +15, and everyone still in scores', () => {
    const { t, s } = newGame(3);
    const [a, b, c] = s.order;
    dealAll(t, s, [1, 11, 10]);
    turn(t, s, 2); // a
    turn(t, s, 'bank'); // b keeps 11
    turn(t, s, 9); // c
    turn(t, s, 3);
    turn(t, s, 8);
    turn(t, s, 4);
    turn(t, s, 12);
    turn(t, s, 5);
    turn(t, s, 6); // c
    turn(t, s, 6); // a: 1–6
    expect(decider(s)).toBe(c);
    turn(t, s, 'x2'); // c
    expect(bust.action(t.ctx, s, a, { k: 'flip' })).toBe(true);
    card(t, s, 7);
    expect(s.rows[a].seven).toBe(true);
    expect(voices(t)).toContain('bb:seven');
    skip(t, s);
    expect(s.phase).toBe('roundend');
    expect(s.totals[a]).toBe(28 + 15);
    expect(s.totals[b]).toBe(11);
    expect(s.totals[c]).toBe((10 + 9 + 8 + 12 + 6) * 2);
    expect(s.focus).toBe(c); // the spotlight goes to the best round
  });

  it('Lock-In: you pick any player still in; they keep their points and are out', () => {
    const { t, s } = newGame(3);
    const [a, b, c] = s.order;
    dealAll(t, s, [4, 6, 8]);
    expect(bust.action(t.ctx, s, a, { k: 'flip' })).toBe(true);
    card(t, s, 'lock');
    expect(s.rows[a].cards.length).toBe(1); // the Lock-In isn't kept
    skip(t, s);
    expect(s.phase).toBe('target');
    expect(voices(t)).toContain('bb:lock');
    const v = bust.view(t.ctx, s, a);
    expect(v.pick.card).toBe('lock');
    expect(v.pick.options.map((o: any) => o.pid)).toEqual([a, b, c]);
    expect(bust.view(t.ctx, s, b).picking.pid).toBe(a);
    expect(bust.action(t.ctx, s, b, { k: 'pick', to: c })).toBe(false);
    expect(bust.action(t.ctx, s, a, { k: 'pick', to: 'nobody' })).toBe(false);
    expect(bust.action(t.ctx, s, a, { k: 'pick', to: b })).toBe(true);
    expect(s.rows[b].status).toBe('locked');
    expect(s.rows[b].pts).toBe(6);
    expect(voices(t)).toContain('bb:locked');
    skip(t, s);
    expect(decider(s)).toBe(c); // b is out of the round
  });

  it('a Lock-In with nobody else in locks yourself in', () => {
    const { t, s } = newGame(2);
    const [a, b] = s.order;
    dealAll(t, s, [4, 6]);
    turn(t, s, 'bank'); // a
    expect(bust.action(t.ctx, s, b, { k: 'flip' })).toBe(true);
    card(t, s, 'lock');
    skip(t, s);
    expect(s.rows[b].status).toBe('locked');
    skip(t, s);
    expect(s.phase).toBe('roundend');
    expect(s.totals).toEqual({ [a]: 4, [b]: 6 });
  });

  it('Triple Dare: three cards in a row; action cards wait until the three are done', () => {
    const { t, s } = newGame(3);
    const [a, b, c] = s.order;
    dealAll(t, s, [4, 6, 8]);
    expect(bust.action(t.ctx, s, a, { k: 'flip' })).toBe(true);
    card(t, s, 'dare');
    skip(t, s);
    expect(bust.action(t.ctx, s, a, { k: 'pick', to: b })).toBe(true);
    expect(voices(t)).toContain('bb:dared');
    skip(t, s);
    card(t, s, 1);
    expect(s.dare!.left).toBe(2);
    skip(t, s);
    card(t, s, 'lock'); // held until the three are done
    expect(s.ev!.k).toBe('held');
    skip(t, s);
    card(t, s, 'p6');
    expect(s.dare!.left).toBe(0);
    skip(t, s);
    // now b plays the held Lock-In
    expect(s.phase).toBe('target');
    expect(s.pick!.from).toBe(b);
    expect(bust.action(t.ctx, s, b, { k: 'pick', to: c })).toBe(true);
    expect(s.rows[c].status).toBe('locked');
    skip(t, s);
    expect(decider(s)).toBe(b);
    expect(rowScore(s.rows[b])).toBe(6 + 1 + 6);
  });

  it('a bust during a Triple Dare stops it and throws away the held cards', () => {
    const { t, s } = newGame(3);
    const [a, b] = s.order;
    dealAll(t, s, [4, 6, 8]);
    bust.action(t.ctx, s, a, { k: 'flip' });
    card(t, s, 'dare');
    skip(t, s);
    bust.action(t.ctx, s, a, { k: 'pick', to: b });
    skip(t, s);
    card(t, s, 'dare');
    skip(t, s);
    card(t, s, 6);
    expect(s.rows[b].status).toBe('bust');
    skip(t, s);
    expect(s.dare).toBe(null);
    expect(s.phase).toBe('decide');
    expect(decider(s)).toBe(s.order[2]);
  });

  it('an action card in the deal is played at once, then the deal carries on', () => {
    const { t, s } = newGame(3);
    const [a, b, c] = s.order;
    skip(t, s);
    card(t, s, 'dare'); // a's deal card
    skip(t, s);
    expect(s.phase).toBe('target');
    bust.action(t.ctx, s, a, { k: 'pick', to: c });
    skip(t, s);
    card(t, s, 2);
    skip(t, s);
    card(t, s, 3);
    skip(t, s);
    card(t, s, 4);
    skip(t, s);
    // the deal goes on: b, then c (who still gets a deal card)
    expect(s.flip!.pid).toBe(b);
    card(t, s, 9);
    skip(t, s);
    expect(s.flip!.pid).toBe(c);
    card(t, s, 10);
    skip(t, s);
    expect(decider(s)).toBe(a);
    expect(s.rows[a].cards).toEqual([]);
    expect(rowScore(s.rows[c])).toBe(19);
  });

  it('a second clover goes to a player still in without one, or is lost', () => {
    const { t, s } = newGame(3);
    const [a, b, c] = s.order;
    dealAll(t, s, ['clover', 'clover', 5]);
    expect(s.rows[a].clover && s.rows[b].clover).toBe(true);
    bust.action(t.ctx, s, a, { k: 'flip' });
    card(t, s, 'clover');
    skip(t, s);
    // only c has no clover, so it goes straight to c
    expect(s.rows[c].clover).toBe(true);
    expect(s.ev!.k).toBe('given');
    skip(t, s);
    expect(decider(s)).toBe(b);
    bust.action(t.ctx, s, b, { k: 'flip' });
    card(t, s, 'clover');
    skip(t, s);
    expect(s.ev!.k).toBe('cloverlost');
    expect(voices(t)).toContain('bb:cloverlost');
  });

  it('banks for you when the clock runs out, or right away if your phone dropped', () => {
    const { t, s } = newGame(3, { speed: 'fast' });
    const [a, b, c] = s.order;
    dealAll(t, s, [7, 8, 9]);
    run(t, s, 9800);
    expect(s.phase).toBe('decide');
    run(t, s, 400);
    expect(s.rows[a].status).toBe('banked');
    expect(s.rows[a].auto).toBe(true);
    expect(voices(t)).toContain('bb:timeout');
    skip(t, s);
    expect(decider(s)).toBe(b);
    t.players.find((p) => p.id === b)!.connected = false;
    run(t, s, 1600);
    expect(s.rows[b].status).toBe('banked');
    skip(t, s);
    expect(decider(s)).toBe(c);
  });

  it('a latecomer sits out this round and plays the next', () => {
    const { t, s } = newGame(2);
    t.players.push({ ...t.players[0], id: 'late', name: 'Late' });
    expect(bust.join!(t.ctx, s, 'late')).toBe(true);
    expect(s.rows.late.status).toBe('out');
    expect(bust.view(t.ctx, s, 'late').me.status).toBe('out');
    dealAll(t, s, [3, 4]);
    turn(t, s, 'bank');
    turn(t, s, 'bank');
    expect(s.phase).toBe('roundend');
    expect(s.history.late).toEqual([0]);
    skip(t, s);
    skip(t, s);
    expect(s.order.length).toBe(3);
    expect(s.rows.late.status).toBe('in');
  });

  it('ends after the round where someone reaches the target', () => {
    const { t, s } = newGame(2, { target: 100 });
    const [a, b] = s.order;
    s.totals[a] = 95;
    dealAll(t, s, [6, 2]);
    turn(t, s, 'bank');
    turn(t, s, 'bank');
    expect(s.phase).toBe('roundend');
    skip(t, s);
    expect(s.phase).toBe('final');
    expect(t.ended()![a]).toBe(10);
    expect(t.ended()![b]).toBe(7);
    expect(voices(t)).toContain('bb:winner');
  });

  it('pausing freezes the clock and the buttons', () => {
    const { t, s } = newGame(2);
    const [a] = s.order;
    dealAll(t, s, [3, 4]);
    run(t, s, 2000);
    const left = s.endsAt - t.ctx.now();
    bust.control(t.ctx, s, 'pause');
    expect(bust.action(t.ctx, s, a, { k: 'bank' })).toBe(false);
    run(t, s, 30000);
    expect(s.phase).toBe('decide');
    bust.control(t.ctx, s, 'resume');
    expect(s.endsAt - t.ctx.now()).toBe(Math.max(1500, left));
    expect(bust.action(t.ctx, s, a, { k: 'bank' })).toBe(true);
  });

  it('stays quiet with the host voice off', () => {
    const { t, s } = newGame(2, { voice: 'off', target: 100 });
    s.totals[s.order[0]] = 99;
    dealAll(t, s, [2, 3]);
    turn(t, s, 5);
    turn(t, s, 3);
    turn(t, s, 'bank');
    skip(t, s);
    expect(s.phase).toBe('final');
    expect(voices(t)).toEqual([]);
  });

  it('plays whole games with bots (one deck or three), and only says recorded lines', () => {
    for (const n of [6, 6, 6, 14, 14]) {
      const t = fakeCtx(n);
      const s = bust.create(t.ctx, { target: 100, speed: 'fast', voice: 'on' });
      for (let i = 0; i < 60000 && s.phase !== 'final'; i++) {
        t.advance(200);
        bust.tick(t.ctx, s);
        for (const p of t.players) bust.bot!(t.ctx, s, p.id);
        for (const id of s.order) expect(s.rows[id].cards.length).toBeLessThanOrEqual(30);
      }
      expect(s.phase).toBe('final');
      const stars = t.ended()!;
      expect(Object.keys(stars).length).toBe(n);
      const best = Object.keys(s.totals).sort((a, b) => s.totals[b] - s.totals[a])[0];
      expect(s.totals[best]).toBeGreaterThanOrEqual(100);
      expect(stars[best]).toBe(10);
      for (const pid in s.history) {
        expect(s.history[pid].length).toBe(s.round);
        expect(s.history[pid].reduce((x, y) => x + y, 0)).toBe(s.totals[pid]);
      }
      for (const key of voices(t)) {
        expect(key.indexOf('bb:')).toBe(0);
        expect(BUST_LINES[key.slice(3)], key).toBeTruthy();
      }
    }
  });
});
