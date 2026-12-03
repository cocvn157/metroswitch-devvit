# MetroSwitch Daily — Devpost Submission Checklist

**Hackathon:** Reddit Game of the Day Hackathon ($35,000 USD Prize Pool)  
**Deadline:** December 9, 2026 (09:00 VN)  
**Project Name:** MetroSwitch Daily (`metroswitch-devvit`)  
**GitHub Repo:** https://github.com/cocvn157/metroswitch-devvit  
**Live Playable Demo:** https://cocvn157.github.io/metroswitch-devvit/  
**Demo Video CDN:** https://cdn.jsdelivr.net/gh/cocvn157/metroswitch-devvit@media/metroswitch-demo.mp4

---

## Pre-Submission Verification Status

- **`devvit.json` (`v1` schema):** Configured for `@devvit/web@0.15.6` (`post.dir: "dist"`, `post.entrypoints.default.height: "tall"`, `server.dir: "dist-server"`, `server.entry: "index.cjs"`, `permissions: { redis: true, reddit: true }`, `triggers.onAppInstall: "/internal/on-app-install"`, `menu.items[0].endpoint: "/internal/menu/post-create"`).
- **Shared Routing & BFS Engine (`shared/metroEngine.ts`):** Pure TypeScript deterministic daily & practice 6×6 subway generator, tick-by-tick vertex & head-on collision simulator (`simulateMetro`), exact minimum-switch BFS solver (`solveMinimumSwitches`), 1-step optimal Track Hint (`getSmartHint`), Undo state invariants, and zero-spoiler Reddit score card formatter (`buildSpoilerFreeShareCard`).
- **Vignelli Subway Map Web App (`web/`):** React 19 + Vite 6 + bundled `@fontsource/ibm-plex-sans` & `@fontsource/ibm-plex-mono` + `lucide-react` 16px icons + SVG chamfered 45°/90° tracks & animated train capsules on a `#FAF8F5` cream paper / `#FFFFFF` station card / `#EBE8E2` track well / `#111111` black ink palette with `#DC2626` Express Red, `#0D9488` Circle Teal, and `#D97706` Shuttle Gold accents.
- **Verification:** `npx.cmd tsc --noEmit`, `npx.cmd vitest run` (43/43 tests passing), `npm.cmd run build` (`dist/` + `dist-server/index.cjs`), and headless Chrome Playwright QA.

---

## Remaining Manual Steps (PowerShell)

Run inside `C:\Users\NITRO\.gemini\antigravity\scratch\reddit-metroswitch-devvit`:

### 1. Authenticate with Reddit Devvit CLI
```powershell
npx.cmd devvit login
```

### 2. Build & Upload App to Devvit
```powershell
npm.cmd run build
npx.cmd devvit upload
```

### 3. Playtest in Your Test Subreddit (<200 subscribers)
```powershell
npx.cmd devvit playtest <your-test-subreddit>
```
1. Wait for Devvit to install `metroswitch-daily` on `r/<your-test-subreddit>`.
2. Open `https://www.reddit.com/r/<your-test-subreddit>/` — `onAppInstall` creates today's interactive post, or trigger **"Create MetroSwitch Daily Post"** from the subreddit moderator menu.
3. Solve a puzzle inside Reddit, verify **"Post to comments"**, and copy the Reddit Interactive Post URL for Devpost.

### 4. Submit on Devpost (Before December 9, 2026 09:00 VN)
- Attach the demo video (`https://cdn.jsdelivr.net/gh/cocvn157/metroswitch-devvit@media/metroswitch-demo.mp4` or upload to YouTube) and screenshot.
- Link the GitHub repo (`https://github.com/cocvn157/metroswitch-devvit`), live playable demo (`https://cocvn157.github.io/metroswitch-devvit/`), and Reddit Interactive Post URL.
