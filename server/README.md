# Progress server (optional)

Pocket keeps progress in the player's own browser. This small Cloudflare Worker also saves it online after every round. It needs no secrets, and the free plan is enough.

1. In Cloudflare, open Workers & Pages, choose **Create application**, then **Import a repository**, and pick this repo.
2. Name the Worker `pocket` and set the root directory to `server`. Leave the build command empty and the deploy command as `npx wrangler deploy`.
3. Put the Worker's address in `SYNC` near the top of the script in `index.html`.

A GitHub job (`.github/workflows/collect.yml`) then copies the data to the `stats` branch every three hours: `stats.csv`, and `players/<name>.json` with scores, settings and what the coach has learned.

- **It is public.** The repo and the Worker's data can be read by anyone. Use nicknames. Added songs are left out.
- **Anyone can register**, up to 10 players, by adding a name in the app and choosing **Save online**. Set `OPEN` to `"0"` in `wrangler.toml` to stop new names, or list a name in `BLOCKED`.
- **Players can remove themselves** with **Stop saving online**. Older copies stay in the `stats` branch's history.
- **Each name has a password.** The same name and password on another phone brings the progress back. The password never leaves the browser: it is turned into a key there, and the server keeps only a hash of that key. Ten wrong tries from one connection means a 15 minute wait.
- **A password protects changes, not reading.** The saved data is still public.
- **Forgotten password:** raise `CLAIM` in `wrangler.toml` and deploy, then have that player sign in with a new one straight away.
