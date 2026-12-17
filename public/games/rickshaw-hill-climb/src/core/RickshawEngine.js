export const PX_PER_METER = 18;
export const GRAVITY = 940;
export const MAX_UPGRADE_LVL = 10;
export const UPGRADE_COSTS = [100, 200, 350, 550, 850, 1250, 1800, 2500, 3400, 4500];

export const UPGRADE_DEFS = [
  { key: 'engine', name: 'Engine Speed', desc: 'More climb power & top speed', icon: '⚡' },
  { key: 'tires', name: 'Grip Tires', desc: 'Better traction on steep hills', icon: '⚙️' },
  { key: 'brakes', name: 'Brakes & Tilt', desc: 'Sharper stops & mid-air flips', icon: '🛑' },
  { key: 'suspension', name: 'Suspension', desc: 'Smoother landings & stability', icon: '🌀' },
  { key: 'fuel', name: 'Fuel Tank', desc: 'Drive further per petrol can', icon: '⛽' },
];

export const SKINS = [
  { id: 'classic', name: 'Classic Truck-Art', cost: 0, body: '#16A34A', roof: '#FACC15', accent: '#EF4444' },
  { id: 'peacock', name: 'Royal Peacock', cost: 450, body: '#0284C7', roof: '#34D399', accent: '#F59E0B' },
  { id: 'vip_gold', name: 'Golden VIP', cost: 1100, body: '#D97706', roof: '#FEF08A', accent: '#B91C1C' },
  { id: 'neon_night', name: 'Neon Night Rider', cost: 2200, body: '#7C3AED', roof: '#22D3EE', accent: '#EC4899' },
];

const QUEST_POOL = [
  { id: 'dist_300', type: 'dist', target: 300, reward: 220, label: 'Reach 300m in 1 run' },
  { id: 'coins_25', type: 'coins', target: 25, reward: 200, label: 'Collect 25 coins in 1 run' },
  { id: 'flip_1', type: 'flips', target: 1, reward: 280, label: 'Land 1 Mid-Air Flip' },
  { id: 'fuel_2', type: 'fuel', target: 2, reward: 240, label: 'Grab 2 Petrol Cans' },
  { id: 'dist_600', type: 'dist', target: 600, reward: 380, label: 'Reach 600m in 1 run' },
  { id: 'flip_2', type: 'flips', target: 2, reward: 450, label: 'Land 2 Flips in 1 run' },
  { id: 'turbo_1', type: 'turbo', target: 1, reward: 260, label: 'Drink 1 Chai Turbo' },
  { id: 'dist_1000', type: 'dist', target: 1000, reward: 650, label: 'Cross the 1,000m Finish!' },
];

/**
 * Validates and normalizes persisted save data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {Array<any>} tracks
 */
