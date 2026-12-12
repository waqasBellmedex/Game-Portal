import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateGameData } from "../src/core/config/ConfigLoader.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");

let cached = null;
export function loadTestData() {
  if (cached) return cached;
  const readJson = (name) =>
    JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), "utf8"));
  cached = validateGameData({
    balance: readJson("BalanceConfig.json"),
    blades: readJson("Blades.json"),
    bosses: readJson("Bosses.json"),
    stages: readJson("Stages.json"),
    achievements: readJson("Achievements.json"),
  });
  return cached;
}
