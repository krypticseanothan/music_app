# Reference user

Scores and coaching weights from Pocket's main player, kept as a backup and as real data to test changes against.
The app does not load this folder.

`progress.json` comes from the app: Menu, Player, **Save progress file**. It holds:

- `state`: settings, scores, habits, and what the coach has learned (tips, speeds, practice choices)
- `rounds`: one summary per round

Player names and added songs are left out.

Rounds played before 2026-12-30 06:10 UTC are unreliable on iPhone. In a recording from that day the click sounded 945 ms late, so timing scores and weights
learned from those rounds may say "late" when the playing was on the click.