export function sanitizeSave(raw, tracks) {
  const trackIds = tracks.map((t) => t.id);
  const skinIds = SKINS.map((s) => s.id);
  const defaultUpgrades = { engine: 1, tires: 1, brakes: 1, suspension: 1, fuel: 1 };
  const fallback = {
    version: 1,
    coins: 120,
    upgrades: { ...defaultUpgrades },
    unlockedTracks: [trackIds[0]],
    selectedTrack: trackIds[0],
    unlockedSkins: ['classic'],
    equippedSkin: 'classic',
    bestDistance: {},
    stars: {},
    completedQuests: [],
    muted: false,
  };
  if (!raw || typeof raw !== 'object') return fallback;
  const o = /** @type {Record<string, unknown>} */ (raw);
  const coins =
    typeof o.coins === 'number' && Number.isFinite(o.coins) && o.coins >= 0
      ? Math.floor(o.coins)
      : fallback.coins;

  const upgrades = { ...defaultUpgrades };
  if (o.upgrades && typeof o.upgrades === 'object') {
    const u = /** @type {Record<string, unknown>} */ (o.upgrades);
    for (const key of Object.keys(defaultUpgrades)) {
      if (typeof u[key] === 'number' && Number.isInteger(u[key]) && u[key] >= 1) {
        upgrades[key] = Math.min(MAX_UPGRADE_LVL, u[key]);
      }
    }
  }

  const unlockedTracks = Array.isArray(o.unlockedTracks)
    ? [...new Set([trackIds[0], ...o.unlockedTracks.filter((id) => trackIds.includes(id))])]
    : [trackIds[0]];
  const selectedTrack =
    typeof o.selectedTrack === 'string' && unlockedTracks.includes(o.selectedTrack)
      ? o.selectedTrack
      : trackIds[0];

  const unlockedSkins = Array.isArray(o.unlockedSkins)
    ? [...new Set(['classic', ...o.unlockedSkins.filter((id) => skinIds.includes(id))])]
    : ['classic'];
  const equippedSkin =
    typeof o.equippedSkin === 'string' && unlockedSkins.includes(o.equippedSkin)
      ? o.equippedSkin
      : 'classic';

  /** @type {Record<string, number>} */
  const bestDistance = {};
  if (o.bestDistance && typeof o.bestDistance === 'object') {
    for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (o.bestDistance))) {
      if (trackIds.includes(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        bestDistance[k] = Math.floor(v);
      }
    }
  }

  /** @type {Record<string, number>} */
  const stars = {};
  if (o.stars && typeof o.stars === 'object') {
    for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (o.stars))) {
      if (trackIds.includes(k) && typeof v === 'number' && v >= 1 && v <= 3) {
        stars[k] = Math.floor(v);
      }
    }
  }

  const completedQuests = Array.isArray(o.completedQuests)
    ? o.completedQuests.filter((id) => QUEST_POOL.some((q) => q.id === id))
    : [];

  return {
    version: 1,
    coins,
    upgrades,
    unlockedTracks,
    selectedTrack,
    unlockedSkins,
    equippedSkin,
    bestDistance,
    stars,
    completedQuests,
    muted: typeof o.muted === 'boolean' ? o.muted : false,
  };
}

/**
 * Pure decoupled 2-wheel suspension physics, terrain & progression engine for Rickshaw Hill Climb.
 */
export class RickshawEngine {
  /**
   * @param {Array<any>} tracks
   * @param {unknown} [savedState]
   */
  constructor(tracks, savedState = null) {
    if (!Array.isArray(tracks) || tracks.length === 0) {
      throw new Error('RickshawEngine requires at least 1 track');
    }
    this.tracks = tracks;
    const save = sanitizeSave(savedState, tracks);
    this.coins = save.coins;
    this.upgrades = { ...save.upgrades };
    this.unlockedTracks = [...save.unlockedTracks];
    this.selectedTrackId = save.selectedTrack;
    this.unlockedSkins = [...save.unlockedSkins];
    this.equippedSkin = save.equippedSkin;
    this.bestDistance = { ...save.bestDistance };
    this.stars = { ...save.stars };
    this.completedQuests = [...save.completedQuests];
    this.muted = save.muted;

    this.input = { gas: false, brake: false };
    this.startRun(this.selectedTrackId);
  }

  get track() {
    return this.tracks.find((t) => t.id === this.selectedTrackId) || this.tracks[0];
  }

  get activeQuests() {
    const remaining = QUEST_POOL.filter((q) => !this.completedQuests.includes(q.id));
    return remaining.slice(0, 3);
  }

  getUpgradeCost(key) {
    const lvl = this.upgrades[key] || 1;
    if (lvl >= MAX_UPGRADE_LVL) return null;
    return UPGRADE_COSTS[lvl - 1];
  }

  buyUpgrade(key) {
    const cost = this.getUpgradeCost(key);
    if (cost === null || this.coins < cost) return false;
    this.coins -= cost;
    this.upgrades[key] += 1;
    return true;
  }

  unlockOrSelectTrack(id) {
    const tr = this.tracks.find((t) => t.id === id);
    if (!tr) return false;
    if (this.unlockedTracks.includes(id)) {
      this.selectedTrackId = id;
      return true;
    }
    if (this.coins < tr.unlockCost) return false;
    this.coins -= tr.unlockCost;
    this.unlockedTracks.push(id);
    this.selectedTrackId = id;
    return true;
  }

