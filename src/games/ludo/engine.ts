// Ludo: the traditional board game on the TV, played in colour teams. The roller on each team rolls from their phone.
//
// Rules (the common ones):
// - Each colour has 2 (quick) or 4 (classic) tokens in its base. A 6 brings a token out onto its start square.
// - Tokens go once round the 52-square track, then up their own 5-square home lane to the centre.
//   A token needs the exact number to reach home.
// - A 6 rolls again, but the third 6 in a row ends the turn (no move).
// - Land on another colour's token (not on a ⭐ or start square) to send it back to base, and roll again.
// - Getting a token home rolls again too.
// - The first team with all its tokens home wins; the others are ranked by how far their tokens got.
// Teams take turns clockwise (Red, Green, Yellow, Blue); within a team the roller rotates every turn.
// If the roller doesn't act in time, the TV rolls / makes the best move for them. A team with nobody here is
// played by the computer. The TV remote can play too: OK = roll, ◀ ▶ = choose a token, OK = move.
import type { Fx, GameCtx, GameModule } from '../types';
import { randInt, shuffle } from '../../lib/rand';

export interface LudoSettings {
  /** Tokens per team: 2 = quick, 4 = classic. */
  tokens: number;
  /** Number of colour teams, or 'auto' (one per player, 2 to 4). */
  teams: 'auto' | number;
}

export type LudoPhase = 'teams' | 'roll' | 'rolling' | 'pick' | 'move' | 'pass' | 'final';

export const COLOURS = [
  { name: 'Red', emoji: '🔴', color: '#ff4d5e' },
  { name: 'Green', emoji: '🟢', color: '#22c55e' },
  { name: 'Yellow', emoji: '🟡', color: '#ffc21a' },
  { name: 'Blue', emoji: '🔵', color: '#3d8bff' },
];

/** Squares on the shared track. */
export const TRACK = 52;
/** A token's last square on the shared track (relative to its start), before it turns into its home lane. */
export const LAST_TRACK = 50;
/** Relative position of the centre (home). 51–55 are the home lane. */
export const HOME = 56;
/** Track squares between the colours' start squares. */
export const GAP = 13;
/** Safe squares (absolute track index): the four start squares and the four stars. */
export const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];

export const TV_PID = '#tv';
export const ROLL_MS = 20000;
export const PICK_MS = 20000;
/** How fast the computer plays (and a team with nobody here). */
export const CPU_ROLL_MS = 1100;
export const CPU_PICK_MS = 1000;
export const DICE_MS = 1100;
/** One square of a token's hop on the TV. */
export const HOP_MS = 170;
const SETTLE_MS = 450;
const HIT_MS = 1500;
const HOME_MS = 1200;
const PASS_MS = 1900;
/** Team picking waits for the Captain, but not forever. */
export const TEAMS_MS = 180000;
const STARS = [7, 5, 3, 3];

export interface LTeam {
  /** Colour: 0 Red, 1 Green, 2 Yellow, 3 Blue. */
  c: number;
  members: string[];
  /** Turns taken (picks the next roller). */
  rot: number;
  /** Each token's position relative to its start: -1 = in base, 0–50 track, 51–55 home lane, 56 = home. */
  tokens: number[];
}

export interface Hit {
  team: number;
  tok: number;
  /** Where the captured token was. */
  from: number;
}

export interface Move {
  tok: number;
  from: number;
  to: number;
  /** Comes out of base. */
  out: boolean;
  /** Reaches home. */
  home: boolean;
  /** Turns into the home lane (where nobody can capture it). */
  lane: boolean;
  /** Lands on a safe square. */
  safe: boolean;
  /** Lands where another colour could capture it next turn. */
  risk: boolean;
  hits: Hit[];
}

export interface Ev {
  k: 'out' | 'move' | 'hit' | 'home' | 'six3' | 'stuck';
  team: number;
  dice: number;
  /** Teams captured. */
  hit?: number[];
  /** Rolls again. */
  again?: boolean;
}

