import fs from 'node:fs';
import { GROUND_Y } from '../public/games/monkey-mango-siege/src/core/SiegeEngine.js';

const G = GROUND_Y; // 615

// Helper to place a standing box resting on top of `baseY`
const box = (material, x, baseY, w, h, shape) => ({
  material,
  shape: shape || (material === 'clay' ? 'pot' : 'box'),
  x,
  y: baseY - h / 2,
  w,
  h,
});

const monkey = (x, baseY, kind = 'scout') => ({
  kind,
  x,
  y: baseY - (kind === 'boss' ? 42 : 34),
});

// Helper to build a clean 2-pillar + roof bay sized for larger cartoon monkeys
function bay(cx, baseY, span, pillarH, pillarMat, roofMat, inner = null) {
  const pw = 32;
  const rh = 26;
  const effSpan = Math.max(span, inner === 'boss' ? 128 : 112);
  const effH = Math.max(pillarH, inner === 'boss' ? 114 : 102);
  const blocks = [
    box(pillarMat, cx - effSpan / 2, baseY, pw, effH),
    box(pillarMat, cx + effSpan / 2, baseY, pw, effH),
    box(roofMat, cx, baseY - effH, effSpan + pw + 16, rh),
  ];
  const topY = baseY - effH - rh;
  const monkeys = inner ? [monkey(cx, baseY, inner)] : [];
  return { blocks, monkeys, topY };
}

function makeLevel(id, theme, name, ammo, buildFn) {
  const blocks = [];
  const monkeys = [];
  buildFn(blocks, monkeys);
  const basePts = monkeys.reduce((a, m) => a + (m.kind === 'boss' ? 1200 : 800), 0);
  const starScores = [
    Math.round(basePts * 0.8),
    Math.round(basePts + 1600),
    Math.round(basePts + 2800),
  ];
  return { id, theme, name, ammo, blocks, monkeys, starScores };
}

