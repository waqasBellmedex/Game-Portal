import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeOpenWoodDegrees } from "../src/core/config/ConfigLoader.mjs";
import { loadTestData } from "./testHelpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("TASK-001 ConfigLoader: loads 25 stages, 10 blades, 5 bosses, 12 achievements cleanly", () => {
  const data = loadTestData();
  assert.equal(data.blades.length, 10);
  assert.equal(data.bosses.length, 5);
  assert.equal(data.chapters.length, 5);
  assert.equal(data.stages.length, 25);
  assert.equal(data.achievements.length, 12);
  assert.equal(data.bladeMap["BLADE-001"].unlockDinars, 0);
  assert.equal(data.bossMap["ENEMY-005"].baseHp, 24);
  assert.equal(data.stageMap["LVL-005"].bossId, "ENEMY-001");
});

test("TASK-001 StageSolvability: every stage LVL-001..025 has >= 126° open wood", () => {
  const data = loadTestData();
  for (const stage of data.stages) {
    const openDeg = computeOpenWoodDegrees(stage, data.balance.combat.baseHitArcDeg);
    assert.ok(
      openDeg >= 126.0,
      `${stage.id} open wood ${openDeg.toFixed(1)}° must be >= 126°`
    );
  }
});

test("TASK-001 StageSolvability: All Core modules stay 100% decoupled from browser/Unity/DOM globals", () => {
  const coreRoot = path.resolve(__dirname, "../src/core");
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  for (const file of walk(coreRoot)) {
    const cleanCode = fs
      .readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.equal(
      /\b(window|document|three|UnityEngine)\b/i.test(cleanCode),
      false,
      `${file} must not reference browser/DOM/engine globals`
    );
  }
});
