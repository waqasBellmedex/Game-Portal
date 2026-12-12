import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateLegionData } from "../src/core/config/ConfigLoader.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");

let cached = null;
export function loadTestData() {
  if (cached) return cached;
  const readJson = (name) =>
    JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), "utf8"));
  cached = validateLegionData({
    balance: readJson("BalanceConfig.json"),
    weaponsData: readJson("Weapons.json"),
    bossesData: readJson("Bosses.json"),
    stagesData: readJson("Stages.json"),
    achievements: readJson("Achievements.json"),
  });
  return cached;
}
