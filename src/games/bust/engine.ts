// Bank or Bust: a push-your-luck card game played around the table, one turn at a time.
//
// Rules (the classic "hit or stay" round):
// - The deck: number cards 0–12 (one 0, one 1, two 2s … twelve 12s), bonus cards +2 +4 +6 +8 +10 and ×2,
//   and three each of 🔒 Lock-In, 🎯 Triple Dare and 🍀 Lucky Clover. More players = more decks.
// - Each round everyone is dealt one card, then turns go around the table: FLIP one card or BANK.
// - Flip a number you already have = BUST: 0 for the round. A 🍀 throws away that double instead (once).
// - 🔒 Lock-In: pick any player still in (even yourself): they bank what they have and are out of the round.
// - 🎯 Triple Dare: pick any player still in: they must flip three cards in a row (stopping if they bust).
//   Lock-Ins and Triple Dares flipped during those three wait until the three are done.
// - 🍀 You can only hold one; flip a second and you must give it to a player still in who has none.
// - 7 different numbers = +15, and the round ends at once; everyone still in scores what they have.
// - Score: numbers (×2 with the ×2 card) + bonus cards (+15 for seven). The deck is reshuffled every round.
// - At the end of a round, if anyone has reached the target (200), the highest total wins.
// Everyone not deciding is the crowd: they shout FLIP IT or BANK IT from their phones. An upbeat host calls it.
import type { GameCtx, GameModule } from '../types';
import { randInt, randomId, shuffle } from '../../lib/rand';
import { ranks } from '../common/quizRunner';
import { BB } from './host';

export type Mod = 'p2' | 'p4' | 'p6' | 'p8' | 'p10' | 'x2';
export type Act = 'lock' | 'dare' | 'clover';
export type CardV = number | Mod | Act;

/** x: 'bust' = the double that busted you, 'saved' = a double the clover threw away, 'used' = that clover. */
export interface Card {
  v: CardV;
  x?: 'bust' | 'saved' | 'used';
}

/** 'out' = not playing this round (away when it started, or joined later). */
export type RowStatus = 'in' | 'banked' | 'locked' | 'bust' | 'out';

export interface Row {
  pid: string;
  /** Numbers, bonus cards and the clover, in the order they came. */
  cards: Card[];
  status: RowStatus;
  /** Holding an unused clover. */
  clover: boolean;
  /** Got seven different numbers. */
  seven: boolean;
  /** Points for the round (set when banked, locked or the round ends). */
  pts: number;
  /** Banked for them (clock ran out, or away). */
  auto?: boolean;
}

export type Speed = 'slow' | 'normal' | 'fast';
export interface BustSettings {
  /** Points to reach; the game ends after the round where someone gets there. */
  target: number;
  speed: Speed;
  voice: 'on' | 'off';
}

export type Phase = 'intro' | 'deal' | 'flip' | 'shown' | 'decide' | 'target' | 'roundend' | 'standings' | 'final';
export type Why = 'deal' | 'hit' | 'dare';

/** Someone picks who gets an action card. */
export interface PickState {
  from: string;
  card: Act;
  options: string[];
}

/** What just happened, for the screens and the host. */
export interface Ev {
  k: string;
  pid: string;
  by?: string;
  v?: CardV;
  pts?: number;
}

export interface BustState {
  id: string;
  phase: Phase;
  settings: BustSettings;
  /** 1-based round (0 during the intro). */
  round: number;
  /** Everyone who has played, in seating order. */
  seats: string[];
  /** This round's players in turn order (the start moves one seat each round). */
  order: string[];
  rows: Record<string, Row>;
  mode: 'deal' | 'turn';
  dealIdx: number;
  /** Index in order of whose turn it is. */
  cur: number;
  /** The face-down card being flipped, and for whom. */
  flip: { pid: string; why: Why } | null;
  dare: { pid: string; left: number; held: Act[] } | null;
  pick: PickState | null;
  /** Action cards waiting for their player to pick a target. */
  pending: { from: string; card: Act }[];
  /** Who the TV spotlights. */
  focus: string | null;
  ev: Ev | null;
  pile: CardV[];
  discard: CardV[];
  startedAt: number;
  endsAt: number;
  paused: boolean;
  pauseLeft: number;
  /** When the host will have finished talking. */
  talkUntil: number;
  totals: Record<string, number>;
  /** Points per round (0 = bust or not playing). */
  history: Record<string, number[]>;
  /** The best round of the game. */
  best: { pid: string; pts: number } | null;
  votes: Record<string, 'flip' | 'bank'>;
  crowdSaid: boolean;
  lastSaid: boolean;
  played: Record<string, boolean>;
  stars: Record<string, number>;
  botPlan: Record<string, { key: string; at: number; v: string }>;
}