  unlockOrEquipSkin(id) {
    const sk = SKINS.find((s) => s.id === id);
    if (!sk) return false;
    if (this.unlockedSkins.includes(id)) {
      this.equippedSkin = id;
      return true;
    }
    if (this.coins < sk.cost) return false;
    this.coins -= sk.cost;
    this.unlockedSkins.push(id);
    this.equippedSkin = id;
    return true;
  }

  /**
   * Continuous smooth hill height `y` (downward-positive) for world coordinate `x`.
   * Starts flat around `x = 0..320` so launch is always clean.
   */
  terrainY(x) {
    const tr = this.track;
    const base = 470;
    if (x <= 240) return base;
    const d = x - 240;
    const rampIn = Math.min(1, d / 360);
    const amp = (tr.ampBase + Math.min(88, (d / PX_PER_METER) * tr.ampGrow)) * rampIn;
    const h1 = Math.sin(d * tr.freq1) * amp;
    const h2 = Math.sin(d * tr.freq2 + 1.3) * (amp * 0.36);
    const h3 = Math.cos(d * tr.freq1 * 0.45) * (amp * 0.25);
    return base - (h1 + h2 + h3);
  }

  terrainSlope(x) {
    const e = 4;
    return (this.terrainY(x + e) - this.terrainY(x - e)) / (2 * e);
  }

  startRun(trackId = this.selectedTrackId) {
    if (this.unlockedTracks.includes(trackId)) this.selectedTrackId = trackId;
    this.status = 'playing'; // 'playing' | 'gameover'
    this.endReason = null; // 'flipped' | 'out_of_fuel'
    this.input = { gas: false, brake: false };
    this.events = [];

    const startX = 160;
    const startY = this.terrainY(startX) - 54;
    this.car = {
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      angle: 0,
      vAngle: 0,
      wheelSpin: 0,
      rearComp: 0,
      frontComp: 0,
      rearOnGround: true,
      frontOnGround: true,
      airTime: 0,
      flipAccum: 0,
      wheelieTime: 0,
      turboTimer: 0,
      panic: 0,
    };

    this.distanceMeters = 0;
    this.runCoins = 0;
    this.runFlips = 0;
    this.runFuelGrabs = 0;
    this.runTurbos = 0;
    this.stuntBonus = 0;
    this.fuel = 100;
    this.outOfFuelTimer = 0;
    this.nextCheckpoint = 250;
    this.finishedGoal = false;
    this.generatedUntilX = 320;
    this.nextFuelX = 160 + 115 * PX_PER_METER;
    this.pickups = [];

    this._generatePickupsUpTo(startX + 3200);
  }

  _generatePickupsUpTo(targetX) {
    const fuelStepPx = this.track.fuelSpacingMeters * PX_PER_METER;
    while (this.generatedUntilX < targetX) {
      const segStart = this.generatedUntilX;
      // Place guaranteed Petrol Can at deterministic intervals (EC-3)
      if (this.nextFuelX <= segStart + 420) {
        const fx = this.nextFuelX;
        this.pickups.push({
          id: `fuel_${Math.round(fx)}`,
          kind: 'fuel',
          x: fx,
          y: this.terrainY(fx) - 34,
          collected: false,
        });
        this.nextFuelX += fuelStepPx;
      }

      // Coin arc along the hill
      const coinCount = 5;
      for (let i = 0; i < coinCount; i++) {
        const cx = segStart + 80 + i * 58;
        const arcLift = Math.sin((i / (coinCount - 1)) * Math.PI) * 34;
        const val = i === 2 ? 25 : 10;
        this.pickups.push({
          id: `coin_${Math.round(cx)}`,
          kind: 'coin',
          value: val,
          x: cx,
          y: this.terrainY(cx) - 32 - arcLift,
          collected: false,
        });
      }

      // Occasional Chai Turbo boost every ~3rd segment
      if (Math.round(segStart / 440) % 3 === 2) {
        const tx = segStart + 365;
        this.pickups.push({
          id: `turbo_${Math.round(tx)}`,
          kind: 'turbo',
          x: tx,
          y: this.terrainY(tx) - 42,
          collected: false,
        });
      }

      this.generatedUntilX += 440;
    }
  }

  setInput(gas, brake) {
    this.input.gas = Boolean(gas);
    this.input.brake = Boolean(brake);
  }

