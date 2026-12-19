// "Picture Abhi Baaki Hai": a blurry Bollywood movie still comes into focus on the TV.
// Two teams shout the film's name; the Quizmaster (the Captain, whose phone shows the answer)
// taps which team got it first. The sooner, the more points.
import type { GameCtx, GameModule } from '../types';
import { freshFirst, pick, shuffle } from '../../lib/rand';
import { BLUR_MOVIES, movieId } from './movies';
import STILLS from './stills.json';

export interface BlurSettings {
  rounds: number;
  era: 'mix' | 'old' | 'new';
  secs: number;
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
  startedAt: number;
  endsAt: number;
  paused: boolean;
  pausedAt: number;
  /** The picture the TV has finished loading. */
  loaded: string;
  fails: number;
  netErr: boolean;
  hint: boolean;
  worth: number;
  result: BlurResult | null;
  wrong: { team: number; at: number } | null;
  log: BlurLog[];
  stars: Record<string, number>;
}

export const TEAM_INFO = [
  { name: 'Team Mirchi', emoji: '🌶️', color: '#ff5a5f' },
  { name: 'Team Kulfi', emoji: '🍦', color: '#4cc9f0' },
];

/** The TV itself (image loading reports, and judging with the remote). Phones can't use this id. */
export const TV_PID = '#tv';
export const MAX_PTS = 10;
export const READY_MS = 3200;
export const LOAD_WAIT_MS = 12000;
/** After the picture is fully clear, teams get this long for a last guess (worth 1 point). */
export const GRACE_MS = 10000;
export const REVEAL_MS = 9000;
/** Team picking waits for the Quizmaster, but not forever. */
export const TEAMS_MS = 120000;
/** Picture loads in a row that can fail before the game pauses with a "check the internet" message. */
const MAX_FAILS = 3;
const SPARES = 8;

const FILMS: Record<string, { tmdb: number; b: string[]; c: string[] }> = (STILLS as any).films || {};

export function hasStills(): boolean {
  return Object.keys(FILMS).length > 0;
}

/** TMDB image URL for a picture at a given width ('w300', 'w780', 'w1280'). */
export function imgUrl(img: string, size = 'w1280'): string {
  return img.startsWith('/') ? `https://image.tmdb.org/t/p/${size}${img}` : img;
}

/** Points a correct guess is worth after `elapsed` ms of a `secs`-second picture: 10 at the start, down to 1. */
export function worthAt(elapsed: number, secs: number): number {
  const step = (secs * 1000) / MAX_PTS;
  return Math.max(1, Math.min(MAX_PTS, MAX_PTS - Math.floor(Math.max(0, elapsed) / step)));
}

/** How far the picture has come into focus: 0 = fully blurred, 1 = sharp. */
export function focusAt(elapsed: number, secs: number): number {
  return Math.max(0, Math.min(1, elapsed / (secs * 1000)));
}

/** Blur radius on the 1920px TV stage for a focus amount: stays a colour wash at first, sharpens towards the end. */
export function blurPx(focus: number): number {
  return Math.round(64 * Math.pow(1 - focus, 1.6) * 10) / 10;
}

function elapsed(s: BlurState, now: number): number {
  return (s.paused ? s.pausedAt : now) - s.startedAt;
}

export function buildPics(settings: BlurSettings, seen: string[] = [], films = FILMS): Pic[] {
  const useTest = Object.keys(films).length === 0;
  const pool = BLUR_MOVIES.filter((m) => {
    if (settings.era === 'old' && m.y >= 2000) return false;
    if (settings.era === 'new' && m.y < 2000) return false;
    return useTest || !!films[movieId(m)];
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
  s.endsAt = now + ms;
}

function nextPicture(ctx: GameCtx, s: BlurState) {
  s.idx++;
  s.result = null;
  s.wrong = null;
  s.hint = false;
  s.worth = MAX_PTS;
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
  setPhase(s, 'show', ctx.now(), s.settings.secs * 1000 + GRACE_MS);
  s.worth = MAX_PTS;
  ctx.fx({ t: 'sfx', name: 'start' });
  if (ctx.markSeen) ctx.markSeen('blur', pic.id);
}

function reveal(ctx: GameCtx, s: BlurState, team: number) {
  const now = ctx.now();
  const worth = worthAt(elapsed(s, now), s.settings.secs);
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

/** The Quizmaster tapped the wrong team (or nobody) by mistake: move the points. */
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
  s.endsAt = Math.max(s.endsAt, ctx.now() + 5000);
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
  defaults: { rounds: 15, era: 'mix', secs: 30 },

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
      startedAt: now,
      endsAt: now + TEAMS_MS,
      paused: false,
      pausedAt: 0,
      loaded: '',
      fails: 0,
      netErr: false,
      hint: false,
      worth: MAX_PTS,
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
      case 'show': {
        const e = elapsed(s, now);
        let changed = false;
        const w = worthAt(e, s.settings.secs);
        if (w !== s.worth) {
          s.worth = w;
          ctx.fx({ t: 'sfx', name: 'tick' });
          changed = true;
        }
        if (!s.hint && focusAt(e, s.settings.secs) >= 0.5) {
          s.hint = true;
          ctx.fx({ t: 'sfx', name: 'pop' });
          changed = true;
        }
        if (now >= s.endsAt) {
          reveal(ctx, s, -1);
          return true;
        }
        return changed;
      }
      case 'reveal':
        if (now >= s.endsAt) {
          nextPicture(ctx, s);
          return true;
        }
        return false;
    }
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
    const okTeam = team === 0 || team === 1;
    switch (a.k) {
      case 'next':
        if (s.phase === 'teams' || s.phase === 'reveal') {
          nextPicture(ctx, s);
          return true;
        }
        return false;
      case 'judge':
        if (s.phase !== 'show' || !okTeam) return false;
        reveal(ctx, s, team);
        return true;
      case 'nobody':
        if (s.phase !== 'show') return false;
        reveal(ctx, s, -1);
        return true;
      case 'wrong':
        if (s.phase !== 'show' || !okTeam) return false;
        s.wrong = { team, at: ctx.now() };
        ctx.fx({ t: 'sfx', name: 'wrong' });
        return true;
      case 'fix':
        if (s.phase !== 'reveal' || !(okTeam || team === -1)) return false;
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
      s.endsAt += shift;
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
      secs: s.settings.secs,
      startedAt: s.startedAt,
      endsAt: s.endsAt,
      pausedAt: s.paused ? s.pausedAt : 0,
      teams: s.teams.map((t) => ({ name: t.name, emoji: t.emoji, color: t.color, score: t.score, members: t.members.map(name).filter(Boolean) })),
      myTeam: teamOf(s, pid),
      judge,
      judgeName: cap ? (ctx.player(cap) || { name: '' }).name : '',
      hint: s.hint && pic ? pic.y : 0,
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