export const DECIDE_MS: Record<Speed, number> = { slow: 25000, normal: 15000, fast: 10000 };
export const TARGETS = [100, 150, 200];
const INTRO_MS = 14000;
const DEAL_START_MS = 2600;
const DEAL_FLIP_MS = 550;
const SUSPENSE_MS = 1100;
const DARE_FLIP_MS = 900;
const BEAT_DEAL_MS = 650;
const BEAT_MS = 1400;
const BEAT_BIG_MS = 2600;
const ROUNDEND_MS = 5000;
const STANDINGS_MS = 8000;
export const SEVEN_BONUS = 15;
export const BIG_ROUND = 40;
const STAR_TABLE = [10, 7, 5, 3, 2];
/** Players per deck. */
const PER_DECK = 6;

export const MODS: Mod[] = ['p2', 'p4', 'p6', 'p8', 'p10', 'x2'];
export const ACTS: Act[] = ['lock', 'dare', 'clover'];

/** One deck: 79 numbers, 6 bonus cards, 9 action cards = 94. */
export function makeDeck(): CardV[] {
  const d: CardV[] = [0];
  for (let n = 1; n <= 12; n++) for (let i = 0; i < n; i++) d.push(n);
  for (const m of MODS) d.push(m);
  for (const a of ACTS) for (let i = 0; i < 3; i++) d.push(a);
  return d;
}
export const DECK_SIZE = makeDeck().length;

export function decksFor(players: number): number {
  return Math.max(1, Math.ceil(players / PER_DECK));
}

export function freshPile(decks: number): CardV[] {
  let all: CardV[] = [];
  for (let i = 0; i < decks; i++) all = all.concat(makeDeck());
  return shuffle(all);
}

export function newRow(pid: string, status: RowStatus = 'in'): Row {
  return { pid, cards: [], status, clover: false, seven: false, pts: 0 };
}

/** The numbers that count (not a busted or thrown-away double). */
export function numbers(r: Pick<Row, 'cards'>): number[] {
  const out: number[] = [];
  for (const c of r.cards) if (typeof c.v === 'number' && !c.x) out.push(c.v);
  return out;
}

export function uniqueCount(r: Pick<Row, 'cards'>): number {
  return numbers(r).length;
}

export function hasX2(r: Pick<Row, 'cards'>): boolean {
  return r.cards.some((c) => c.v === 'x2');
}

export function plusTotal(r: Pick<Row, 'cards'>): number {
  let n = 0;
  for (const c of r.cards) if (typeof c.v === 'string' && c.v[0] === 'p') n += Number(c.v.slice(1));
  return n;
}

/** Points the row is worth: numbers (×2 with the ×2 card), then the bonus cards, then +15 for seven. */
export function rowScore(r: Pick<Row, 'cards' | 'status'>): number {
  if (r.status === 'bust') return 0;
  let sum = 0;
  for (const n of numbers(r)) sum += n;
  return (hasX2(r) ? sum * 2 : sum) + plusTotal(r) + (uniqueCount(r) >= 7 ? SEVEN_BONUS : 0);
}

/** Chance (0–1) the next card is one of your numbers: from what's left in the pile, or the full deck. */
export function bustChance(r: Pick<Row, 'cards'>, pile?: CardV[]): number {
  const have = numbers(r);
  if (!have.length) return 0;
  if (pile && pile.length) {
    let n = 0;
    for (const v of pile) if (typeof v === 'number' && have.indexOf(v) >= 0) n++;
    return n / pile.length;
  }
  let n = 0;
  for (const v of have) n += Math.max(1, v);
  return n / DECK_SIZE;
}

export type Outcome = 'num' | 'seven' | 'bust' | 'saved' | 'mod' | 'clover' | 'extra' | 'lock' | 'dare';

