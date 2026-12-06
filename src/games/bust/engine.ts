// Bank or Bust: an original push-your-luck card game, one player at a time in the spotlight.
// On your turn the TV flips cards for you. Number cards (1–10) add up; flipping a number you
// already hold busts you (0 for the turn) unless a 🍀 charm saves you. Bank any time to keep
// your points. Numbers in a row (like 4-5-6) earn a straight bonus. Everyone else is the crowd:
// they shout FLIP IT or BANK IT from their phones, and an upbeat American host calls the action.
// Flow: intro -> (turn -> flip -> [decide -> flip]... -> result) per player per round -> standings -> … -> final
import type { GameCtx, GameModule } from '../types';
import { randInt, randomId, shuffle } from '../../lib/rand';
import { ranks } from '../common/quizRunner';
import { BB } from './host';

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

export type TurnStatus = 'in' | 'banked' | 'bust';

export interface Turn {
  pid: string;
  cards: Card[];
  status: TurnStatus;
  /** Holding an unused lucky charm. */
  charm: boolean;
  /** Holding a fire card (doubles the cards). */
  fire: boolean;
  /** Points kept (set when banked; 0 after a bust). */
  pts: number;
  /** Banked for them when the clock ran out. */
  auto?: boolean;
}

export type Speed = 'slow' | 'normal' | 'fast';
export interface BustSettings {
  /** Turns each player gets (one per round). */
  turns: number;
  speed: Speed;
  voice: 'on' | 'off';
}

export type Phase = 'intro' | 'turn' | 'flip' | 'decide' | 'result' | 'standings' | 'final';

export interface BustState {
  id: string;
  phase: Phase;
  settings: BustSettings;
  /** 1-based round (0 during the intro). */
  round: number;
  /** Who plays this round, in order, and whose turn it is. */
  order: string[];
  ti: number;
  turn: Turn | null;
  startedAt: number;
  endsAt: number;
  paused: boolean;
  pauseLeft: number;
  /** When the host will have finished talking (so cards don't fly while he speaks). */
  talkUntil: number;
  totals: Record<string, number>;
  /** Points per round (0 = bust or missed turn). */
  history: Record<string, number[]>;
  /** The biggest bank of the game. */
  best: { pid: string; pts: number } | null;
  /** The crowd's shouts for the current decision. */
  votes: Record<string, 'flip' | 'bank'>;
  crowdSaid: boolean;
  played: Record<string, boolean>;
  stars: Record<string, number>;
  botPlan: Record<string, { key: string; at: number; v: 'flip' | 'bank' | 'none' }>;
}

/** Time to decide before the host banks for you. */
export const DECIDE_MS: Record<Speed, number> = { slow: 25000, normal: 15000, fast: 10000 };
const INTRO_MS = 12000;
const TURN_MS = 2600;
const SUSPENSE_MS = 1100;
const RESULT_MS = 3000;
const RESULT_BUST_MS = 3800;
const STANDINGS_MS = 8000;
export const STAR_PTS = 5;
export const STRAIGHT_PTS = 10;
export const BIG_BANK = 35;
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

/** The numbers that count (not the busted or thrown-away doubles). */
export function rowNumbers(t: Pick<Turn, 'cards'>): number[] {
  const out: number[] = [];
  for (const c of t.cards) if (typeof c.v === 'number' && !c.x) out.push(c.v);
  return out;
}

