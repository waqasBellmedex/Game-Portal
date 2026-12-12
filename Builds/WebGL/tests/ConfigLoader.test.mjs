import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTestData } from "./testHelpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("TASK-001 ConfigLoader: loads 20 stages, 4 zones, 6 weapons, 5 barrels, 4 enemies, 4 bosses, 12 achievements", () => {
  const data = loadTestData();
  assert.equal(data.zones.length, 4);
  assert.equal(data.stages.length, 20);
  assert.equal(data.weapons.length, 6);
  assert.equal(data.barrels.length, 5);
  assert.equal(data.enemies.length, 4);
  assert.equal(data.bosses.length, 4);
  assert.equal(data.achievements.length, 12);
  assert.equal(data.weaponMap["WPN-001"].unlockCredits, 0);
  assert.equal(data.bossMap["BOSS-004"].overlordHp, 18500);
});

test("TASK-001 Pure Core Decoupling: zero browser, DOM, Three, or UnityEngine refs in Core", () => {
  const coreRoot = path.resolve(__dirname, "../src/core");
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  for (const file of walk(coreRoot)) {
    const clean = fs
      .readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.equal(
      /\b(window|document|three|UnityEngine)\b/i.test(clean),
      false,
      `${file} must stay pure`
    );
  }
});
