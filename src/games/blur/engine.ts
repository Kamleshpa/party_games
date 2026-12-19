// "Picture Abhi Baaki Hai": a pixelated Bollywood movie still is revealed step by step on the TV.
// Teams take turns. On its turn a team either tells the Quizmaster (the Captain, whose phone shows
// the answer) its guess, or asks for the picture to be revealed more: 5 steps, worth 10, 8, 6, 4 and 2 points.
// A wrong guess hands the same picture over to the other team.
import type { GameCtx, GameModule } from '../types';
import { freshFirst, pick, shuffle } from '../../lib/rand';
import { BLUR_MOVIES, movieId } from './movies';
import STILLS from './stills.json';

export interface BlurSettings {
  rounds: number;
  era: 'mix' | 'old' | 'new';
}

export type BlurPhase = 'teams' | 'ready' | 'show' | 'reveal' | 'final';

export interface Pic {
  id: string;
  t: string;
  y: number;
  /** TMDB image path ('/abc.jpg'), or 'test:<title>' when no stills have been looked up yet. */
  img: string;
  cast: string[];
}

export interface Team {
  name: string;
  emoji: string;
  color: string;
  score: number;
  members: string[];
}

export interface BlurResult {
  /** 0 or 1, or -1 when nobody got it. */
  team: number;
  pts: number;
  /** What the picture was worth when it was revealed (used if the Quizmaster fixes a mistake). */
  worth: number;
}

export interface BlurLog {
  id: string;
  t: string;
  y: number;
  img: string;
  team: number;
  pts: number;
}

export interface BlurState {
  id: 'blur';
  phase: BlurPhase;
  settings: BlurSettings;
  pics: Pic[];
  spares: Pic[];
  idx: number;
  teams: Team[];
  /** Reveal step of the current picture, 1 (most pixelated, 10 points) to 5 (clear, 2 points). */
  step: number;
  /** The team whose turn it is. */
  turn: number;
  /** Wrong guesses on this picture so far. */
  misses: number;
  startedAt: number;
  endsAt: number;
  paused: boolean;
  pausedAt: number;
  /** The picture the TV has finished loading. */
  loaded: string;
  fails: number;
  netErr: boolean;
  result: BlurResult | null;
  /** The last wrong guess (shown on the TV for a moment). */
  wrong: { team: number; at: number } | null;
  log: BlurLog[];
  stars: Record<string, number>;
}

export const TEAM_INFO = [
  { name: 'Team Chai', emoji: '☕', color: '#ffc43d' },
  { name: 'Team Samosa', emoji: '🥟', color: '#ff5a5f' },
];

/** The TV itself (image loading reports, and judging with the remote). Phones can't use this id. */
export const TV_PID = '#tv';
export const STEPS = 5;
/** Picture width in blocks at each reveal step (0 = the clear picture). */
export const PIXELS = [46, 60, 80, 110, 0];
/** From this step on, the TV shows the release year as a hint. */
export const HINT_STEP = 3;
export const READY_MS = 3200;
export const LOAD_WAIT_MS = 12000;
/** The answer stays up this long unless the Quizmaster moves on sooner. */
export const REVEAL_MS = 15000;
/** Team picking waits for the Quizmaster, but not forever. */
export const TEAMS_MS = 120000;
/** Picture loads in a row that can fail before the game pauses with a "check the internet" message. */
const MAX_FAILS = 3;
const SPARES = 8;

const FILMS: Record<string, { tmdb: number; b: string[]; c: string[] }> = (STILLS as any).films || {};

export function hasStills(): boolean {
  return Object.keys(FILMS).length > 0;
}

/** A film can be played if it has at least one usable still (some have none: every still shows the title). */
const playable = (f: { b: string[] } | undefined) => !!f && f.b.length > 0;

/** TMDB image URL for a picture at a given width ('w300', 'w780', 'w1280'). */
export function imgUrl(img: string, size = 'w1280'): string {
  return img.startsWith('/') ? `https://image.tmdb.org/t/p/${size}${img}` : img;
}

