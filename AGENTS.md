<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Jazz GamePortal — Agent & Engineering Rules

## 1. Communication Rules (Strict)
- **Be brief and to the point.** Use short bullet points. No walls of text or filler.
- Only explain what was asked or what directly blocks the current step.
- Link referenced files with `file:///` markdown links.

## 2. Phased Workflow
- **Work strictly one phase at a time.** Never build or modify code for future phases unless explicitly instructed.
- Confirm scope before starting a phase; keep every phase testable on mobile and desktop browsers.
- Reference [SPEC.md](file:///e:/Projects/Jazz-GamePortal/SPEC.md) for schemas, contracts, and phase deliverables.

## 3. Agent Roles
- **Architect:** Enforces folder structure, `SPEC.md` contracts, zero hardcoding, and swappable provider interfaces.
- **Frontend Engineer:** Builds mobile-first dark/gold arcade UI, responsive stage + sidebar player, and fullscreen `<iframe>` game runner.
- **Backend / Integration Engineer:** Implements auth/billing adapters (Mock -> Jazz DCB/OTP) behind unified interfaces.
- **Game Curator / QA:** Verifies every game is MIT/Apache/CC0 or commercially licensed, ad-free, visually polished, touch-ready, mobile-scaled, and self-hosted.

## 4. Senior Engineering Standards (Mandatory)
- **Zero Hardcoding (Dynamic & Config-Driven):**
  - Never hardcode game lists, categories, pricing, telco copy, brand colors/strings, or API URLs in components.
  - Drive catalog & categories dynamically from `src/data/games.json` behind `GameCatalogProvider` (ready to swap/merge B2B feeds later).
  - Drive branding, currency, plan price, and feature flags from `src/config/portal.config.ts` and `.env.local`.
- **Extensible Architecture (Interfaces & Adapters):**
  - **Billing/Auth Adapter (`SubscriptionProvider`):** UI calls one unified service (`requestOtp`, `verifyOtp`, `getStatus`, `unsubscribe`). Phase 2 uses `MockJazzAdapter`; Phase 3 swaps in `JazzDcbAdapter` via config without touching UI.
  - **Catalog Adapter (`GameCatalogProvider`):** Phase 1 reads local `games.json`; future phases can plug in remote CDN or B2B feeds (e.g., GamePix/Playgama/MarketJS) with zero UI changes.
  - **Game Bridge (`postMessage`):** Standardized origin-verified events (`GAME_READY`, `GAME_SCORE`, `GAME_OVER`).
- **Code Quality & Maintainability:**
  - Single-responsibility modules and small, pure components; extract shared helpers instead of duplicating logic.
  - Strict TypeScript (`strict: true`, no `any`, shared domain types in `src/types/`).
  - Validate external/config inputs at boundaries with Zod (`games.json`, bridge payloads, API inputs).
  - Keep all secrets and carrier credentials in `.env.local` (never committed).

## 5. Game Bundle & Telco Compliance Rules
- **Self-Hosted & Clean:** Games live in `public/games/<slug>/index.html` with zero external ads, trackers, or outbound links.
- **Visual & Playability Quality:** Reject barebones rectangle-only starter scripts. Every game must have real sprite assets, 3D WebGL, or stylized UI, proper responsive scaling (no clipped canvas), and mobile touch support.
- **Mobile-First:** Must support touch events, `100dvh` viewport scaling, and declare `portrait` / `landscape` / `any` orientation in `games.json`.
- **PTA / Jazz Compliance:** Always keep transparent tax-inclusive pricing display, Terms, Privacy Policy, and 1-click Unsubscribe flow decoupled in config/UI.
