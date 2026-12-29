// Cloudflare Worker: adds one line per finished round to stats.csv on the repo's "stats" branch.
// The GitHub key stays here as a secret. It must never be put in index.html, which anyone can read.
const REPO = 'krypticseanothan/music_app', BRANCH = 'stats', FILE = 'stats.csv', SITE = 'https://krypticseanothan.github.io';
const MAX_PLAYERS = 10, MAX_LINES = 3000, MIN_GAP_MS = 4000, COLS = 18;
let last = 0;

const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' };
const say = (status, text) => new Response(text, { status, headers: cors });
const cell = v => { let t = String(v ?? '').replace(/[\r\n]/g, ' ').slice(0, 60); if (/^[=+@\-\t]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t)) t = "'" + t; return /[",]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return say(204, null);
    if (req.method !== 'POST' || req.headers.get('origin') !== SITE) return say(403, 'Not allowed');
    const body = await req.text(); if (body.length > 2000) return say(413, 'Too long');
    let row; try { row = JSON.parse(body).row; } catch { return say(400, 'Bad data'); }
    if (!Array.isArray(row) || row.length !== COLS || !/^[\p{L}\p{N} _-]{1,20}$/u.test(row[1]) || row[1] === 'guest') return say(400, 'Bad data');
    if (Date.now() - last < MIN_GAP_MS) return say(429, 'Slow down'); last = Date.now();
    row[0] = new Date().toISOString().slice(0, 19) + 'Z';

    const api = `https://api.github.com/repos/${REPO}/contents/${FILE}`, headers = { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'pocket-stats' };
    for (let attempt = 0; attempt < 3; attempt++) {
      const got = await fetch(`${api}?ref=${BRANCH}`, { headers }); if (!got.ok) return say(502, 'Could not read stats');
      const { content, sha } = await got.json(), text = new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\n/g, '')), c => c.charCodeAt(0)));
      let [head, ...lines] = text.trim().split('\n'); const players = new Set(lines.map(l => l.split(',')[1]));
      if (!players.has(row[1]) && players.size >= MAX_PLAYERS) return say(409, 'Player limit reached');
      lines = [...lines, row.map(cell).join(',')].slice(-MAX_LINES);
      const bytes = new TextEncoder().encode([head, ...lines].join('\n') + '\n'); let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
      const put = await fetch(api, { method: 'PUT', headers, body: JSON.stringify({ message: 'Add a practice round', content: btoa(bin), sha, branch: BRANCH }) });
      if (put.ok) return say(200, 'Saved'); if (put.status !== 409) return say(502, 'Could not save stats');
    }
    return say(503, 'Busy, try again');
  }
};
