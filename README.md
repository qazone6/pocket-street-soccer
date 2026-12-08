# Pocket Street Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/qazone6/pocket-street-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/qazone6/pocket-street-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

An original 2D top-down street soccer game: 4v4 on a walled pitch, no throw-ins,
two-minute matches. Ember Foxes (orange) vs Harbor Gulls (teal).

## Play

Open `game/index.html` in a desktop browser (served over HTTP, no network needed).

- **Move:** WASD / arrow keys
- **Sprint:** Shift (uses stamina)
- **Pass:** Space
- **Shoot:** J, or click to aim a shot
- **Switch player:** Q
- **Pause:** P · **Mute:** M

First to the final whistle wins; goals, saves, stamina and celebrations included.

## Entry

Built for the [make.fun "Make the best soccer game" bounty](https://make.fun/c/best-soccer-game-20261207-1600).
`main.ts` hands the game in: it copies `game/` and `screenshots/` to `/output` and
writes `/output/dossier.json`. The game is static files under `game/` with no
build step. Screenshots in `screenshots/` are real renders of the game.
