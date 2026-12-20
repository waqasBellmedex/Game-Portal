// Pure decoupled game engine for Pithoo Gol Garam!
// Zero DOM, zero Three.js imports — 100% unit-testable in Node.

export const ARENA = {
  minX: -4.6,
  maxX: 4.6,
  minZ: -3.4,
  maxZ: 3.6,
  circleRadius: 1.08,
  stoneCount: 7,
};

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function dist2D(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * clamp(t, 0, 1);
}

export function upgradeCost(up, level) {
  return Math.round(up.baseCost + level * up.stepCost);
}

export function defaultSave() {
  return {
    coins: 0,
    unlockedMatch: 0,
    stars: {},
    upgrades: { joggers: 0, hands: 0, rocket: 0, squad: 0 },
    outfitsOwned: ['teal'],
    outfit: 'teal',
    bestScore: 0,
  };
}

export function sanitizeSave(raw, config) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const maxIdx = Math.max(0, (config?.matches?.length || 20) - 1);
  base.coins = Number.isFinite(raw.coins) && raw.coins >= 0 ? Math.floor(raw.coins) : 0;
  base.unlockedMatch = Number.isFinite(raw.unlockedMatch) ? clamp(Math.floor(raw.unlockedMatch), 0, maxIdx) : 0;
  base.bestScore = Number.isFinite(raw.bestScore) && raw.bestScore >= 0 ? Math.floor(raw.bestScore) : 0;
  if (raw.stars && typeof raw.stars === 'object') {
    for (const [k, v] of Object.entries(raw.stars)) {
      if (Number.isFinite(v)) base.stars[k] = clamp(Math.floor(v), 0, 3);
    }
  }
  if (raw.upgrades && typeof raw.upgrades === 'object') {
    for (const up of config?.upgrades || []) {
      const lv = raw.upgrades[up.id];
      base.upgrades[up.id] = Number.isFinite(lv) ? clamp(Math.floor(lv), 0, up.maxLevel) : 0;
    }
  }
  const validIds = new Set((config?.outfits || []).map((o) => o.id));
  if (Array.isArray(raw.outfitsOwned)) {
    const clean = raw.outfitsOwned.filter((id) => validIds.has(id));
    if (!clean.includes('teal')) clean.unshift('teal');
    base.outfitsOwned = [...new Set(clean)];
  }
  base.outfit = typeof raw.outfit === 'string' && base.outfitsOwned.includes(raw.outfit) ? raw.outfit : 'teal';
  return base;
}

export class PithooEngine {
  constructor(config, saveData = null, rng = Math.random) {
    this.config = config;
    this.rng = rng;
    this.save = sanitizeSave(saveData, config);
    this.matchIndex = 0;
    this.match = config.matches[0];
    this.events = [];
    this.paused = false;

    this.phase = 'menu'; // menu | strike | scramble | fielding | victory | gameover
    this.failReason = null;
    this.score = 0;
    this.matchCoins = 0;
    this.timeLeft = 70;
    this.elapsed = 0;
    this.hearts = 3;
    this.maxHearts = 3;
    this.strikesLeft = 3;
    this.starsEarned = 0;

    // Phase A Strike meters
    this.aimPos = 0; // -1..1
    this.aimDir = 1;
    this.powerPos = 0.5; // 0..1
    this.powerDir = 1;
    this.strikeFlight = null; // { x, y, z, vx, vy, vz, t, dur, outcome }
    this.auntyPanicTimer = 0;

    // Player state
    this.player = {
      x: 0,
      z: 2.9,
      vx: 0,
      vz: 0,
      facing: Math.PI,
      carrying: [],
      dodgeTimer: 0,
      dodgeGraceTimer: 0,
      dodgeSaved: false,
      dodgeCd: 0,
      dodgeDirX: 0,
      dodgeDirZ: -1,
      invulnTimer: 0,
      stackHold: 0,
      inputX: 0,
      inputZ: 0,
      targetX: null,
      targetZ: null,
      targetStoneId: null,
      targetKind: null,
      throwCd: 0,
      animPhase: 0,
      celebrateTimer: 0,
    };

    // Slow-mo & Garam Mode
    this.slowMoTimer = 0;
    this.garamCharge = 0; // 0..3
    this.garamTimer = 0;
    this.stylishDodges = 0;
    this.hitCount = 0;

    // 7 Pithoo stones
    this.stones = [];
    this.stackedCount = 7;

    // Rivals & AI Buddies
    this.rivals = [];
    this.buddies = [];

    // Tape-ball (single primary ball in scramble; array of player throws in fielding)
    this.ball = {
      x: 0,
      y: 0.35,
      z: 2.6,
      vx: 0,
      vy: 0,
      vz: 0,
      state: 'idle', // idle | held | flying | loose | dog
      ownerId: null,
      looseTimer: 0,
      trail: [],
    };
    this.fieldingBalls = [];

    // Street Comedy Events
    this.rickshaw = { active: false, x: -7, z: 1.55, dir: 1, speed: 2.8, timer: 0 };
    this.sheru = { active: false, x: -6, z: -0.6, vx: 0, vz: 0, timer: 0, angle: 0 };
    this.aunty = {
      mood: 'idle', // idle | angry | throwing
      timer: 0,
      chappal: null, // { x, y, z, tx, tz, t, dur }
      puddle: null, // { x, z, r, timer }
    };
    this.nextEventTimer = 8;
  }

  pickLine(key) {
    const arr = this.config.callouts?.[key];
    if (!arr || !arr.length) return '';
    return arr[Math.floor(this.rng() * arr.length)];
  }

  emit(type, payload = {}) {
    this.events.push({ type, ...payload });
  }

