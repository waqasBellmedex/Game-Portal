# Jazz GamePortal — Technical Specification

## 1. Architecture Overview (Dynamic & Extensible)
```text
src/
├── config/portal.config.ts     # Brand, pricing, feature flags, active providers
├── types/                      # Shared TS interfaces (Game, Category, Subscription)
├── data/games.json             # Dynamic game catalog (zero hardcoded UI lists)
├── services/
│   ├── catalog/                # GameCatalogProvider (LocalJson -> RemoteApi later)
│   └── subscription/           # SubscriptionProvider (Mock -> JazzDcb later)
├── components/                 # Reusable mobile-first UI + GameRunner iframe
└── app/                        # Next.js App Router pages & /api/* routes
public/
└── games/<slug>/index.html     # Self-hosted, ad-free static HTML5 games
```

## 2. Dynamic Game Catalog Schema (`src/data/games.json`)
Adding or removing a game only requires updating `public/games/<slug>/` and `games.json`:
- `slug` (string, unique ID & folder name)
- `title` (string)
- `category` (string — categories on Home are derived dynamically from active games)
- `thumbnail` (string, local path `/games/<slug>/thumb.png` or `/images/...`)
- `entryUrl` (string, `/games/<slug>/index.html`)
- `orientation` (`"portrait" | "landscape" | "any"`)
- `featured` (boolean)
- `enabled` (boolean — toggle games on/off without deleting files)
- `license` (`{ type: "MIT" | "Apache-2.0" | "CC0" | "Commercial", sourceUrl: string }`)

## 3. Game Bundle Acceptance Criteria
Every game added to `public/games/<slug>/` must pass:
1. Runs locally from `/games/<slug>/index.html` inside a sandboxed `<iframe>` without clipping or horizontal overflow.
2. Visual polish check: real sprite assets, 3D WebGL, or stylized UI (no bare placeholder rectangle prototypes).
3. Zero external ad scripts, trackers, or outbound links to other portals.
4. Works with mobile touch controls and responsive viewport (`Phaser.Scale.FIT` or responsive CSS).
5. Lightweight asset footprint (target `< 5 MB` per HTML5 game).
6. Verified permissive/commercial license recorded in `games.json`.

## 4. Portal UI & Player Layout
- **Theme:** Dark arcade canvas (`#090b12`) with gold (`#f5b800`) and Jazz-red (`#e11d48`) accents driven by CSS custom properties (`portal.config.ts`).
- **Play View (`/play/[slug]`):** Responsive stage (`100dvh` on mobile; stage + "More Games" quick-switch sidebar on desktop) with loading state, Restart, and Fullscreen controls.

## 5. Extensible Provider Contracts
- **`GameCatalogProvider`:** `listGames(filter?)`, `getGameBySlug(slug)`, `listCategories()`. Supports swapping/merging a future B2B feed adapter (e.g., GamePix/Playgama) via config.
- **`SubscriptionProvider`:** `requestOtp(msisdn)`, `verifyOtp(msisdn, otp)`, `getStatus(session)`, `unsubscribe(session)`.
  - Phase 1: `subscriptionEnabled = false` in `portal.config.ts` (open demo play).
  - Phase 2: `MockJazzProvider` (simulated `03XX` + test OTP + local cookie/session).
  - Phase 3: `JazzDcbProvider` (real Jazz DCB/OTP APIs + webhook callbacks).

## 6. Phase Scope Lock
- **Phase 1:** Scaffold Next.js + TS + Tailwind, `portal.config.ts`, `GameCatalogProvider`, dynamic UI, fullscreen `<iframe>` GameRunner, and 10–15 verified free MIT HTML5 games.
- **Phase 2:** Enable `MockJazzProvider`, OTP modal/gate, active subscription banner, 1-click Unsubscribe, Terms & Privacy pages.
- **Phase 3:** Implement `JazzDcbProvider` + carrier webhooks from Jazz's official API spec.
- **Phase 4:** Commercial/Extended game upgrades, CDN caching, analytics, security & UAT audit.
