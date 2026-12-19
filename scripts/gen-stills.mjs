// Looks up movie stills for "Picture Abhi Baaki Hai" on TMDB (themoviedb.org) and writes
// src/games/blur/stills.json: for each film, its TMDB id, a few backdrop image paths and the lead cast.
// Only paths are stored; the TV loads the pictures from TMDB's image server during the game.
//
// Needs your own free TMDB key in .env.local (git-ignored, never committed):
//   TMDB_API_KEY=...        (the "API Key" from themoviedb.org → Settings → API)
//   or TMDB_TOKEN=...       (the longer "API Read Access Token")
//   (MOVIE_DB_API_KEY / MOVIE_DB_ACCESS_TOKEN work too)
// then run:  npm run gen:stills
// Only films missing from stills.json are looked up, so re-runs are quick. REFRESH=1 looks up everything again.
// ONLY="sholay-1975,don-2006" looks up just those films (handy after fixing a title or pinning an id).
//
// This product uses the TMDB API but is not endorsed or certified by TMDB.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { BLUR_MOVIES, movieId } from '../src/games/blur/movies.ts';

try {
  process.loadEnvFile('.env.local');
} catch {
  /* no .env.local */
}

const env = process.env;
// the names in the instructions, plus the ones you may have used instead
const KEY = env.TMDB_API_KEY || env.MOVIE_DB_API_KEY || env.MOVIEW_DB_API_KEY || '';
const TOKEN = env.TMDB_TOKEN || env.MOVIE_DB_ACCESS_TOKEN || '';
if (!KEY && !TOKEN) {
  console.error('No TMDB key. Add TMDB_API_KEY=... (or TMDB_TOKEN=...) to .env.local, then run again.');
  process.exit(1);
}

const OUT = 'src/games/blur/stills.json';
const PER_FILM = 5; // stills kept per film; the game picks one at random each time
const refresh = process.env.REFRESH === '1';
const only = (process.env.ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);

async function tmdb(path, params = {}) {
  const url = new URL('https://api.themoviedb.org/3' + path);
  for (const k in params) url.searchParams.set(k, String(params[k]));
  if (KEY) url.searchParams.set('api_key', KEY);
  const headers = { accept: 'application/json' };
  if (!KEY) headers.authorization = 'Bearer ' + TOKEN;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    // never print the URL: it carries the key
    if (res.status === 401) throw new Error('TMDB rejected the key (401). Check TMDB_API_KEY in .env.local.');
    if (!res.ok) throw new Error(`TMDB ${path.split('?')[0]} → HTTP ${res.status}`);
    return res.json();
  }
  throw new Error('TMDB kept rate-limiting; try again in a minute.');
}

const yearOf = (r) => Number(String(r.release_date || '').slice(0, 4)) || 0;
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

async function findFilm(m) {
  if (m.id) return m.id;
  const q = m.q || m.t;
  const tries = [
    { query: q, primary_release_year: m.y },
    { query: q, year: m.y },
    { query: q },
  ];
  for (const p of tries) {
    const res = await tmdb('/search/movie', { ...p, include_adult: 'false', language: 'en-US' });
    const hits = (res.results || []).filter((r) => Math.abs(yearOf(r) - m.y) <= 1);
    if (!hits.length) continue;
    const score = (r) =>
      (r.original_language === 'hi' ? 100 : ['ur', 'pa'].includes(r.original_language) ? 40 : 0) +
      (norm(r.title) === norm(q) || norm(r.original_title) === norm(q) ? 50 : 0) +
      (yearOf(r) === m.y ? 20 : 0) +
      Math.min(30, r.popularity || 0);
    hits.sort((a, b) => score(b) - score(a));
    return hits[0].id;
  }
  return 0;
}

async function lookUp(m) {
  const id = await findFilm(m);
  if (!id) return { miss: 'not found on TMDB' };
  const d = await tmdb(`/movie/${id}`, { append_to_response: 'images,credits', include_image_language: 'null', language: 'en-US' });
  const backdrops = ((d.images && d.images.backdrops) || [])
    .filter((b) => !b.iso_639_1 && b.width >= 1280 && b.aspect_ratio > 1.6 && b.aspect_ratio < 1.9)
    .sort((a, b) => b.vote_count - a.vote_count || b.vote_average - a.vote_average);
  const cast = ((d.credits && d.credits.cast) || [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .slice(0, 3)
    .map((c) => c.name);
  if (!backdrops.length) return { miss: `no stills without text (TMDB id ${id}, "${d.title}" ${yearOf(d)})` };
  return { film: { tmdb: id, b: backdrops.slice(0, PER_FILM).map((b) => b.file_path), c: cast }, found: `${d.title} (${yearOf(d)}, ${d.original_language})` };
}

const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { films: {} };
const films = refresh ? {} : { ...old.films };
const ids = new Set(BLUR_MOVIES.map(movieId));
for (const k of Object.keys(films)) if (!ids.has(k)) delete films[k]; // film removed from the list

const todo = BLUR_MOVIES.filter((m) => (only.length ? only.includes(movieId(m)) : !films[movieId(m)]));
console.log(`${BLUR_MOVIES.length} films in the list, ${Object.keys(films).length} already have stills, looking up ${todo.length}…`);
const misses = [];
const checks = [];
for (const m of todo) {
  const id = movieId(m);
  try {
    const r = await lookUp(m);
    if (r.film) {
      films[id] = r.film;
      if (norm(r.found).indexOf(norm(m.q || m.t).slice(0, 6)) < 0) checks.push(`${id} → ${r.found}`);
      process.stdout.write('.');
    } else {
      delete films[id];
      misses.push(`${id}: ${r.miss}`);
      process.stdout.write('x');
    }
  } catch (e) {
    console.error(`\n${id}: ${e.message}`);
    if (/401/.test(e.message)) process.exit(1);
  }
}
console.log('');

const sorted = {};
for (const m of BLUR_MOVIES) if (films[movieId(m)]) sorted[movieId(m)] = films[movieId(m)];
writeFileSync(
  OUT,
  JSON.stringify(
    {
      note: 'Generated by scripts/gen-stills.mjs from TMDB. Image paths only; served by image.tmdb.org. This product uses the TMDB API but is not endorsed or certified by TMDB.',
      films: sorted,
    },
    null,
    1,
  ) + '\n',
);
console.log(`Wrote ${OUT}: ${Object.keys(sorted).length} films with stills.`);
if (misses.length) console.log(`\nNo stills for ${misses.length} (they're left out of the game):\n  ` + misses.join('\n  '));
if (checks.length) console.log(`\nTitle looked different on TMDB; check these are the right films (pin with id: in movies.ts if not):\n  ` + checks.join('\n  '));
