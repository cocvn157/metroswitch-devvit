# MetroSwitch Daily

Deterministic 6×6 subway track-switch routing puzzle built for **Reddit Devvit** (`@devvit/web@0.15.6`) in a Massimo Vignelli NYC Subway Map aesthetic.

- **Live Playable Demo:** https://cocvn157.github.io/metroswitch-devvit/
- **GitHub Repository:** https://github.com/cocvn157/metroswitch-devvit
- **Demo Video (H.264 MP4):** https://cdn.jsdelivr.net/gh/cocvn157/metroswitch-devvit@media/metroswitch-demo.mp4

## Core Mechanics

- **Three Simultaneous Commuter Lines:** **Express Red (`R`)**, **Circle Teal (`T`)**, and **Shuttle Gold (`G`)** depart perimeter portals (`R1`, `T1`, `G1`) at Tick 1 and advance one cell per tick toward matching destination terminals (`R2`, `T2`, `G2`).
- **Tactile Track Switches:** Toggle **Turnout Junctions** (`45°/90°` switch blades), rotate **Dual-Elbow Turntables**, and flip **Diamond Crossovers** around **Maintenance Pillars**.
- **Simultaneous-Tick Collision Engine:** Two trains may share a Diamond Crossing or Dual-Elbow on *different* ticks, but arriving at the same cell on the *same* tick—or swapping adjacent tracks head-on—triggers a collision.
- **Exact BFS Solver & Par:** Every daily UTC puzzle (`MetroSwitch #N`), 7-day archive board, and Easy/Master practice puzzle is verified solvable with an exact minimum switch count (`parMoves`), 1-step optimal **Track Hint (`H`)**, **Undo (`Z`)**, and a **Zero-Spoiler Reddit Comment Share Card**.

## Local Development & Verification

```powershell
npm.cmd install
npx.cmd tsc --noEmit
npx.cmd vitest run
npm.cmd run build
```

## Reddit Devvit Deployment

```powershell
npx.cmd devvit login
npm.cmd run build
npx.cmd devvit upload
npx.cmd devvit playtest <your-test-subreddit>
```

## License

MIT License — Copyright (c) 2026 Luu Quoc Trung (`@cocvn157`). See [LICENSE](./LICENSE).
