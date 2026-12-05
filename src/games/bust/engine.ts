// Bank or Bust: an original push-your-luck card game where the whole room plays at once.
// Every flip, each player still in gets their own card on the TV. Number cards (1–10) add up;
// flipping a number you already hold busts you (0 for the round) unless a 🍀 charm saves you.
// Tap BANK any time to keep your points. Not tapping = the cards keep coming.
// The last player still flipping gets a +10 bonus when they bank, so rounds end in a game of chicken.
// Flow: intro -> (round -> flip -> [decide -> flip]... -> results) x N -> final
import type { GameCtx, GameModule } from '../types';
import { randInt, randomId } from '../../lib/rand';
import { ranks } from '../common/quizRunner';

export type Special = 'star' | 'charm' | 'fire';
export type CardV = number | Special;

/**
 * x says what became of a card: 'bust' = the double that busted you, 'saved' = a double the charm
 * threw away, 'used' = the charm that saved you, 'bonus' = a second charm or fire, worth +5 instead.
 */
export interface Card {
  v: CardV;
  x?: 'bust' | 'saved' | 'used' | 'bonus';
}

export type RowStatus = 'in' | 'banked' | 'bust';

export interface Row {
  cards: Card[];
  status: RowStatus;
  /** Holding an unused lucky charm. */
  charm: boolean;
  /** Holding a fire card (doubles the round). */
  fire: boolean;
  /** Tapped "Flip!" for the coming card. */
  ready: boolean;
  /** Round points, set when banked (0 after a bust). */
  pts: number;
  /** Banked as the last one still flipping (+10). */
  last?: boolean;
  /** Banked for them because their phone dropped off. */
  auto?: boolean;
}

export type Speed = 'slow' | 'normal' | 'fast';
export interface BustSettings {
  rounds: number;
  speed: Speed;
}

export type Phase = 'intro' | 'round' | 'flip' | 'decide' | 'results' | 'final';

export interface BustState {
  id: string;
  phase: Phase;
  settings: BustSettings;
  /** 1-based round number (0 during the intro). */
  round: number;
  /** Cards dealt so far this round. */
  flip: number;
  startedAt: number;
  endsAt: number;
  paused: boolean;
  pauseLeft: number;
  /** This round's rows; players who join mid-round have none until the next round. */
  rows: Record<string, Row>;
  totals: Record<string, number>;
  /** Points per round (0 = bust or sat out). */
  history: Record<string, number[]>;
  /** The player left flipping alone (gets +10 when they bank). */
  lastPid: string | null;
  /** What the latest flip did, for the TV headline. */
  news: { busts: string[]; saves: string[]; specials: string[] };
  played: Record<string, boolean>;
  stars: Record<string, number>;
  botPlan: Record<string, { key: string; at: number; bank: boolean }>;
}

export const DECIDE_MS: Record<Speed, number> = { slow: 8000, normal: 6000, fast: 4000 };
const INTRO_MS = 11000;
const ROUND_MS = 2800;
const FLIP_MS = 1700;
const FLIP_BUST_MS = 2400;
const RESULTS_MS = 8500;
/** Everyone still in has tapped Flip: deal almost at once. */
const READY_MS = 450;
/** Pause after the last player banks or busts, before the results. */
const DONE_MS = 1400;
export const STAR_PTS = 5;
export const LAST_BONUS = 10;
const STAR_TABLE = [10, 7, 5, 3, 2];

/** Deck odds out of 200: each number 17, ⭐ 12, 🍀 10, 🔥 8. */
export const DECK: [CardV, number][] = [
  ...Array.from({ length: 10 }, (_, i) => [i + 1, 17] as [CardV, number]),
  ['star', 12],
  ['charm', 10],
  ['fire', 8],
];
const DECK_TOTAL = DECK.reduce((a, [, w]) => a + w, 0);
const NUMBER_ODDS = 17 / DECK_TOTAL;

export function draw(rand: () => number = Math.random): CardV {
  let r = rand() * DECK_TOTAL;
  for (const [v, w] of DECK) {
    if (r < w) return v;
    r -= w;
  }
  return DECK[0][0];
}