export interface LudoState {
  id: 'ludo';
  phase: LudoPhase;
  settings: LudoSettings;
  teams: LTeam[];
  /** Index in teams of whose turn it is. */
  turn: number;
  /** Who rolls for the team this turn (null: nobody from the team is here, so the computer plays). */
  roller: string | null;
  dice: number;
  /** Rolls so far (keys the dice animation). */
  rolls: number;
  /** 6s in a row this turn. */
  sixes: number;
  /** The moves for this roll (one per distinct token position). */
  moves: Move[];
  /** The move the TV remote has chosen. */
  cursor: number;
  /** The token hopping on the TV. */
  mv: { team: number; tok: number; path: number[]; hits: Hit[]; at: number } | null;
  /** This turn rolls again after the move. */
  extra: boolean;
  ev: Ev | null;
  winner: number;
  startedAt: number;
  endsAt: number;
  paused: boolean;
  pausedAt: number;
  /** Effects to fire later (when a hopping token lands). */
  fxq: { at: number; f: Fx }[];
  /** Teams in finishing order (final). */
  ranks: number[];
  stars: Record<string, number>;
  botPlan: { key: string; at: number } | null;
}

// ---------- the board ----------

/** Absolute track square of a token, or -1 when it isn't on the shared track. */
export function absOf(c: number, p: number): number {
  return p >= 0 && p <= LAST_TRACK ? (c * GAP + p) % TRACK : -1;
}

export function isSafe(abs: number): boolean {
  return SAFE.indexOf(abs) >= 0;
}

/** Colour seats for a number of teams: two teams sit opposite each other. */
export function seatsFor(n: number): number[] {
  return n <= 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
}

/** Could another colour's token land on this square next turn? */
export function atRisk(s: Pick<LudoState, 'teams'>, me: number, abs: number): boolean {
  if (abs < 0 || isSafe(abs)) return false;
  for (let ti = 0; ti < s.teams.length; ti++) {
    if (ti === me) continue;
    const t = s.teams[ti];
    for (const p of t.tokens) {
      const b = absOf(t.c, p);
      if (b < 0) continue;
      const dist = (abs - b + TRACK) % TRACK;
      if (dist >= 1 && dist <= 6 && p + dist <= LAST_TRACK) return true;
    }
  }
  return false;
}

/** What each token can do with a roll. Tokens on the same square (or all in base) count once. */
export function legalMoves(s: Pick<LudoState, 'teams'>, ti: number, d: number): Move[] {
  const t = s.teams[ti];
  const out: Move[] = [];
  const done = new Set<number>();
  t.tokens.forEach((p, tok) => {
    if (p === HOME || done.has(p)) return;
    let to: number;
    if (p < 0) {
      if (d !== 6) return;
      to = 0;
    } else {
      to = p + d;
      if (to > HOME) return;
    }
    done.add(p);
    const abs = absOf(t.c, to);
    const hits: Hit[] = [];
    if (abs >= 0 && !isSafe(abs)) {
      s.teams.forEach((o, oi) => {
        if (oi === ti) return;
        o.tokens.forEach((q, k) => {
          if (absOf(o.c, q) === abs) hits.push({ team: oi, tok: k, from: q });
        });
      });
    }
    out.push({
      tok,
      from: p,
      to,
      out: p < 0,
      home: to === HOME,
      lane: to > LAST_TRACK && p <= LAST_TRACK,
      safe: abs >= 0 && isSafe(abs),
      risk: atRisk(s, ti, abs),
      hits,
    });
  });
  return out;
}