  drainEvents() {
    if (!this.events.length) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  // Upgrade getters
  getMoveSpeed() {
    const lv = this.save.upgrades.joggers || 0;
    const base = 4.35 + lv * 0.42;
    return this.garamTimer > 0 ? base * 1.28 : base;
  }

  getDodgeCooldown() {
    const lv = this.save.upgrades.joggers || 0;
    return Math.max(0.95, 1.6 - lv * 0.22);
  }

  getCarryCapacity() {
    return (this.save.upgrades.hands || 0) >= 2 ? 2 : 1;
  }

  getStackDelay() {
    if (this.garamTimer > 0) return 0;
    const lv = this.save.upgrades.hands || 0;
    return Math.max(0.06, 0.28 - lv * 0.08);
  }

  getGoldWindow() {
    const lv = this.save.upgrades.rocket || 0;
    return 0.22 + lv * 0.065;
  }

  getHitWindow() {
    const lv = this.save.upgrades.rocket || 0;
    return 0.46 + lv * 0.07;
  }

  getBuddyCount() {
    const lv = this.save.upgrades.squad || 0;
    if (lv >= 2) return 2;
    if (lv >= 1) return 1;
    return 0;
  }

  buyUpgrade(id) {
    const up = this.config.upgrades.find((u) => u.id === id);
    if (!up) return false;
    const lv = this.save.upgrades[id] || 0;
    if (lv >= up.maxLevel) return false;
    const cost = upgradeCost(up, lv);
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.upgrades[id] = lv + 1;
    this.emit('upgrade_bought', { id, level: lv + 1, cost });
    return true;
  }

  buyOrEquipOutfit(id) {
    const item = this.config.outfits.find((o) => o.id === id);
    if (!item) return false;
    if (this.save.outfitsOwned.includes(id)) {
      this.save.outfit = id;
      this.emit('outfit_changed', { id });
      return true;
    }
    if (this.save.coins < item.cost) return false;
    this.save.coins -= item.cost;
    this.save.outfitsOwned.push(id);
    this.save.outfit = id;
    this.emit('outfit_changed', { id, bought: true });
    return true;
  }

  startMatch(index = this.matchIndex) {
    const idx = clamp(index, 0, this.config.matches.length - 1);
    this.matchIndex = idx;
    this.match = this.config.matches[idx];
    this.events = [];
    this.paused = false;
    this.failReason = null;
    this.score = 0;
    this.matchCoins = 0;
    this.timeLeft = this.match.duration;
    this.elapsed = 0;
    this.hearts = 3;
    this.strikesLeft = 3;
    this.starsEarned = 0;

    this.aimPos = 0;
    this.aimDir = 1;
    this.powerPos = 0.52;
    this.powerDir = 1;
    this.strikeFlight = null;
    this.auntyPanicTimer = 0;
    this.slowMoTimer = 0;
    this.garamCharge = 0;
    this.garamTimer = 0;
    this.stylishDodges = 0;
    this.hitCount = 0;

    this.player.x = 0;
    this.player.z = this.match.mode === 'fielding' ? 3.25 : 2.95;
    this.player.vx = 0;
    this.player.vz = 0;
    this.player.facing = Math.PI;
    this.player.carrying = [];
    this.player.dodgeTimer = 0;
    this.player.dodgeGraceTimer = 0;
    this.player.dodgeSaved = false;
    this.player.dodgeCd = 0;
    this.player.invulnTimer = 0;
    this.player.stackHold = 0;
    this.player.inputX = 0;
    this.player.inputZ = 0;
    this.player.targetX = null;
    this.player.targetZ = null;
    this.player.targetStoneId = null;
    this.player.targetKind = null;
    this.player.throwCd = 0;
    this.player.celebrateTimer = 0;

    this.rickshaw = { active: false, x: -7, z: 1.55, dir: 1, speed: 2.8, timer: 0 };
    this.sheru = { active: false, x: -6, z: -0.6, vx: 0, vz: 0, timer: 0, angle: 0 };
    this.aunty = { mood: 'idle', timer: 0, chappal: null, puddle: null };
    this.nextEventTimer = 7.5;
    this.fieldingBalls = [];

    // Create 7 stones (0 = largest bottom stone .. 6 = smallest top stone)
    this.stones = Array.from({ length: ARENA.stoneCount }, (_, i) => ({
      id: i,
      radius: 0.42 - i * 0.036,
      x: 0,
      y: 0.06 + i * 0.11,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      state: 'stacked', // stacked | scattering | ground | carried | rival_carried
      carrierId: null,
      stackIndex: i,
    }));
    this.stackedCount = ARENA.stoneCount;

    this._spawnRivals();
    this._spawnBuddies();

    if (this.match.mode === 'fielding') {
      this.phase = 'fielding';
      this._scatterStones(false);
      this.ball.state = 'idle';
      this.emit('match_start', { matchIndex: idx, mode: 'fielding', name: this.match.name });
    } else {
      this.phase = 'strike';
      this.ball = {
        x: 0.35,
        y: 0.85,
        z: 2.8,
        vx: 0,
        vy: 0,
        vz: 0,
        state: 'idle',
        ownerId: null,
        looseTimer: 0,
        trail: [],
      };
      this.emit('match_start', { matchIndex: idx, mode: 'scramble', name: this.match.name });
    }
  }

  _spawnRivals() {
    const count = this.match.rivals || 2;
    const spots = [
      { x: -3.2, z: -2.1 },
      { x: 3.2, z: -2.0 },
      { x: -3.4, z: 1.5 },
      { x: 3.4, z: 1.4 },
      { x: 0.0, z: -2.75 },
    ];
    const shirts = ['#e84a3c', '#f59e0b', '#7c3aed', '#ec4899', '#2563eb'];
    this.rivals = Array.from({ length: count }, (_, i) => ({
      id: `rival_${i}`,
      x: spots[i % spots.length].x,
      z: spots[i % spots.length].z,
      homeX: spots[i % spots.length].x,
      homeZ: spots[i % spots.length].z,
      vx: 0,
      vz: 0,
      facing: 0,
      shirt: shirts[i % shirts.length],
      hasBall: false,
      aimTimer: 0,
      aimX: 0,
      aimZ: 0,
      throwCooldown: 1.2 + i * 0.5,
      knockdownTimer: 0,
      out: false,
      carryingStoneId: null,
      speech: '',
      speechTimer: 0,
      animPhase: i * 1.4,
    }));
  }

  _spawnBuddies() {
    if (this.match.mode === 'fielding') {
      this.buddies = [];
      return;
    }
    const count = this.getBuddyCount();
    const names = ['Pappu', 'Bhola'];
    const shirts = ['#06b6d4', '#10b981'];
    this.buddies = Array.from({ length: count }, (_, i) => ({
      id: `buddy_${i}`,
      name: names[i],
      shirt: shirts[i],
      x: i === 0 ? -2.2 : 2.2,
      z: 2.5,
      vx: 0,
      vz: 0,
      facing: Math.PI,
      nudgeCd: 2.5 + i * 1.4,
      animPhase: i * 2.1,
    }));
  }

  setMoveInput(dx, dz) {
    const len = Math.hypot(dx, dz);
    if (len > 0.06) {
      const mag = clamp((len - 0.06) / 0.94, 0, 1);
      this.player.inputX = (dx / len) * mag;
      this.player.inputZ = (dz / len) * mag;
      this.player.targetX = null;
      this.player.targetZ = null;
      this.player.targetStoneId = null;
      this.player.targetKind = null;
    } else {
      this.player.inputX = 0;
      this.player.inputZ = 0;
    }
  }

  /** Click/tap anywhere from a distance -> smart snap to clicked stone or chalk circle and auto-run! */
  setMoveTarget(wx, wz) {
    if (this.phase !== 'scramble') return;
    const cx = clamp(wx, ARENA.minX, ARENA.maxX);
    const cz = clamp(wz, ARENA.minZ, ARENA.maxZ);

    // 1. If clicking near any ground stone (within 1.55 units), lock straight onto that stone!
    let bestStone = null;
    let bestDist = 1.55;
    for (const st of this.stones) {
      if (st.state !== 'ground') continue;
      const d = dist2D(cx, cz, st.x, st.z);
      if (d < bestDist) {
        bestDist = d;
        bestStone = st;
      }
    }
    if (bestStone && this.player.carrying.length < this.getCarryCapacity()) {
      this.player.targetStoneId = bestStone.id;
      this.player.targetX = bestStone.x;
      this.player.targetZ = bestStone.z;
      this.player.targetKind = 'stone';
      return;
    }

    // 2. If carrying stone(s) and clicking near the center chalk circle, lock onto center!
    if (this.player.carrying.length > 0 && dist2D(cx, cz, 0, 0) <= 1.7) {
      this.player.targetStoneId = null;
      this.player.targetX = 0;
      this.player.targetZ = 0;
      this.player.targetKind = 'circle';
      return;
    }

    // 3. Otherwise auto-run smoothly to the clicked ground spot
    this.player.targetStoneId = null;
    this.player.targetX = cx;
    this.player.targetZ = cz;
    this.player.targetKind = 'ground';
  }

  /** Phase A: Throw tape-ball at the 7-stone tower! */
  throwStrike(customAim = null, customPower = null) {
    if (this.phase !== 'strike' || this.strikeFlight || this.auntyPanicTimer > 0) return false;
    const aim = customAim !== null ? clamp(customAim, -1, 1) : this.aimPos;
    const pwr = customPower !== null ? clamp(customPower, 0, 1) : this.powerPos;

    const goldWin = this.getGoldWindow();
    const hitWin = this.getHitWindow();
    let outcome = 'miss';
    if (Math.abs(aim) <= goldWin && pwr >= 0.45 && pwr <= 0.88) {
      outcome = 'gold_hit';
    } else if (Math.abs(aim) <= hitWin && pwr >= 0.25 && pwr <= 0.92) {
      outcome = 'hit';
    } else if (pwr > 0.92 || Math.abs(aim) > 0.74) {
      outcome = 'aunty_window';
    }

    const tx = outcome === 'aunty_window' ? -2.2 : aim * 2.2;
    const tz = outcome === 'aunty_window' ? -3.8 : outcome === 'miss' ? -2.6 : 0;
    const ty = outcome === 'aunty_window' ? 3.5 : 0.45;
    const dur = outcome === 'aunty_window' ? 0.56 : 0.42;

    this.strikeFlight = {
      sx: this.player.x + 0.3,
      sy: 0.95,
      sz: this.player.z - 0.2,
      tx,
      ty,
      tz,
      t: 0,
      dur,
      outcome,
    };
    this.emit('strike_thrown', { outcome, aim, power: pwr });
    return true;
  }

  _resolveStrikeFlight(flight) {
    const { outcome } = flight;
    if (outcome === 'gold_hit' || outcome === 'hit') {
      const isGold = outcome === 'gold_hit';
      this._scatterStones(isGold);
      this.phase = 'scramble';
      if (isGold) {
        this._awardCoins(30, 'Gold Tape-Ball Rocket!');
      } else {
        this._awardCoins(15, 'Tower Phora!');
      }
      // Put ball near the farthest rival to begin chase cleanly
      const starter = this.rivals[0];
      this.ball.state = 'loose';
      this.ball.ownerId = null;
      this.ball.x = clamp((starter ? starter.x * 0.7 : 2.1), ARENA.minX + 0.4, ARENA.maxX - 0.4);
      this.ball.y = 0.22;
      this.ball.z = clamp((starter ? starter.z * 0.7 : -1.8), ARENA.minZ + 0.4, ARENA.maxZ - 0.4);
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.ball.vz = 0;
      this.ball.looseTimer = 0;
      this.emit('tower_smashed', { gold: isGold });
      return;
    }

    this.strikesLeft = Math.max(0, this.strikesLeft - 1);
    if (outcome === 'aunty_window') {
      this.aunty.mood = 'angry';
      this.aunty.timer = 3.2;
      this.auntyPanicTimer = this.strikesLeft > 0 ? 2.4 : 0;
      this.aunty.puddle = { x: -1.6, z: -0.9, r: 1.15, timer: 12 };
      this.emit('aunty_window', { line: this.pickLine('aunty'), strikesLeft: this.strikesLeft });
    } else {
      this.emit('strike_missed', { strikesLeft: this.strikesLeft });
    }

    if (this.strikesLeft <= 0) {
      this._triggerGameOver('missed_strikes');
    }
  }

  _scatterStones(tightRocket = false) {
    const rocketLv = this.save.upgrades.rocket || 0;
    const minDist = tightRocket ? 1.35 : 1.65;
    const maxDist = Math.max(minDist + 0.8, (tightRocket ? 2.7 : 3.7) - rocketLv * 0.28);
    this.stackedCount = 0;
    this.stones.forEach((st, i) => {
      const angle = (i / ARENA.stoneCount) * Math.PI * 2 + (this.rng() - 0.5) * 0.55;
      const d = minDist + this.rng() * (maxDist - minDist);
      st.state = 'ground';
      st.carrierId = null;
      st.stackIndex = -1;
      st.x = clamp(Math.cos(angle) * d, ARENA.minX + 0.45, ARENA.maxX - 0.45);
      st.z = clamp(Math.sin(angle) * d * 0.78, ARENA.minZ + 0.45, ARENA.maxZ - 0.55);
      st.y = 0.08;
      st.vx = 0;
      st.vy = 0;
      st.vz = 0;
    });
  }

  /** Phase B: Smart Perpendicular Dive / Slow-Mo Dodge that ALWAYS saves from an incoming ball! */
  triggerDodge() {
    if (this.phase !== 'scramble') return false;
    if (this.player.dodgeCd > 0 || this.player.dodgeTimer > 0) return false;

    const p = this.player;
    let dx = p.inputX;
    let dz = p.inputZ;
    const hasManualInput = Math.hypot(dx, dz) >= 0.15;
    if (!hasManualInput) {
      dx = Math.sin(p.facing);
      dz = Math.cos(p.facing);
    }
    const baseLen = Math.hypot(dx, dz) || 1;
    dx /= baseLen;
    dz /= baseLen;

    // Detect incoming ball or rival aim vector so dodge sidesteps OUT of the ball's path instead of along it!
    let threatDirX = 0;
    let threatDirZ = 0;
    let hasThreat = false;
    if (this.ball.state === 'flying') {
      const bSpd = Math.hypot(this.ball.vx, this.ball.vz);
      if (bSpd > 0.5) {
        threatDirX = this.ball.vx / bSpd;
        threatDirZ = this.ball.vz / bSpd;
        hasThreat = true;
      }
    } else {
      const aiming = this.rivals.find((r) => r.aimTimer > 0 && !r.out);
      if (aiming) {
        const ax = p.x - aiming.x;
        const az = p.z - aiming.z;
        const ad = Math.hypot(ax, az) || 1;
        threatDirX = ax / ad;
        threatDirZ = az / ad;
        hasThreat = true;
      }
    }

    if (hasThreat) {
      // If desired direction is nearly parallel to incoming ball line (front or back), auto-sidestep perpendicularly!
      const parallelDot = Math.abs(dx * threatDirX + dz * threatDirZ);
      if (!hasManualInput || parallelDot > 0.65) {
        const perp1x = -threatDirZ;
        const perp1z = threatDirX;
        const perp2x = threatDirZ;
        const perp2z = -threatDirX;
        // Pick whichever perpendicular side stays safely inside the gali & closer to center
        const p1x = clamp(p.x + perp1x * 1.6, ARENA.minX, ARENA.maxX);
        const p1z = clamp(p.z + perp1z * 1.6, ARENA.minZ, ARENA.maxZ);
        const p2x = clamp(p.x + perp2x * 1.6, ARENA.minX, ARENA.maxX);
        const p2z = clamp(p.z + perp2z * 1.6, ARENA.minZ, ARENA.maxZ);
        const move1 = dist2D(p.x, p.z, p1x, p1z) - dist2D(p1x, p1z, 0, 0) * 0.25;
        const move2 = dist2D(p.x, p.z, p2x, p2z) - dist2D(p2x, p2z, 0, 0) * 0.25;
        if (move1 >= move2) {
          dx = perp1x;
          dz = perp1z;
        } else {
          dx = perp2x;
          dz = perp2z;
        }
      }
    }

    p.dodgeDirX = dx;
    p.dodgeDirZ = dz;
    p.dodgeTimer = 0.46;
    p.dodgeGraceTimer = 0.28; // Extra post-dive i-frame grace so incoming balls ALWAYS miss cleanly!
    p.dodgeSaved = false;
    p.dodgeCd = this.getDodgeCooldown();

    // Check if dodging right before an incoming ball or Aunty chappal -> Matrix Slow-Mo!
    let stylish = false;
    if (this.ball.state === 'flying') {
      const d = dist2D(p.x, p.z, this.ball.x, this.ball.z);
      if (d <= 3.1) stylish = true;
    }
    if (this.aunty.chappal) {
      const dc = dist2D(p.x, p.z, this.aunty.chappal.tx, this.aunty.chappal.tz);
      if (dc <= 1.65 && this.aunty.chappal.t > this.aunty.chappal.dur * 0.35) stylish = true;
    }

    if (stylish) {
      this._awardStylishDodge();
    } else {
      this.emit('dodge', {});
    }
    return true;
  }

  _awardStylishDodge() {
    if (this.player.dodgeSaved) return;
    this.player.dodgeSaved = true;
    this.player.dodgeGraceTimer = Math.max(this.player.dodgeGraceTimer, 0.42);
    this.slowMoTimer = 0.45;
    this.stylishDodges += 1;
    this.garamCharge = Math.min(3, this.garamCharge + 1);
    this._awardCoins(25, 'Stylish Slow-Mo Dodge!');
    this.emit('stylish_dodge', { line: this.pickLine('dodge'), garamCharge: this.garamCharge });
    if (this.garamCharge >= 3 && this.garamTimer <= 0) {
      this.garamCharge = 0;
      this.garamTimer = 6.0;
      this.emit('garam_mode', { line: this.pickLine('garam') });
    }
  }

  /** Bonus Fielding Mode: Player throws tape-ball at (tx, tz) to tag rival runners! */
  throwFieldingBall(tx, tz) {
    if (this.phase !== 'fielding' || this.player.throwCd > 0) return false;
    const cx = clamp(tx, ARENA.minX, ARENA.maxX);
    const cz = clamp(tz, ARENA.minZ, ARENA.maxZ);
    const dx = cx - this.player.x;
    const dz = cz - this.player.z;
    const dist = Math.hypot(dx, dz) || 1;
    const spd = this.match.throwSpeed || 13.0;
    this.player.throwCd = this.match.throwCd || 0.48;
    this.player.facing = Math.atan2(dx, dz);
    this.fieldingBalls.push({
      x: this.player.x,
      y: 0.72,
      z: this.player.z,
      vx: (dx / dist) * spd,
      vz: (dz / dist) * spd,
      life: 1.35,
    });
    this.emit('fielding_throw', { tx: cx, tz: cz });
    return true;
  }

  _awardCoins(amount, reason = '') {
    this.matchCoins += amount;
    this.score += amount * 10;
    this.save.coins += amount;
    if (this.score > this.save.bestScore) this.save.bestScore = this.score;
    this.emit('coins_earned', { amount, reason, totalCoins: this.save.coins, score: this.score });
  }

  _triggerVictory() {
    if (this.phase === 'victory' || this.phase === 'gameover') return;
    this.phase = 'victory';
    this.player.celebrateTimer = 3.0;
    // Knock all rivals flat on their backs in celebratory shockwave!
    for (const r of this.rivals) r.knockdownTimer = 2.5;
    let stars = 1;
    if (this.hearts >= 2) stars = 2;
    if (this.hearts >= 2 && (this.timeLeft >= 15 || this.stylishDodges >= 2 || this.match.mode === 'fielding')) {
      stars = 3;
    }
    this.starsEarned = stars;
    const prev = this.save.stars[this.matchIndex] || 0;
    if (stars > prev) this.save.stars[this.matchIndex] = stars;
    if (this.matchIndex + 1 > this.save.unlockedMatch && this.matchIndex + 1 < this.config.matches.length) {
      this.save.unlockedMatch = this.matchIndex + 1;
    }
    const reward = (this.match.reward || 80) + stars * 20;
    this._awardCoins(reward, 'PITHOO GOL GARAM!');
    this.emit('pithoo_win', {
      line: this.pickLine('pithoo'),
      stars,
      reward,
      score: this.score,
      matchCoins: this.matchCoins,
    });
  }

  _triggerGameOver(reason) {
    if (this.phase === 'victory' || this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.failReason = reason;
    this.emit('match_lost', { reason, score: this.score, matchCoins: this.matchCoins });
  }

  /** Enforces Invariant #5: total stone count = 7 and all loose stones inside arena bounds. */
  getStoneInventoryCount() {
    let stacked = 0;
    let carried = 0;
    let ground = 0;
    for (const st of this.stones) {
      if (st.state === 'stacked') stacked += 1;
      else if (st.state === 'carried' || st.state === 'rival_carried') carried += 1;
      else ground += 1;
    }
    return { stacked, carried, ground, total: stacked + carried + ground };
  }

  step(rawDt) {
    if (this.paused) return;
    const dtClamped = clamp(rawDt, 0, 0.08);
    if (this.phase === 'menu' || this.phase === 'victory' || this.phase === 'gameover') {
      if (this.player.celebrateTimer > 0) this.player.celebrateTimer = Math.max(0, this.player.celebrateTimer - dtClamped);
      return;
    }

    // Matrix Slow-Mo scales world physics smoothly while countdown stays crisp
    let dt = dtClamped;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dtClamped);
      dt = dtClamped * 0.34;
    }

    this.elapsed += dt;
    if (this.aunty.timer > 0) {
      this.aunty.timer = Math.max(0, this.aunty.timer - dt);
      if (this.aunty.timer <= 0) this.aunty.mood = 'idle';
    }
    if (this.aunty.puddle) {
      this.aunty.puddle.timer -= dt;
      if (this.aunty.puddle.timer <= 0) this.aunty.puddle = null;
    }

    if (this.phase === 'strike') {
      this._stepStrike(dt);
      return;
    }

    // Match timer for Scramble & Fielding
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this._triggerGameOver('time_up');
      return;
    }