/** Put a flipped card in front of a player. Action cards (and a second clover) don't stay in the row. */
export function applyCard(r: Row, v: CardV): Outcome {
  if (v === 'lock' || v === 'dare') return v;
  if (v === 'clover') {
    if (r.clover) return 'extra';
    r.clover = true;
    r.cards.push({ v });
    return 'clover';
  }
  const card: Card = { v };
  if (typeof v !== 'number') {
    r.cards.push(card);
    return 'mod';
  }
  const dup = numbers(r).indexOf(v) >= 0;
  r.cards.push(card);
  if (!dup) {
    if (uniqueCount(r) >= 7) {
      r.seven = true;
      return 'seven';
    }
    return 'num';
  }
  if (r.clover) {
    r.clover = false;
    card.x = 'saved';
    const c = r.cards.find((k) => k.v === 'clover' && !k.x);
    if (c) c.x = 'used';
    return 'saved';
  }
  card.x = 'bust';
  r.status = 'bust';
  r.pts = 0;
  return 'bust';
}

/** Who a player (or the clock) gives an action card to. */
export function autoTarget(s: BustState, p: PickState): string {
  const others = p.options.filter((id) => id !== p.from);
  if (!others.length) return p.options[0];
  const top = (f: (id: string) => number) => others.slice().sort((a, b) => f(b) - f(a))[0];
  if (p.card === 'lock') {
    // a good hand: lock yourself in; otherwise stop the overall leader
    if (p.options.indexOf(p.from) >= 0 && rowScore(s.rows[p.from]) >= 25) return p.from;
    return top((id) => (s.totals[id] || 0) * 100 + rowScore(s.rows[id]));
  }
  if (p.card === 'dare') return top((id) => bustChance(s.rows[id], s.pile) * 1000 + (s.totals[id] || 0));
  return top((id) => -(s.totals[id] || 0)); // a spare clover goes to whoever is furthest behind
}

function here(ctx: GameCtx, pid: string): boolean {
  const p = ctx.player(pid);
  return !!p && (p.connected || !!p.bot);
}

function active(s: BustState): string[] {
  return s.order.filter((id) => s.rows[id] && s.rows[id].status === 'in');
}

/** The host says a line (a random take); later timings wait for him to finish. */
function say(ctx: GameCtx, s: BustState, key: string) {
  if (s.settings.voice === 'off') return;
  const now = ctx.now();
  const full = BB + key;
  ctx.fx({ t: 'voice', key: full });
  s.talkUntil = Math.max(now, s.talkUntil) + ctx.voiceMs(full) + 150;
}

function talkLeft(ctx: GameCtx, s: BustState): number {
  return Math.max(0, s.talkUntil - ctx.now());
}

/** At least ms, and until the host has finished. */
function wait(ctx: GameCtx, s: BustState, ms: number): number {
  return Math.max(ms, talkLeft(ctx, s) + 200);
}

function setPhase(ctx: GameCtx, s: BustState, phase: Phase, ms: number) {
  const now = ctx.now();
  s.phase = phase;
  s.startedAt = now;
  s.endsAt = now + ms;
}

function record(s: BustState, pid: string, pts: number) {
  const h = s.history[pid] || (s.history[pid] = []);
  while (h.length < s.round - 1) h.push(0);
  h[s.round - 1] = pts;
}

function drawCard(s: BustState): CardV {
  if (!s.pile.length) {
    s.pile = shuffle(s.discard);
    s.discard = [];
  }
  if (!s.pile.length) s.pile = freshPile(1);
  return s.pile.pop()!;
}

