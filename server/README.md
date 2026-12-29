# Shared stats (optional)

Pocket keeps each player's stats in their own browser. To also collect them in `stats.csv` on this repo's `stats` branch, run this small server. It exists because the web page is public: a GitHub key inside it could be copied and used by anyone.

1. On GitHub, create a fine-grained token for this repo only, with **Contents: read and write**.
2. On Cloudflare (the free plan is enough), create a Worker and paste in `worker.js`.
3. In the Worker's settings, add the token as a **secret** named `GITHUB_TOKEN`. Don't put it in any file here.
4. Set `SYNC` near the top of the script in `index.html` to the Worker's address.

Limits: 10 player names, 3,000 lines, one save every few seconds. There are no passwords, so anyone can play under any name, and since this repo is public, so are the stats. Use nicknames.