  releaseAllInputs() {
    this.input.gas = false;
    this.input.brake = false;
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  step(dt) {
    if (this.status !== 'playing') return;
    const clamped = Math.min(0.05, Math.max(0, dt));
    const subSteps = 4;
    const h = clamped / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this._stepPhysics(h);
      if (this.status !== 'playing') return;
    }

    // Distance & Checkpoints
    const meters = Math.max(0, Math.floor((this.car.x - 160) / PX_PER_METER));
    if (meters > this.distanceMeters) this.distanceMeters = meters;

    if (this.distanceMeters >= this.nextCheckpoint) {
      const cp = this.nextCheckpoint;
      this.nextCheckpoint += 250;
      const bonus = cp === this.track.goalMeters ? 350 : 120;
      this._addCoins(bonus);
      this.events.push({ type: 'checkpoint', meters: cp, bonus });
      if (cp >= this.track.goalMeters && !this.finishedGoal) {
        this.finishedGoal = true;
        this._recordTrackWin();
      }
    }

    // Generate upcoming terrain pickups & prune far behind
    if (this.car.x + 1800 > this.generatedUntilX) {
      this._generatePickupsUpTo(this.car.x + 2600);
    }
    this.pickups = this.pickups.filter((p) => !p.collected && p.x > this.car.x - 600);

    // Check pickups
    for (const p of this.pickups) {
      if (p.collected) continue;
      if (Math.hypot(p.x - this.car.x, p.y - this.car.y) < 62) {
        p.collected = true;
        if (p.kind === 'coin') {
          this._addCoins(p.value);
          this.events.push({ type: 'coin', x: p.x, y: p.y, value: p.value });
        } else if (p.kind === 'fuel') {
          this.fuel = 100;
          this.outOfFuelTimer = 0;
          this.runFuelGrabs += 1;
          this.events.push({ type: 'fuel', x: p.x, y: p.y });
        } else if (p.kind === 'turbo') {
          this.car.turboTimer = 3.0;
          this.runTurbos += 1;
          this.events.push({ type: 'turbo', x: p.x, y: p.y });
        }
      }
    }

    // Evaluate Active Quests
    this._checkQuests();

    // Update best distance live
    const trId = this.track.id;
    if (this.distanceMeters > (this.bestDistance[trId] || 0)) {
      this.bestDistance[trId] = this.distanceMeters;
    }

    // Out-of-fuel check
    if (this.fuel <= 0) {
      if (Math.abs(this.car.vx) < 25) {
        this.outOfFuelTimer += clamped;
        if (this.outOfFuelTimer >= 1.35) {
          this._endRun('out_of_fuel');
        }
      } else {
        this.outOfFuelTimer = 0;
      }
    }
  }