    if (this.phase === 'fielding') {
      this._stepFielding(dt);
      return;
    }

    this._stepScramble(dt);
  }

  _stepStrike(dt) {
    if (this.auntyPanicTimer > 0) {
      this.auntyPanicTimer = Math.max(0, this.auntyPanicTimer - dt);
      return;
    }
    if (this.strikeFlight) {
      const f = this.strikeFlight;
      f.t += dt;
      const u = clamp(f.t / f.dur, 0, 1);
      this.ball.x = f.sx + (f.tx - f.sx) * u;
      this.ball.z = f.sz + (f.tz - f.sz) * u;
      this.ball.y = f.sy + (f.ty - f.sy) * u + Math.sin(u * Math.PI) * 1.1;
      if (u >= 1) {
        const done = this.strikeFlight;
        this.strikeFlight = null;
        this._resolveStrikeFlight(done);
      }
      return;
    }

    const aimSpd = 1.65 + this.matchIndex * 0.04;
    const pwrSpd = 1.32 + this.matchIndex * 0.03;
    this.aimPos += this.aimDir * aimSpd * dt;
    if (this.aimPos >= 1) { this.aimPos = 1; this.aimDir = -1; }
    if (this.aimPos <= -1) { this.aimPos = -1; this.aimDir = 1; }
    this.powerPos += this.powerDir * pwrSpd * dt;
    if (this.powerPos >= 1) { this.powerPos = 1; this.powerDir = -1; }
    if (this.powerPos <= 0) { this.powerPos = 0; this.powerDir = 1; }
  }

  _stepScramble(dt) {
    const p = this.player;
    if (p.dodgeCd > 0) p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    if (p.dodgeGraceTimer > 0 && p.dodgeTimer <= 0) {
      p.dodgeGraceTimer = Math.max(0, p.dodgeGraceTimer - dt);
    }
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (this.garamTimer > 0) this.garamTimer = Math.max(0, this.garamTimer - dt);

    // Keep locked stone target synced if a buddy nudges it!
    if (p.targetStoneId !== null) {
      const locked = this.stones[p.targetStoneId];
      if (locked && locked.state === 'ground' && p.carrying.length < this.getCarryCapacity()) {
        p.targetX = locked.x;
        p.targetZ = locked.z;
      } else {
        p.targetStoneId = null;
        p.targetX = null;
        p.targetZ = null;
        p.targetKind = null;
      }
    }

    // Move Player with silky 360° analog steering & smooth auto-run
    let speed = this.getMoveSpeed();
    if (this.aunty.puddle && dist2D(p.x, p.z, this.aunty.puddle.x, this.aunty.puddle.z) <= this.aunty.puddle.r) {
      speed *= 0.62;
    }
    let desiredVx = 0;
    let desiredVz = 0;
    let instantMove = false;
    if (p.dodgeTimer > 0) {
      p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
      const diveSpd = speed * 2.05;
      desiredVx = p.dodgeDirX * diveSpd;
      desiredVz = p.dodgeDirZ * diveSpd;
      p.facing = Math.atan2(p.dodgeDirX, p.dodgeDirZ);
      instantMove = true;
    } else if (Math.hypot(p.inputX, p.inputZ) > 0.02) {
      desiredVx = p.inputX * speed;
      desiredVz = p.inputZ * speed;
    } else if (p.targetX !== null && p.targetZ !== null) {
      const dx = p.targetX - p.x;
      const dz = p.targetZ - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.2) {
        p.targetX = null;
        p.targetZ = null;
        p.targetStoneId = null;
        p.targetKind = null;
      } else {
        desiredVx = (dx / d) * speed;
        desiredVz = (dz / d) * speed;
      }
    }

    if (instantMove) {
      p.vx = desiredVx;
      p.vz = desiredVz;
    } else {
      const blend = 1 - Math.exp(-16 * dt);
      p.vx += (desiredVx - p.vx) * blend;
      p.vz += (desiredVz - p.vz) * blend;
      if (Math.hypot(desiredVx, desiredVz) > 0.15) {
        p.facing = lerpAngle(p.facing, Math.atan2(desiredVx, desiredVz), 1 - Math.exp(-18 * dt));
      }
    }

    p.x = clamp(p.x + p.vx * dt, ARENA.minX, ARENA.maxX);
    p.z = clamp(p.z + p.vz * dt, ARENA.minZ, ARENA.maxZ);
    const spdNow = Math.hypot(p.vx, p.vz);
    if (spdNow > 0.2) p.animPhase += dt * (7 + spdNow * 1.15);

    // Generous Auto-Pickup whenever moving near any ground stone (1.18u normal, 1.45u Garam Mode!)
    const cap = this.getCarryCapacity();
    const pickRadius = this.garamTimer > 0 ? 1.45 : 1.18;
    if (p.carrying.length < cap) {
      for (const st of this.stones) {
        if (st.state !== 'ground') continue;
        if (dist2D(p.x, p.z, st.x, st.z) <= pickRadius) {
          st.state = 'carried';
          st.carrierId = 'player';
          p.carrying.push(st.id);
          if (p.targetStoneId === st.id) {
            p.targetStoneId = null;
            p.targetX = null;
            p.targetZ = null;
            p.targetKind = null;
          }
          this.emit('stone_picked', { stoneId: st.id, carrying: p.carrying.length });
          if (p.carrying.length >= cap) break;
        }
      }
    }

    // Update carried stone positions visually
    p.carrying.forEach((sid, idx) => {
      const st = this.stones[sid];
      st.x = p.x + Math.sin(p.facing) * 0.34;
      st.z = p.z + Math.cos(p.facing) * 0.34;
      st.y = 0.86 + idx * 0.14;
    });

    // Auto-Stack inside center chalk circle (PRIORITY BEFORE RIVAL HIT CHECK -> Invariant #2!)
    const inCircle = dist2D(p.x, p.z, 0, 0) <= ARENA.circleRadius + 0.28;
    if (inCircle && p.carrying.length > 0) {
      p.stackHold += dt;
      if (p.stackHold >= this.getStackDelay()) {
        p.stackHold = 0;
        const sid = p.carrying.pop();
        const st = this.stones[sid];
        st.state = 'stacked';
        st.carrierId = null;
        st.stackIndex = this.stackedCount;
        st.x = 0;
        st.z = 0;
        st.y = 0.06 + this.stackedCount * 0.11;
        this.stackedCount += 1;
        this._awardCoins(15, `Stone ${this.stackedCount}/7!`);
        this.emit('stone_stacked', { stackedCount: this.stackedCount });

        if (this.stackedCount >= ARENA.stoneCount) {
          this._triggerVictory();
          return;
        }
      }
    } else {
      p.stackHold = 0;
    }

    // Step AI Buddies (nudge distant stones inward!)
    this._stepBuddies(dt);

    // Step Street Comedy Events (Rickshaw, Sheru Dog, Aunty Chappal)
    this._stepEvents(dt);

    // Step Rivals & Tape-Ball
    this._stepRivalsAndBall(dt);
  }

  _stepBuddies(dt) {
    for (const b of this.buddies) {
      b.nudgeCd = Math.max(0, b.nudgeCd - dt);
      // Find farthest ground stone to nudge inward
      let farStone = null;
      let farDist = 1.6;
      for (const st of this.stones) {
        if (st.state !== 'ground') continue;
        const d = dist2D(st.x, st.z, 0, 0);
        if (d > farDist) { farDist = d; farStone = st; }
      }
      const tx = farStone ? farStone.x : (b.id === 'buddy_0' ? -2.2 : 2.2);
      const tz = farStone ? farStone.z : 2.1;
      const dx = tx - b.x;
      const dz = tz - b.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        const spd = 3.2;
        b.vx = (dx / d) * spd;
        b.vz = (dz / d) * spd;
        b.x = clamp(b.x + b.vx * dt, ARENA.minX, ARENA.maxX);
        b.z = clamp(b.z + b.vz * dt, ARENA.minZ, ARENA.maxZ);
        b.facing = Math.atan2(b.vx, b.vz);
        b.animPhase += dt * 9;
      } else {
        b.vx = 0;
        b.vz = 0;
        if (farStone && b.nudgeCd <= 0) {
          b.nudgeCd = 3.2;
          const nd = Math.hypot(farStone.x, farStone.z) || 1;
          farStone.x = clamp(farStone.x - (farStone.x / nd) * 1.15, ARENA.minX + 0.4, ARENA.maxX - 0.4);
          farStone.z = clamp(farStone.z - (farStone.z / nd) * 1.15, ARENA.minZ + 0.4, ARENA.maxZ - 0.4);
          this.emit('buddy_nudge', { name: b.name, stoneId: farStone.id });
        }
      }
    }
  }

  _stepEvents(dt) {
    const allowed = this.match.events || [];
    if (!allowed.length) return;

    // Moving Green Tuk-Tuk Rickshaw
    if (this.rickshaw.active) {
      this.rickshaw.x += this.rickshaw.dir * this.rickshaw.speed * dt;
      if ((this.rickshaw.dir > 0 && this.rickshaw.x > 6.8) || (this.rickshaw.dir < 0 && this.rickshaw.x < -6.8)) {
        this.rickshaw.active = false;
      }
    }

    // Sheru the Street Dog
    if (this.sheru.active) {
      this.sheru.timer -= dt;
      this.sheru.angle += dt * 2.9;
      const nx = Math.cos(this.sheru.angle) * 2.8;
      const nz = Math.sin(this.sheru.angle) * 1.8;
      this.sheru.vx = (nx - this.sheru.x) * 4;
      this.sheru.vz = (nz - this.sheru.z) * 4;
      this.sheru.x = clamp(this.sheru.x + this.sheru.vx * dt, ARENA.minX, ARENA.maxX);
      this.sheru.z = clamp(this.sheru.z + this.sheru.vz * dt, ARENA.minZ, ARENA.maxZ);
      if (this.ball.state === 'dog') {
        this.ball.x = this.sheru.x;
        this.ball.y = 0.42;
        this.ball.z = this.sheru.z;
      }
      if (this.sheru.timer <= 0) {
        this.sheru.active = false;
        if (this.ball.state === 'dog') {
          this.ball.state = 'loose';
          this.ball.y = 0.22;
          this.ball.looseTimer = 0;
        }
      }
    }

    // Aunty Chappal Throw Warning Ring
    if (this.aunty.chappal) {
      const ch = this.aunty.chappal;
      ch.t += dt;
      const u = clamp(ch.t / ch.dur, 0, 1);
      ch.x = ch.sx + (ch.tx - ch.sx) * u;
      ch.z = ch.sz + (ch.tz - ch.sz) * u;
      ch.y = 3.4 * (1 - u) + 0.15 + Math.sin(u * Math.PI) * 1.1;
      if (u >= 1) {
        // Check splash/chappal hit on player (dodge & dodgeGraceTimer always save!)
        const hitDist = dist2D(this.player.x, this.player.z, ch.tx, ch.tz);
        const dodgeProtected = this.player.dodgeTimer > 0 || this.player.dodgeGraceTimer > 0;
        if (hitDist <= 0.95 && dodgeProtected) {
          this._awardStylishDodge();
        } else if (hitDist <= 0.95 && this.player.invulnTimer <= 0) {
          this._hitPlayer('aunty_chappal');
        }
        this.aunty.puddle = { x: ch.tx, z: ch.tz, r: 1.1, timer: 5.5 };
        this.aunty.chappal = null;
        this.emit('chappal_land', { x: ch.tx, z: ch.tz });
      }
    }

    // Trigger next random street comedy event
    this.nextEventTimer -= dt;
    if (this.nextEventTimer <= 0) {
      this.nextEventTimer = 10 + this.rng() * 4;
      const ev = allowed[Math.floor(this.rng() * allowed.length)];
      this.triggerStreetEvent(ev);
    }
  }

  triggerStreetEvent(kind) {
    if (kind === 'rickshaw' && !this.rickshaw.active) {
      const fromLeft = this.rng() < 0.5;
      this.rickshaw = {
        active: true,
        x: fromLeft ? -6.6 : 6.6,
        z: 1.65,
        dir: fromLeft ? 1 : -1,
        speed: 2.5,
        timer: 6,
      };
      this.emit('event_rickshaw', { line: this.pickLine('rickshaw') });
      return true;
    }
    if (kind === 'sheru' && !this.sheru.active && this.phase === 'scramble') {
      this.sheru = { active: true, x: -3.8, z: -0.5, vx: 0, vz: 0, timer: 4.5, angle: 0 };
      // Steals the ball immediately so player gets a hilarious free-stacking window!
      for (const r of this.rivals) { r.hasBall = false; r.aimTimer = 0; }
      this.ball.state = 'dog';
      this.ball.ownerId = null;
      this.emit('event_sheru', { line: this.pickLine('sheru') });
      return true;
    }
    if (kind === 'aunty' && !this.aunty.chappal) {
      this.aunty.mood = 'throwing';
      this.aunty.timer = 2.6;
      this.aunty.chappal = {
        sx: -2.2,
        sz: -3.8,
        x: -2.2,
        y: 3.4,
        z: -3.8,
        tx: clamp(this.player.x + (this.rng() - 0.5) * 0.6, ARENA.minX + 0.6, ARENA.maxX - 0.6),
        tz: clamp(this.player.z + (this.rng() - 0.5) * 0.6, ARENA.minZ + 0.6, ARENA.maxZ - 0.6),
        t: 0,
        dur: 1.15,
      };
      this.emit('event_aunty', { line: this.pickLine('aunty') });
      return true;
    }
    return false;
  }

  _stepRivalsAndBall(dt) {
    const b = this.ball;
    const p = this.player;

    // Update flying tape-ball
    if (b.state === 'flying') {
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.y = 0.72;
      b.trail.push({ x: b.x, y: b.y, z: b.z });
      if (b.trail.length > 8) b.trail.shift();

      // Rickshaw moving cover blocks rival tape-balls!
      const ballPlayerDist = dist2D(b.x, b.z, p.x, p.z);
      const dodgeProtected = p.dodgeTimer > 0 || p.dodgeGraceTimer > 0;
      if (this.rickshaw.active && Math.abs(b.x - this.rickshaw.x) < 1.25 && Math.abs(b.z - this.rickshaw.z) < 0.78) {
        b.state = 'loose';
        b.vx = -b.vx * 0.2;
        b.vz = -b.vz * 0.2;
        b.y = 0.22;
        b.looseTimer = 0;
        b.trail = [];
        this.emit('rickshaw_block', { x: b.x, z: b.z });
      } else if (ballPlayerDist <= 1.25 && dodgeProtected) {
        // Dodge ALWAYS saves from incoming ball — award Stylish Slow-Mo Dodge on close graze!
        this._awardStylishDodge();
      } else if (ballPlayerDist <= 0.62 && p.invulnTimer <= 0) {
        b.state = 'loose';
        b.vx = 0;
        b.vz = 0;
        b.y = 0.22;
        b.looseTimer = 0;
        b.trail = [];
        this._hitPlayer('tape_ball');
        if (this.phase === 'gameover') return;
      } else if (b.x < ARENA.minX - 0.6 || b.x > ARENA.maxX + 0.6 || b.z < ARENA.minZ - 0.6 || b.z > ARENA.maxZ + 0.6) {
        b.state = 'loose';
        b.x = clamp(b.x, ARENA.minX + 0.2, ARENA.maxX - 0.2);
        b.z = clamp(b.z, ARENA.minZ + 0.2, ARENA.maxZ - 0.2);
        b.vx = 0;
        b.vz = 0;
        b.y = 0.22;
        b.looseTimer = 0;
        b.trail = [];
      }
    }

    // Invariant #4: Watchdog if ball stays loose > 3.5s
    if (b.state === 'loose') {
      b.looseTimer += dt;
      if (b.looseTimer >= 3.5) {
        const nearest = this.rivals[0];
        if (nearest) {
          b.state = 'held';
          b.ownerId = nearest.id;
          nearest.hasBall = true;
          nearest.throwCooldown = 0.6;
          b.x = nearest.x;
          b.z = nearest.z;
          b.looseTimer = 0;
          this.emit('ball_recover', { line: this.pickLine('ballRecover') });
        }
      }
    }

    // Rival AI
    for (const r of this.rivals) {
      if (r.speechTimer > 0) {
        r.speechTimer = Math.max(0, r.speechTimer - dt);
        if (r.speechTimer <= 0) r.speech = '';
      }
      if (r.knockdownTimer > 0) {
        r.knockdownTimer = Math.max(0, r.knockdownTimer - dt);
        continue;
      }
      if (r.throwCooldown > 0) r.throwCooldown = Math.max(0, r.throwCooldown - dt);

      if (r.hasBall && b.state === 'held' && b.ownerId === r.id) {
        b.x = r.x + Math.sin(r.facing) * 0.35;
        b.z = r.z + Math.cos(r.facing) * 0.35;
        b.y = 0.88;
        r.facing = Math.atan2(p.x - r.x, p.z - r.z);

        if (r.aimTimer > 0) {
          r.aimTimer -= dt;
          // Track player slightly during first half of aim telegraph, lock on second half so dodge feels fair!
          if (r.aimTimer > 0.32) {
            r.aimX = p.x;
            r.aimZ = p.z;
          }
          if (r.aimTimer <= 0) {
            // Fire tape-ball!
            const dx = r.aimX - r.x;
            const dz = r.aimZ - r.z;
            const d = Math.hypot(dx, dz) || 1;
            const spd = this.match.throwSpeed || 7.2;
            r.hasBall = false;
            r.throwCooldown = this.match.throwCd || 2.4;
            b.state = 'flying';
            b.ownerId = null;
            b.vx = (dx / d) * spd;
            b.vz = (dz / d) * spd;
            b.trail = [];
            this.emit('rival_throw', { rivalId: r.id });
          }
        } else if (r.throwCooldown <= 0) {
          r.aimTimer = 0.72;
          r.aimX = p.x;
          r.aimZ = p.z;
          r.speech = this.pickLine('rivalThrow');
          r.speechTimer = 1.1;
          this.emit('rival_aim', { rivalId: r.id, line: r.speech });
        }
        continue;
      }

      // If ball is loose, closest rival chases it; others flank player!
      let tx = r.homeX + Math.sin(this.elapsed * 0.9 + r.animPhase) * 0.9;
      let tz = r.homeZ + Math.cos(this.elapsed * 0.8 + r.animPhase) * 0.7;
      if (b.state === 'loose') {
        tx = b.x;
        tz = b.z;
        if (dist2D(r.x, r.z, b.x, b.z) <= 0.72) {
          r.hasBall = true;
          b.state = 'held';
          b.ownerId = r.id;
          b.looseTimer = 0;
          r.throwCooldown = Math.min(r.throwCooldown, 0.55);
          continue;
        }
      }
      const dx = tx - r.x;
      const dz = tz - r.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.2) {
        const rSpd = b.state === 'loose' ? 3.55 : 2.3;
        r.vx = (dx / d) * rSpd;
        r.vz = (dz / d) * rSpd;
        r.x = clamp(r.x + r.vx * dt, ARENA.minX, ARENA.maxX);
        r.z = clamp(r.z + r.vz * dt, ARENA.minZ, ARENA.maxZ);
        r.facing = Math.atan2(r.vx, r.vz);
        r.animPhase += dt * 8.5;
      } else {
        r.vx = 0;
        r.vz = 0;
      }
    }
  }

  _hitPlayer(source) {
    const p = this.player;
    this.hearts = Math.max(0, this.hearts - 1);
    this.hitCount += 1;
    p.invulnTimer = 1.45;
    this.garamCharge = 0;

    // Invariant #5: Drop carried stone(s) cleanly within arena bounds (never lose a stone!)
    while (p.carrying.length > 0) {
      const sid = p.carrying.pop();
      const st = this.stones[sid];
      const ang = this.rng() * Math.PI * 2;
      st.state = 'ground';
      st.carrierId = null;
      st.x = clamp(p.x + Math.cos(ang) * 0.9, ARENA.minX + 0.45, ARENA.maxX - 0.45);
      st.z = clamp(p.z + Math.sin(ang) * 0.9, ARENA.minZ + 0.45, ARENA.maxZ - 0.45);
      st.y = 0.08;
    }

    this.emit('player_hit', { source, hearts: this.hearts, line: this.pickLine('hit') });
    if (this.hearts <= 0) {
      this._triggerGameOver('tagged_out');
    }
  }

  _stepFielding(dt) {
    const p = this.player;
    if (p.throwCd > 0) p.throwCd = Math.max(0, p.throwCd - dt);
    this._stepEvents(dt);

    // Update player-thrown tape-balls
    for (let i = this.fieldingBalls.length - 1; i >= 0; i--) {
      const fb = this.fieldingBalls[i];
      fb.x += fb.vx * dt;
      fb.z += fb.vz * dt;
      fb.life -= dt;
      let hit = false;
      for (const r of this.rivals) {
        if (r.out) continue;
        if (dist2D(fb.x, fb.z, r.x, r.z) <= 0.72) {
          r.out = true;
          r.knockdownTimer = 2.5;
          if (r.carryingStoneId !== null) {
            const st = this.stones[r.carryingStoneId];
            st.state = 'ground';
            st.carrierId = null;
            st.x = clamp(r.x, ARENA.minX + 0.45, ARENA.maxX - 0.45);
            st.z = clamp(r.z, ARENA.minZ + 0.45, ARENA.maxZ - 0.45);
            st.y = 0.08;
            r.carryingStoneId = null;
          }
          this._awardCoins(30, 'OUT!!');
          this.emit('rival_tagged', { rivalId: r.id, x: r.x, z: r.z });
          hit = true;
          break;
        }
      }
      if (hit || fb.life <= 0 || fb.x < ARENA.minX - 1 || fb.x > ARENA.maxX + 1 || fb.z < ARENA.minZ - 1 || fb.z > ARENA.maxZ + 1) {
        this.fieldingBalls.splice(i, 1);
      }
    }

    // Check if all rivals tagged out -> Victory!
    const alive = this.rivals.filter((r) => !r.out);
    if (alive.length === 0) {
      this._triggerVictory();
      return;
    }

    // Alive rivals try to grab ground stones & stack them!
    for (const r of alive) {
      let tx = 0;
      let tz = 0;
      if (r.carryingStoneId !== null) {
        const st = this.stones[r.carryingStoneId];
        st.x = r.x;
        st.z = r.z;
        st.y = 0.86;
        if (dist2D(r.x, r.z, 0, 0) <= ARENA.circleRadius) {
          st.state = 'stacked';
          st.carrierId = null;
          st.stackIndex = this.stackedCount;
          st.x = 0;
          st.z = 0;
          st.y = 0.06 + this.stackedCount * 0.11;
          r.carryingStoneId = null;
          this.stackedCount += 1;
          if (this.stackedCount >= ARENA.stoneCount) {
            this._triggerGameOver('rivals_stacked');
            return;
          }
        }
      } else {
        // Find nearest ground stone
        let best = null;
        let bestD = Infinity;
        for (const st of this.stones) {
          if (st.state !== 'ground') continue;
          const d = dist2D(r.x, r.z, st.x, st.z);
          if (d < bestD) { bestD = d; best = st; }
        }
        if (best) {
          tx = best.x;
          tz = best.z;
          if (bestD <= 0.7) {
            best.state = 'rival_carried';
            best.carrierId = r.id;
            r.carryingStoneId = best.id;
          }
        } else {
          tx = r.homeX;
          tz = r.homeZ;
        }
      }

      const dx = tx - r.x;
      const dz = tz - r.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.12) {
        const spd = 2.05 + this.matchIndex * 0.045;
        r.vx = (dx / d) * spd;
        r.vz = (dz / d) * spd;
        r.x = clamp(r.x + r.vx * dt, ARENA.minX, ARENA.maxX);
        r.z = clamp(r.z + r.vz * dt, ARENA.minZ, ARENA.maxZ);
        r.facing = Math.atan2(r.vx, r.vz);
        r.animPhase += dt * 8.5;
      }
    }
  }
}
