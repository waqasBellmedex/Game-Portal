import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PrismBreakerEngine,
  sanitizeSave,
  FIELD_W,
  HAZARD_Y,
  MIN_VY_RATIO,
} from '../src/core/PrismBreakerEngine.js';

const stagesDoc = JSON.parse(
  fs.readFileSync(new URL('../data/stages.json', import.meta.url), 'utf8')
);
const stages = stagesDoc.stages;

test('EC-4: All 40 stages have valid non-empty brick grids inside bounds', () => {
  assert.equal(stages.length, 40);
  for (const st of stages) {
    assert.ok(st.bricks.length >= 4, `Stage ${st.id} has too few bricks`);
    for (const b of st.bricks) {
      assert.ok(b.row >= 0 && b.row < st.rows);
      assert.ok(b.col >= 0 && b.col < st.cols);
      assert.ok(b.hp >= 1 && b.hp <= 3);
    }
  }
});

test('EC-1 & EC-2: Sub-stepped physics breaks bricks without tunneling and clamps horizontal loops', () => {
  const engine = new PrismBreakerEngine(stages);
  assert.equal(engine.status, 'ready');
  assert.equal(engine.launchBall(-0.02), true); // almost horizontal launch!
  assert.ok(Math.abs(engine.ball.vy) >= MIN_VY_RATIO * engine.ball.speed - 0.1);

  const initialBricks = engine.remainingBricks;
  let hitCount = 0;
  for (let i = 0; i < 300; i++) {
    // Keep paddle centered under ball so it doesn't lose during test
    engine.setPaddleX(engine.ball.x);
    const ev = engine.step(1 / 60);
    hitCount += ev.brickHits.length;
    if (engine.status === 'playing') {
      assert.ok(
        Math.abs(engine.ball.vy) >= MIN_VY_RATIO * engine.ball.speed - 0.5,
        'Vertical velocity clamped to avoid infinite horizontal bounce'
      );
      assert.ok(engine.ball.x >= 0 && engine.ball.x <= FIELD_W);
    }
  }
  assert.ok(hitCount >= 1, 'Ball should hit at least 1 brick');
  assert.ok(engine.remainingBricks < initialBricks || engine.score > 0);
});

test('EC-3 & EC-7: Bottom hazard triggers Game Over and locks further simulation', () => {
  const engine = new PrismBreakerEngine(stages);
  engine.launchBall();
  // Move paddle away and place ball heading down near hazard
  engine.setPaddleX(40);
  engine.ball.x = 300;
  engine.ball.y = HAZARD_Y - 12;
  engine.ball.vx = 0;
  engine.ball.vy = 350;

  const ev = engine.step(1 / 30);
  assert.equal(ev.lost, true);
  assert.equal(engine.status, 'lost');

  // Further step does nothing (EC-7)
  const ev2 = engine.step(1 / 30);
  assert.equal(ev2.lost, false);
  assert.equal(ev2.won, false);
});

test('EC-6: Corrupt save data falls back safely to Stage 1', () => {
  const s = sanitizeSave({ unlockedStage: 999, bestScores: { '1': 'bad', '2': 500 }, muted: 'yes' }, 40);
  assert.equal(s.unlockedStage, 40);
  assert.deepEqual(s.bestScores, { '2': 500 });
  assert.equal(s.muted, false);

  const sNull = sanitizeSave(null, 40);
  assert.equal(sNull.unlockedStage, 1);
});