/** Points for a right answer at a reveal step: 10 at step 1, then 8, 6, 4, and 2 when the picture is clear. */
export function worthOf(step: number): number {
  const s = Math.max(1, Math.min(STEPS, step));
  return 12 - 2 * s;
}

export function buildPics(settings: BlurSettings, seen: string[] = [], films = FILMS): Pic[] {
  const useTest = Object.keys(films).length === 0;
  const pool = BLUR_MOVIES.filter((m) => {
    if (settings.era === 'old' && m.y >= 2000) return false;
    if (settings.era === 'new' && m.y < 2000) return false;
    return useTest || playable(films[movieId(m)]);
  });
  return shuffle(freshFirst(pool, movieId, seen, settings.rounds + SPARES)).map((m) => {
    const id = movieId(m);
    const f = films[id];
    return { id, t: m.t, y: m.y, img: f ? pick(f.b) : 'test:' + m.t, cast: f ? f.c : [] };
  });
}

function captainOf(ctx: GameCtx): string | undefined {
  return ctx.captainId ? ctx.captainId() : undefined;
}

export function current(s: BlurState): Pic | undefined {
  return s.pics[s.idx];
}

export function teamOf(s: BlurState, pid: string): number {
  return s.teams.findIndex((t) => t.members.indexOf(pid) >= 0);
}

function addToTeam(s: BlurState, pid: string) {
  if (teamOf(s, pid) >= 0) return;
  const t = s.teams[0].members.length <= s.teams[1].members.length ? 0 : 1;
  s.teams[t].members.push(pid);
}

function setPhase(s: BlurState, phase: BlurPhase, now: number, ms: number) {
  s.phase = phase;
  s.startedAt = now;
  s.endsAt = ms ? now + ms : 0;
}

function nextPicture(ctx: GameCtx, s: BlurState) {
  s.idx++;
  s.result = null;
  s.wrong = null;
  s.step = 1;
  s.misses = 0;
  s.turn = s.idx % 2; // the teams take turns to start
  if (s.idx >= s.pics.length) {
    finish(ctx, s);
    return;
  }
  setPhase(s, 'ready', ctx.now(), READY_MS);
  ctx.fx({ t: 'sfx', name: 'whoosh' });
}

/** The TV couldn't load this picture (or the Quizmaster skipped it before it started): use a spare film instead. */
function replacePicture(ctx: GameCtx, s: BlurState, failed: boolean) {
  const now = ctx.now();
  if (failed) s.fails++;
  if (s.fails >= MAX_FAILS) {
    s.netErr = true;
    s.paused = true;
    s.pausedAt = now;
  }
  const spare = s.spares.shift();
  if (spare) s.pics[s.idx] = spare;
  else if (failed && !s.netErr) {
    // out of spares: drop this picture
    s.pics.splice(s.idx, 1);
    s.idx--;
    nextPicture(ctx, s);
    return;
  }
  setPhase(s, 'ready', now, READY_MS);
}

function beginShow(ctx: GameCtx, s: BlurState) {
  const pic = current(s)!;
  setPhase(s, 'show', ctx.now(), 0);
  ctx.fx({ t: 'sfx', name: 'start' });
  if (ctx.markSeen) ctx.markSeen('blur', pic.id);
}

function reveal(ctx: GameCtx, s: BlurState, team: number) {
  const now = ctx.now();
  const worth = worthOf(s.step);
  const pts = team >= 0 ? worth : 0;
  const pic = current(s)!;
  s.result = { team, pts, worth };
  if (team >= 0) s.teams[team].score += pts;
  s.log.push({ id: pic.id, t: pic.t, y: pic.y, img: pic.img, team, pts });
  setPhase(s, 'reveal', now, REVEAL_MS);
  if (team >= 0) {
    ctx.fx({ t: 'sfx', name: 'correct' });
    ctx.fx({ t: 'confetti', big: pts >= 8 });
  } else {
    ctx.fx({ t: 'sfx', name: 'buzzer' });
  }
}

