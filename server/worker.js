// Cloudflare Worker: keeps each player's progress in one small database. Nothing secret is needed here.
// The app sends to it after every round, and a GitHub job (.github/workflows/collect.yml) copies it to the repo's "stats" branch.
const SITE = 'https://krypticseanothan.github.io', MAX_BODY = 1_500_000, MAX_STATE = 600_000, MAX_ROWS = 5000, MAX_PLAYERS = 10, COLS = 18;
const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' };
const say = (status, text) => new Response(text, { status, headers: cors }), json = v => new Response(JSON.stringify(v), { headers: { ...cors, 'content-type': 'application/json' } });
const hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const isRow = (w, name) => Array.isArray(w) && w.length === COLS && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(w[0]) && w[1] === name && w.every(v => v == null || typeof v === 'number' || (typeof v === 'string' && v.length <= 80));
const isRound = q => q && typeof q === 'object' && Number.isSafeInteger(q.id) && q.id > 0 && JSON.stringify(q).length < 6000;

export class Book {
  constructor(ctx, env) {
    this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS players (name TEXT PRIMARY KEY, key TEXT, claim TEXT, saved TEXT, state TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS tries (who TEXT PRIMARY KEY, n INTEGER, since INTEGER)');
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
    // Anyone may register a name while OPEN is "1" and there is room. Names in RESERVED always have a place, and names in BLOCKED never do.
    const list = v => (v || '').split(',').map(n => n.trim().toLowerCase()).filter(Boolean), low = typeof name === 'string' ? name.toLowerCase() : '';
    if (!/^[\p{L}\p{N} _-]{1,20}$/u.test(name || '') || low === 'guest' || list(this.env.BLOCKED).includes(low)) return say(400, 'This name cannot be used');
    // `key` is made from the player's password in the browser, so the password itself never arrives. Only a hash of the key is kept.
    if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key)) return say(400, 'Bad data');
    const k = await hash(name + ':' + key), claim = String(this.env.CLAIM || '1'), had = all('SELECT key, claim FROM players WHERE name = ?', name)[0], who = req.headers.get('cf-connecting-ip') || 'unknown', now = Date.now();
    this.sql.exec('DELETE FROM tries WHERE since < ?', now - 15 * 60000); if ((all('SELECT n FROM tries WHERE who = ?', who)[0]?.n || 0) >= 10) return say(429, 'Too many wrong passwords');
    if (had && had.key !== k && (had.claim === claim || b.login === true || b.remove === true)) { this.sql.exec('INSERT INTO tries (who, n, since) VALUES (?, 1, ?) ON CONFLICT (who) DO UPDATE SET n = n + 1', who, now); return say(403, 'Wrong password'); } // raising CLAIM lets a forgotten password be replaced
    if (b.login === true) return !had && all('SELECT name FROM players').some(p => p.name.toLowerCase() === low) ? say(409, 'Saved with different capitals') : json({ known: !!had });
    if (b.remove === true) { // a player may take their own data back
      for (const t of ['players', 'log', 'rounds']) this.sql.exec(`DELETE FROM ${t} WHERE name = ?`, name); return say(200, 'Removed');
    }
    if (!state || typeof state !== 'object' || Array.isArray(state) || !Array.isArray(log) || !Array.isArray(rounds) || log.length > 200 || rounds.length > 100 || !log.every(w => isRow(w, name)) || !rounds.every(isRound)) return say(400, 'Bad data');
    const text = JSON.stringify(state); if (text.length > MAX_STATE) return say(413, 'Too long');
    if (!had) {
      const names = all('SELECT name FROM players').map(p => p.name.toLowerCase()), kept = list(this.env.RESERVED); if (names.includes(low)) return say(403, 'Name taken');
      if (!kept.includes(low) && (this.env.OPEN !== '1' || new Set([...names, ...kept]).size >= MAX_PLAYERS)) return say(409, 'No room for new players');
    }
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