/** How good a move looks (for the computer, and when the clock runs out). */
export function moveScore(s: Pick<LudoState, 'teams'>, ti: number, m: Move): number {
  let v = m.to;
  if (m.home) v += 1000;
  if (m.hits.length) v += 500 + m.hits.reduce((a, h) => a + h.from * 5, 0);
  if (m.out) v += 300;
  if (m.lane) v += 200;
  if (m.safe) v += 60;
  if (m.risk) v -= 250;
  const now = absOf(s.teams[ti].c, m.from);
  if (now >= 0 && atRisk(s, ti, now) && !m.risk) v += 150; // get out of danger
  return v;
}

export function bestMove(s: Pick<LudoState, 'teams'>, ti: number, moves: Move[]): number {
  let best = 0;
  let top = -Infinity;
  moves.forEach((m, i) => {
    const v = moveScore(s, ti, m);
    if (v > top) {
      top = v;
      best = i;
    }
  });
  return best;
}

/** Steps a token has made (base = 0, home = 57). */
export function progress(t: LTeam): number {
  return t.tokens.reduce((a, p) => a + p + 1, 0);
}

export function homeCount(t: LTeam): number {
  return t.tokens.filter((p) => p === HOME).length;
}

export function teamOf(s: Pick<LudoState, 'teams'>, pid: string): number {
  return s.teams.findIndex((t) => t.members.indexOf(pid) >= 0);
}

// ---------- the game ----------

function here(ctx: GameCtx, pid: string): boolean {
  const p = ctx.player(pid);
  return !!p && (p.connected || !!p.bot);
}

/** The team's members who can play right now. */
function present(ctx: GameCtx, t: LTeam): string[] {
  return t.members.filter((id) => here(ctx, id));
}

function setPhase(ctx: GameCtx, s: LudoState, phase: LudoPhase, ms: number) {
  const now = ctx.now();
  s.phase = phase;
  s.startedAt = now;
  s.endsAt = ms ? now + ms : 0;
}

function addToTeam(s: LudoState, pid: string) {
  if (teamOf(s, pid) >= 0) return;
  let best = 0;
  s.teams.forEach((t, i) => {
    if (t.members.length < s.teams[best].members.length) best = i;
  });
  s.teams[best].members.push(pid);
}

function later(ctx: GameCtx, s: LudoState, ms: number, f: Fx) {
  s.fxq.push({ at: ctx.now() + ms, f });
}

/** The roller's clock: a person gets time to think, the computer plays quickly. */
function rollMs(ctx: GameCtx, s: LudoState): number {
  return s.roller && here(ctx, s.roller) ? ROLL_MS : CPU_ROLL_MS;
}

function beginTurn(ctx: GameCtx, s: LudoState) {
  const t = s.teams[s.turn];
  const ppl = present(ctx, t);
  s.roller = ppl.length ? ppl[t.rot % ppl.length] : null;
  t.rot++;
  s.sixes = 0;
  s.moves = [];
  setPhase(ctx, s, 'roll', rollMs(ctx, s));
}

function rollAgain(ctx: GameCtx, s: LudoState) {
  const t = s.teams[s.turn];
  if (!s.roller || !here(ctx, s.roller)) {
    const ppl = present(ctx, t);
    s.roller = ppl.length ? ppl[(t.rot - 1 + ppl.length) % ppl.length] : null;
  }
  s.moves = [];
  setPhase(ctx, s, 'roll', rollMs(ctx, s));
}

function nextTurn(ctx: GameCtx, s: LudoState) {
  s.turn = (s.turn + 1) % s.teams.length;
  beginTurn(ctx, s);
}

function startGame(ctx: GameCtx, s: LudoState) {
  s.turn = randInt(0, s.teams.length - 1);
  ctx.fx({ t: 'sfx', name: 'start' });
  beginTurn(ctx, s);
}

function roll(ctx: GameCtx, s: LudoState) {
  s.dice = randInt(1, 6);
  s.rolls++;
  s.ev = null;
  setPhase(ctx, s, 'rolling', DICE_MS);
  ctx.fx({ t: 'sfx', name: 'dice' });
}

