import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  HelixEngine,
  sanitizeSave,
  normalizeAngle,
  FIREBALL_STREAK,
  RING_HALF_THICK,
  BALL_RADIUS,
} from '../src/core/HelixEngine.js';

const levelsDoc = JSON.parse(
  fs.readFileSync(new URL('../data/levels.json', import.meta.url), 'utf8')
);
const levels = levelsDoc.levels;

test('EC-3: All 30 levels have valid sectors and >= 2 contiguous gap sectors per ring', () => {
  assert.equal(levels.length, 30);
  for (const lvl of levels) {
    assert.ok(lvl.rings.length >= 18);
    for (const r of lvl.rings) {
      assert.equal(r.sectors.length, 12);
      const hasGap = r.sectors.some((s, idx) => s === 0 && r.sectors[(idx + 1) % 12] === 0);
      assert.equal(hasGap, true, `Level ${lvl.id} ring ${r.index} missing 2-sector gap`);
    }
  }
});

test('EC-2: Angle normalization wraps cleanly across 0/2PI seam', () => {
  assert.ok(Math.abs(normalizeAngle(-0.1) - (Math.PI * 2 - 0.1)) < 1e-6);
  assert.ok(Math.abs(normalizeAngle(Math.PI * 4 + 0.5) - 0.5) < 1e-6);
});

test('EC-1 & EC-4: Swept Y-collision activates Fireball at 3-gap streak and shatters danger ring', () => {
  const customLevel = {
    id: 1,
    theme: 'Test',
    safeColor: '#06B6D4',
    accentColor: '#3B82F6',
    pillarColor: '#0F172A',
    gravity: 25,
    bounceVelocity: 8,
    ringSpacing: 2.5,
    rings: [
      { index: 0, sectors: new Array(12).fill(0), spinSpeed: 0 },
      { index: 1, sectors: new Array(12).fill(0), spinSpeed: 0 },
      { index: 2, sectors: new Array(12).fill(0), spinSpeed: 0 },
      { index: 3, sectors: new Array(12).fill(2), spinSpeed: 0 }, // all danger!
    ],
  };

  const engine = new HelixEngine([customLevel]);
  engine.ballY = 1.0;
  let shatteredDanger = false;
  for (let i = 0; i < 120 && !shatteredDanger; i++) {
    const evs = engine.step(1 / 60);
    for (const ev of evs) {
      if (ev.type === 'shatter' && ev.wasDanger) shatteredDanger = true;
    }
  }
  assert.equal(shatteredDanger, true);
  assert.equal(engine.status, 'playing');
  assert.equal(engine.isFireball, false);
  assert.equal(engine.streak, 0);
});

test('EC-6 & EC-7: Danger hit locks simulation to lost and corrupt save falls back safely', () => {
  const dangerLevel = {
    id: 1,
    theme: 'Test',
    safeColor: '#06B6D4',
    accentColor: '#3B82F6',
    pillarColor: '#0F172A',
    gravity: 25,
    bounceVelocity: 8,
    ringSpacing: 2.5,
    rings: [{ index: 0, sectors: new Array(12).fill(2), spinSpeed: 0 }],
  };
  const engine = new HelixEngine([dangerLevel]);
  engine.ballY = RING_HALF_THICK + BALL_RADIUS + 0.05;
  engine.ballVy = -10;
  const evs = engine.step(1 / 30);
  assert.equal(evs[0].type, 'lose');
  assert.equal(engine.status, 'lost');
  assert.equal(engine.step(1 / 30).length, 0);

  const s = sanitizeSave({ level: 999, bestScore: -10, muted: 'bad' }, 30);
  assert.equal(s.level, 30);
  assert.equal(s.bestScore, 0);
  assert.equal(s.muted, false);
});
