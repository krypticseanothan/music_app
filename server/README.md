# Progress server (optional)

Pocket keeps progress in the player's own browser. This small Cloudflare Worker also saves it online after every round. It needs no secrets, and the free plan is enough.

1. In Cloudflare, open Workers & Pages, choose **Create application**, then **Import a repository**, and pick this repo.
2. Name the Worker `pocket` and set the root directory to `server`. Leave the build command empty and the deploy command as `npx wrangler deploy`.
3. Put the Worker's address in `SYNC` near the top of the script in `index.html`.

A GitHub job (`.github/workflows/collect.yml`) then copies the data to the `stats` branch every three hours: `stats.csv`, and `players/<name>.json` with scores, settings and what the coach has learned.

- **It is public.** The repo and the Worker's data can be read by anyone. Use nicknames. Added songs are left out.
- **Only listed names are saved.** Add names to `PLAYERS` in `wrangler.toml`.
- **The first browser to use a name owns it.** To move to a new phone, raise `CLAIM` in `wrangler.toml` and deploy.