function afterRoll(ctx: GameCtx, s: LudoState) {
  s.sixes = s.dice === 6 ? s.sixes + 1 : 0;
  if (s.sixes >= 3) {
    s.ev = { k: 'six3', team: s.turn, dice: 6 };
    s.extra = false;
    ctx.fx({ t: 'sfx', name: 'wrong' });
    setPhase(ctx, s, 'pass', PASS_MS);
    return;
  }
  const moves = legalMoves(s, s.turn, s.dice);
  s.moves = moves;
  if (!moves.length) {
    s.extra = s.dice === 6;
    s.ev = { k: 'stuck', team: s.turn, dice: s.dice, again: s.extra };
    setPhase(ctx, s, 'pass', PASS_MS);
    return;
  }
  if (moves.length === 1) {
    move(ctx, s, moves[0]);
    return;
  }
  s.cursor = bestMove(s, s.turn, moves);
  const person = !!s.roller && here(ctx, s.roller);
  setPhase(ctx, s, 'pick', person ? PICK_MS : CPU_PICK_MS);
}

function move(ctx: GameCtx, s: LudoState, m: Move) {
  const now = ctx.now();
  const t = s.teams[s.turn];
  const path: number[] = [];
  if (m.from < 0) path.push(0);
  else for (let p = m.from + 1; p <= m.to; p++) path.push(p);
  t.tokens[m.tok] = m.to;
  for (const h of m.hits) s.teams[h.team].tokens[h.tok] = -1;
  s.mv = { team: s.turn, tok: m.tok, path, hits: m.hits, at: now };
  s.extra = s.dice === 6 || m.hits.length > 0 || m.home;
  const hops = path.length * HOP_MS;
  let wait = SETTLE_MS;
  if (m.hits.length) {
    s.ev = { k: 'hit', team: s.turn, dice: s.dice, hit: m.hits.map((h) => h.team).filter((x, i, a) => a.indexOf(x) === i), again: s.extra };
    later(ctx, s, hops, { t: 'sfx', name: 'boom' });
    const victim = COLOURS[s.teams[m.hits[0].team].c];
    later(ctx, s, hops, { t: 'toast', text: `${COLOURS[t.c].name} captured ${victim.name}!`, avatar: COLOURS[t.c].emoji, color: COLOURS[t.c].color });
    wait = HIT_MS;
  } else if (m.home) {
    s.ev = { k: 'home', team: s.turn, dice: s.dice, again: s.extra };
    later(ctx, s, hops, { t: 'sfx', name: 'correct' });
    later(ctx, s, hops, { t: 'confetti' });
    wait = HOME_MS;
  } else {
    s.ev = { k: m.out ? 'out' : 'move', team: s.turn, dice: s.dice, again: s.extra };
    if (m.out) later(ctx, s, hops, { t: 'sfx', name: 'pop' });
  }
  if (t.tokens.every((p) => p === HOME)) s.winner = s.turn;
  setPhase(ctx, s, 'move', hops + wait);
}

function afterMove(ctx: GameCtx, s: LudoState) {
  s.mv = null;
  if (s.winner >= 0) return finish(ctx, s);
  if (s.extra) {
    if (s.dice === 6) ctx.fx({ t: 'sfx', name: 'ding' });
    rollAgain(ctx, s);
  } else nextTurn(ctx, s);
}

function afterPass(ctx: GameCtx, s: LudoState) {
  if (s.extra) rollAgain(ctx, s);
  else nextTurn(ctx, s);
}

function finish(ctx: GameCtx, s: LudoState) {
  setPhase(ctx, s, 'final', 0);
  const order = s.teams.map((_, i) => i);
  order.sort((a, b) => {
    if (a === s.winner) return -1;
    if (b === s.winner) return 1;
    const ta = s.teams[a];
    const tb = s.teams[b];
    return homeCount(tb) - homeCount(ta) || progress(tb) - progress(ta);
  });
  s.ranks = order;
  const stars: Record<string, number> = {};
  order.forEach((ti, r) => {
    for (const pid of s.teams[ti].members) stars[pid] = STARS[Math.min(r, STARS.length - 1)];
  });
  s.stars = stars;
  ctx.end(stars);
  ctx.fx({ t: 'sfx', name: 'fanfare' });
  ctx.fx({ t: 'confetti', big: true });
}