function startRound(ctx: GameCtx, s: BustState) {
  s.round++;
  for (const p of ctx.players()) if (s.seats.indexOf(p.id) < 0 && (p.connected || p.bot)) s.seats.push(p.id);
  const present = s.seats.filter((id) => here(ctx, id));
  if (!present.length) return finish(ctx, s);
  const k = (s.round - 1) % present.length; // the first player moves one seat each round
  s.order = present.slice(k).concat(present.slice(0, k));
  s.rows = {};
  for (const pid of s.seats) s.rows[pid] = newRow(pid, s.order.indexOf(pid) >= 0 ? 'in' : 'out');
  for (const pid of s.order) {
    if (s.totals[pid] === undefined) s.totals[pid] = 0;
    s.played[pid] = true;
  }
  s.pile = freshPile(decksFor(present.length));
  s.discard = [];
  s.mode = 'deal';
  s.dealIdx = 0;
  s.cur = -1;
  s.flip = null;
  s.dare = null;
  s.pick = null;
  s.pending = [];
  s.focus = null;
  s.ev = null;
  s.votes = {};
  s.lastSaid = false;
  say(ctx, s, s.round === 1 ? 'deal' : 'nextround');
  setPhase(ctx, s, 'deal', wait(ctx, s, DEAL_START_MS));
  ctx.fx({ t: 'sfx', name: 'start' });
}

function dealNext(ctx: GameCtx, s: BustState) {
  while (s.dealIdx < s.order.length && s.rows[s.order[s.dealIdx]].status !== 'in') s.dealIdx++;
  if (s.dealIdx >= s.order.length) return nextTurn(ctx, s);
  flipTo(ctx, s, s.order[s.dealIdx++], 'deal');
}

/** A face-down card in front of a player; it turns over when the phase ends. */
function flipTo(ctx: GameCtx, s: BustState, pid: string, why: Why) {
  s.flip = { pid, why };
  s.focus = pid;
  s.votes = {};
  const ms = why === 'deal' ? DEAL_FLIP_MS : why === 'dare' ? DARE_FLIP_MS : SUSPENSE_MS;
  setPhase(ctx, s, 'flip', Math.max(ms, talkLeft(ctx, s) - 200));
  ctx.fx({ t: 'sfx', name: 'whoosh' });
}

function reveal(ctx: GameCtx, s: BustState) {
  const { pid, why } = s.flip!;
  s.flip = null;
  const r = s.rows[pid];
  const v = drawCard(s);
  const out = applyCard(r, v);
  const inDare = why === 'dare' && !!s.dare && s.dare.pid === pid;
  s.ev = { k: out, pid, v };
  ctx.fx({ t: 'sfx', name: 'flip' });
  let beat = why === 'deal' ? BEAT_DEAL_MS : BEAT_MS;
  switch (out) {
    case 'num':
      if (why !== 'deal') say(ctx, s, 'n' + v);
      break;
    case 'mod':
      say(ctx, s, v as string);
      ctx.fx({ t: 'sfx', name: 'ding' });
      break;
    case 'clover':
      say(ctx, s, 'charm');
      ctx.fx({ t: 'sfx', name: 'ding' });
      break;
    case 'saved':
      s.discard.push(v, 'clover');
      say(ctx, s, 'saved');
      ctx.fx({ t: 'sfx', name: 'ding' });
      beat = BEAT_BIG_MS;
      break;
    case 'bust':
      ctx.fx({ t: 'sfx', name: 'boom' });
      say(ctx, s, 'bust');
      beat = BEAT_BIG_MS;
      break;
    case 'seven':
      ctx.fx({ t: 'sfx', name: 'fanfare' });
      ctx.fx({ t: 'confetti', big: true });
      say(ctx, s, 'seven');
      beat = BEAT_BIG_MS;
      break;
    default: {
      // lock, dare or a second clover
      const card = (out === 'extra' ? 'clover' : out) as Act;
      if (inDare) {
        s.dare!.held.push(card);
        s.ev = { k: 'held', pid, v };
        say(ctx, s, 'held');
      } else s.pending.push({ from: pid, card });
      ctx.fx({ t: 'sfx', name: 'ding' });
      beat = BEAT_MS;
    }
  }
  if (inDare) s.dare!.left = r.status === 'in' ? s.dare!.left - 1 : 0;
  setPhase(ctx, s, 'shown', wait(ctx, s, beat));
}

/** What comes next once the last card or choice has been shown. */
function continueFlow(ctx: GameCtx, s: BustState) {
  if (roundOver(s)) return endRound(ctx, s);
  if (s.dare) {
    const d = s.dare;
    const r = s.rows[d.pid];
    if (r.status === 'in' && d.left > 0) return flipTo(ctx, s, d.pid, 'dare');
    s.dare = null;
    // action cards flipped during the dare are played now (or lost with a bust)
    if (r.status === 'in') s.pending = d.held.map((card) => ({ from: d.pid, card })).concat(s.pending);
    else for (const c of d.held) s.discard.push(c);
  }
  while (s.pending.length) {
    const p = s.pending.shift()!;
    if (startPick(ctx, s, p.from, p.card)) return;
  }
  if (s.mode === 'deal') return dealNext(ctx, s);
  return nextTurn(ctx, s);
}