/** Longest run of numbers in a row (4-5-6 = 3). */
export function longestRun(t: Pick<Turn, 'cards'>): number {
  const has = new Set(rowNumbers(t));
  let best = 0;
  let run = 0;
  for (let n = 1; n <= 10; n++) {
    run = has.has(n) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Straight bonus: 3 in a row = +10, 4 in a row = +20, and so on. */
export function straightBonus(t: Pick<Turn, 'cards'>): number {
  const run = longestRun(t);
  return run >= 3 ? (run - 2) * STRAIGHT_PTS : 0;
}

/** Points the turn is worth right now: (numbers + 5 per ⭐ or spare card) ×2 with 🔥, plus the straight bonus. */
export function rowScore(t: Turn): number {
  if (t.status === 'bust') return 0;
  let sum = 0;
  for (const c of t.cards) {
    if (c.x === 'bonus' || (c.v === 'star' && !c.x)) sum += STAR_PTS;
    else if (typeof c.v === 'number' && !c.x) sum += c.v;
  }
  return (t.fire ? sum * 2 : sum) + straightBonus(t);
}

/** Chance (0–1) that the next card is a double, ignoring the charm. */
export function bustChance(t: Pick<Turn, 'cards'>): number {
  return rowNumbers(t).length * NUMBER_ODDS;
}

/** Add a card to a turn. Returns what happened. */
export function applyCard(t: Turn, v: CardV): 'num' | 'bust' | 'saved' | 'special' | 'spare' {
  const card: Card = { v };
  t.cards.push(card);
  if (typeof v === 'number') {
    if (rowNumbers(t).filter((n) => n === v).length < 2) return 'num';
    if (t.charm) {
      t.charm = false;
      card.x = 'saved';
      const charm = t.cards.find((c) => c.v === 'charm' && !c.x);
      if (charm) charm.x = 'used';
      return 'saved';
    }
    card.x = 'bust';
    t.status = 'bust';
    t.pts = 0;
    return 'bust';
  }
  if ((v === 'charm' && t.charm) || (v === 'fire' && t.fire)) {
    card.x = 'bonus';
    return 'spare';
  }
  if (v === 'charm') t.charm = true;
  if (v === 'fire') t.fire = true;
  return 'special';
}

export function newTurn(pid: string): Turn {
  return { pid, cards: [], status: 'in', charm: false, fire: false, pts: 0 };
}

function here(ctx: GameCtx, pid: string): boolean {
  const p = ctx.player(pid);
  return !!p && (p.connected || !!p.bot);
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

function startRound(ctx: GameCtx, s: BustState) {
  s.round++;
  const pids = ctx.players().filter((p) => p.connected || p.bot).map((p) => p.id);
  // round 1 in a random order; after that the lowest score goes first and the leader goes last
  s.order = s.round === 1 ? shuffle(pids) : shuffle(pids).sort((a, b) => (s.totals[a] || 0) - (s.totals[b] || 0));
  for (const pid of pids) if (s.totals[pid] === undefined) s.totals[pid] = 0;
  s.ti = -1;
  if (s.round > 1) say(ctx, s, s.round === s.settings.turns ? 'lastround' : 'nextround');
  nextTurn(ctx, s);
}

function nextTurn(ctx: GameCtx, s: BustState) {
  s.turn = null;
  s.ti++;
  // players who are away when their turn comes miss it
  while (s.ti < s.order.length && !here(ctx, s.order[s.ti])) {
    record(s, s.order[s.ti], 0);
    s.ti++;
  }
  if (s.ti >= s.order.length) {
    if (s.round >= s.settings.turns) return finish(ctx, s);
    say(ctx, s, 'round');
    setPhase(ctx, s, 'standings', Math.max(STANDINGS_MS, talkLeft(ctx, s) + 1200));
    ctx.fx({ t: 'sfx', name: 'drumroll' });
    return;
  }
  const pid = s.order[s.ti];
  s.turn = newTurn(pid);
  s.votes = {};
  s.crowdSaid = false;
  s.played[pid] = true;
  say(ctx, s, 'turn');
  setPhase(ctx, s, 'turn', Math.max(TURN_MS, talkLeft(ctx, s) + 300));
  ctx.fx({ t: 'sfx', name: 'start' });
}

/** Face-down card on the TV; it turns over when the phase ends (after the host stops talking). */
function flipCard(ctx: GameCtx, s: BustState) {
  s.votes = {};
  setPhase(ctx, s, 'flip', Math.max(SUSPENSE_MS, talkLeft(ctx, s) - 200));
  ctx.fx({ t: 'sfx', name: 'whoosh' });
}

function reveal(ctx: GameCtx, s: BustState) {
  const t = s.turn!;
  const v = draw();
  const ev = applyCard(t, v);
  ctx.fx({ t: 'sfx', name: 'flip' });
  if (ev === 'bust') {
    ctx.fx({ t: 'sfx', name: 'boom' });
    say(ctx, s, 'bust');
    record(s, t.pid, 0);
    setPhase(ctx, s, 'result', Math.max(RESULT_BUST_MS, talkLeft(ctx, s) + 600));
    return;
  }
  if (ev === 'num') say(ctx, s, 'n' + v);
  else if (ev === 'saved') say(ctx, s, 'saved');
  else if (ev === 'spare') say(ctx, s, 'spare');
  else say(ctx, s, v as string);
  if (ev !== 'num') ctx.fx({ t: 'sfx', name: 'ding' });
  if (ev === 'num' && longestRun(t) >= 3 && longestRun({ cards: t.cards.slice(0, -1) }) < longestRun(t)) ctx.fx({ t: 'sfx', name: 'correct' });
  // a nudge from the host now and then
  const risk = bustChance(t);
  if (t.cards.length >= 3 && risk >= 0.33 && !t.charm && Math.random() < 0.6) say(ctx, s, 'risky');
  else if (t.cards.length >= 2 && Math.random() < 0.25) say(ctx, s, 'ask');
  setPhase(ctx, s, 'decide', DECIDE_MS[s.settings.speed] || DECIDE_MS.normal);
}

function bank(ctx: GameCtx, s: BustState, auto = false) {
  const t = s.turn!;
  t.pts = rowScore(t);
  t.status = 'banked';
  t.auto = auto || undefined;
  s.totals[t.pid] = (s.totals[t.pid] || 0) + t.pts;
  record(s, t.pid, t.pts);
  const big = t.pts >= BIG_BANK || (!!s.best && t.pts > s.best.pts && t.pts >= 20);
  if (!s.best || t.pts > s.best.pts) s.best = { pid: t.pid, pts: t.pts };
  ctx.fx({ t: 'sfx', name: big ? 'fanfare' : 'coin' });
  if (big) ctx.fx({ t: 'confetti' });
  if (auto) say(ctx, s, 'timeout');
  if (straightBonus(t) > 0) say(ctx, s, 'straight');
  if (!auto) say(ctx, s, big ? 'bigbank' : 'bank');
  setPhase(ctx, s, 'result', Math.max(RESULT_MS, talkLeft(ctx, s) + 500));
}

function finish(ctx: GameCtx, s: BustState) {
  s.turn = null;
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
    case 'turn':
      return flipCard(ctx, s);
    case 'flip':
      return reveal(ctx, s);
    case 'decide':
      return bank(ctx, s, true); // the clock ran out
    case 'result':
      return nextTurn(ctx, s);
    case 'standings':
      return startRound(ctx, s);
  }
}

/** Live crowd count for the current decision. */
export function crowd(s: BustState): { flip: string[]; bank: string[] } {
  const out = { flip: [] as string[], bank: [] as string[] };
  for (const pid in s.votes) out[s.votes[pid]].push(pid);
  return out;
}

export const bust: GameModule<BustState, BustSettings> = {
  id: 'bust',
  defaults: { turns: 2, speed: 'normal', voice: 'on' },

  create(ctx, settings) {
    const now = ctx.now();
    const s: BustState = {
      id: randomId(6),
      phase: 'intro',
      settings: {
        turns: Math.min(3, Math.max(1, Number(settings.turns) || 2)),
        speed: DECIDE_MS[settings.speed] ? settings.speed : 'normal',
        voice: settings.voice === 'off' ? 'off' : 'on',
      },
      round: 0,
      order: [],
      ti: 0,
      turn: null,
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
      played: {},
      stars: {},
      botPlan: {},
    };
    for (const p of ctx.players()) s.totals[p.id] = 0;
    say(ctx, s, 'start');
    s.endsAt = Math.max(s.endsAt, s.talkUntil + 800);
    return s;
  },

  join(_ctx, s, pid) {
    if (s.totals[pid] === undefined) s.totals[pid] = 0;
    // still in time for this round: take a turn at the end of it
    if (s.phase !== 'final' && s.round > 0 && s.order.indexOf(pid) < 0) s.order.push(pid);
    return true;
  },

  tick(ctx, s) {
    if (s.paused || s.phase === 'final') return false;
    const now = ctx.now();
    if (s.phase === 'decide') {
      const left = s.endsAt - now;
      if (left > 0 && left <= 5000 && Math.floor(left / 1000) !== Math.floor((left + 200) / 1000)) ctx.fx({ t: 'sfx', name: 'tick' });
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
    if (now >= s.endsAt) {
      advance(ctx, s);
      return true;
    }
    return false;
  },

  action(ctx, s, pid, a) {
    if (!a || s.paused || !s.turn) return false;
    const t = s.turn;
    if (pid === t.pid) {
      if (s.phase !== 'decide' || t.status !== 'in') return false;
      if (a.k === 'bank') {
        bank(ctx, s);
        return true;
      }
      if (a.k === 'flip') {
        flipCard(ctx, s);
        return true;
      }
      return false;
    }
    // everyone else is the crowd
    if (a.k === 'vote' && (a.v === 'flip' || a.v === 'bank') && s.phase === 'decide' && s.votes[pid] !== a.v) {
      s.votes[pid] = a.v;
      ctx.fx({ t: 'sfx', name: 'pop' });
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
    const t = s.turn;
    const p = t ? ctx.player(t.pid) : undefined;
    const c = crowd(s);
    const left = s.order.indexOf(pid) - s.ti;
    const v: any = {
      id: s.id,
      phase: s.phase,
      paused: s.paused,
      round: s.round,
      rounds: s.settings.turns,
      startedAt: s.startedAt,
      endsAt: s.paused ? 0 : s.endsAt,
      pauseLeft: s.paused ? s.pauseLeft : 0,
      total: s.totals[pid] || 0,
      rank: rk[pid] || 0,
      count: Math.max(played.length, s.order.length),
      mine: !!t && t.pid === pid,
      // turns until mine this round: 0 = playing now, -1 = done this round
      next: left >= 0 ? left : -1,
      mineThisRound: s.history[pid] && s.round > 0 && s.history[pid][s.round - 1] !== undefined ? s.history[pid][s.round - 1] : null,
      vote: s.votes[pid] || null,
      votes: { flip: c.flip.length, bank: c.bank.length },
      turn:
        t && p
          ? {
              pid: t.pid,
              name: p.name,
              avatar: p.avatar,
              color: p.color,
              cards: t.cards,
              status: t.status,
              charm: t.charm,
              fire: t.fire,
              pts: t.status === 'in' ? rowScore(t) : t.pts,
              straight: t.status === 'bust' ? 0 : straightBonus(t),
              risk: t.status === 'in' ? bustChance(t) : 0,
              auto: !!t.auto,
            }
          : null,
    };
    if (s.phase === 'final') v.stars = s.stars[pid] || 0;
    return v;
  },

  bot(ctx, s, pid) {
    if (s.paused || s.phase !== 'decide' || !s.turn) return false;
    const t = s.turn;
    const now = ctx.now();
    const key = s.round + ':' + s.ti + ':' + t.cards.length;
    let plan = s.botPlan[pid];
    if (!plan || plan.key !== key) {
      let v: 'flip' | 'bank' | 'none';
      if (t.pid === pid) {
        const greedy = 14 + randInt(0, 20);
        const nervous = 0.3 + Math.random() * 0.3;
        v = !t.charm && (rowScore(t) >= greedy || bustChance(t) >= nervous) ? 'bank' : 'flip';
      } else {
        v = Math.random() < 0.5 ? 'none' : bustChance(t) > 0.3 ? 'bank' : 'flip';
      }
      plan = { key, at: now + randInt(1200, 4000), v };
      s.botPlan[pid] = plan;
    }
    if (now < plan.at || plan.v === 'none') return false;
    const a = t.pid === pid ? { k: plan.v } : { k: 'vote', v: plan.v };
    plan.v = 'none';
    return this.action(ctx, s, pid, a);
  },
};
