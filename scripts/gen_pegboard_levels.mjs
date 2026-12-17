import fs from 'node:fs';
import {
  applyMoveToBands,
  atomicEdges,
  bandsMatchGoal,
  dedupeEdges,
  listLegalMoves,
  sameEdgeSets,
} from '../public/games/tactile-pegboard-3d/src/core/PegEngine.js';

// Deterministic level generator: every goal is built by applying real legal moves to the
// start board, so each level is solvable in <= parMoves by construction.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLORS = ['coral', 'blue', 'green'];
const K = [1, 1, 2, 2, 3, 3, 3, 3, 4, 4, 5, 5, 4, 4, 5, 5, 6, 6, 5, 6, 6, 7, 7, 8];

function spec(id) {
  const grid = id <= 6 ? 4 : id <= 18 ? 5 : 6;
  const nBands = id <= 6 ? 1 : id <= 21 ? 2 : 3;
  const blockedCount = id <= 12 ? 0 : id <= 18 ? 2 + Math.floor((id - 13) / 2) : 3 + Math.floor((id - 19) / 2);
  return { grid, nBands, blockedCount, k: K[id - 1] };
}

function buildLevel(id, rng) {
  const { grid, nBands, blockedCount, k } = spec(id);
  const total = grid * grid;
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  for (let attempt = 0; attempt < 5000; attempt++) {
    const pegs = Array.from({ length: total }, (_, i) => i);
    const blocked = [];
    while (blocked.length < blockedCount) {
      const p = pick(pegs);
      if (!blocked.includes(p)) blocked.push(p);
    }
    blocked.sort((a, b) => a - b);
    const free = pegs.filter((p) => !blocked.includes(p));
    const ctx = { grid, blocked: new Set(blocked) };

    const start = [];
    for (let b = 0; b < nBands; b++) {
      let a = pick(free);
      let c = pick(free);
      // Prefer start segments with grid distance >= 2 so bands are easy to grab & stretch
      for (let t = 0; t < 20; t++) {
        a = pick(free);
        c = pick(free);
        const dist = Math.hypot((a % grid) - (c % grid), Math.floor(a / grid) - Math.floor(c / grid));
        if (c !== a && dist >= 2) break;
      }
      if (c === a) continue;
      start.push({ color: COLORS[b], edges: dedupeEdges([[a, c]]), anchors: [a, c].sort((x, y) => x - y) });
    }
    if (start.length !== nBands) continue;

    let cur = start;
    const solution = [];
    for (let i = 0; i < k; i++) {
      const bi = i < nBands ? i : Math.floor(rng() * nBands);
      // Pure stretch (split) solutions so players never need to detach start anchor pegs
      const prevAtomic = atomicEdges(cur[bi].edges, grid);
      const splits = listLegalMoves(cur, ctx).filter((m) => {
        if (m.band !== bi || m.type !== 'split') return false;
        const r = applyMoveToBands(cur, m, ctx);
        return r.ok && !sameEdgeSets(atomicEdges(r.bands[bi].edges, grid), prevAtomic);
      });
      if (splits.length === 0) break;
      const m = pick(splits);
      const norm = {
        type: 'split',
        band: m.band,
        a: Math.min(m.a, m.b),
        b: Math.max(m.a, m.b),
        peg: m.peg,
      };
      const r = applyMoveToBands(cur, norm, ctx);
      if (!r.ok) break;
      cur = r.bands;
      solution.push(norm);
    }
    if (solution.length !== k) continue;
    if (cur.some((bd, i) => sameEdgeSets(atomicEdges(bd.edges, grid), atomicEdges(start[i].edges, grid)))) continue;

    return {
      id,
      grid,
      blocked,
      timeLimit: Math.min(95, Math.max(55, 50 + 6 * k)),
      parMoves: k,
      bands: start.map((s, i) => ({
        color: s.color,
        anchors: s.anchors,
        start: s.edges,
        goal: cur[i].edges,
      })),
      solution,
    };
  }
  throw new Error(`Could not build level ${id}`);
}

const rng = mulberry32(20261217);
const levels = [];
for (let id = 1; id <= 24; id++) levels.push(buildLevel(id, rng));

const out = new URL('../public/games/tactile-pegboard-3d/data/levels.json', import.meta.url);
fs.mkdirSync(new URL('./', out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ version: 1, levels }, null, 2) + '\n');

// Self-check: replay every solution
for (const lvl of levels) {
  let bands = lvl.bands.map((b) => ({ color: b.color, edges: dedupeEdges(b.start) }));
  const ctx = { grid: lvl.grid, blocked: new Set(lvl.blocked) };
  for (const m of lvl.solution) {
    const r = applyMoveToBands(bands, m, ctx);
    if (!r.ok) throw new Error(`Level ${lvl.id}: solution move invalid (${r.reason})`);
    bands = r.bands;
  }
  if (!bandsMatchGoal(bands, lvl)) throw new Error(`Level ${lvl.id}: solution does not reach goal`);
}
console.log(`Generated ${levels.length} Stretch Pegboard levels`);