/** The numbers that count in a row (not the busted or thrown-away doubles). */
export function rowNumbers(row: Row): number[] {
  const out: number[] = [];
  for (const c of row.cards) if (typeof c.v === 'number' && !c.x) out.push(c.v);
  return out;
}

/** Points the row is worth right now: numbers + 5 per ⭐ (and per spare 🍀/🔥), doubled by 🔥. */
export function rowScore(row: Row): number {
  if (row.status === 'bust') return 0;
  let sum = 0;
  for (const c of row.cards) {
    if (c.x === 'bonus' || (c.v === 'star' && !c.x)) sum += STAR_PTS;
    else if (typeof c.v === 'number' && !c.x) sum += c.v;
  }
  return row.fire ? sum * 2 : sum;
}

/** Chance (0–1) that the next card busts this row, ignoring the charm. */
export function bustChance(row: Row): number {
  return rowNumbers(row).length * NUMBER_ODDS;
}

/** Add a card to a row. Returns what happened. */
export function applyCard(row: Row, v: CardV): 'num' | 'bust' | 'saved' | 'special' {
  const card: Card = { v };
  row.cards.push(card);
  if (typeof v === 'number') {
    if (rowNumbers(row).filter((n) => n === v).length < 2) return 'num';
    if (row.charm) {
      row.charm = false;
      card.x = 'saved';
      const charm = row.cards.find((c) => c.v === 'charm' && !c.x);
      if (charm) charm.x = 'used';
      return 'saved';
    }
    card.x = 'bust';
    row.status = 'bust';
    row.pts = 0;
    return 'bust';
  }
  if (v === 'charm') {
    if (row.charm) card.x = 'bonus';
    else row.charm = true;
  } else if (v === 'fire') {
    if (row.fire) card.x = 'bonus';
    else row.fire = true;
  }
  return 'special';
}

function newRow(): Row {
  return { cards: [], status: 'in', charm: false, fire: false, ready: false, pts: 0 };
}

function here(ctx: GameCtx, pid: string): boolean {
  const p = ctx.player(pid);
  return !!p && (p.connected || !!p.bot);
}

export function inPids(s: BustState): string[] {
  return Object.keys(s.rows).filter((pid) => s.rows[pid].status === 'in');
}

/** With two or more dealt in, the moment only one is left flipping they become the "last one standing". */
function checkLast(ctx: GameCtx, s: BustState) {
  if (s.lastPid || Object.keys(s.rows).length < 2) return;
  const ins = inPids(s);
  if (ins.length !== 1) return;
  s.lastPid = ins[0];
  ctx.fx({ t: 'sfx', name: 'drumroll' });
}

function bank(ctx: GameCtx, s: BustState, pid: string, auto = false): boolean {
  const r = s.rows[pid];
  if (!r || r.status !== 'in' || r.cards.length === 0) return false;
  const now = ctx.now();
  r.status = 'banked';
  r.auto = auto || undefined;
  r.ready = false;
  let pts = rowScore(r);
  if (s.lastPid === pid) {
    pts += LAST_BONUS;
    r.last = true;
  }
  r.pts = pts;
  s.totals[pid] = (s.totals[pid] || 0) + pts;
  ctx.fx({ t: 'sfx', name: r.last ? 'fanfare' : 'coin' });
  if (r.last) ctx.fx({ t: 'confetti' });
  checkLast(ctx, s);
  // the last one out: show the bank for a moment, then the results
  if (inPids(s).length === 0 && (s.phase === 'decide' || s.phase === 'flip')) s.endsAt = Math.min(s.endsAt, now + DONE_MS);
  return true;
}

function startRound(ctx: GameCtx, s: BustState) {
  const now = ctx.now();
  s.round++;
  s.flip = 0;
  s.phase = 'round';
  s.lastPid = null;
  s.news = { busts: [], saves: [], specials: [] };
  s.rows = {};
  for (const p of ctx.players()) {
    if (!(p.connected || p.bot)) continue;
    s.rows[p.id] = newRow();
    if (s.totals[p.id] === undefined) s.totals[p.id] = 0;
  }
  s.startedAt = now;
  s.endsAt = now + ROUND_MS;
  ctx.fx({ t: 'sfx', name: 'whoosh' });
}

