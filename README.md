# Neon Strikers vs Pixel Rovers

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/zzn3011q-gif/makefun-soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/zzn3011q-gif/makefun-soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete five-a-side soccer game that runs in a desktop browser from static files, with no network request. **Neon Strikers** (green) take on **Pixel Rovers** (red) in a two-minute match: kick-off, passing, pressing, shooting, stamina, goalkeeping, a scoreboard with a live clock, and a full-time screen with a winner.

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

- **Move:** WASD or arrow keys (or click the pitch to run there)
- **Sprint:** Shift — drains stamina, shown as a bar under your player; a tired player cannot sprint until it recovers
- **Shoot:** Space — hold up or down as you shoot to pick the top or bottom corner; holding a direction just after the shot bends it a little
- **Pass:** X — to the teammate best placed ahead of you, or a safe sideways ball when that teammate is marked
- **Mute:** M · **Play again:** R after full time

The title screen teaches only move and shoot; pass and sprint show up as one-line hints the first time they matter. You control the Striker nearest the ball; control switches to whoever wins it. The ball is kicked ahead step by step as you dribble, not pinned to your feet, so a sharp turn leaves it rolling on for a beat. The Rovers chase, press, dribble, shoot and pass with the same rules, and their keeper guards the line, reacts to shots and parries the ones he reads — but he guesses the height, so a corner shot beats him. The two sides play differently: Neon press high and shoot early, Rovers sit deeper and pass early, and after a minute the Rovers shade toward the side you attack most.

## How it is built

Plain Canvas 2D and WebAudio, no libraries and no assets to download: the pitch, the crowd, the players and the ball are all drawn in code, and every sound (kick, whistle, crowd roar, full-time chime) is synthesised. The source is split by job, one file each:

- `game/src/config.js` — pitch, teams, physics and match numbers
- `game/src/world.js` — match state: kick-off, goals, clock, possession, stamina
- `game/src/physics.js` — ball and player movement, walls, goal detection
- `game/src/ai.js` — both teams' play: chase, press, dribble, shoot, keep
- `game/src/render.js` — pitch, stands, players, ball, scoreboard, banners
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesised sounds, no sound files
- `game/src/shots.js` — deterministic scenes for the screenshots (`?shot=kickoff|play|goal|fulltime`)
- `game/src/main.js` — boot and the fixed-step game loop

The four screenshots in `screenshots/` are real renders of the game's own code, taken in a browser from those `?shot=` scenes — kick-off, mid-play, a goal, and full time. `shots.json` records how each was taken.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=nrw8m8e8&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