  _stepPhysics(dt) {
    const c = this.car;
    const u = this.upgrades;
    const tr = this.track;

    const accelPower = (470 + (u.engine - 1) * 44) * tr.grip * (1 + (u.tires - 1) * 0.045);
    const maxSpeed = 480 + (u.engine - 1) * 42;
    const brakePower = 420 + (u.brakes - 1) * 45;
    const airTorque = 7.4 + (u.brakes - 1) * 0.65;
    const suspStiff = 28 + (u.suspension - 1) * 2.2;
    const suspDamp = 6.2 + (u.suspension - 1) * 0.55;
    const fuelDrainRate = 4.8 / (1 + (u.fuel - 1) * 0.14);

    if (c.turboTimer > 0) c.turboTimer = Math.max(0, c.turboTimer - dt);

    // Fuel drains faster under throttle, slower at idle
    const gasActive = this.input.gas && !this.input.brake && this.fuel > 0;
    const brakeActive = this.input.brake;
    this.fuel = Math.max(0, this.fuel - fuelDrainRate * (gasActive ? 1.25 : 0.45) * dt);

    // Gravity
    c.vy += GRAVITY * dt;

    // Wheel world positions relative to chassis center
    const wheelBaseHalf = 42;
    const wheelDrop = 34;
    const cos = Math.cos(c.angle);
    const sin = Math.sin(c.angle);

    const rearX = c.x - cos * wheelBaseHalf - sin * wheelDrop;
    const rearY = c.y - sin * wheelBaseHalf + cos * wheelDrop;
    const frontX = c.x + cos * wheelBaseHalf - sin * wheelDrop;
    const frontY = c.y + sin * wheelBaseHalf + cos * wheelDrop;

    const rearGround = this.terrainY(rearX);
    const frontGround = this.terrainY(frontX);
    const wheelR = 20;

    const rearPen = rearY + wheelR - rearGround;
    const frontPen = frontY + wheelR - frontGround;

    const wasAir = !c.rearOnGround && !c.frontOnGround;
    c.rearOnGround = rearPen > 0;
    c.frontOnGround = frontPen > 0;
    c.rearComp = Math.max(0, Math.min(18, rearPen));
    c.frontComp = Math.max(0, Math.min(18, frontPen));

    // Spring-damper ground contact
    if (c.rearOnGround) {
      c.vy -= (rearPen * suspStiff + Math.max(0, c.vy) * suspDamp * 0.15) * dt;
      // Gentle rear wheel contact torque only when not heavily flipped
      if (Math.cos(c.angle) > 0.2) c.vAngle += rearPen * 0.08 * dt;
    }
    if (c.frontOnGround) {
      c.vy -= (frontPen * suspStiff + Math.max(0, c.vy) * suspDamp * 0.15) * dt;
      if (Math.cos(c.angle) > 0.2) c.vAngle -= frontPen * 0.08 * dt;
    }

    const onGround = c.rearOnGround || c.frontOnGround;
    if (onGround) {
      const slope = this.terrainSlope(c.x);
      const slopeAngle = Math.atan(slope);
      const diff = Math.atan2(Math.sin(slopeAngle - c.angle), Math.cos(slopeAngle - c.angle));

      // Align cleanly ONLY when BOTH wheels are planted; NO auto-balancing on 1-wheel wheelies!
      if (c.rearOnGround && c.frontOnGround) {
        c.vAngle += diff * 12 * dt;
        c.vAngle *= 0.88;
      }

      // Apply throttle / brake along slope (EC-1: brake wins if both pressed)
      if (brakeActive) {
        c.vx -= brakePower * dt;
        if (c.vx < -210) c.vx = -210;
        // Reliable BRAKE nose-down control: keeps front down or saves a wheelie!
        if (!c.frontOnGround) {
          if (c.vAngle < 0) c.vAngle *= 0.6;
          c.vAngle += (8.8 + (u.brakes - 1) * 0.6) * dt;
        }
      } else if (gasActive || c.turboTimer > 0) {
        const boost = c.turboTimer > 0 ? 1.55 : 1.0;
        c.vx += Math.cos(slopeAngle) * accelPower * boost * dt;
        c.vy += Math.sin(slopeAngle) * accelPower * boost * 0.55 * dt;
        // Realistic rear-wheel drive torque: holding GAS lifts the nose (over-throttling CAN flip you!)
        const wheelieBoost = c.turboTimer > 0 ? 1.35 : 1.0;
        if (c.rearOnGround && !c.frontOnGround) {
          c.vAngle -= 4.2 * wheelieBoost * dt;
        } else if (c.rearOnGround && slope < -0.18) {
          c.vAngle -= 2.4 * wheelieBoost * dt;
        }
      }

      // Rolling drag & speed cap
      c.vx *= 0.996;
      const cap = c.turboTimer > 0 ? maxSpeed * 1.38 : maxSpeed;
      if (c.vx > cap) c.vx = cap;

      // Wheelie detection
      if (c.rearOnGround && !c.frontOnGround && c.vx > 90 && c.angle < -0.22) {
        c.wheelieTime += dt;
        if (c.wheelieTime >= 1.2) {
          c.wheelieTime = 0;
          this.stuntBonus += 150;
          this._addCoins(150);
          this.events.push({ type: 'stunt', label: 'WHEELIE! +150', x: c.x, y: c.y - 70 });
        }
      } else {
        c.wheelieTime = 0;
      }

      // Check landing after Big Air
      if (wasAir && c.airTime >= 1.15) {
        this.stuntBonus += 250;
        this._addCoins(250);
        this.events.push({ type: 'stunt', label: 'BIG AIR! +250', x: c.x, y: c.y - 75 });
      }
      c.airTime = 0;
      c.flipAccum = 0;
    } else {
      // Mid-air control & flip tracking (no auto-leveling; player controls tilt with GAS & BRAKE)
      c.airTime += dt;
      if (gasActive) c.vAngle -= airTorque * dt;
      if (brakeActive) {
        if (c.vAngle < 0) c.vAngle *= 0.78;
        c.vAngle += airTorque * 1.15 * dt;
      }
      c.vAngle = Math.max(-6.5, Math.min(6.5, c.vAngle));
      c.flipAccum += c.vAngle * dt;

      if (Math.abs(c.flipAccum) >= Math.PI * 1.78) {
        const label = c.flipAccum < 0 ? 'BACKFLIP! +500' : 'FRONTFLIP! +500';
        c.flipAccum = 0;
        this.runFlips += 1;
        this.stuntBonus += 500;
        this._addCoins(500);
        this.events.push({ type: 'stunt', label, x: c.x, y: c.y - 80 });
      }
    }

    // Integrate motion
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.angle += c.vAngle * dt;
    c.vAngle *= 0.985;
    c.wheelSpin += (c.vx / wheelR) * dt;

    // Panic expression when tilted steeply or airborne
    c.panic = Math.abs(Math.sin(c.angle)) > 0.65 || c.airTime > 0.6 ? 1 : Math.max(0, c.panic - dt * 3);

    // EC-5: Reverse boundary wall
    if (c.x < 40) {
      c.x = 40;
      if (c.vx < 0) c.vx = 0;
    }

    // EC-4: Strict anti-tunneling clamp above terrain
    const centerGround = this.terrainY(c.x);
    if (c.y > centerGround - 28) {
      c.y = centerGround - 28;
      if (c.vy > 0) c.vy *= -0.1;
    }

    // Roof / Driver head crash check (tips past ~100 deg onto ground -> CRASH!)
    const roofX = c.x + Math.sin(c.angle) * 44;
    const roofY = c.y - Math.cos(c.angle) * 44;
    if (Math.cos(c.angle) < -0.15 && roofY + 24 >= this.terrainY(roofX)) {
      this._endRun('flipped');
    }
  }

