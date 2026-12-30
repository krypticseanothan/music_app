// Cloudflare Worker: keeps each player's progress in one small database. Nothing secret is needed here.
// The app sends to it after every round, and a GitHub job (.github/workflows/collect.yml) copies it to the repo's "stats" branch.
const SITE = 'https://krypticseanothan.github.io', MAX_BODY = 1_500_000, MAX_STATE = 600_000, MAX_ROWS = 5000, COLS = 18;
const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' };
const say = (status, text) => new Response(text, { status, headers: cors }), json = v => new Response(JSON.stringify(v), { headers: { ...cors, 'content-type': 'application/json' } });
const hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const isRow = (w, name) => Array.isArray(w) && w.length === COLS && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(w[0]) && w[1] === name && w.every(v => v == null || typeof v === 'number' || (typeof v === 'string' && v.length <= 80));
const isRound = q => q && typeof q === 'object' && Number.isSafeInteger(q.id) && q.id > 0 && JSON.stringify(q).length < 6000;

export class Book {
  constructor(ctx, env) {
    this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS players (name TEXT PRIMARY KEY, key TEXT, claim TEXT, saved TEXT, state TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS log (name TEXT, at TEXT, row TEXT, PRIMARY KEY (name, at))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS rounds (name TEXT, id INTEGER, round TEXT, PRIMARY KEY (name, id))');
  }
  async fetch(req) {
    const url = new URL(req.url), all = (q, ...a) => this.sql.exec(q, ...a).toArray();
    if (req.method === 'GET') {
      if (url.pathname === '/players') return json(all('SELECT name, saved FROM players ORDER BY name'));
      if (url.pathname !== '/player') return say(200, 'Pocket progress server is running.');
      const name = url.searchParams.get('name') || '', p = all('SELECT saved, state FROM players WHERE name = ?', name)[0]; if (!p) return say(404, 'No such player');
      return json({ name, saved: p.saved, state: JSON.parse(p.state), log: all('SELECT row FROM log WHERE name = ? ORDER BY at', name).map(r => JSON.parse(r.row)), rounds: all('SELECT round FROM rounds WHERE name = ? ORDER BY id', name).map(r => JSON.parse(r.round)) });
    }
    const body = await req.text(); if (body.length > MAX_BODY) return say(413, 'Too long');
    let b; try { b = JSON.parse(body); } catch { return say(400, 'Bad data'); }
    const { name, key, state, log = [], rounds = [] } = b || {};
    // The data is copied to a public repo, so only listed names are taken. Add names to PLAYERS in wrangler.toml.
    if (typeof name !== 'string' || !(this.env.PLAYERS || '').split(',').map(n => n.trim()).includes(name)) return say(404, 'This name is not on the list');
    if (typeof key !== 'string' || !/^[0-9a-f]{48}$/.test(key) || !state || typeof state !== 'object' || Array.isArray(state) || !Array.isArray(log) || !Array.isArray(rounds) || log.length > 200 || rounds.length > 100 || !log.every(w => isRow(w, name)) || !rounds.every(isRound)) return say(400, 'Bad data');
    const text = JSON.stringify(state); if (text.length > MAX_STATE) return say(413, 'Too long');
    const k = await hash(key), claim = String(this.env.CLAIM || '1'), had = all('SELECT key, claim FROM players WHERE name = ?', name)[0];
    if (had && had.claim === claim && had.key !== k) return say(403, 'Saved from another browser'); // the first browser to use a name owns it, until CLAIM changes
    this.sql.exec('INSERT OR REPLACE INTO players (name, key, claim, saved, state) VALUES (?, ?, ?, ?, ?)', name, k, claim, new Date().toISOString(), text);
    for (const w of log) this.sql.exec('INSERT OR REPLACE INTO log (name, at, row) VALUES (?, ?, ?)', name, w[0], JSON.stringify(w));
    for (const q of rounds) this.sql.exec('INSERT OR REPLACE INTO rounds (name, id, round) VALUES (?, ?, ?)', name, q.id, JSON.stringify(q));
    this.sql.exec('DELETE FROM log WHERE name = ?1 AND at NOT IN (SELECT at FROM log WHERE name = ?1 ORDER BY at DESC LIMIT ?2)', name, MAX_ROWS);
    this.sql.exec('DELETE FROM rounds WHERE name = ?1 AND id NOT IN (SELECT id FROM rounds WHERE name = ?1 ORDER BY id DESC LIMIT ?2)', name, MAX_ROWS);
    return say(200, 'Saved');
  }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return say(204, null);
    if (req.method !== 'GET' && (req.method !== 'POST' || req.headers.get('origin') !== SITE)) return say(403, 'Not allowed');
    return env.BOOK.get(env.BOOK.idFromName('pocket')).fetch(req);
  }
};
