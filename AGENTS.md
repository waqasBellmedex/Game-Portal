<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Jazz GamePortal — Senior Engineering & 6-Phase Agent Rules

## 1. Communication Rules (Strict)
- **Be brief and to the point.** Use short bullet points. No walls of text or filler.
- Link every referenced file with clickable `file:///` markdown links.
- Never claim a test, screenshot, or visual fix passed unless directly observed after the final edit.

## 2. Hard-Stop 6-Phase Workflow (Zero Skipping, Zero Placeholders)
Work **strictly one phase at a time**. Never start a phase until the previous phase's **Blocking Gate** is satisfied.

- **Phase 1 — Concept, GDD & Edge Cases (`e:\GameDocs\games\<slug>\GDD.md`)**
  - Define core loop, progression, win/fail conditions, and **all edge cases** (deadlocks, empty states, bounds, corrupt saves).
  - **GATE 1:** STOP and get explicit user **"Approved"** on the Phase 1 summary.
- **Phase 2 — Visual Quality Target, Card Icon & Loading Splash (`imagen` / Reference)**
  - Generate and get approval for **3 visuals**:
    1. **9:16 Gameplay Concept Art** matching the exact target look (camera, lighting, palette, HUD, zero ads).
    2. **Portal Card Icon / Thumbnail** (`public/games/<slug>/thumb.jpg`) — attractive high-polish game icon for the portal catalog.
    3. **9:16 Loading Splash Art** (`public/games/<slug>/assets/loading.jpg`) — shown with an animated progress bar while the game loads before jumping into gameplay.
  - **GATE 2:** STOP and get explicit user **"Approved"** on the concept art, card icon, and loading splash image.
- **Phase 3 — 3D Asset Creation (`Meshy / Tripo3D / Fab / Mixamo / Blender`)**
  - Give the user the exact `.glb` asset list, prompts, and target folder (`public/games/<slug>/assets/models/`).
  - If Blender CLI is available, run Python scripts to normalize scale, pivot, orientation, and Draco compression.
  - **GATE 3 (HARD STOP):** Verify actual `.glb` files exist on disk in `public/games/<slug>/assets/models/`. **NEVER build box/cylinder placeholder fallbacks or skip to Phase 4 without user-approved assets.**
- **Phase 4 — Game Development (`src/core/` + `src/presentation/`)**
  - Build pure decoupled Core (`src/core/`, zero DOM/Three imports) + `node --test` unit suite covering all Phase 1 edge cases.
  - Build 3D presentation (`GLTFLoader` + PBR lighting/shadows + `AnimationMixer` + procedural WebAudio + `PortalBridge`).
  - **GATE 4:** All `node --test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` checks exit `0`.
- **Phase 5 — Graphics, Performance & Live QA**
  - Run live browser QA at `360×640` (mobile portrait) and `1280×800` (desktop portal iframe) with `0` console/HTTP errors.
  - Inspect screenshots directly and **show live screenshots to the user**.
  - **GATE 5:** STOP and get user approval on the live visual/playable build before pushing.
- **Phase 6 — Portal Integration & Release**
  - Register in `src/data/games.json`, build standalone `Builds/<Slug>_Release.zip` (with bundled vendor libs), commit, and push to `origin/main`.

## 3. Senior Engineering & Product Technical Manager Standards
- **Zero Hardcoding:** Drive catalog from `src/data/games.json`, portal settings from `src/config/portal.config.ts`, and game levels/balance from `data/*.json` validated with Zod or strict schema loaders.
- **Clean Architecture & Storage:**
  - `public/games/<slug>/`: 100% self-contained playable game (runtime `.glb`, textures, audio, `src/`, `tests/`, `thumb.svg`).
  - `public/vendor/`: shared engine libraries (Three.js / GLTFLoader / PlayCanvas).
  - `e:\GameDocs\games\<slug>\`: GDDs, approved concept art, and raw `.blend` working files (never shipped in `public/`).
- **Code Quality:** Strict TypeScript (`strict: true`, no `any`), single-responsibility modules, no duplicated logic, origin-verified `PortalBridge` (`GAME_READY`, `GAME_SCORE`, `GAME_OVER`).
- **Mobile & Telco Compliance:** Touch-first controls, `100dvh` responsive `9:16` or `auto-fit` stage, ad-free, fast 4G load budgets.