/** Starts a choice of target. Returns false if there was nothing to choose (the flow just carries on). */
function startPick(ctx: GameCtx, s: BustState, from: string, card: Act): boolean {
  const inNow = active(s);
  let options: string[];
  if (card === 'clover') {
    const me = s.rows[from];
    if (me.status === 'in' && !me.clover) {
      // a clover held during a dare, and the one they had got used: keep it
      me.clover = true;
      me.cards.push({ v: 'clover' });
      return false;
    }
    options = inNow.filter((id) => id !== from && !s.rows[id].clover);
    if (!options.length) {
      s.discard.push('clover');
      s.ev = { k: 'cloverlost', pid: from, v: 'clover' };
      s.focus = from;
      say(ctx, s, 'cloverlost');
      setPhase(ctx, s, 'shown', wait(ctx, s, BEAT_MS));
      return true;
    }
  } else {
    options = inNow.slice();
    if (!options.length) {
      s.discard.push(card);
      return false;
    }
  }
  s.pick = { from, card, options };
  s.focus = from;
  s.ev = { k: 'pick', pid: from, v: card };
  if (options.length === 1) {
    resolvePick(ctx, s, options[0]);
    return true;
  }
  say(ctx, s, card === 'clover' ? 'cloverpass' : card);
  setPhase(ctx, s, 'target', DECIDE_MS[s.settings.speed] || DECIDE_MS.normal);
  return true;
}

function resolvePick(ctx: GameCtx, s: BustState, target: string) {
  const p = s.pick!;
  s.pick = null;
  const r = s.rows[target];
  s.focus = target;
  if (p.card === 'lock') {
    r.status = 'locked';
    r.pts = rowScore(r);
    s.discard.push('lock');
    s.ev = { k: 'locked', pid: target, by: p.from, pts: r.pts };
    ctx.fx({ t: 'sfx', name: 'coin' });
    say(ctx, s, 'locked');
    setPhase(ctx, s, 'shown', wait(ctx, s, BEAT_BIG_MS));
  } else if (p.card === 'dare') {
    s.discard.push('dare');
    s.dare = { pid: target, left: 3, held: [] };
    s.ev = { k: 'dared', pid: target, by: p.from };
    ctx.fx({ t: 'sfx', name: 'drumroll' });
    say(ctx, s, 'dared');
    setPhase(ctx, s, 'shown', wait(ctx, s, BEAT_BIG_MS));
  } else {
    r.clover = true;
    r.cards.push({ v: 'clover' });
    s.ev = { k: 'given', pid: target, by: p.from };
    ctx.fx({ t: 'sfx', name: 'ding' });
    setPhase(ctx, s, 'shown', wait(ctx, s, BEAT_MS));
  }
}

function nextTurn(ctx: GameCtx, s: BustState) {
  s.mode = 'turn';
  const n = s.order.length;
  for (let k = 1; k <= n; k++) {
    const i = (s.cur + k + n) % n;
    const pid = s.order[i];
    const r = s.rows[pid];
    if (r.status !== 'in') continue;
    if (!here(ctx, pid)) {
      // away when their turn comes: keep what they have
      r.status = 'banked';
      r.auto = true;
      r.pts = rowScore(r);
      continue;
    }
    s.cur = i;
    s.focus = pid;
    s.votes = {};
    s.crowdSaid = false;
    s.ev = null;
    if (active(s).length === 1 && n > 1 && !s.lastSaid) {
      s.lastSaid = true;
      say(ctx, s, 'lastone');
    } else if (r.cards.length >= 2) {
      const risk = bustChance(r, s.pile);
      if (risk >= 0.3 && !r.clover && Math.random() < 0.5) say(ctx, s, 'risky');
      else if (Math.random() < 0.12) say(ctx, s, 'ask');
    }
    setPhase(ctx, s, 'decide', DECIDE_MS[s.settings.speed] || DECIDE_MS.normal);
    ctx.fx({ t: 'sfx', name: 'pop' });
    return;
  }
  endRound(ctx, s);
}

