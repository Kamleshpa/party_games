import { describe, expect, it } from 'vitest';
import { applyCard, bust, bustChance, draw, inPids, LAST_BONUS, rowScore, type BustState, type Row } from './bust/engine';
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

const row = (): Row => ({ cards: [], status: 'in', charm: false, fire: false, ready: false, pts: 0 });

/** Run the game clock forward in 200ms ticks. */
function run(t: ReturnType<typeof fakeCtx>, s: BustState, ms: number) {
  for (let i = 0; i < ms / 200; i++) {
    t.advance(200);
    bust.tick(t.ctx, s);
  }
}

/** From the intro to the first dealt card. */
function toFirstFlip(t: ReturnType<typeof fakeCtx>, s: BustState) {
  bust.control(t.ctx, s, 'skip'); // intro -> round
  bust.control(t.ctx, s, 'skip'); // round -> first card
  expect(s.phase).toBe('flip');
}

describe('bank or bust cards', () => {
  it('draws numbers 1–10 and the three specials with the right odds', () => {
    expect(draw(() => 0)).toBe(1);
    expect(draw(() => 0.8499)).toBe(10);
    expect(draw(() => 0.85)).toBe('star');
    expect(draw(() => 0.91)).toBe('charm');
    expect(draw(() => 0.9999)).toBe('fire');
    const counts: Record<string, number> = {};
    for (let i = 0; i < 20000; i++) {
      const v = String(draw());
      counts[v] = (counts[v] || 0) + 1;
    }
    for (let n = 1; n <= 10; n++) expect(counts[n] / 20000).toBeCloseTo(0.085, 1);
    expect(counts.star / 20000).toBeCloseTo(0.06, 1);
  });

  it('adds up numbers and stars, doubles with fire, and busts on a double', () => {
    const r = row();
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
    const r = row();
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
    const r = row();
    applyCard(r, 10);
    applyCard(r, 'fire');
    applyCard(r, 'fire');
    applyCard(r, 'charm');
    applyCard(r, 'charm');
    // (10 + 5 spare fire + 5 spare charm) x2
    expect(rowScore(r)).toBe(40);
    expect(r.charm).toBe(true);
  });
});

describe('bank or bust engine', () => {
  it('deals everyone a card at once, banks points and ends rounds', () => {
    const t = fakeCtx(3);
    const s = bust.create(t.ctx, { rounds: 2, speed: 'normal' });
    toFirstFlip(t, s);
    for (const pid of ['p0', 'p1', 'p2']) expect(s.rows[pid].cards.length).toBe(1);
    const pts = rowScore(s.rows.p0);
    expect(bust.action(t.ctx, s, 'p0', { k: 'bank' })).toBe(true);
    expect(s.rows.p0.status).toBe('banked');
    expect(s.totals.p0).toBe(pts);
    expect(bust.action(t.ctx, s, 'p0', { k: 'bank' })).toBe(false);
    // the others keep flipping until they bank or bust
    run(t, s, 2000);
    expect(s.phase).toBe('decide');
    bust.action(t.ctx, s, 'p1', { k: 'bank' });
    bust.action(t.ctx, s, 'p2', { k: 'bank' });
    run(t, s, 2000);
    expect(s.phase).toBe('results');
    expect(s.history.p1[0]).toBe(s.rows.p1.pts);
    run(t, s, 9000);
    expect(s.round).toBe(2);
    expect(inPids(s).length).toBe(3);
  });

  it('gives the last one flipping +10 when they bank', () => {
    const t = fakeCtx(3);
    const s = bust.create(t.ctx, { rounds: 1, speed: 'normal' });
    toFirstFlip(t, s);
    bust.action(t.ctx, s, 'p0', { k: 'bank' });
    expect(s.lastPid).toBe(null);
    bust.action(t.ctx, s, 'p1', { k: 'bank' });
    expect(s.lastPid).toBe('p2');
    const base = rowScore(s.rows.p2);
    bust.action(t.ctx, s, 'p2', { k: 'bank' });
    expect(s.rows.p2.pts).toBe(base + LAST_BONUS);
    expect(s.rows.p2.last).toBe(true);
    expect(s.rows.p1.last).toBeFalsy();
  });

  it('deals early once everyone still in taps Flip', () => {
    const t = fakeCtx(3);
    const s = bust.create(t.ctx, { rounds: 1, speed: 'slow' });
    toFirstFlip(t, s);
    run(t, s, 2000);
    expect(s.phase).toBe('decide');
    const flips = s.flip;
    bust.action(t.ctx, s, 'p0', { k: 'bank' });
    bust.action(t.ctx, s, 'p1', { k: 'flip' });
    bust.action(t.ctx, s, 'p2', { k: 'flip' });
    run(t, s, 1000);
    // dealt well before the 8 second "relaxed" timer
    expect(s.flip).toBe(flips + 1);
  });

  it('banks for a player whose phone dropped instead of flipping blind', () => {
    const t = fakeCtx(3);
    const s = bust.create(t.ctx, { rounds: 1, speed: 'fast' });
    toFirstFlip(t, s);
    t.players[1].connected = false;
    run(t, s, 2000 + 4200);
    expect(s.rows.p1.status).toBe('banked');
    expect(s.rows.p1.auto).toBe(true);
    expect(s.rows.p1.cards.length).toBe(1);
  });

  it('a latecomer waits for the next round', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { rounds: 2, speed: 'normal' });
    toFirstFlip(t, s);
    t.players.push({ ...t.players[0], id: 'late', name: 'Late' });
    bust.join!(t.ctx, s, 'late');
    expect(s.rows.late).toBeUndefined();
    expect(bust.view(t.ctx, s, 'late').row).toBe(null);
    expect(bust.action(t.ctx, s, 'late', { k: 'bank' })).toBe(false);
    for (const pid of inPids(s)) bust.action(t.ctx, s, pid, { k: 'bank' });
    run(t, s, 2000 + 9000);
    expect(s.round).toBe(2);
    expect(s.rows.late.status).toBe('in');
  });

  it('pausing freezes the clock', () => {
    const t = fakeCtx(2);
    const s = bust.create(t.ctx, { rounds: 1, speed: 'normal' });
    toFirstFlip(t, s);
    run(t, s, 2000);
    const left = s.endsAt - t.ctx.now();
    bust.control(t.ctx, s, 'pause');
    expect(bust.action(t.ctx, s, 'p0', { k: 'bank' })).toBe(false);
    run(t, s, 20000);
    expect(s.phase).toBe('decide');
    bust.control(t.ctx, s, 'resume');
    expect(s.endsAt - t.ctx.now()).toBe(Math.max(1500, left));
  });

  it('plays a whole game with bots and hands out party stars', () => {
    for (let g = 0; g < 20; g++) {
      const t = fakeCtx(6);
      const s = bust.create(t.ctx, { rounds: 3, speed: 'fast' });
      for (let i = 0; i < 3000 && s.phase !== 'final'; i++) {
        t.advance(200);
        bust.tick(t.ctx, s);
        for (const p of t.players) bust.bot!(t.ctx, s, p.id);
        // every round must end: nobody can hold more than 10 different numbers
        for (const pid in s.rows) expect(s.rows[pid].cards.length).toBeLessThanOrEqual(16);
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
    }
  });
});
