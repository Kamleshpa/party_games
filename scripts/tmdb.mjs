// Small TMDB API helper shared by the "Picture Abhi Baaki Hai" scripts.
// Reads your own key from .env.local (git-ignored, never committed). Never prints request URLs: they carry the key.
// This product uses the TMDB API but is not endorsed or certified by TMDB.
try {
  process.loadEnvFile('.env.local');
} catch {
  /* no .env.local */
}

const env = process.env;
// the names in the instructions, plus the ones you may have used instead
const KEY = env.TMDB_API_KEY || env.MOVIE_DB_API_KEY || env.MOVIEW_DB_API_KEY || '';
const TOKEN = env.TMDB_TOKEN || env.MOVIE_DB_ACCESS_TOKEN || '';

export function requireKey() {
  if (!KEY && !TOKEN) {
    console.error('No TMDB key. Add TMDB_API_KEY=... (or TMDB_TOKEN=...) to .env.local, then run again.');
    process.exit(1);
  }
}

export async function tmdb(path, params = {}) {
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
    if (res.status === 401) throw new Error('TMDB rejected the key (401). Check TMDB_API_KEY in .env.local.');
    if (!res.ok) throw new Error(`TMDB ${path.split('?')[0]} → HTTP ${res.status}`);
    return res.json();
  }
  throw new Error('TMDB kept rate-limiting; try again in a minute.');
}

/** Wide stills without any text on them (no title, no language), sorted by TMDB votes. */
export function textlessBackdrops(images) {
  return ((images && images.backdrops) || [])
    .filter((b) => !b.iso_639_1 && b.width >= 1280 && b.aspect_ratio > 1.6 && b.aspect_ratio < 1.9)
    .sort((a, b) => b.vote_count - a.vote_count || b.vote_average - a.vote_average);
}
