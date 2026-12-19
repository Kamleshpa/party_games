// Picks stills for "Picture Abhi Baaki Hai" that show a scene with several people, rather than one actor's close-up.
// For each film in src/games/blur/stills.json it lists TMDB's stills without text, has macOS's built-in Vision
// framework count the faces and people in each one (scripts/faces.swift), and keeps up to 5 that show two or more.
// It also reads any text on the stills, and skips those showing the film's name or a watermark (a giveaway).
// Stylised logos aren't always read correctly, so stills with no text found at all are preferred.
// What it finds is cached in your temp folder, so a re-run only reads stills it hasn't seen.
// The pictures (780 px wide) are only read into memory to be checked; nothing but the image paths is saved.
// macOS only (needs Xcode's command line tools for swiftc). Uses your TMDB key from .env.local, like gen:stills.
//
//   npm run pick:scenes            checks the films not checked yet (run it after gen:stills)
//   COUNT=1 npm run pick:scenes    only counts how many stills it would check
//   REFRESH=1                      checks every film again;  ONLY="sholay-1975,don-2006" checks just those
//   SOLO=drop                      leaves out films with no still of several people (default: keeps their widest shots)
//
// This product uses the TMDB API but is not endorsed or certified by TMDB.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BLUR_MOVIES, movieId } from '../src/games/blur/movies.ts';
import { requireKey, textlessBackdrops, tmdb } from './tmdb.mjs';

requireKey();

const OUT = 'src/games/blur/stills.json';
const PER_FILM = 5; // stills kept per film; the game picks one at random each time
const MAX_CHECK = 20; // stills checked per film, the most-voted first
const env = process.env;
const countOnly = env.COUNT === '1';
const refresh = env.REFRESH === '1';
const only = (env.ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
const solo = env.SOLO === 'drop' ? 'drop' : 'keep';

// Stills checked by eye that show the film's title as a stylised logo the text reader can't read.
const SEEN_TITLE = new Set([
  '/qKWRMKNJBuUYy1zqsWfSN3eisEY.jpg', // Qayamat Se Qayamat Tak
  '/opbsQApZHcXl6R2swKZC3sHJYXA.jpg', // Tezaab
  '/xLaGDBuiWgZ9grp69NbVISEDsXn.jpg', // Aankhen
  '/gpfRDK24R85A7wKSNIx8lBSlsGE.jpg', // Dilwale (1994)
  '/5GTon2hxub294b2IeUfPRqI4rHz.jpg', // Jeet
  '/ciuacABTErf6XEzxHAOWEvFvaYm.jpg', // Hero No. 1
  '/jY9fTpIRIOi8DXs9sDHQpllWx3r.jpg', // Biwi No. 1
  '/x4L43lrOtvrZuk1uv6gp1jdIEjj.jpg', // Rock On!!
  '/kvjdaQpbcfGBETe0QTGqkZWxeY5.jpg', // Secret Superstar (a poster in the background)
]);

const data = JSON.parse(readFileSync(OUT, 'utf8'));
const films = data.films;
const todo = Object.keys(films).filter((id) => (only.length ? only.includes(id) : refresh || !films[id].p));

// 1. list each film's stills
const cands = {};
let total = 0;
for (const id of todo) {
  const images = await tmdb(`/movie/${films[id].tmdb}/images`, { include_image_language: 'null' });
  cands[id] = textlessBackdrops(images).slice(0, MAX_CHECK).map((b) => b.file_path);
  total += cands[id].length;
  process.stdout.write('.');
}
console.log(`\n${todo.length} films to check, ${total} stills (about ${Math.round(total * 0.08)} MB to read at 780 px).`);
if (countOnly || !total) process.exit(0);

// 2. the face counter (built once), and what earlier runs found
const CACHE = join(tmpdir(), 'party-games-scenes.json');
const results = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const bin = join(tmpdir(), 'party-games-faces');

/** Reads every still not checked before, and caches what it finds. */
async function check(paths) {
  const fresh = [...new Set(paths)].filter((p) => !results[p] || results[p].err);
  console.log(`${paths.length - fresh.length} stills already checked before, ${fresh.length} to read now.`);
  if (!fresh.length) return;
  if (!existsSync(bin) || statSync(bin).mtimeMs < statSync('scripts/faces.swift').mtimeMs) {
    console.log('Building scripts/faces.swift…');
    execFileSync('swiftc', ['-O', 'scripts/faces.swift', '-o', bin], { stdio: 'inherit' });
  }
  const lines = fresh.map((p) => `${p}\thttps://image.tmdb.org/t/p/w780${p}`);
  await new Promise((resolve, reject) => {
    const child = spawn(bin, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    let buf = '';
    let n = 0;
    child.stdout.on('data', (d) => {
      buf += d;
      let k;
      while ((k = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, k);
        buf = buf.slice(k + 1);
        if (!line.trim()) continue;
        const r = JSON.parse(line);
        results[r.k] = r;
        if (++n % 200 === 0) process.stdout.write(`${n}/${lines.length} `);
      }
    });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error('the face counter stopped with code ' + code))));
    child.stdin.end(lines.join('\n') + '\n');
  });
  console.log('');
  writeFileSync(CACHE, JSON.stringify(results));
}
await check(todo.flatMap((id) => cands[id]));