function dealCards(ctx: GameCtx, s: BustState) {
  const now = ctx.now();
  s.flip++;
  const news: BustState['news'] = { busts: [], saves: [], specials: [] };
  for (const pid of inPids(s)) {
    const r = s.rows[pid];
    // phone asleep or dropped: keep what they have rather than flip blind
    if (r.cards.length > 0 && !here(ctx, pid)) {
      bank(ctx, s, pid, true);
      continue;
    }
    const ev = applyCard(r, draw());
    r.ready = false;
    s.played[pid] = true;
    if (ev === 'bust') news.busts.push(pid);
    else if (ev === 'saved') news.saves.push(pid);
    else if (ev === 'special') news.specials.push(pid);
  }
  s.news = news;
  checkLast(ctx, s);
  s.phase = 'flip';
  s.startedAt = now;
  s.endsAt = now + (news.busts.length ? FLIP_BUST_MS : FLIP_MS);
  ctx.fx({ t: 'sfx', name: 'flip' });
  if (news.busts.length) ctx.fx({ t: 'sfx', name: 'boom' });
  else if (news.saves.length || news.specials.length) ctx.fx({ t: 'sfx', name: 'ding' });
}

function decide(ctx: GameCtx, s: BustState) {
  const now = ctx.now();
  s.phase = 'decide';
  s.startedAt = now;
  s.endsAt = now + (DECIDE_MS[s.settings.speed] || DECIDE_MS.normal);
}

function results(ctx: GameCtx, s: BustState) {
  const now = ctx.now();
  s.phase = 'results';
  s.startedAt = now;
  s.endsAt = now + RESULTS_MS;
  for (const pid in s.rows) {
    const h = s.history[pid] || (s.history[pid] = []);
    while (h.length < s.round - 1) h.push(0);
    h[s.round - 1] = s.rows[pid].status === 'banked' ? s.rows[pid].pts : 0;
  }
  ctx.fx({ t: 'sfx', name: 'correct' });
}

function finish(ctx: GameCtx, s: BustState) {
  const now = ctx.now();
  s.phase = 'final';
  s.startedAt = now;
  s.endsAt = now;
  const r = ranks(s.totals, Object.keys(s.played));
  const stars: Record<string, number> = {};
  for (const pid in r) stars[pid] = STAR_TABLE[r[pid] - 1] || 1;
  s.stars = stars;
  ctx.end(stars);
  ctx.fx({ t: 'sfx', name: 'fanfare' });
  ctx.fx({ t: 'confetti', big: true });
}

function advance(ctx: GameCtx, s: BustState) {
  switch (s.phase) {
    case 'intro':
      return startRound(ctx, s);
    case 'round':
      return dealCards(ctx, s);
    case 'flip':
      return inPids(s).length ? decide(ctx, s) : results(ctx, s);
    case 'decide':
      return inPids(s).length ? dealCards(ctx, s) : results(ctx, s);
    case 'results':
      return s.round >= s.settings.rounds ? finish(ctx, s) : startRound(ctx, s);
  }
}