/** The Quizmaster tapped the wrong button by mistake: move the points. */
function fix(ctx: GameCtx, s: BlurState, team: number) {
  const r = s.result;
  if (!r || r.team === team) return false;
  if (r.team >= 0) s.teams[r.team].score -= r.pts;
  const pts = team >= 0 ? r.worth : 0;
  if (team >= 0) s.teams[team].score += pts;
  s.result = { team, pts, worth: r.worth };
  const last = s.log[s.log.length - 1];
  if (last) {
    last.team = team;
    last.pts = pts;
  }
  s.endsAt = Math.max(s.endsAt, ctx.now() + 8000);
  if (team >= 0) {
    const t = s.teams[team];
    ctx.fx({ t: 'sfx', name: 'correct' });
    ctx.fx({ t: 'toast', text: `Fixed: ${t.name} got it! +${pts}`, avatar: t.emoji, color: t.color });
  } else ctx.fx({ t: 'toast', text: 'Fixed: nobody got that one' });
  return true;
}

function finish(ctx: GameCtx, s: BlurState) {
  setPhase(s, 'final', ctx.now(), 0);
  const [a, b] = s.teams;
  const win = a.score === b.score ? -1 : a.score > b.score ? 0 : 1;
  const stars: Record<string, number> = {};
  s.teams.forEach((t, i) => {
    for (const pid of t.members) stars[pid] = win < 0 ? 5 : win === i ? 7 : 3;
  });
  const cap = captainOf(ctx);
  if (cap && stars[cap] === undefined) stars[cap] = 5; // thanks for hosting!
  s.stars = stars;
  ctx.end(stars);
  ctx.fx({ t: 'sfx', name: 'fanfare' });
  ctx.fx({ t: 'confetti', big: true });
}