/** May this player roll or move for the team on turn? The roller can, the TV can, and so can a teammate if the roller has gone. */
function canPlay(ctx: GameCtx, s: LudoState, pid: string): boolean {
  if (pid === TV_PID || pid === s.roller) return true;
  return teamOf(s, pid) === s.turn && (!s.roller || !here(ctx, s.roller));
}

function teamCount(ctx: GameCtx, settings: LudoSettings): number {
  const n = settings.teams === 'auto' ? ctx.active().length : Number(settings.teams);
  return Math.max(2, Math.min(4, n || 2));
}

export const ludo: GameModule<LudoState, LudoSettings> = {
  id: 'ludo',
  defaults: { tokens: 2, teams: 'auto' },

  create(ctx, settings) {
    const now = ctx.now();
    const n = teamCount(ctx, settings);
    const tokens = Number(settings.tokens) === 4 ? 4 : 2;
    const s: LudoState = {
      id: 'ludo',
      phase: 'teams',
      settings: { ...settings, tokens },
      teams: seatsFor(n).map((c) => ({ c, members: [], rot: 0, tokens: Array.from({ length: tokens }, () => -1) })),
      turn: 0,
      roller: null,
      dice: 0,
      rolls: 0,
      sixes: 0,
      moves: [],
      cursor: 0,
      mv: null,
      extra: false,
      ev: null,
      winner: -1,
      startedAt: now,
      endsAt: now + TEAMS_MS,
      paused: false,
      pausedAt: 0,
      fxq: [],
      ranks: [],
      stars: {},
      botPlan: null,
    };
    shuffle(ctx.active()).forEach((p) => addToTeam(s, p.id));
    return s;
  },

  tick(ctx, s) {
    if (s.paused || s.phase === 'final') return false;
    const now = ctx.now();
    let changed = false;
    if (s.fxq.length) {
      const due = s.fxq.filter((x) => x.at <= now);
      if (due.length) {
        s.fxq = s.fxq.filter((x) => x.at > now);
        due.forEach((x) => ctx.fx(x.f));
      }
    }
    if (!s.endsAt || now < s.endsAt) return changed;
    switch (s.phase) {
      case 'teams':
        startGame(ctx, s);
        return true;
      case 'roll':
        roll(ctx, s);
        return true;
      case 'rolling':
        afterRoll(ctx, s);
        return true;
      case 'pick':
        move(ctx, s, s.moves[bestMove(s, s.turn, s.moves)]);
        return true;
      case 'move':
        afterMove(ctx, s);
        return true;
      case 'pass':
        afterPass(ctx, s);
        return true;
    }
    return changed;
  },

  action(ctx, s, pid, a) {
    if (!a || typeof a !== 'object' || s.paused || s.phase === 'final') return false;
    switch (a.k) {
      case 'team': {
        const t = Number(a.team);
        if (s.phase !== 'teams' || pid === TV_PID || !(t >= 0 && t < s.teams.length) || teamOf(s, pid) === t) return false;
        s.teams.forEach((x) => (x.members = x.members.filter((m) => m !== pid)));
        s.teams[t].members.push(pid);
        return true;
      }
      case 'start': {
        const cap = ctx.captainId ? ctx.captainId() : undefined;
        if (s.phase !== 'teams' || (pid !== TV_PID && pid !== cap)) return false;
        startGame(ctx, s);
        return true;
      }
      case 'roll':
        if (s.phase !== 'roll' || !canPlay(ctx, s, pid)) return false;
        roll(ctx, s);
        return true;
      case 'move': {
        if (s.phase !== 'pick' || !canPlay(ctx, s, pid)) return false;
        const i = a.i === undefined ? s.cursor : Number(a.i);
        const m = s.moves[i];
        if (!m) return false;
        move(ctx, s, m);
        return true;
      }
      case 'cursor': {
        if (s.phase !== 'pick' || pid !== TV_PID || !s.moves.length) return false;
        const n = s.moves.length;
        s.cursor = (s.cursor + (Number(a.d) < 0 ? n - 1 : 1)) % n;
        ctx.fx({ t: 'sfx', name: 'tick' });
        return true;
      }
    }
    return false;
  },

  control(ctx, s, cmd) {
    const now = ctx.now();
    if (cmd === 'pause' && !s.paused && s.phase !== 'final') {
      s.paused = true;
      s.pausedAt = now;
      return true;
    }
    if (cmd === 'resume' && s.paused) {
      const shift = now - s.pausedAt;
      s.paused = false;
      s.startedAt += shift;
      if (s.endsAt) s.endsAt += shift;
      if (s.mv) s.mv.at += shift;
      s.fxq.forEach((x) => (x.at += shift));
      return true;
    }
    if (cmd === 'skip' && !s.paused) {
      if (s.phase === 'teams') startGame(ctx, s);
      else if (s.phase === 'roll') roll(ctx, s);
      else if (s.phase === 'pick') move(ctx, s, s.moves[bestMove(s, s.turn, s.moves)]);
      else return false;
      return true;
    }
    return false;
  },

  join(ctx, s, pid) {
    if (teamOf(s, pid) >= 0) return false;
    addToTeam(s, pid);
    return true;
  },

  isPaused(s) {
    return s.paused;
  },

  view(ctx, s, pid) {
    const name = (id: string) => {
      const p = ctx.player(id);
      return p ? { id, name: p.name, avatar: p.avatar } : null;
    };
    const myTeam = teamOf(s, pid);
    const roller = s.roller ? ctx.player(s.roller) : undefined;
    const v: any = {
      id: 'ludo',
      phase: s.phase,
      paused: s.paused,
      tokens: s.settings.tokens,
      teams: s.teams.map((t) => ({
        c: t.c,
        members: t.members.map(name).filter(Boolean),
        tokens: t.tokens,
        home: homeCount(t),
        cpu: present(ctx, t).length === 0,
      })),
      turn: s.turn,
      roller: s.roller,
      rollerName: roller ? roller.name : '',
      dice: s.dice,
      rolls: s.rolls,
      sixes: s.sixes,
      myTeam,
      mine: s.phase !== 'teams' && canPlay(ctx, s, pid),
      startedAt: s.startedAt,
      endsAt: s.endsAt,
      ev: s.ev,
      // when the moving token lands (captures and "home" are announced then)
      landAt: s.mv ? s.mv.at + s.mv.path.length * HOP_MS : 0,
      winner: s.winner,
    };
    if (s.phase === 'pick') v.moves = s.moves.map(({ tok, from, to, out, home, lane, safe, risk, hits }) => ({ tok, from, to, out, home, lane, safe, risk, hit: hits.map((h) => h.team) }));
    if (s.phase === 'final') {
      v.ranks = s.ranks;
      v.stars = s.stars[pid] || 0;
    }
    return v;
  },

  bot(ctx, s, pid) {
    if (s.paused || pid !== s.roller || (s.phase !== 'roll' && s.phase !== 'pick')) return false;
    const now = ctx.now();
    const key = s.phase + ':' + s.startedAt;
    if (!s.botPlan || s.botPlan.key !== key) {
      s.botPlan = { key, at: now + randInt(700, 2000) };
      return false;
    }
    if (now < s.botPlan.at) return false;
    s.botPlan.at = Infinity;
    if (s.phase === 'roll') return this.action(ctx, s, pid, { k: 'roll' });
    return this.action(ctx, s, pid, { k: 'move', i: bestMove(s, s.turn, s.moves) });
  },
};