/** Characters in a still: faces big enough not to be the crowd, or whole people. -1 if it couldn't be checked. */
function peopleIn(r) {
  if (!r || r.err) return -1;
  const faces = r.faces.filter((f) => f[3] >= 0.06).length;
  const people = r.people.filter((p) => p[3] >= 0.25).length;
  return Math.max(faces, people);
}
const alnum = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '');
const TITLES = Object.fromEntries(BLUR_MOVIES.map((m) => [movieId(m), alnum(m.t)]));
/** Letters to change to turn a into b (to catch a title read with a mistake or two, like "BOCK ON" for Rock On). */
function edits(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** The title, read with up to 1 mistake (2 for long titles), anywhere in the text. */
function showsTitle(a, title) {
  if (a.length < 3 || !title) return false;
  if (a.includes(title) || (a.length >= 4 && title.includes(a))) return true;
  const slack = title.length >= 8 ? 2 : title.length >= 4 ? 1 : 0;
  if (!slack || a.length < title.length - slack) return false;
  for (let i = 0; i + title.length - slack <= a.length; i++) {
    for (let len = title.length - slack; len <= title.length + slack && i + len <= a.length; len++) {
      if (edits(a.slice(i, i + len), title) <= slack) return true;
    }
  }
  return false;
}
/** Readable text on a still: the film's name (even faintly read), or any clear word, like a watermark. */
function hasText(r, id, path) {
  if (SEEN_TITLE.has(path)) return true;
  const title = TITLES[id] || '';
  return (r && r.text ? r.text : []).some(([words, conf]) => {
    const a = alnum(words);
    if (showsTitle(a, title)) return true;
    return conf >= 0.5 && a.length >= 5;
  });
}
/** Any text found at all, even faintly (a logo that wasn't read properly looks like this). */
const anyText = (r) => (r && r.text ? r.text : []).some(([words]) => alnum(words).length >= 4);
const biggestFace = (r) => (r && r.faces && r.faces.length ? Math.max(...r.faces.map((f) => f[3])) : 0);

// 3. keep the stills with several people, most-voted first
let errors = 0;
let withText = 0;
/** Sorts a film's checked stills. `tagged` stills are ones TMDB lists as having text: used only if no text is found at all. */
function rowsFor(id, paths, tagged = false) {
  return paths.map((path) => {
    const r = results[path];
    if (!r || r.err) errors++;
    const faint = anyText(r);
    const text = hasText(r, id, path) || (tagged && faint);
    if (text) withText++;
    return { path, n: peopleIn(r), face: biggestFace(r), text, faint };
  });
}
/** 'group' | 'solo' | 'texty' (nothing usable) | 'unchecked', and the stills to keep. */
function choose(rows) {
  const clean = rows.filter((x) => x.n >= 0 && !x.text);
  if (!clean.length) return { kind: rows.some((x) => x.n >= 0) ? 'texty' : 'unchecked', keep: [] };
  let kind = 'group';
  let keep = clean.filter((x) => x.n >= 2);
  if (!keep.length) {
    kind = 'solo';
    // no group scene: the widest shots (smallest faces) instead of close-ups
    keep = clean.slice().sort((a, b) => a.face - b.face);
  }
  // prefer stills with no text found at all; use the doubtful ones only if there are fewer than 2 others
  const sure = keep.filter((x) => !x.faint);
  keep = (sure.length >= 2 ? sure : sure.concat(keep.filter((x) => x.faint))).slice(0, PER_FILM);
  return { kind, keep };
}

const picked = {};
for (const id of todo) picked[id] = choose(rowsFor(id, cands[id]));

// Films whose textless stills all show the title: try the stills TMDB lists as having text, in case some are clean.
const second = todo.filter((id) => picked[id].kind === 'texty');
if (second.length) {
  console.log(`Every still showed text for ${second.length}; checking their other stills…`);
  const extra = {};
  for (const id of second) {
    const images = await tmdb(`/movie/${films[id].tmdb}/images`);
    extra[id] = ((images && images.backdrops) || [])
      .filter((b) => b.iso_639_1 && b.width >= 1280 && b.aspect_ratio > 1.6 && b.aspect_ratio < 1.9)
      .filter((b) => !cands[id].includes(b.file_path))
      .sort((a, b) => b.vote_count - a.vote_count || b.vote_average - a.vote_average)
      .slice(0, MAX_CHECK)
      .map((b) => b.file_path);
  }
  await check(second.flatMap((id) => extra[id]));
  for (const id of second) {
    const r = choose(rowsFor(id, extra[id], true));
    if (r.kind !== 'unchecked') picked[id] = r;
  }
}

const solos = [];
const texty = [];
const review = [];
for (const id of todo) {
  const { kind, keep } = picked[id];
  if (kind === 'unchecked') continue; // nothing could be checked: leave the film as it was
  if (kind === 'texty') texty.push(id);
  if (kind === 'solo') {
    solos.push(id);
    if (solo === 'drop') {
      delete films[id];
      continue;
    }
  }
  // a film with nothing usable keeps an empty list, so it sits out the game
  films[id].b = keep.map((x) => x.path);
  films[id].p = keep.map((x) => Math.max(0, x.n));
  if (keep.some((x) => x.faint)) review.push(id + ': ' + keep.filter((x) => x.faint).map((x) => x.path).join(' '));
}

writeFileSync(OUT, JSON.stringify(data, null, 1) + '\n');
const groups = todo.length - solos.length - texty.length;
console.log(`Wrote ${OUT}: ${groups} of ${todo.length} films now use stills with several people.`);
console.log(`${withText} stills were skipped for showing the film's name or other text.`);
if (errors) console.log(`${errors} stills couldn't be loaded and were skipped (run again to retry those films with ONLY=…).`);
if (review.length)
  console.log(`\nFaint text found on some stills of ${review.length}; worth a look (https://image.tmdb.org/t/p/w300<path>):\n  ` + review.join('\n  '));
if (texty.length) console.log(`\nEvery still had text on it for ${texty.length} (left out of the game):\n  ` + texty.join('\n  '));
if (solos.length)
  console.log(
    `\nNo still with several people for ${solos.length} (${solo === 'drop' ? 'left out of the game' : 'kept with their widest shots'}):\n  ` +
      solos.join('\n  '),
  );
