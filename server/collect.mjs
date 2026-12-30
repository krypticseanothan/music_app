// Copies saved progress from the server into a folder: node collect.mjs <index.html> <folder>. Run by the GitHub job.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
const [page, out] = process.argv.slice(2), html = readFileSync(page, 'utf8'), url = process.env.POCKET_SYNC || html.match(/const SYNC = '([^']*)'/)[1].replace(/\/$/, '');
if (!url) { console.log('No server address in index.html yet, so there is nothing to collect.'); process.exit(0); }
const cols = [...html.match(/const COLS = \[([^\]]*)\]/)[1].matchAll(/'([^']*)'/g)].map(m => m[1]), get = async p => { const r = await fetch(url + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
const cell = v => { let t = String(v ?? '').replace(/[\r\n]/g, ' '); if (/^[=+@\t]/.test(t)) t = "'" + t; return /[",]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
mkdirSync(out + '/players', { recursive: true }); const rows = [], seen = new Set();
for (const { name } of await get('/players')) { if (!/^[\p{L}\p{N} _-]{1,20}$/u.test(name)) continue; const p = await get('/player?name=' + encodeURIComponent(name)); seen.add(name + '.json'); rows.push(...p.log); writeFileSync(`${out}/players/${name}.json`, JSON.stringify(p, null, 1) + '\n'); console.log(name, p.log.length, 'scores,', p.rounds.length, 'rounds'); }
for (const f of readdirSync(out + '/players')) if (!seen.has(f)) unlinkSync(`${out}/players/${f}`); // they asked to be removed
writeFileSync(out + '/stats.csv', [cols, ...rows.sort((a, b) => a[0] < b[0] ? -1 : 1)].map(r => r.map(cell).join(',')).join('\n') + '\n');