const levels = [
  // --- DISTRICT 1: MANGO TERRACE (Morning) ---
  makeLevel(1, 'morning', 'First Chappal', ['chappal', 'chappal', 'ladoo'], (B, M) => {
    const b1 = bay(860, G, 110, 96, 'wood', 'wood', 'scout');
    B.push(...b1.blocks, box('clay', 860, b1.topY, 44, 46, 'pot'));
    M.push(...b1.monkeys);
  }),
  makeLevel(2, 'morning', 'Ladoo Split', ['ladoo', 'chappal', 'ladoo'], (B, M) => {
    const b1 = bay(780, G, 98, 86, 'clay', 'wood', 'scout');
    const b2 = bay(960, G, 98, 86, 'clay', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks);
    M.push(...b1.monkeys, ...b2.monkeys);
  }),
  makeLevel(3, 'morning', 'Turbo Samosa', ['samosa', 'chappal', 'ladoo'], (B, M) => {
    B.push(box('wood', 760, G, 32, 120), box('wood', 810, G, 32, 120));
    const b1 = bay(930, G, 110, 96, 'wood', 'wood', 'scout');
    B.push(...b1.blocks);
    M.push(...b1.monkeys, monkey(930, b1.topY, 'scout'));
  }),
  makeLevel(4, 'morning', 'Mango TNT', ['chappal', 'ladoo', 'samosa', 'phataka'], (B, M) => {
    const b1 = bay(810, G, 104, 92, 'wood', 'wood', 'scout');
    const b2 = bay(965, G, 104, 92, 'stone', 'wood');
    B.push(...b1.blocks, ...b2.blocks, box('tnt', 965, G, 66, 66), box('clay', 965, b2.topY, 46, 48, 'pot'));
    M.push(...b1.monkeys, monkey(965, b2.topY - 48, 'scout'));
  }),
  makeLevel(5, 'morning', 'Terrace Boss', ['samosa', 'phataka', 'ladoo', 'chappal'], (B, M) => {
    const b1 = bay(840, G, 130, 100, 'stone', 'wood', 'boss');
    const b2 = bay(840, b1.topY, 96, 82, 'wood', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, box('tnt', 725, G, 60, 60));
    M.push(...b1.monkeys, ...b2.monkeys);
  }),

  // --- DISTRICT 2: OLD BAZAAR ROOFS (Noon) ---
  makeLevel(6, 'noon', 'Clay Archway', ['ladoo', 'ladoo', 'chappal', 'samosa'], (B, M) => {
    const b1 = bay(760, G, 92, 92, 'clay', 'wood', 'scout');
    const b2 = bay(900, G, 92, 92, 'clay', 'wood', 'scout');
    const b3 = bay(1040, G, 92, 92, 'clay', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, ...b3.blocks);
    M.push(...b1.monkeys, ...b2.monkeys, ...b3.monkeys);
  }),
  makeLevel(7, 'noon', 'Twin Towers', ['samosa', 'phataka', 'ladoo', 'chappal'], (B, M) => {
    const t1 = bay(790, G, 98, 96, 'wood', 'wood', 'scout');
    const t1b = bay(790, t1.topY, 76, 76, 'clay', 'wood');
    const t2 = bay(990, G, 98, 96, 'stone', 'wood', 'scout');
    const t2b = bay(990, t2.topY, 76, 76, 'wood', 'wood', 'scout');
    B.push(...t1.blocks, ...t1b.blocks, ...t2.blocks, ...t2b.blocks, box('tnt', 890, G, 62, 62));
    M.push(...t1.monkeys, ...t2.monkeys, ...t2b.monkeys);
  }),
  makeLevel(8, 'noon', 'Pot Pyramid', ['ladoo', 'chappal', 'phataka', 'samosa'], (B, M) => {
    [760, 840, 920, 1000].forEach((x) => B.push(box('clay', x, G, 52, 54, 'pot')));
    B.push(box('wood', 880, G - 54, 300, 22));
    const top = bay(880, G - 76, 120, 88, 'wood', 'wood', 'boss');
    B.push(...top.blocks);
    M.push(...top.monkeys, monkey(775, G - 76, 'scout'), monkey(985, G - 76, 'scout'));
  }),
  makeLevel(9, 'noon', 'Stone Wall', ['phataka', 'samosa', 'chappal', 'ladoo'], (B, M) => {
    B.push(box('stone', 730, G, 38, 126), box('stone', 730, G - 126, 38, 96));
    const b1 = bay(870, G, 114, 96, 'wood', 'wood', 'scout');
    const b2 = bay(1020, G, 104, 96, 'wood', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, box('tnt', 870, b1.topY, 58, 58));
    M.push(...b1.monkeys, ...b2.monkeys, monkey(1020, b2.topY, 'scout'));
  }),
  makeLevel(10, 'noon', 'Bazaar King', ['samosa', 'ladoo', 'phataka', 'chappal', 'phataka'], (B, M) => {
    const b1 = bay(770, G, 96, 94, 'stone', 'wood', 'scout');
    const b2 = bay(915, G, 116, 104, 'stone', 'stone', 'boss');
    const b3 = bay(1060, G, 96, 94, 'wood', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, ...b3.blocks, box('tnt', 915, b2.topY, 62, 62));
    M.push(...b1.monkeys, ...b2.monkeys, ...b3.monkeys);
  }),

  // --- DISTRICT 3: SUNSET MINARETS (Sunset) ---
  makeLevel(11, 'sunset', 'High Perch', ['ladoo', 'samosa', 'phataka', 'chappal'], (B, M) => {
    const b1 = bay(880, G, 126, 102, 'stone', 'wood');
    const b2 = bay(880, b1.topY, 108, 92, 'wood', 'wood', 'scout');
    const b3 = bay(880, b2.topY, 84, 78, 'clay', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, ...b3.blocks, box('tnt', 880, G, 62, 62));
    M.push(...b2.monkeys, ...b3.monkeys, monkey(1040, G, 'scout'));
  }),
  makeLevel(12, 'sunset', 'Domino Crates', ['samosa', 'chappal', 'ladoo', 'phataka'], (B, M) => {
    [720, 810, 900, 990].forEach((x) => B.push(box('wood', x, G, 30, 140)));
    B.push(box('tnt', 1070, G, 64, 64));
    M.push(monkey(765, G, 'scout'), monkey(855, G, 'scout'), monkey(945, G, 'scout'), monkey(1070, G - 64, 'boss'));
  }),
  makeLevel(13, 'sunset', 'Split Bunker', ['ladoo', 'phataka', 'samosa', 'chappal', 'ladoo'], (B, M) => {
    const b1 = bay(775, G, 104, 96, 'stone', 'stone', 'scout');
    const b2 = bay(1015, G, 104, 96, 'stone', 'stone', 'boss');
    B.push(...b1.blocks, ...b2.blocks, box('clay', 895, G, 54, 56, 'pot'), box('tnt', 895, G - 56, 58, 58));
    M.push(...b1.monkeys, ...b2.monkeys, monkey(775, b1.topY, 'scout'));
  }),
  makeLevel(14, 'sunset', 'Minaret Bridge', ['phataka', 'samosa', 'ladoo', 'chappal', 'samosa'], (B, M) => {
    const l = bay(770, G, 94, 110, 'stone', 'wood', 'scout');
    const r = bay(1010, G, 94, 110, 'stone', 'wood', 'scout');
    B.push(...l.blocks, ...r.blocks, box('wood', 890, l.topY, 170, 24), box('tnt', 890, l.topY - 24, 58, 58));
    M.push(...l.monkeys, ...r.monkeys, monkey(890, G, 'boss'));
  }),
  makeLevel(15, 'sunset', 'Sunset Citadel', ['samosa', 'phataka', 'ladoo', 'phataka', 'chappal'], (B, M) => {
    const b1 = bay(780, G, 100, 96, 'stone', 'wood', 'scout');
    const b2 = bay(930, G, 116, 96, 'stone', 'stone', 'boss');
    const b3 = bay(930, b2.topY, 92, 84, 'wood', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, ...b3.blocks, box('tnt', 1065, G, 62, 62), box('clay', 780, b1.topY, 48, 50, 'pot'));
    M.push(...b1.monkeys, ...b2.monkeys, ...b3.monkeys, monkey(1065, G - 62, 'scout'));
  }),

  // --- DISTRICT 4: ROYAL HAVELI FORT (Dusk) ---
  makeLevel(16, 'dusk', 'Courtyard Gate', ['samosa', 'ladoo', 'phataka', 'chappal', 'samosa'], (B, M) => {
    B.push(box('stone', 710, G, 36, 130), box('tnt', 765, G, 58, 58));
    const b1 = bay(885, G, 116, 100, 'stone', 'wood', 'boss');
    const b2 = bay(1040, G, 96, 100, 'wood', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks);
    M.push(...b1.monkeys, ...b2.monkeys, monkey(885, b1.topY, 'scout'));
  }),
  makeLevel(17, 'dusk', 'Triple Vault', ['phataka', 'ladoo', 'samosa', 'phataka', 'chappal'], (B, M) => {
    const b1 = bay(750, G, 90, 96, 'stone', 'wood', 'scout');
    const b2 = bay(895, G, 96, 96, 'stone', 'stone', 'boss');
    const b3 = bay(1040, G, 90, 96, 'stone', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, ...b3.blocks, box('tnt', 895, b2.topY, 60, 60));
    M.push(...b1.monkeys, ...b2.monkeys, ...b3.monkeys, monkey(1040, b3.topY, 'scout'));
  }),
  makeLevel(18, 'dusk', 'Sky Fortress', ['samosa', 'phataka', 'ladoo', 'samosa', 'phataka'], (B, M) => {
    const b1 = bay(860, G, 136, 104, 'stone', 'stone', 'boss');
    const b2 = bay(860, b1.topY, 110, 92, 'wood', 'wood', 'scout');
    const b3 = bay(860, b2.topY, 84, 78, 'clay', 'wood', 'scout');
    B.push(...b1.blocks, ...b2.blocks, ...b3.blocks, box('tnt', 740, G, 60, 60), box('tnt', 980, G, 60, 60));
    M.push(...b1.monkeys, ...b2.monkeys, ...b3.monkeys);
  }),
  makeLevel(19, 'dusk', 'Double Boss Keep', ['phataka', 'samosa', 'ladoo', 'phataka', 'samosa', 'chappal'], (B, M) => {
    const b1 = bay(785, G, 110, 102, 'stone', 'stone', 'boss');
    const b2 = bay(995, G, 110, 102, 'stone', 'stone', 'boss');
    B.push(...b1.blocks, ...b2.blocks, box('tnt', 890, G, 64, 64), box('wood', 890, b1.topY, 170, 22));
    M.push(...b1.monkeys, ...b2.monkeys, monkey(890, b1.topY - 22, 'scout'));
  }),
  makeLevel(20, 'dusk', 'Royal Mango Throne', ['phataka', 'samosa', 'ladoo', 'phataka', 'samosa', 'chappal'], (B, M) => {
    const l = bay(750, G, 94, 100, 'stone', 'wood', 'scout');
    const c = bay(905, G, 126, 108, 'stone', 'stone', 'boss');
    const cTop = bay(905, c.topY, 96, 86, 'wood', 'wood', 'boss');
    const r = bay(1060, G, 94, 100, 'stone', 'wood', 'scout');
    B.push(...l.blocks, ...c.blocks, ...cTop.blocks, ...r.blocks, box('tnt', 750, l.topY, 58, 58), box('tnt', 1060, r.topY, 58, 58));
    M.push(...l.monkeys, ...c.monkeys, ...cTop.monkeys, ...r.monkeys);
  }),
];

const out = new URL('../public/games/monkey-mango-siege/data/levels.json', import.meta.url);
fs.mkdirSync(new URL('./', out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ version: 1, levels }, null, 2) + '\n');
console.log(`Generated ${levels.length} Monkey Mango Siege levels`);
