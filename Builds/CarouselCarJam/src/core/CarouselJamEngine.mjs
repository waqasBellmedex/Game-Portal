/**
 * Pure Carousel Car Jam Simulation Engine (`CarouselCarJam.Core`):
 * - 6x6 directional parking lot with exit raycast check
 * - Waiting Boarding Bays (`4..6`)
 * - Twin-side (Left + Right) passenger queues feeding a rotating 12-slot circular carousel
 * - Front Boarding Zone matching parked bay vehicles
 * - Strict Mission Failed deadlock detection + SHUFFLE / EXTRA BAY / VIP power-ups
 */
import { COLORS, LOT_SIZE, getLevelConfig } from "./Levels.mjs";

export const CAROUSEL_SLOTS = 12;
// Slot angles in radians: 0 is bottom-front (+Z facing bays), PI is top, -PI/2 is Left Gate, +PI/2 is Right Gate
const BOARDING_ZONE_MIN = -0.42;
const BOARDING_ZONE_MAX = 0.42;

function normalizeAngle(a) {
  let res = a % (Math.PI * 2);
  if (res > Math.PI) res -= Math.PI * 2;
  if (res < -Math.PI) res += Math.PI * 2;
  return res;
}

export class CarouselJamEngine {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.level = 1;
    this.coins = 150;
    this.maxBays = 6;
    this.openBays = 4;
    this.bayVehicles = []; // Array of vehicle or null (len = maxBays)
    this.lotVehicles = [];
    this.leftQueue = [];
    this.rightQueue = [];
    this.carousel = []; // { id, color, angle }
    this.nextPid = 1;
    this.rotationSpeed = 0.78; // rad/s
    this.feedTimer = 0;
    this.status = "playing"; // "playing" | "victory" | "failed"
    this.failReason = "";
    this.vipMode = false;
  }

  startLevel(levelNum = 1) {
    const cfg = getLevelConfig(levelNum, this.rng);
    this.level = cfg.level;
    this.openBays = cfg.initialBays;
    this.bayVehicles = Array(this.maxBays).fill(null);
    this.lotVehicles = cfg.vehicles;
    this.leftQueue = cfg.leftQueue;
    this.rightQueue = cfg.rightQueue;
    this.carousel = [];
    this.feedTimer = 0;
    this.status = "playing";
    this.failReason = "";
    this.vipMode = false;

    // Seed initial 6 passengers on the circle from both Left & Right gates
    for (let i = 0; i < 3; i++) {
      if (this.leftQueue.length) {
        this.carousel.push({
          id: this.nextPid++,
          color: this.leftQueue.shift(),
          angle: -Math.PI * 0.5 + i * 0.45,
        });
      }
      if (this.rightQueue.length) {
        this.carousel.push({
          id: this.nextPid++,
          color: this.rightQueue.shift(),
          angle: Math.PI * 0.5 + i * 0.45,
        });
      }
    }

    this._evaluateStatus();
    return cfg;
  }

  isVehicleUnblocked(vehicle) {
    const occupied = new Set();
    for (const v of this.lotVehicles) {
      if (v.id === vehicle.id) continue;
      for (const [r, c] of v.cells) {
        occupied.add(`${r},${c}`);
      }
    }

    const dr = vehicle.dir === "U" ? -1 : vehicle.dir === "D" ? 1 : 0;
    const dc = vehicle.dir === "L" ? -1 : vehicle.dir === "R" ? 1 : 0;

    // Start stepping beyond the leading cell in `dir`
    let stepR = dr < 0 ? vehicle.r : dr > 0 ? vehicle.r + (vehicle.dir === "D" ? vehicle.len - 1 : 0) : vehicle.r;
    let stepC = dc < 0 ? vehicle.c : dc > 0 ? vehicle.c + (vehicle.dir === "R" ? vehicle.len - 1 : 0) : vehicle.c;

    while (true) {
      stepR += dr;
      stepC += dc;
      if (stepR < 0 || stepR >= LOT_SIZE || stepC < 0 || stepC >= LOT_SIZE) {
        return true; // Clear path out of the lot!
      }
      if (occupied.has(`${stepR},${stepC}`)) {
        return false;
      }
    }
  }

  findEmptyBayIndex() {
    for (let i = 0; i < this.openBays; i++) {
      if (this.bayVehicles[i] === null) return i;
    }
    return -1;
  }

  tapVehicle(vehicleId) {
    if (this.status !== "playing") return { ok: false, reason: "not_playing" };
    const idx = this.lotVehicles.findIndex((v) => v.id === vehicleId);
    if (idx === -1) return { ok: false, reason: "not_found" };

    const vehicle = this.lotVehicles[idx];
    const bypassBlock = this.vipMode;
    if (!bypassBlock && !this.isVehicleUnblocked(vehicle)) {
      return { ok: false, reason: "blocked", vehicle };
    }

    const bayIdx = this.findEmptyBayIndex();
    if (bayIdx === -1) {
      this._evaluateStatus();
      return { ok: false, reason: "bays_full", vehicle };
    }

    if (bypassBlock) this.vipMode = false;

    this.lotVehicles.splice(idx, 1);
    this.bayVehicles[bayIdx] = vehicle;

    // Immediate boarding check if a matching passenger is already in the front zone
    const boarded = this._processBoarding();
    this._evaluateStatus();

    return { ok: true, vehicle, bayIdx, boarded };
  }

  step(dt) {
    if (this.status !== "playing") return { boarded: [], departed: [] };

    // Rotate all passengers around the carousel
    for (const p of this.carousel) {
      p.angle = normalizeAngle(p.angle + this.rotationSpeed * dt);
    }

    // Feed new passengers from Left (-PI/2) and Right (+PI/2) gates
    this.feedTimer += dt;
    if (this.feedTimer >= 0.65 && this.carousel.length < CAROUSEL_SLOTS) {
      this.feedTimer = 0;
      const canSpawnNear = (targetAngle) =>
        this.carousel.every((p) => Math.abs(normalizeAngle(p.angle - targetAngle)) > 0.42);

      if (this.leftQueue.length > 0 && canSpawnNear(-Math.PI * 0.5)) {
        this.carousel.push({
          id: this.nextPid++,
          color: this.leftQueue.shift(),
          angle: -Math.PI * 0.5,
        });
      }
      if (this.carousel.length < CAROUSEL_SLOTS && this.rightQueue.length > 0 && canSpawnNear(Math.PI * 0.5)) {
        this.carousel.push({
          id: this.nextPid++,
          color: this.rightQueue.shift(),
          angle: Math.PI * 0.5,
        });
      }
    }

    const result = this._processBoarding();
    this._evaluateStatus();
    return result;
  }

  _processBoarding() {
    const boarded = [];
    const departed = [];

    for (let i = this.carousel.length - 1; i >= 0; i--) {
      const p = this.carousel[i];
      if (p.angle < BOARDING_ZONE_MIN || p.angle > BOARDING_ZONE_MAX) continue;

      // Find a parked bay car matching this passenger's color
      let targetBay = -1;
      for (let b = 0; b < this.openBays; b++) {
        const v = this.bayVehicles[b];
        if (v && v.color === p.color && v.seatsFilled < v.capacity) {
          targetBay = b;
          break;
        }
      }
      if (targetBay === -1) continue;

      const v = this.bayVehicles[targetBay];
      v.seatsFilled++;
      this.carousel.splice(i, 1);
      boarded.push({ passenger: p, vehicle: v, bayIdx: targetBay });

      if (v.seatsFilled >= v.capacity) {
        this.bayVehicles[targetBay] = null;
        this.coins += v.type === "van" ? 60 : 40;
        departed.push({ vehicle: v, bayIdx: targetBay });
      }
    }

    return { boarded, departed };
  }

  useShuffle() {
    if (this.status !== "playing" || this.coins < 30 || this.lotVehicles.length === 0) {
      return { ok: false };
    }
    this.coins -= 30;
    const dirs = ["U", "D", "L", "R"];
    for (const v of this.lotVehicles) {
      const isH = v.dir === "L" || v.dir === "R";
      v.dir = isH ? (this.rng() < 0.5 ? "L" : "R") : (this.rng() < 0.5 ? "U" : "D");
    }
    void dirs;
    this._evaluateStatus();
    return { ok: true };
  }

  useExtraBay() {
    if (this.status !== "playing" || this.openBays >= this.maxBays || this.coins < 50) {
      return { ok: false };
    }
    this.coins -= 50;
    this.openBays++;
    this._evaluateStatus();
    return { ok: true, openBays: this.openBays };
  }

  useVip() {
    if (this.status !== "playing" || this.coins < 40) return { ok: false };
    if (this.findEmptyBayIndex() === -1) return { ok: false };
    this.coins -= 40;
    this.vipMode = true;
    return { ok: true };
  }

  _canAnyCarouselOrQueuePassengerBoard() {
    const parkedColors = new Set();
    for (let b = 0; b < this.openBays; b++) {
      const v = this.bayVehicles[b];
      if (v && v.seatsFilled < v.capacity) parkedColors.add(v.color);
    }
    if (parkedColors.size === 0) return false;

    for (const p of this.carousel) {
      if (parkedColors.has(p.color)) return true;
    }
    for (const c of this.leftQueue) {
      if (parkedColors.has(c)) return true;
    }
    for (const c of this.rightQueue) {
      if (parkedColors.has(c)) return true;
    }
    return false;
  }

  _evaluateStatus() {
    const anyInBays = this.bayVehicles.some((v) => v !== null);
    const totalPassLeft =
      this.carousel.length + this.leftQueue.length + this.rightQueue.length;

    if (this.lotVehicles.length === 0 && !anyInBays && totalPassLeft === 0) {
      this.status = "victory";
      return;
    }

    const hasSpareBay = this.findEmptyBayIndex() !== -1;

    // Edge Case 1: Zero spare bays left AND no passenger on carousel/queues matches any parked bay car
    if (!hasSpareBay && !this._canAnyCarouselOrQueuePassengerBoard()) {
      this.status = "failed";
      this.failReason = "No spare parking bays left and no matching passengers!";
      return;
    }

    // Edge Case 2: Lot Deadlock (no unblocked cars in lot AND parked bay cars cannot clear)
    if (
      this.lotVehicles.length > 0 &&
      !this.lotVehicles.some((v) => this.isVehicleUnblocked(v)) &&
      !this._canAnyCarouselOrQueuePassengerBoard()
    ) {
      this.status = "failed";
      this.failReason = "Parking lot is deadlocked — no exits open!";
      return;
    }

    this.status = "playing";
  }
}
