import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CarouselJamEngine } from "../src/core/CarouselJamEngine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("Pure Core Decoupling: zero DOM/browser/Three refs in Core", () => {
  const coreRoot = path.resolve(__dirname, "../src/core");
  for (const name of fs.readdirSync(coreRoot)) {
    const clean = fs
      .readFileSync(path.join(coreRoot, name), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.equal(/\b(window|document|three)\b/i.test(clean), false, `${name} must stay pure`);
  }
});

test("Blocked vs Unblocked lot exit raycast works accurately", () => {
  const eng = new CarouselJamEngine({ rng: () => 0.25 });
  eng.startLevel(1);
  // In Level 1, veh_1 (r=0,c=1,dir=L) has clear path left
  assert.equal(eng.isVehicleUnblocked(eng.lotVehicles[0]), true);
  // Tap blocked car fails cleanly
  const blockedCar = eng.lotVehicles.find((v) => !eng.isVehicleUnblocked(v));
  if (blockedCar) {
    assert.equal(eng.tapVehicle(blockedCar.id).ok, false);
  }
});

test("Rotating Carousel boards matching passengers at Front Zone & departs full car", () => {
  const eng = new CarouselJamEngine({ rng: () => 0.1 });
  eng.startLevel(1);
  eng.lotVehicles = [
    { id: "c1", r: 0, c: 0, len: 2, dir: "L", type: "car", color: "blue", capacity: 4, seatsFilled: 0, cells: [[0,0],[0,1]] },
  ];
  eng.leftQueue = [];
  eng.rightQueue = [];
  eng.carousel = [
    { id: 1, color: "blue", angle: 0.0 },
    { id: 2, color: "blue", angle: 0.1 },
    { id: 3, color: "blue", angle: -0.1 },
    { id: 4, color: "blue", angle: 0.2 },
  ];

  const startCoins = eng.coins;
  const tap = eng.tapVehicle("c1");
  assert.equal(tap.ok, true);
  assert.equal(eng.status, "victory");
  assert.equal(eng.coins, startCoins + 40);
});

test("Mission Failed triggers ONLY when 0 spare bays remain AND no passenger matches; spare bay keeps playing", () => {
  const eng = new CarouselJamEngine({ rng: () => 0.2 });
  eng.startLevel(1);
  eng.openBays = 2;
  eng.leftQueue = ["purple"];
  eng.rightQueue = ["purple"];
  eng.carousel = [{ id: 1, color: "purple", angle: 0 }];
  eng.lotVehicles = [
    { id: "v1", r: 0, c: 0, len: 2, dir: "L", type: "car", color: "red", capacity: 4, seatsFilled: 0, cells: [[0,0],[0,1]] },
    { id: "v2", r: 1, c: 0, len: 2, dir: "L", type: "car", color: "green", capacity: 4, seatsFilled: 0, cells: [[1,0],[1,1]] },
    { id: "v3", r: 2, c: 0, len: 2, dir: "L", type: "car", color: "purple", capacity: 4, seatsFilled: 0, cells: [[2,0],[2,1]] },
  ];

  // Put 1st non-matching car -> 1 spare bay left -> MUST keep playing!
  assert.equal(eng.tapVehicle("v1").ok, true);
  assert.equal(eng.status, "playing");

  // Put 2nd non-matching car -> 0 spare bays left & only purple passengers -> MISSION FAILED!
  assert.equal(eng.tapVehicle("v2").ok, true);
  assert.equal(eng.status, "failed");
});

test("All levels have zero overlapping lot vehicle cells", () => {
  for (let lvl = 1; lvl <= 6; lvl++) {
    const eng = new CarouselJamEngine({ rng: () => 0.3 });
    eng.startLevel(lvl);
    const seen = new Set();
    for (const v of eng.lotVehicles) {
      for (const [r, c] of v.cells) {
        assert.equal(r >= 0 && r < 6 && c >= 0 && c < 8, true, `Level ${lvl} OOB at ${r},${c}`);
        const k = `${r},${c}`;
        assert.equal(seen.has(k), false, `Level ${lvl} overlap at ${k}`);
        seen.add(k);
      }
    }
  }
});