export const blur: GameModule<BlurState, BlurSettings> = {
  id: 'blur',
  defaults: { rounds: 15, era: 'mix' },

  create(ctx, settings) {
    const now = ctx.now();
    const cap = captainOf(ctx);
    const all = buildPics(settings, ctx.seen ? ctx.seen('blur') : []);
    const s: BlurState = {
      id: 'blur',
      phase: 'teams',
      settings,
      pics: all.slice(0, settings.rounds),
      spares: all.slice(settings.rounds),
      idx: -1,
      teams: TEAM_INFO.map((t) => ({ ...t, score: 0, members: [] })),
      step: 1,
      turn: 0,
      misses: 0,
      startedAt: now,
      endsAt: now + TEAMS_MS,
      paused: false,
      pausedAt: 0,
      loaded: '',
      fails: 0,
      netErr: false,
      result: null,
      wrong: null,
      log: [],
      stars: {},
    };
    shuffle(ctx.active().filter((p) => p.id !== cap)).forEach((p) => addToTeam(s, p.id));
    return s;
  },

  tick(ctx, s) {
    if (s.paused || s.phase === 'final') return false;
    const now = ctx.now();
    switch (s.phase) {
      case 'teams':
      case 'reveal':
        if (now >= s.endsAt) {
          nextPicture(ctx, s);
          return true;
        }
        return false;
      case 'ready': {
        const pic = current(s);
        if (pic && s.loaded === pic.img && now >= s.endsAt) {
          beginShow(ctx, s);
          return true;
        }
        if (now - s.startedAt > LOAD_WAIT_MS) {
          replacePicture(ctx, s, true);
          return true;
        }
        return false;
      }
    }
    // 'show' has no clock: the Quizmaster decides when to reveal more
    return false;
  },

  action(ctx, s, pid, a) {
    if (!a || typeof a !== 'object') return false;
    const pic = current(s);
    if (pid === TV_PID && (a.k === 'loaded' || a.k === 'failed')) {
      if (!pic || a.img !== pic.img || s.phase !== 'ready') return false;
      if (a.k === 'loaded') {
        if (s.loaded === pic.img) return false;
        s.loaded = pic.img;
        s.fails = 0;
        return true;
      }
      if (s.paused) return false;
      replacePicture(ctx, s, true);
      return true;
    }
    if (s.paused || s.phase === 'final') return false;
    // a player picks a team
    if (a.k === 'team' && pid !== TV_PID) {
      const t = Number(a.team);
      if (s.phase !== 'teams' || (t !== 0 && t !== 1) || pid === captainOf(ctx)) return false;
      if (teamOf(s, pid) === t) return false;
      s.teams.forEach((x) => (x.members = x.members.filter((m) => m !== pid)));
      s.teams[t].members.push(pid);
      return true;
    }
    // everything else is the Quizmaster's call
    if (pid !== TV_PID && pid !== captainOf(ctx)) return false;
    const team = Number(a.team);
    switch (a.k) {
      case 'next':
        if (s.phase === 'teams' || s.phase === 'reveal') {
          nextPicture(ctx, s);
          return true;
        }
        return false;
      case 'more': // the team on turn asks to see more of the picture
        if (s.phase !== 'show' || s.step >= STEPS) return false;
        s.step++;
        s.wrong = null;
        ctx.fx({ t: 'sfx', name: s.step === HINT_STEP ? 'pop' : 'flip' });
        return true;
      case 'right': // the team on turn named the film
        if (s.phase !== 'show') return false;
        reveal(ctx, s, s.turn);
        return true;
      case 'wrong': // wrong film: the other team takes over this picture
        if (s.phase !== 'show') return false;
        s.wrong = { team: s.turn, at: ctx.now() };
        s.misses++;
        s.turn = 1 - s.turn;
        ctx.fx({ t: 'sfx', name: 'wrong' });
        return true;
      case 'turn': // the Quizmaster puts the turn right after a mis-tap
        if (s.phase !== 'show' || (team !== 0 && team !== 1) || team === s.turn) return false;
        s.turn = team;
        s.wrong = null;
        return true;
      case 'nobody':
        if (s.phase !== 'show') return false;
        reveal(ctx, s, -1);
        return true;
      case 'fix':
        if (s.phase !== 'reveal' || !(team === 0 || team === 1 || team === -1)) return false;
        return fix(ctx, s, team);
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
      if (s.netErr) {
        s.netErr = false;
        s.fails = 0;
        if (s.phase === 'ready') setPhase(s, 'ready', now, READY_MS);
      }
      return true;
    }
    if (cmd === 'skip' && !s.paused) {
      if (s.phase === 'teams' || s.phase === 'reveal') nextPicture(ctx, s);
      else if (s.phase === 'ready') replacePicture(ctx, s, false);
      else if (s.phase === 'show') reveal(ctx, s, -1);
      else return false;
      return true;
    }
    return false;
  },

  join(ctx, s, pid) {
    if (pid === captainOf(ctx) || teamOf(s, pid) >= 0) return false;
    addToTeam(s, pid);
    return true;
  },

  isPaused(s) {
    return s.paused;
  },

  view(ctx, s, pid) {
    const cap = captainOf(ctx);
    const judge = pid === cap;
    const pic = current(s);
    const name = (id: string) => {
      const p = ctx.player(id);
      return p ? { name: p.name, avatar: p.avatar } : null;
    };
    const v: any = {
      id: 'blur',
      phase: s.phase,
      paused: s.paused,
      netErr: s.netErr,
      idx: s.idx,
      total: s.pics.length,
      step: s.step,
      worth: worthOf(s.step),
      turn: s.turn,
      misses: s.misses,
      teams: s.teams.map((t) => ({ name: t.name, emoji: t.emoji, color: t.color, score: t.score, members: t.members.map(name).filter(Boolean) })),
      myTeam: teamOf(s, pid),
      judge,
      judgeName: cap ? (ctx.player(cap) || { name: '' }).name : '',
      hint: s.phase === 'show' && s.step >= HINT_STEP && pic ? pic.y : 0,
      wrong: s.wrong,
    };
    if (s.phase === 'reveal' && pic) {
      v.result = s.result;
      v.answer = { t: pic.t, y: pic.y, cast: pic.cast };
    }
    if (judge && pic && (s.phase === 'ready' || s.phase === 'show')) v.answer = { t: pic.t, y: pic.y, cast: pic.cast };
    if (s.phase === 'final') {
      v.log = s.log.map((l) => ({ t: l.t, y: l.y, team: l.team, pts: l.pts }));
      v.stars = s.stars[pid] || 0;
    }
    return v;
  },
};