  _addCoins(amount) {
    this.coins += amount;
    this.runCoins += amount;
  }

  _recordTrackWin() {
    const tr = this.track;
    const earnedStars = this.runFlips >= 1 || this.fuel >= 40 ? 3 : this.fuel >= 20 ? 2 : 1;
    this.stars[tr.id] = Math.max(this.stars[tr.id] || 0, earnedStars);
    const next = this.tracks[tr.index + 1];
    if (next && !this.unlockedTracks.includes(next.id)) {
      this.unlockedTracks.push(next.id);
      this.events.push({ type: 'track_unlock', name: next.name });
    }
  }

  _checkQuests() {
    for (const q of this.activeQuests) {
      let val = 0;
      if (q.type === 'dist') val = this.distanceMeters;
      else if (q.type === 'coins') val = this.runCoins;
      else if (q.type === 'flips') val = this.runFlips;
      else if (q.type === 'fuel') val = this.runFuelGrabs;
      else if (q.type === 'turbo') val = this.runTurbos;

      if (val >= q.target) {
        this.completedQuests.push(q.id);
        this._addCoins(q.reward);
        this.events.push({ type: 'quest', label: `QUEST DONE! +${q.reward}`, x: this.car.x, y: this.car.y - 95 });
      }
    }
  }

  _endRun(reason) {
    this.status = 'gameover';
    this.endReason = reason;
    this.releaseAllInputs();
    this.events.push({ type: 'gameover', reason });
  }

  exportSave() {
    return {
      version: 1,
      coins: this.coins,
      upgrades: { ...this.upgrades },
      unlockedTracks: [...this.unlockedTracks],
      selectedTrack: this.selectedTrackId,
      unlockedSkins: [...this.unlockedSkins],
      equippedSkin: this.equippedSkin,
      bestDistance: { ...this.bestDistance },
      stars: { ...this.stars },
      completedQuests: [...this.completedQuests],
      muted: this.muted,
    };
  }
}
