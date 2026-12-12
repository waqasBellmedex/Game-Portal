import test from "node:test";
import assert from "node:assert/strict";
import { loadTestData } from "./testHelpers.mjs";
import { ThrowPlanner } from "../src/core/simulation/ThrowPlanner.mjs";
import { evalQuadraticBezier } from "../src/core/simulation/CurveMath.mjs";

test("TASK-003 ThrowSimulation: straight throw vs curved Bézier clamping and cancel", () => {
  const data = loadTestData();
  const planner = new ThrowPlanner(data.balance, false); // Unity bottom-up reference coords (1080x1920)

  // 1. Tap straight (< 35px pull)
  planner.onPointerDown({ pointerId: 1, x: 540, y: 400, viewportHeight: 1920 });
  const straight = planner.onPointerUp({
    pointerId: 1,
    x: 540,
    y: 390,
    viewportHeight: 1920,
  });
  assert.equal(straight.action, "fire");
  assert.equal(straight.trajectory.throwType, "Straight");
  assert.equal(straight.trajectory.rimAngleDeg, 0);
  assert.equal(straight.trajectory.p2.x, 0);

  // 2. Curved throw: drag down 100px & left 220px -> +48 deg right curve
  planner.onPointerDown({ pointerId: 1, x: 540, y: 500, viewportHeight: 1920 });
  const move = planner.onPointerMove({
    pointerId: 1,
    x: 320,
    y: 400,
    viewportHeight: 1920,
    curveMult: 1.2,
  });
  assert.equal(move.state, "AimingCurve");
  assert.equal(move.trajectory.previewPoints.length, 10);
  const curved = planner.onPointerUp({
    pointerId: 1,
    x: 320,
    y: 400,
    viewportHeight: 1920,
    curveMult: 1.2,
  });
  assert.equal(curved.action, "fire");
  assert.equal(curved.trajectory.throwType, "Curved");
  assert.equal(curved.trajectory.steer, 1.0);
  assert.equal(curved.trajectory.rimAngleDeg, 48.0);
  const mid = evalQuadraticBezier(
    curved.trajectory.p0,
    curved.trajectory.p1,
    curved.trajectory.p2,
    0.5
  );
  assert.ok(mid.x > 0.5, "Control point curves blade strongly to the right");

  // 3. Extreme drag left 500px clamps strictly at +48 deg
  planner.onPointerDown({ pointerId: 1, x: 600, y: 500, viewportHeight: 1920 });
  const clamped = planner.onPointerUp({
    pointerId: 1,
    x: 100,
    y: 350,
    viewportHeight: 1920,
  });
  assert.equal(clamped.trajectory.steer, 1.0);
  assert.equal(clamped.trajectory.rimAngleDeg, 48.0);

  // 4. Drag down >= 35px, then pull back < 15px cancels cleanly
  planner.onPointerDown({ pointerId: 1, x: 540, y: 500, viewportHeight: 1920 });
  planner.onPointerMove({ pointerId: 1, x: 400, y: 420, viewportHeight: 1920 });
  const backMove = planner.onPointerMove({
    pointerId: 1,
    x: 540,
    y: 490, // pullDown = 10 < 15px
    viewportHeight: 1920,
  });
  assert.equal(backMove.state, "Canceled");
  const canceled = planner.onPointerUp({
    pointerId: 1,
    x: 540,
    y: 490,
    viewportHeight: 1920,
  });
  assert.equal(canceled.action, "cancel");

  // 5. Focus loss mid-drag cancels cleanly without firing
  planner.onPointerDown({ pointerId: 1, x: 540, y: 500, viewportHeight: 1920 });
  planner.onPointerMove({ pointerId: 1, x: 420, y: 400, viewportHeight: 1920 });
  assert.equal(planner.onFocusLost(), true);
  assert.equal(
    planner.onPointerUp({ pointerId: 1, x: 420, y: 400, viewportHeight: 1920 }).action,
    "none"
  );
});