function bank(ctx: GameCtx, s: BustState, pid: string, auto = false) {
  const r = s.rows[pid];
  r.status = 'banked';
  r.pts = rowScore(r);
  r.auto = auto || undefined;
  s.ev = { k: 'bank', pid, pts: r.pts };
  const big = r.pts >= BIG_ROUND;
  ctx.fx({ t: 'sfx', name: big ? 'fanfare' : 'coin' });
  if (big) ctx.fx({ t: 'confetti' });
  say(ctx, s, auto ? 'timeout' : big ? 'bigbank' : 'bank');
  setPhase(ctx, s, 'shown', wait(ctx, s, BEAT_MS));
}

function roundOver(s: BustState): boolean {
  let anyIn = false;
  for (const pid of s.order) {
    const r = s.rows[pid];
    if (r.seven) return true;
    if (r.status === 'in') anyIn = true;
  }
  return !anyIn;
}

function endRound(ctx: GameCtx, s: BustState) {
  s.flip = null;
  s.dare = null;
  s.pick = null;
  s.pending = [];
  s.ev = null;
  let top: string | null = null;
  for (const pid of s.order) {
    const r = s.rows[pid];
    r.pts = r.status === 'bust' ? 0 : rowScore(r);
    if (r.status === 'in') r.status = 'banked'; // the round ended on a seven: everyone still in scores
    s.totals[pid] = (s.totals[pid] || 0) + r.pts;
    record(s, pid, r.pts);
    if (r.pts > 0 && (!s.best || r.pts > s.best.pts)) s.best = { pid, pts: r.pts };
    if (!top || r.pts > s.rows[top].pts) top = pid;
  }
  for (const pid of s.seats) if (s.order.indexOf(pid) < 0) record(s, pid, 0);
  s.focus = top;
  say(ctx, s, 'round');
  setPhase(ctx, s, 'roundend', wait(ctx, s, ROUNDEND_MS));
}

function reached(s: BustState): boolean {
  for (const pid in s.totals) if (s.totals[pid] >= s.settings.target) return true;
  return false;
}

function finish(ctx: GameCtx, s: BustState) {
  s.flip = null;
  s.dare = null;
  s.pick = null;
  setPhase(ctx, s, 'final', 0);
  const r = ranks(s.totals, Object.keys(s.played));
  const stars: Record<string, number> = {};
  for (const pid in r) stars[pid] = STAR_TABLE[r[pid] - 1] || 1;
  s.stars = stars;
  ctx.end(stars);
  ctx.fx({ t: 'sfx', name: 'fanfare' });
  ctx.fx({ t: 'confetti', big: true });
  say(ctx, s, 'winner');
}

function advance(ctx: GameCtx, s: BustState) {
  switch (s.phase) {
    case 'intro':
      return startRound(ctx, s);
    case 'deal':
      return dealNext(ctx, s);
    case 'flip':
      return reveal(ctx, s);
    case 'shown':
      return continueFlow(ctx, s);
    case 'decide':
      return bank(ctx, s, s.order[s.cur], true); // the clock ran out
    case 'target':
      return resolvePick(ctx, s, autoTarget(s, s.pick!));
    case 'roundend':
      if (reached(s)) return finish(ctx, s);
      {
        const lead = Math.max(0, ...Object.keys(s.totals).map((id) => s.totals[id]));
        if (lead >= s.settings.target * 0.75) say(ctx, s, 'close');
      }
      setPhase(ctx, s, 'standings', wait(ctx, s, STANDINGS_MS));
      ctx.fx({ t: 'sfx', name: 'drumroll' });
      return;
    case 'standings':
      return startRound(ctx, s);
  }
}

/** Whose decision it is (FLIP or BANK) right now. */
export function decider(s: BustState): string | null {
  return s.phase === 'decide' && s.cur >= 0 ? s.order[s.cur] : null;
}

/** Live crowd count for the current decision. */
export function crowd(s: BustState): { flip: string[]; bank: string[] } {
  const out = { flip: [] as string[], bank: [] as string[] };
  for (const pid in s.votes) out[s.votes[pid]].push(pid);
  return out;
}

