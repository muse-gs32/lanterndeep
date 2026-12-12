# Lanterndeep — The Cartographer's Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/muse-gs32/lanterndeep/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/muse-gs32/lanterndeep/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A complete, original maze game that plays offline in a desktop browser from
static files. Built for the make.fun bounty "Make the best maze game"
(`best-maze-game-20261212-1200`):
https://make.fun/bounty/best-maze-game-20261212-1200

You are a cartographer descending eight depths of living maze with a lantern,
a half-drawn map and a dwindling hourglass. Each depth hides its rune gate at
the far end of the labyrinth, chained until you recover its brass keys from
the ends of long wrong turns. Wardens patrol the dark with cold-flame
lanterns; when one catches your scent, it hunts. Your parchment map inks
itself in as you walk — every corridor you chart is a corridor you can trust
on the way back — and every run is timed, stepped and scored.

## Play

Serve the repo root (`node serve.ts`, then open http://localhost:8080) or
serve `game/` with any static server. No build step, no network requests, no
assets to download — every sound is synthesized with WebAudio.

- **WASD / Arrow keys** walk
- **Click a corridor** chart a course and auto-walk the dotted line
- **Hold SHIFT (or SPACE)** dash, draining the stamina bar
- **1 / 2 / 3** on the title screen pick Wanderer, Cartographer or Deepdelver
- **P** pause, **R** restart depth, **M** mute, **ENTER** descend / continue

## The game

- **Eight named depths**, from the Sunken Vestibule to the Heart of the
  Labyrinth, each with its own stone palette, then an endless Unmapped Deep.
- **Three maze generators** rotate by depth — recursive backtracker, Prim's
  and Kruskal's — with a braiding pass that knocks out dead ends to make
  loops the wardens can cut you off through. Every maze is seeded and
  reproducible (`?seed=` in the URL).
- **A map that fills as you go**: explored corridors stay lit and are inked
  onto the parchment minimap with keys, gems, wardens and the gate marked as
  you chart them; a compass needle points at your objective.
- **A timed, counted run**: hourglass countdown, elapsed clock, step counter,
  gems, keys, hearts and score, with star ratings and time/map/gem bonuses
  per depth and a persistent best descent.
- **Wardens with real senses**: they patrol beats around their posts, pick up
  your scent through the corridors (breadth-first distance, not line of
  sight), hunt along shortest paths, and cost you a heart when they catch
  you. A heartbeat and a swelling score warn you they're coming.
- **Pickups that matter**: brass keys for the gate, gems that chime up a
  pentatonic scale as you chain them, torches that widen your lantern, and
  hourglasses that pour twelve seconds back into the glass.
- **Synthesized sound**: a plucked ambient figure with stone-hall echo,
  footsteps, chimes, gate chains and fanfares — all WebAudio, no files.

## Layout

- `game/index.html` — page shell
- `game/src/random.js` — seeded RNG (mulberry32)
- `game/src/maze.js` — generators (backtracker / Prim / Kruskal), braiding, BFS fields and paths
- `game/src/game.js` — depths, simulation, wardens, items, scoring
- `game/src/render.js` — lamplit maze, parchment minimap, HUD and screens
- `game/src/audio.js` — WebAudio synthesis and adaptive music
- `game/src/main.js` — boot, input, main loop, deterministic screenshot poses
- `main.ts` — entry program that stages `game/` + `screenshots/` and writes the dossier
- `vendor/makefun-game.ts` — make.fun kit library, copied unchanged
- `screenshots/` — real renders of the game (`shots.json` lists the poses)
- `serve.ts` — tiny static server for local play