export const bust: GameModule<BustState, BustSettings> = {
  id: 'bust',
  defaults: { rounds: 5, speed: 'normal' },

  create(ctx, settings) {
    const now = ctx.now();
    const s: BustState = {
      id: randomId(6),
      phase: 'intro',
      settings: { rounds: Number(settings.rounds) || 5, speed: settings.speed || 'normal' },
      round: 0,
      flip: 0,
      startedAt: now,
      endsAt: now + INTRO_MS,
      paused: false,
      pauseLeft: 0,
      rows: {},
      totals: {},
      history: {},
      lastPid: null,
      news: { busts: [], saves: [], specials: [] },
      played: {},
      stars: {},
      botPlan: {},
    };
    for (const p of ctx.players()) s.totals[p.id] = 0;
    return s;
  },

  join(_ctx, s, pid) {
    if (s.totals[pid] === undefined) s.totals[pid] = 0;
    // still before the first card of the round: deal them in now
    if (s.phase === 'round' && !s.rows[pid]) s.rows[pid] = newRow();
    return true;
  },

  tick(ctx, s) {
    if (s.paused || s.phase === 'final') return false;
    const now = ctx.now();
    let changed = false;
    if (s.phase === 'decide') {
      const left = s.endsAt - now;
      if (left > 0 && left <= 3000 && Math.floor(left / 1000) !== Math.floor((left + 200) / 1000)) ctx.fx({ t: 'sfx', name: 'tick' });
      const ins = inPids(s).filter((pid) => here(ctx, pid));
      if (ins.length > 0 && ins.every((pid) => s.rows[pid].ready) && left > READY_MS) {
        s.endsAt = now + READY_MS;
        changed = true;
      }
    }
    if (now >= s.endsAt) {
      advance(ctx, s);
      return true;
    }
    return changed;
  },

  action(ctx, s, pid, a) {
    if (!a || s.paused) return false;
    const r = s.rows[pid];
    if (!r || r.status !== 'in' || (s.phase !== 'decide' && s.phase !== 'flip')) return false;
    if (a.k === 'bank') return bank(ctx, s, pid);
    if (a.k === 'flip') {
      if (r.ready) return false;
      r.ready = true;
      return true;
    }
    return false;
  },

  control(ctx, s, cmd) {
    const now = ctx.now();
    if (cmd === 'pause' && !s.paused && s.phase !== 'final') {
      s.paused = true;
      s.pauseLeft = Math.max(0, s.endsAt - now);
      return true;
    }
    if (cmd === 'resume' && s.paused) {
      s.paused = false;
      s.endsAt = now + Math.max(1500, s.pauseLeft);
      return true;
    }
    if (cmd === 'skip' && !s.paused && s.phase !== 'final') {
      advance(ctx, s);
      return true;
    }
    return false;
  },

  isPaused(s) {
    return s.paused;
  },

  view(ctx, s, pid) {
    const r = s.rows[pid];
    const played = Object.keys(s.played);
    const rk = ranks(s.totals, played);
    const last = s.lastPid ? ctx.player(s.lastPid) : undefined;
    const v: any = {
      id: s.id,
      phase: s.phase,
      paused: s.paused,
      round: s.round,
      rounds: s.settings.rounds,
      flip: s.flip,
      startedAt: s.startedAt,
      endsAt: s.paused ? 0 : s.endsAt,
      pauseLeft: s.paused ? s.pauseLeft : 0,
      total: s.totals[pid] || 0,
      rank: rk[pid] || 0,
      count: played.length,
      inCount: inPids(s).length,
      lastName: last ? last.name : '',
      row: r
        ? {
            cards: r.cards,
            status: r.status,
            charm: r.charm,
            fire: r.fire,
            ready: r.ready,
            pts: r.status === 'in' ? rowScore(r) : r.pts,
            last: !!r.last || s.lastPid === pid,
            auto: !!r.auto,
            risk: r.status === 'in' ? bustChance(r) : 0,
          }
        : null,
    };
    if (s.phase === 'final') v.stars = s.stars[pid] || 0;
    return v;
  },

  bot(ctx, s, pid) {
    if (s.paused || s.phase !== 'decide') return false;
    const r = s.rows[pid];
    if (!r || r.status !== 'in' || r.ready) return false;
    const now = ctx.now();
    const key = s.round + ':' + s.flip;
    let plan = s.botPlan[pid];
    if (!plan || plan.key !== key) {
      const score = rowScore(r);
      const risk = bustChance(r);
      const greedy = 14 + randInt(0, 18);
      const nervous = 0.3 + Math.random() * 0.3;
      let bankIt = !r.charm && (score >= greedy || risk >= nervous);
      if (s.lastPid === pid) bankIt = Math.random() < 0.75;
      const wait = DECIDE_MS[s.settings.speed] || DECIDE_MS.normal;
      plan = { key, at: now + randInt(500, Math.floor(wait * 0.7)), bank: bankIt };
      s.botPlan[pid] = plan;
    }
    if (now < plan.at) return false;
    return this.action(ctx, s, pid, { k: plan.bank ? 'bank' : 'flip' });
  },
};