function rowView(ctx: GameCtx, s: BustState, id: string | null) {
  const r = id ? s.rows[id] : undefined;
  const p = id ? ctx.player(id) : undefined;
  if (!r || !p) return null;
  return {
    pid: id,
    name: p.name,
    avatar: p.avatar,
    color: p.color,
    cards: r.cards,
    status: r.status,
    clover: r.clover,
    seven: r.seven,
    pts: r.status === 'in' ? rowScore(r) : r.pts,
    uniq: uniqueCount(r),
    x2: hasX2(r),
    plus: plusTotal(r),
    risk: r.status === 'in' ? bustChance(r, s.pile) : 0,
    auto: !!r.auto,
    total: s.totals[id!] || 0,
  };
}

export const bust: GameModule<BustState, BustSettings> = {
  id: 'bust',
  defaults: { target: 200, speed: 'normal', voice: 'on' },

  create(ctx, settings) {
    const now = ctx.now();
    const target = Number(settings.target);
    const s: BustState = {
      id: randomId(6),
      phase: 'intro',
      settings: {
        target: TARGETS.indexOf(target) >= 0 ? target : 200,
        speed: DECIDE_MS[settings.speed] ? settings.speed : 'normal',
        voice: settings.voice === 'off' ? 'off' : 'on',
      },
      round: 0,
      seats: shuffle(ctx.players().filter((p) => p.connected || p.bot).map((p) => p.id)),
      order: [],
      rows: {},
      mode: 'deal',
      dealIdx: 0,
      cur: -1,
      flip: null,
      dare: null,
      pick: null,
      pending: [],
      focus: null,
      ev: null,
      pile: [],
      discard: [],
      startedAt: now,
      endsAt: now + INTRO_MS,
      paused: false,
      pauseLeft: 0,
      talkUntil: now,
      totals: {},
      history: {},
      best: null,
      votes: {},
      crowdSaid: false,
      lastSaid: false,
      played: {},
      stars: {},
      botPlan: {},
    };
    for (const pid of s.seats) s.totals[pid] = 0;
    say(ctx, s, 'start');
    s.endsAt = Math.max(s.endsAt, s.talkUntil + 800);
    return s;
  },

  join(_ctx, s, pid) {
    // a latecomer takes a seat and plays from the next round
    if (s.seats.indexOf(pid) < 0) s.seats.push(pid);
    if (s.totals[pid] === undefined) s.totals[pid] = 0;
    if (s.round > 0 && !s.rows[pid]) s.rows[pid] = newRow(pid, 'out');
    return true;
  },

  tick(ctx, s) {
    if (s.paused || s.phase === 'final') return false;
    const now = ctx.now();
    if (s.phase === 'decide') {
      const pid = s.order[s.cur];
      const left = s.endsAt - now;
      if (left > 0 && left <= 5000 && Math.floor(left / 1000) !== Math.floor((left + 200) / 1000)) ctx.fx({ t: 'sfx', name: 'tick' });
      // their phone dropped: don't keep everyone waiting
      if (!here(ctx, pid) && now - s.startedAt >= 1500) {
        bank(ctx, s, pid, true);
        return true;
      }
      // the host reacts once per turn when the crowd clearly agrees
      const c = crowd(s);
      const n = c.flip.length + c.bank.length;
      if (!s.crowdSaid && n >= 3 && now >= s.talkUntil && left > 3000) {
        const side = c.flip.length >= n * 0.7 ? 'flip' : c.bank.length >= n * 0.7 ? 'bank' : null;
        if (side) {
          s.crowdSaid = true;
          say(ctx, s, side === 'flip' ? 'crowdflip' : 'crowdbank');
          return true;
        }
      }
    }
    if (s.phase === 'target' && s.pick && !here(ctx, s.pick.from) && now - s.startedAt >= 1500) {
      resolvePick(ctx, s, autoTarget(s, s.pick));
      return true;
    }
    if (now >= s.endsAt) {
      advance(ctx, s);
      return true;
    }
    return false;
  },

  action(ctx, s, pid, a) {
    if (!a || s.paused) return false;
    if (s.phase === 'decide') {
      const me = s.order[s.cur];
      if (pid === me) {
        if (a.k === 'bank') {
          bank(ctx, s, pid);
          return true;
        }
        if (a.k === 'flip') {
          flipTo(ctx, s, pid, 'hit');
          return true;
        }
        return false;
      }
      // everyone else is the crowd
      if (a.k === 'vote' && (a.v === 'flip' || a.v === 'bank') && s.votes[pid] !== a.v) {
        s.votes[pid] = a.v;
        ctx.fx({ t: 'sfx', name: 'pop' });
        return true;
      }
      return false;
    }
    if (s.phase === 'target' && s.pick && pid === s.pick.from && a.k === 'pick' && s.pick.options.indexOf(a.to) >= 0) {
      resolvePick(ctx, s, a.to);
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
      s.talkUntil = now;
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
    const played = Object.keys(s.played);
    const rk = ranks(s.totals, played);
    const c = crowd(s);
    const dec = decider(s);
    const evName = (id?: string) => (id ? (ctx.player(id) || { name: '?' }).name : undefined);
    const v: any = {
      id: s.id,
      phase: s.phase,
      paused: s.paused,
      round: s.round,
      target: s.settings.target,
      startedAt: s.startedAt,
      endsAt: s.paused ? 0 : s.endsAt,
      pauseLeft: s.paused ? s.pauseLeft : 0,
      total: s.totals[pid] || 0,
      rank: rk[pid] || 0,
      count: played.length,
      left: active(s).length,
      me: rowView(ctx, s, pid),
      focus: rowView(ctx, s, s.focus),
      mine: dec === pid,
      deciding: dec,
      vote: s.votes[pid] || null,
      votes: { flip: c.flip.length, bank: c.bank.length },
      dare: s.dare ? { pid: s.dare.pid, name: evName(s.dare.pid), left: s.dare.left } : null,
      ev: s.ev ? { k: s.ev.k, v: s.ev.v, pts: s.ev.pts, pid: s.ev.pid, name: evName(s.ev.pid), by: s.ev.by, byName: evName(s.ev.by) } : null,
      flipping: s.flip ? s.flip.pid : null,
      pick: null,
      picking: null,
    };
    if (s.phase === 'target' && s.pick) {
      if (s.pick.from === pid) {
        v.pick = {
          card: s.pick.card,
          options: s.pick.options.map((id) => rowView(ctx, s, id)).filter(Boolean),
        };
      } else v.picking = { pid: s.pick.from, name: evName(s.pick.from), card: s.pick.card };
    }
    if (s.phase === 'standings' || s.phase === 'roundend') v.got = (s.history[pid] || [])[s.round - 1];
    if (s.phase === 'final') v.stars = s.stars[pid] || 0;
    return v;
  },

  bot(ctx, s, pid) {
    if (s.paused) return false;
    const now = ctx.now();
    let want: () => any;
    let key: string;
    if (s.phase === 'target' && s.pick && s.pick.from === pid) {
      key = 'pick:' + s.round + ':' + s.startedAt;
      const p = s.pick;
      want = () => ({ k: 'pick', to: autoTarget(s, p) });
    } else if (s.phase === 'decide') {
      const me = s.order[s.cur];
      const r = s.rows[me];
      key = 'dec:' + s.round + ':' + s.startedAt;
      if (me === pid) {
        const score = rowScore(r);
        const risk = bustChance(r, s.pile);
        const greedy = 18 + randInt(0, 22);
        const nervous = 0.22 + Math.random() * 0.25;
        const v = r.clover ? (score >= greedy + 15 ? 'bank' : 'flip') : score >= greedy || risk >= nervous ? 'bank' : 'flip';
        want = () => ({ k: v });
      } else {
        const v = Math.random() < 0.5 ? null : bustChance(r, s.pile) > 0.3 ? 'bank' : 'flip';
        want = () => (v ? { k: 'vote', v } : null);
      }
    } else return false;
    let plan = s.botPlan[pid];
    if (!plan || plan.key !== key) {
      plan = { key, at: now + randInt(1200, 3500), v: 'go' };
      s.botPlan[pid] = plan;
    }
    if (now < plan.at || plan.v !== 'go') return false;
    plan.v = 'done';
    const a = want();
    return a ? this.action(ctx, s, pid, a) : false;
  },
};
