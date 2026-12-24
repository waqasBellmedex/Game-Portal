// Pure decoupled core engine for Bakra Bhaag Gaya! (v2: Limited Ropes, Naughty Juke, Pack Attack, Poo, Susu+Mask, BOO BAKRA)
// Zero DOM, zero Three.js imports — 100% unit-testable in Node.

export const ARENA = {
  minX: -7.8,
  maxX: 7.8,
  minZ: -5.4,
  maxZ: 5.8,
  pen: { x: 0, z: -4.05, halfW: 1.9, halfD: 1.15 },
  sabziCart: { x: 6.1, z: 1.05, r: 1.25 },
  clothesline: { x: -5.95, z: -1.65, r: 1.15 },
  charpai: { x: -5.85, z: 2.35, r: 1.05 },
  rickshaw: { x: 6.15, z: -2.4, r: 1.35 },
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
    unlockedLevel: 0,
    stars: {},
    upgrades: { rope: 0, chara: 0, chappal: 0, helper: 0 },
    outfitsOwned: ['teal'],
    outfit: 'teal',
    bestScore: 0,
  };
}

export function sanitizeSave(raw, config) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const maxIdx = Math.max(0, (config?.levels?.length || 20) - 1);
  base.coins = Number.isFinite(raw.coins) && raw.coins >= 0 ? Math.floor(raw.coins) : 0;
  base.unlockedLevel = Number.isFinite(raw.unlockedLevel) ? clamp(Math.floor(raw.unlockedLevel), 0, maxIdx) : 0;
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

export function isInsidePen(x, z, margin = 0.22) {
  return (
    Math.abs(x - ARENA.pen.x) <= ARENA.pen.halfW + margin &&
    Math.abs(z - ARENA.pen.z) <= ARENA.pen.halfD + margin
  );
}

export class BakraEngine {
  constructor(config, saveData = null, rng = Math.random) {
    this.config = config;
    this.rng = rng;
    this.save = sanitizeSave(saveData, config);
    this.levelIndex = 0;
    this.level = config.levels[0];
    this.events = [];
    this.paused = false;

    this.phase = 'menu'; // menu | playing | victory | gameover
    this.failReason = null;
    this.score = 0;
    this.levelCoins = 0;
    this.timeLeft = 72;
    this.elapsed = 0;
    this.hearts = 3;
    this.maxHearts = 3;
    this.starsEarned = 0;
    this.propertyWrecks = 0;
    this.stylishCatches = 0;

    // Eid Fever & Clean Rope Streak
    this.feverStreak = 0;
    this.feverTimer = 0;
    this.cleanCatchStreak = 0;

    // Limited Ropes (bakras.length + 2 + upgrade bonus)
    this.ropes = 5;
    this.maxStartingRopes = 5;
    this.ropePickup = null; // { x, z, timer }
    this.ropeDropTimer = 13;
    this.ropeDropsUsed = 0;

    // Player Hero
    this.player = {
      x: 0,
      z: 2.35,
      vx: 0,
      vz: 0,
      facing: Math.PI,
      inputX: 0,
      inputZ: 0,
      targetX: null,
      targetZ: null,
      targetBakraId: null,
      targetKind: null,
      invulnTimer: 0,
      stunTimer: 0,
      yankCd: 0,
      maskTimer: 0, // >0 wearing 3D mask (immune to Smelly & Boo Bakra stink!)
      breath: 1.0, // 1.0 -> 0.0 drains fast when holding Smelly / Boo Bakra without mask!
      animPhase: 0,
      celebrateTimer: 0,
    };

    // Lasso & Rope Physics
    this.tetheredId = null;
    this.ropeTension = 0;
    this.lassoFlight = null;
    this.lassoCd = 0;

    // Chara Grass Bait, Mask Pickup, Poo Piles, Susu Puddles
    this.chara = null;
    this.charaCd = 0;
    this.maskPickup = null; // { x, z, timer }
    this.poos = []; // { id, x, z, timer }
    this.susus = []; // { id, x, z, timer }
    this._hazardSeq = 1;
    this.backupCd = 2.8;

    // Entities
    this.bakras = [];
    this.helpers = [];
    this.tiedCount = 0;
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

  // Upgrade getters (scaled smoothly for spacious 15.6 x 11.2 mohalla chowk!)
  getMoveSpeed() {
    const lv = this.save.upgrades.chappal || 0;
    const base = 5.45 + lv * 0.45;
    return this.feverTimer > 0 ? base * 1.26 : base;
  }

  getLassoRange() {
    const lv = this.save.upgrades.rope || 0;
    const base = 4.35 + lv * 0.62;
    return this.feverTimer > 0 ? base + 1.2 : base;
  }

  getStartingRopes(bakraCount) {
    const lv = this.save.upgrades.rope || 0;
    const extra = lv >= 3 ? 2 : lv >= 2 ? 1 : 0;
    return bakraCount + 2 + extra;
  }

  getTensionScale() {
    if (this.feverTimer > 0) return 0;
    const lv = this.save.upgrades.rope || 0;
    return Math.max(0.55, 1.0 - lv * 0.14);
  }

  getCharaCooldown() {
    const lv = this.save.upgrades.chara || 0;
    return Math.max(3.8, 7.2 - lv * 1.1);
  }

  getCharaRadius() {
    const lv = this.save.upgrades.chara || 0;
    return 4.1 + lv * 0.8;
  }

  getHelperCount() {
    const lv = this.save.upgrades.helper || 0;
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

  startLevel(index = this.levelIndex) {
    const idx = clamp(index, 0, this.config.levels.length - 1);
    this.levelIndex = idx;
    this.level = this.config.levels[idx];
    this.events = [];
    this.paused = false;
    this.phase = 'playing';
    this.failReason = null;
    this.score = 0;
    this.levelCoins = 0;
    this.timeLeft = this.level.duration;
    this.elapsed = 0;
    this.hearts = 3;
    this.starsEarned = 0;
    this.propertyWrecks = 0;
    this.stylishCatches = 0;
    this.feverStreak = 0;
    this.feverTimer = 0;
    this.cleanCatchStreak = 0;

    this.player.x = 0;
    this.player.z = 3.6;
    this.player.vx = 0;
    this.player.vz = 0;
    this.player.facing = Math.PI;
    this.player.inputX = 0;
    this.player.inputZ = 0;
    this.player.targetX = null;
    this.player.targetZ = null;
    this.player.targetBakraId = null;
    this.player.targetKind = null;
    this.player.invulnTimer = 0;
    this.player.stunTimer = 0;
    this.player.yankCd = 0;
    this.player.maskTimer = 0;
    this.player.breath = 1.0;
    this.player.celebrateTimer = 0;

    this.tetheredId = null;
    this.ropeTension = 0;
    this.lassoFlight = null;
    this.lassoCd = 0;
    this.chara = null;
    this.charaCd = 0;
    this.maskPickup = null;
    this.ropePickup = null;
    this.ropeDropTimer = 13.5;
    this.ropeDropsUsed = 0;
    this.poos = [];
    this.susus = [];
    this.backupCd = 2.6;
    this.tiedCount = 0;

    this._spawnBakras();
    this._spawnHelpers();
    this.ropes = this.getStartingRopes(this.bakras.length);
    this.maxStartingRopes = this.ropes;

    // If level starts with a BOO BAKRA, spawn a Mask pickup cleanly so players can grab it!
    if (this.bakras.some((b) => b.type === 'boo')) {
      this._spawnMaskPickup();
    }

    this.emit('level_start', { levelIndex: idx, name: this.level.name, totalBakras: this.bakras.length, ropes: this.ropes });
  }

  _spawnBakras() {
    const spots = [
      { x: -3.8, z: 0.6 },
      { x: 3.7, z: 0.4 },
      { x: -2.8, z: 3.4 },
      { x: 3.2, z: 3.2 },
      { x: 0.3, z: -0.2 },
      { x: -4.2, z: -0.8 },
    ];
    this.bakras = (this.level.bakras || ['desi', 'desi']).map((typeKey, i) => {
      const def = this.config.bakraTypes[typeKey] || this.config.bakraTypes.desi;
      const sp = spots[i % spots.length];
      const isBoo = typeKey === 'boo';
      return {
        id: `bakra_${i}`,
        type: typeKey,
        def,
        x: sp.x + (this.rng() - 0.5) * 0.4,
        z: sp.z + (this.rng() - 0.5) * 0.4,
        vx: 0,
        vz: 0,
        facing: this.rng() * Math.PI * 2,
        state: 'roam', // roam | lured | windup | charge | dizzy | tethered | tied
        stateTimer: 1.4 + this.rng() * 1.4,
        chargeDirX: 0,
        chargeDirZ: 1,
        raidCd: 4.5 + i * 1.5,
        chargeCd: 3.5 + i * 1.2,
        pooCd: 5.5 + i * 2.2 + this.rng() * 3.0,
        freeTime: 0,
        smelly: isBoo,
        pootCd: isBoo ? 2.4 : 99,
        animPhase: i * 1.7,
        penSlot: i,
        speech: '',
        speechTimer: 0,
        hasDupatta: false,
      };
    });
  }

  _spawnHelpers() {
    const count = this.getHelperCount();
    const shirts = ['#06b6d4', '#10b981'];
    this.helpers = Array.from({ length: count }, (_, i) => ({
      id: `helper_${i}`,
      shirt: shirts[i % shirts.length],
      x: i === 0 ? -2.4 : 2.4,
      z: -1.3,
      vx: 0,
      vz: 0,
      facing: 0,
      animPhase: i * 1.5,
    }));
  }

  _spawnMaskPickup() {
    if (this.maskPickup) return;
    const x = this.rng() < 0.5 ? -3.1 : 3.1;
    const z = -1.6;
    this.maskPickup = { x, z, timer: 18 };
    this.emit('mask_spawned', { x, z });
  }

  _spawnRopePickup() {
    if (this.ropePickup || this.ropeDropsUsed >= 3) return;
    this.ropeDropsUsed += 1;
    const x = clamp((this.rng() - 0.5) * 9.0, -4.5, 4.5);
    const z = clamp(0.4 + (this.rng() - 0.5) * 3.8, -1.5, 3.6);
    this.ropePickup = { x, z, timer: 13 };
    this.emit('rope_pickup_spawned', { x, z });
  }

  setMoveInput(dx, dz) {
    const len = Math.hypot(dx, dz);
    if (len > 0.06) {
      const mag = clamp((len - 0.06) / 0.94, 0, 1);
      this.player.inputX = (dx / len) * mag;
      this.player.inputZ = (dz / len) * mag;
      this.player.targetX = null;
      this.player.targetZ = null;
      this.player.targetBakraId = null;
      this.player.targetKind = null;
    } else {
      this.player.inputX = 0;
      this.player.inputZ = 0;
    }
  }

  commandClickGround(wx, wz) {
    if (this.phase !== 'playing') return;
    const cx = clamp(wx, ARENA.minX, ARENA.maxX);
    const cz = clamp(wz, ARENA.minZ, ARENA.maxZ);

    // Click near Mask or Rope Pickup -> auto-run straight to grab it!
    if (this.maskPickup && dist2D(cx, cz, this.maskPickup.x, this.maskPickup.z) <= 1.15) {
      this.player.targetBakraId = null;
      this.player.targetX = this.maskPickup.x;
      this.player.targetZ = this.maskPickup.z;
      this.player.targetKind = 'pickup';
      return;
    }
    if (this.ropePickup && dist2D(cx, cz, this.ropePickup.x, this.ropePickup.z) <= 1.15) {
      this.player.targetBakraId = null;
      this.player.targetX = this.ropePickup.x;
      this.player.targetZ = this.ropePickup.z;
      this.player.targetKind = 'pickup';
      return;
    }

    if (this.tetheredId && isInsidePen(cx, cz, 1.15)) {
      this.player.targetBakraId = null;
      this.player.targetX = ARENA.pen.x;
      this.player.targetZ = ARENA.pen.z;
      this.player.targetKind = 'pen';
      return;
    }

    if (!this.tetheredId) {
      let best = null;
      let bestD = 1.45;
      for (const bk of this.bakras) {
        if (bk.state === 'tied' || bk.state === 'tethered') continue;
        const d = dist2D(cx, cz, bk.x, bk.z);
        if (d < bestD) { bestD = d; best = bk; }
      }
      if (best) {
        const distToPlayer = dist2D(this.player.x, this.player.z, best.x, best.z);
        if (distToPlayer <= this.getLassoRange() && !this.lassoFlight && this.lassoCd <= 0 && this.ropes > 0) {
          this.throwLasso(best.id);
          return;
        }
        this.player.targetBakraId = best.id;
        this.player.targetX = best.x;
        this.player.targetZ = best.z;
        this.player.targetKind = 'bakra';
        return;
      }
    }

    this.player.targetBakraId = null;
    this.player.targetX = cx;
    this.player.targetZ = cz;
    this.player.targetKind = 'ground';
  }

  throwLasso(preferredBakraId = null) {
    if (this.phase !== 'playing' || this.player.stunTimer > 0) return false;
    if (this.tetheredId) return this.yankRope();
    if (this.lassoFlight || this.lassoCd > 0) return false;

    if (this.ropes <= 0) {
      this.emit('no_rope', { line: 'RASSI KHATAM! BUNDLE UTHAO!' });
      return false;
    }

    const range = this.getLassoRange();
    let target = null;
    if (preferredBakraId) {
      const cand = this.bakras.find((b) => b.id === preferredBakraId && b.state !== 'tied');
      if (cand && dist2D(this.player.x, this.player.z, cand.x, cand.z) <= range + 0.45) {
        target = cand;
      }
    }
    if (!target) {
      let bestD = range;
      for (const bk of this.bakras) {
        if (bk.state === 'tied') continue;
        const d = dist2D(this.player.x, this.player.z, bk.x, bk.z);
        if (d <= bestD) { bestD = d; target = bk; }
      }
    }

    // Consume 1 Rope on every throw!
    this.ropes = Math.max(0, this.ropes - 1);
    this.lassoCd = 0.35;

    if (target) {
      const dx = target.x - this.player.x;
      const dz = target.z - this.player.z;
      const throwDist = Math.hypot(dx, dz);
      this.player.facing = Math.atan2(dx, dz);
      this.lassoFlight = {
        sx: this.player.x,
        sz: this.player.z,
        tx: target.x,
        tz: target.z,
        x: this.player.x,
        z: this.player.z,
        targetId: target.id,
        throwDist,
        t: 0,
        dur: 0.22,
      };
      this.emit('lasso_thrown', { targetId: target.id, ropesLeft: this.ropes });
    } else {
      this.cleanCatchStreak = 0;
      const tx = clamp(this.player.x + Math.sin(this.player.facing) * 2.4, ARENA.minX, ARENA.maxX);
      const tz = clamp(this.player.z + Math.cos(this.player.facing) * 2.4, ARENA.minZ, ARENA.maxZ);
      this.lassoFlight = {
        sx: this.player.x,
        sz: this.player.z,
        tx,
        tz,
        x: this.player.x,
        z: this.player.z,
        targetId: null,
        throwDist: 2.4,
        t: 0,
        dur: 0.22,
      };
      this.emit('lasso_thrown', { targetId: null, ropesLeft: this.ropes });
    }
    return true;
  }

  yankRope() {
    if (!this.tetheredId || this.player.yankCd > 0) return false;
    const bk = this.bakras.find((b) => b.id === this.tetheredId);
    if (!bk || bk.state !== 'tethered') return false;

    const lv = this.save.upgrades.rope || 0;
    this.player.yankCd = 0.4;
    const pullAmt = 1.05 + lv * 0.2;
    const tx = this.player.x * 0.65 + ARENA.pen.x * 0.35;
    const tz = this.player.z * 0.65 + ARENA.pen.z * 0.35;
    const dx = tx - bk.x;
    const dz = tz - bk.z;
    const d = Math.hypot(dx, dz) || 1;
    bk.x = clamp(bk.x + (dx / d) * Math.min(pullAmt, d), ARENA.minX + 0.3, ARENA.maxX - 0.3);
    bk.z = clamp(bk.z + (dz / d) * Math.min(pullAmt, d), ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
    this.ropeTension = Math.max(0, this.ropeTension - 0.14);
    this.emit('rope_yank', { bakraId: bk.id, x: bk.x, z: bk.z });

    if (isInsidePen(bk.x, bk.z, 0.25)) {
      this._tieBakra(bk);
    }
    return true;
  }

  tossChara() {
    if (this.phase !== 'playing' || this.charaCd > 0) return false;
    this.charaCd = this.getCharaCooldown();
    const cx = clamp(this.player.x + Math.sin(this.player.facing) * 1.15, ARENA.minX + 0.5, ARENA.maxX - 0.5);
    const cz = clamp(this.player.z + Math.cos(this.player.facing) * 1.15, ARENA.minZ + 0.5, ARENA.maxZ - 0.5);
    this.chara = { x: cx, z: cz, timer: 4.2, radius: this.getCharaRadius() };
    this.emit('chara_tossed', { x: cx, z: cz, line: this.pickLine('chara') });
    return true;
  }

  _awardCoins(amount, reason = '') {
    this.levelCoins += amount;
    this.score += amount * 10;
    this.save.coins += amount;
    if (this.score > this.save.bestScore) this.save.bestScore = this.score;
    this.emit('coins_earned', { amount, reason, totalCoins: this.save.coins, score: this.score });
  }

  _attachTether(bk) {
    if (bk.state === 'tied') return;
    const wasDizzy = bk.state === 'dizzy';
    bk.state = 'tethered';
    bk.hasDupatta = false;
    this.tetheredId = bk.id;
    this.ropeTension = 0.08;
    bk.speech = bk.type === 'boo' ? this.pickLine('boo') : this.pickLine('bleat');
    bk.speechTimer = 1.5;
    this.player.targetBakraId = null;

    if (wasDizzy) {
      this.stylishCatches += 1;
      this.ropes += 1; // Dizzy catch refunds +1 rope!
      this._awardCoins(35, 'Dizzy Catch +1 Rassi!');
      this.emit('stylish_catch', { bakraId: bk.id, x: bk.x, z: bk.z, line: 'SHABAASH! +1 RASSI!' });
    }
    this.emit('bakra_lassoed', { bakraId: bk.id, type: bk.type, smelly: bk.smelly, x: bk.x, z: bk.z, line: bk.speech });
  }

  _tieBakra(bk) {
    if (bk.state === 'tied') return;
    bk.state = 'tied';
    bk.hasDupatta = false;
    const cols = 3;
    const col = this.tiedCount % cols;
    const row = Math.floor(this.tiedCount / cols);
    bk.x = ARENA.pen.x + (col - 1) * 1.1;
    bk.z = ARENA.pen.z + (row === 0 ? -0.35 : 0.45);
    bk.vx = 0;
    bk.vz = 0;
    bk.facing = 0;

    if (this.tetheredId === bk.id) {
      this.tetheredId = null;
      this.ropeTension = 0;
    }
    this.tiedCount += 1;
    this.feverStreak += 1;
    this.cleanCatchStreak += 1;

    const bonus = bk.def.reward || 40;
    this._awardCoins(bonus, `${bk.def.label} Tied!`);
    this.emit('bakra_tied', {
      bakraId: bk.id,
      type: bk.type,
      tiedCount: this.tiedCount,
      total: this.bakras.length,
      line: this.pickLine('tied'),
      x: bk.x,
      z: bk.z,
    });

    // 2x Clean Catch Streak -> Win +1 Bonus Rassi!
    if (this.cleanCatchStreak >= 2 && this.tiedCount < this.bakras.length) {
      this.cleanCatchStreak = 0;
      this.ropes += 1;
      this.emit('rope_bonus', { ropes: this.ropes, x: bk.x, z: bk.z, line: this.pickLine('ropeBonus') });
    }

    if (this.feverStreak >= 3 && this.feverTimer <= 0) {
      this.feverStreak = 0;
      this.feverTimer = 6.0;
      this.emit('eid_fever', { line: this.pickLine('fever') });
    }

    if (this.tiedCount >= this.bakras.length) {
      this._triggerVictory();
    }
  }

  _snapRope(bk) {
    this.tetheredId = null;
    this.ropeTension = 0;
    this.feverStreak = 0;
    this.cleanCatchStreak = 0;
    if (bk && bk.state === 'tethered') {
      bk.state = 'roam';
      bk.stateTimer = 1.6;
      const dx = bk.x - this.player.x;
      const dz = bk.z - this.player.z;
      const d = Math.hypot(dx, dz) || 1;
      bk.vx = (dx / d) * 4.2;
      bk.vz = (dz / d) * 4.2;
      bk.speech = this.pickLine('snap');
      bk.speechTimer = 1.4;
      this.emit('rope_snapped', { bakraId: bk.id, x: bk.x, z: bk.z, line: bk.speech });
    }
  }

  _damagePlayer(reason, lineKey, knockFrom = null) {
    const p = this.player;
    if (p.invulnTimer > 0) return;
    this.hearts = Math.max(0, this.hearts - 1);
    p.invulnTimer = 1.45;
    p.stunTimer = reason === 'stink' ? 0.15 : 0.36;
    this.feverStreak = 0;

    if (knockFrom) {
      const dx = p.x - knockFrom.x;
      const dz = p.z - knockFrom.z;
      const d = Math.hypot(dx, dz) || 1;
      p.x = clamp(p.x + (dx / d) * 1.1, ARENA.minX + 0.3, ARENA.maxX - 0.3);
      p.z = clamp(p.z + (dz / d) * 1.1, ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
      // Only a physical headbutt snaps a currently held rope; smell/poo lets you keep fighting or recover cleanly
      if (reason === 'headbutt' && this.tetheredId) {
        const held = this.bakras.find((b) => b.id === this.tetheredId);
        this._snapRope(held);
      }
    }

    this.emit('player_hit', { reason, hearts: this.hearts, x: p.x, z: p.z, line: this.pickLine(lineKey) });
    if (this.hearts <= 0) {
      this._triggerGameOver(reason === 'poo' ? 'stepped_poo' : reason === 'stink' ? 'stink_knockout' : 'headbutted');
    }
  }

  _triggerVictory() {
    if (this.phase === 'victory' || this.phase === 'gameover') return;
    this.phase = 'victory';
    this.player.celebrateTimer = 3.0;
    let stars = 1;
    if (this.hearts >= 2) stars = 2;
    if (this.hearts >= 2 && this.timeLeft >= 14 && this.propertyWrecks <= 2) stars = 3;
    this.starsEarned = stars;

    const prev = this.save.stars[this.levelIndex] || 0;
    if (stars > prev) this.save.stars[this.levelIndex] = stars;
    if (this.levelIndex + 1 > this.save.unlockedLevel && this.levelIndex + 1 < this.config.levels.length) {
      this.save.unlockedLevel = this.levelIndex + 1;
    }
    const reward = (this.level.reward || 80) + stars * 20;
    this._awardCoins(reward, 'Level Complete!');
    this.emit('level_won', {
      stars,
      reward,
      score: this.score,
      levelCoins: this.levelCoins,
      line: 'EID MUBARAK! SAB BAKRAY PAKDAY GAYE!',
    });
  }

  _triggerGameOver(reason) {
    if (this.phase === 'victory' || this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.failReason = reason;
    this.emit('level_lost', { reason, score: this.score, levelCoins: this.levelCoins });
  }

  _deflectProp(entity, prop) {
    const dx = entity.x - prop.x;
    const dz = entity.z - prop.z;
    const d = Math.hypot(dx, dz);
    if (d < prop.r && d > 0.001) {
      entity.x = clamp(prop.x + (dx / d) * prop.r, ARENA.minX + 0.25, ARENA.maxX - 0.25);
      entity.z = clamp(prop.z + (dz / d) * prop.r, ARENA.minZ + 0.25, ARENA.maxZ - 0.25);
      return true;
    }
    return false;
  }

  step(rawDt) {
    if (this.paused) return;
    const dt = clamp(rawDt, 0, 0.08);
    if (this.phase !== 'playing') {
      if (this.player.celebrateTimer > 0) this.player.celebrateTimer = Math.max(0, this.player.celebrateTimer - dt);
      return;
    }

    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this._triggerGameOver('time_up');
      return;
    }

    if (this.feverTimer > 0) this.feverTimer = Math.max(0, this.feverTimer - dt);
    if (this.lassoCd > 0) this.lassoCd = Math.max(0, this.lassoCd - dt);
    if (this.charaCd > 0) this.charaCd = Math.max(0, this.charaCd - dt);
    if (this.backupCd > 0) this.backupCd = Math.max(0, this.backupCd - dt);
    if (this.chara) {
      this.chara.timer -= dt;
      if (this.chara.timer <= 0) this.chara = null;
    }

    this._stepPickupsAndHazards(dt);
    this._stepPlayer(dt);
    this._stepLassoFlight(dt);
    this._stepHelpers(dt);
    this._stepBakras(dt);

    // Check Out of Ropes fail condition cleanly (only when 0 ropes, no tether, no flight, no bundle on ground, and all 3 emergency drops used)
    const remaining = this.bakras.length - this.tiedCount;
    if (this.phase === 'playing' && remaining > 0 && this.ropes === 0 && !this.tetheredId && !this.lassoFlight) {
      if (!this.ropePickup) {
        if (this.ropeDropsUsed < 3) {
          this._spawnRopePickup();
        } else {
          this._triggerGameOver('out_of_ropes');
        }
      }
    }
  }

  _stepPickupsAndHazards(dt) {
    const p = this.player;

    // Periodic Rassi Bundle drop (so player can earn extra ropes!)
    const remaining = this.bakras.length - this.tiedCount;
    if (!this.ropePickup && this.ropeDropsUsed < 3) {
      this.ropeDropTimer -= dt;
      if (this.ropeDropTimer <= 0 || (this.ropes < remaining && !this.tetheredId && this.ropeDropTimer > 1.5)) {
        this.ropeDropTimer = 14;
        this._spawnRopePickup();
      }
    }
    if (this.ropePickup) {
      this.ropePickup.timer -= dt;
      if (dist2D(p.x, p.z, this.ropePickup.x, this.ropePickup.z) <= 0.95) {
        this.ropes += 1;
        this.emit('rope_bonus', { ropes: this.ropes, x: this.ropePickup.x, z: this.ropePickup.z, line: this.pickLine('ropeBonus') });
        this.ropePickup = null;
      } else if (this.ropePickup.timer <= 0) {
        this.ropePickup = null;
      }
    }

    // Mask Pickup spawning whenever any Smelly or Boo Bakra is loose and player has no Mask!
    const anySmelly = this.bakras.some((b) => b.state !== 'tied' && (b.smelly || b.type === 'boo'));
    if (anySmelly && p.maskTimer <= 0 && !this.maskPickup) {
      this._spawnMaskPickup();
    }
    if (this.maskPickup) {
      this.maskPickup.timer -= dt;
      if (dist2D(p.x, p.z, this.maskPickup.x, this.maskPickup.z) <= 0.95) {
        p.maskTimer = 12.5;
        p.breath = 1.0;
        this.emit('mask_equipped', { x: this.maskPickup.x, z: this.maskPickup.z, line: this.pickLine('mask') });
        this.maskPickup = null;
      } else if (this.maskPickup.timer <= 0) {
        this.maskPickup = null;
      }
    }

    // Step Poo Piles (9s lifetime; stepping on one loses 1 Heart!)
    for (let i = this.poos.length - 1; i >= 0; i--) {
      const po = this.poos[i];
      po.timer -= dt;
      if (dist2D(p.x, p.z, po.x, po.z) <= 0.56 && p.invulnTimer <= 0) {
        this.poos.splice(i, 1);
        this._damagePlayer('poo', 'poo', null);
        if (this.phase !== 'playing') return;
        continue;
      }
      if (po.timer <= 0) this.poos.splice(i, 1);
    }

    // Step Susu Puddles (visual + slight slip slowdown)
    for (let i = this.susus.length - 1; i >= 0; i--) {
      this.susus[i].timer -= dt;
      if (this.susus[i].timer <= 0) this.susus.splice(i, 1);
    }
  }

  _stepPlayer(dt) {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.yankCd > 0) p.yankCd = Math.max(0, p.yankCd - dt);
    if (p.maskTimer > 0) p.maskTimer = Math.max(0, p.maskTimer - dt);

    // Track clicked distant Bakra & auto-lasso when within range
    if (p.targetBakraId) {
      const bk = this.bakras.find((b) => b.id === p.targetBakraId && b.state !== 'tied' && b.state !== 'tethered');
      if (!bk || this.tetheredId) {
        p.targetBakraId = null;
        p.targetX = null;
        p.targetZ = null;
        p.targetKind = null;
      } else {
        p.targetX = bk.x;
        p.targetZ = bk.z;
        if (dist2D(p.x, p.z, bk.x, bk.z) <= this.getLassoRange() * 0.85 && !this.lassoFlight && this.lassoCd <= 0 && this.ropes > 0) {
          this.throwLasso(bk.id);
        }
      }
    }

    let speed = this.getMoveSpeed();
    if (this.susus.some((su) => dist2D(p.x, p.z, su.x, su.z) <= 0.72)) {
      speed *= 0.74; // Slippery susu slowdown!
    }
    if (this.tetheredId) {
      const bk = this.bakras.find((b) => b.id === this.tetheredId);
      if (bk) {
        const gripBonus = (this.save.upgrades.chappal || 0) * 0.08;
        const drag = Math.max(0.1, bk.def.pullResist - gripBonus) * (this.feverTimer > 0 ? 0.3 : 1);
        speed *= (1 - drag * 0.45);
      }
    }

    let desiredVx = 0;
    let desiredVz = 0;
    if (p.stunTimer <= 0) {
      if (Math.hypot(p.inputX, p.inputZ) > 0.02) {
        desiredVx = p.inputX * speed;
        desiredVz = p.inputZ * speed;
      } else if (p.targetX !== null && p.targetZ !== null) {
        const dx = p.targetX - p.x;
        const dz = p.targetZ - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.22) {
          p.targetX = null;
          p.targetZ = null;
          p.targetBakraId = null;
          p.targetKind = null;
        } else {
          desiredVx = (dx / d) * speed;
          desiredVz = (dz / d) * speed;
        }
      }
    }

    const blend = 1 - Math.exp(-16 * dt);
    p.vx += (desiredVx - p.vx) * blend;
    p.vz += (desiredVz - p.vz) * blend;
    if (Math.hypot(desiredVx, desiredVz) > 0.15) {
      p.facing = lerpAngle(p.facing, Math.atan2(desiredVx, desiredVz), 1 - Math.exp(-18 * dt));
    }

    p.x = clamp(p.x + p.vx * dt, ARENA.minX, ARENA.maxX);
    p.z = clamp(p.z + p.vz * dt, ARENA.minZ, ARENA.maxZ);
    this._deflectProp(p, ARENA.sabziCart);
    this._deflectProp(p, ARENA.charpai);
    this._deflectProp(p, ARENA.rickshaw);

    const spdNow = Math.hypot(p.vx, p.vz);
    if (spdNow > 0.2) p.animPhase += dt * (7 + spdNow * 1.15);

    // Smelly / BOO BAKRA Breath Drain (drains rapidly if holding stinky Bakra WITHOUT a Mask!)
    const held = this.tetheredId ? this.bakras.find((b) => b.id === this.tetheredId) : null;
    if (held && (held.smelly || held.type === 'boo') && p.maskTimer <= 0) {
      const drainRate = held.type === 'boo' ? 0.36 : 0.17;
      p.breath = Math.max(0, p.breath - drainRate * dt);
      if (p.breath <= 0) {
        p.breath = 1.0;
        this._damagePlayer('stink', 'boo', null);
      }
    } else {
      p.breath = Math.min(1.0, p.breath + 0.55 * dt);
    }
  }

  _stepLassoFlight(dt) {
    if (!this.lassoFlight) return;
    const lf = this.lassoFlight;
    lf.t += dt;
    if (lf.targetId) {
      const bk = this.bakras.find((b) => b.id === lf.targetId && b.state !== 'tied');
      if (bk) { lf.tx = bk.x; lf.tz = bk.z; }
    }
    const u = clamp(lf.t / lf.dur, 0, 1);
    lf.x = lf.sx + (lf.tx - lf.sx) * u;
    lf.z = lf.sz + (lf.tz - lf.sz) * u;
    if (u >= 1) {
      const done = this.lassoFlight;
      this.lassoFlight = null;
      if (done.targetId) {
        const bk = this.bakras.find((b) => b.id === done.targetId && b.state !== 'tied');
        if (bk && dist2D(done.x, done.z, bk.x, bk.z) <= 1.25) {
          // Naughty Bakra Juke! If thrown from far (>2.2u) and NOT lured by Chara and NOT dizzy -> cheeky side-hop dodge!
          const canJuke = done.throwDist > 2.2 && bk.state !== 'lured' && bk.state !== 'dizzy' && this.feverTimer <= 0;
          const jukeChance = bk.def.jukeChance || 0.25;
          if (canJuke && this.rng() < jukeChance) {
            this.cleanCatchStreak = 0;
            const dx = bk.x - this.player.x;
            const dz = bk.z - this.player.z;
            const d = Math.hypot(dx, dz) || 1;
            const side = this.rng() < 0.5 ? 1 : -1;
            bk.x = clamp(bk.x + (-dz / d) * side * 1.05, ARENA.minX + 0.35, ARENA.maxX - 0.35);
            bk.z = clamp(bk.z + (dx / d) * side * 1.05, ARENA.minZ + 0.35, ARENA.maxZ - 0.35);
            bk.speech = this.pickLine('juke');
            bk.speechTimer = 1.2;
            this.emit('bakra_juked', { bakraId: bk.id, x: bk.x, z: bk.z, line: bk.speech });
            return;
          }
          this._attachTether(bk);
        }
      }
    }
  }

  _stepHelpers(dt) {
    for (const h of this.helpers) {
      let target = null;
      let bestD = -1;
      for (const bk of this.bakras) {
        if (bk.state === 'tied' || bk.state === 'tethered') continue;
        const d = dist2D(bk.x, bk.z, ARENA.pen.x, ARENA.pen.z);
        if (d > bestD) { bestD = d; target = bk; }
      }
      if (!target) continue;
      const px = target.x - ARENA.pen.x;
      const pz = target.z - ARENA.pen.z;
      const pd = Math.hypot(px, pz) || 1;
      const goalX = clamp(target.x + (px / pd) * 1.1, ARENA.minX + 0.3, ARENA.maxX - 0.3);
      const goalZ = clamp(target.z + (pz / pd) * 1.1, ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
      const dx = goalX - h.x;
      const dz = goalZ - h.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.25) {
        const spd = 3.15;
        h.vx = (dx / d) * spd;
        h.vz = (dz / d) * spd;
        h.x = clamp(h.x + h.vx * dt, ARENA.minX, ARENA.maxX);
        h.z = clamp(h.z + h.vz * dt, ARENA.minZ, ARENA.maxZ);
        h.facing = Math.atan2(h.vx, h.vz);
        h.animPhase += dt * 9;
      }
      if (dist2D(h.x, h.z, target.x, target.z) <= 1.45 && target.state === 'roam') {
        target.x = clamp(target.x - (px / pd) * 1.4 * dt, ARENA.minX + 0.3, ARENA.maxX - 0.3);
        target.z = clamp(target.z - (pz / pd) * 1.4 * dt, ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
      }
    }
  }

  _stepBakras(dt) {
    const p = this.player;
    const ordered = [...this.bakras].sort((a, b) => (a.state === 'tethered' ? -1 : b.state === 'tethered' ? 1 : 0));

    for (const bk of ordered) {
      if (this.phase !== 'playing') return;
      if (bk.speechTimer > 0) {
        bk.speechTimer = Math.max(0, bk.speechTimer - dt);
        if (bk.speechTimer <= 0) bk.speech = '';
      }
      if (bk.state === 'tied') continue;

      // BOO BAKRA periodic comic fart puff!
      if (bk.type === 'boo') {
        bk.pootCd -= dt;
        if (bk.pootCd <= 0) {
          bk.pootCd = 3.2 + this.rng() * 1.6;
          this.emit('boo_poot', { bakraId: bk.id, x: bk.x, z: bk.z });
        }
      }

      if (bk.state === 'tethered') {
        const dx = p.x - bk.x;
        const dz = p.z - bk.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const maxRope = 2.2;
        const awayX = bk.x - ARENA.pen.x;
        const awayZ = bk.z - ARENA.pen.z;
        const awayD = Math.hypot(awayX, awayZ) || 1;
        const resistSpd = bk.def.pullResist * 1.35 * (this.feverTimer > 0 ? 0.15 : 1);
        bk.vx = (awayX / awayD) * resistSpd;
        bk.vz = (awayZ / awayD) * resistSpd;

        if (dist > maxRope) {
          const pull = dist - maxRope;
          bk.x += (dx / dist) * pull * 0.92;
          bk.z += (dz / dist) * pull * 0.92;
          this.ropeTension += bk.def.tensionRate * this.getTensionScale() * dt;
        } else {
          this.ropeTension = Math.max(0.05, this.ropeTension - 0.12 * dt);
        }

        bk.x = clamp(bk.x + bk.vx * dt, ARENA.minX + 0.25, ARENA.maxX - 0.25);
        bk.z = clamp(bk.z + bk.vz * dt, ARENA.minZ + 0.25, ARENA.maxZ - 0.25);
        bk.facing = Math.atan2(dx, dz);
        bk.animPhase += dt * 11;

        if (isInsidePen(bk.x, bk.z, 0.3) || (isInsidePen(p.x, p.z, 0.15) && dist2D(bk.x, bk.z, ARENA.pen.x, ARENA.pen.z) <= 2.55)) {
          this._tieBakra(bk);
          continue;
        }
        if (this.ropeTension >= 1.0 && this.feverTimer <= 0) {
          this._snapRope(bk);
        }
        continue;
      }

      // Track free time -> Bakra Poo & Smelly Susu transformation!
      bk.freeTime += dt;
      bk.pooCd -= dt;
      if (bk.pooCd <= 0 && bk.state === 'roam') {
        bk.pooCd = 8.5 + this.rng() * 4.0;
        if (this.poos.length < 5 && !isInsidePen(bk.x, bk.z, 0.9)) {
          this.poos.push({ id: this._hazardSeq++, x: bk.x, z: bk.z, timer: 9.0 });
          this.emit('bakra_poo', { bakraId: bk.id, x: bk.x, z: bk.z });
        }
      }
      if (!bk.smelly && bk.freeTime >= 18.0 && bk.state === 'roam') {
        bk.smelly = true;
        this.susus.push({ id: this._hazardSeq++, x: bk.x, z: bk.z, timer: 8.5 });
        bk.speech = this.pickLine('susu');
        bk.speechTimer = 1.8;
        this.emit('bakra_susu', { bakraId: bk.id, x: bk.x, z: bk.z, line: bk.speech });
        if (p.maskTimer <= 0 && !this.maskPickup) this._spawnMaskPickup();
      }

      if (bk.state === 'dizzy') {
        bk.stateTimer -= dt;
        bk.vx = 0;
        bk.vz = 0;
        bk.facing += dt * 6;
        if (bk.stateTimer <= 0) {
          bk.state = 'roam';
          bk.stateTimer = 1.2;
          bk.chargeCd = 3.8;
        }
        continue;
      }

      if (bk.state === 'windup') {
        bk.stateTimer -= dt;
        bk.vx = 0;
        bk.vz = 0;
        const dx = p.x - bk.x;
        const dz = p.z - bk.z;
        const d = Math.hypot(dx, dz) || 1;
        if (bk.stateTimer > 0.25) {
          bk.chargeDirX = dx / d;
          bk.chargeDirZ = dz / d;
        }
        bk.facing = Math.atan2(bk.chargeDirX, bk.chargeDirZ);
        if (bk.stateTimer <= 0) {
          bk.state = 'charge';
          bk.stateTimer = 1.05;
          this.emit('turbo_charge', { bakraId: bk.id, x: bk.x, z: bk.z });
        }
        continue;
      }

      if (bk.state === 'charge') {
        bk.stateTimer -= dt;
        const cSpd = bk.type === 'turbo' ? 8.1 : 6.5;
        bk.vx = bk.chargeDirX * cSpd;
        bk.vz = bk.chargeDirZ * cSpd;
        const nextX = bk.x + bk.vx * dt;
        const nextZ = bk.z + bk.vz * dt;
        const hitWall = nextX <= ARENA.minX + 0.28 || nextX >= ARENA.maxX - 0.28 || nextZ <= ARENA.minZ + 0.28 || nextZ >= ARENA.maxZ - 0.28;
        bk.x = clamp(nextX, ARENA.minX + 0.25, ARENA.maxX - 0.25);
        bk.z = clamp(nextZ, ARENA.minZ + 0.25, ARENA.maxZ - 0.25);
        const hitProp = this._deflectProp(bk, ARENA.sabziCart) || this._deflectProp(bk, ARENA.charpai) || this._deflectProp(bk, ARENA.rickshaw);
        bk.animPhase += dt * 18;

        if (dist2D(bk.x, bk.z, p.x, p.z) <= 0.82 && p.invulnTimer <= 0) {
          this._damagePlayer('headbutt', 'hit', bk);
          bk.state = 'roam';
          bk.chargeCd = 4.2;
          continue;
        }

        if (hitWall || hitProp || bk.stateTimer <= 0) {
          if (hitWall || hitProp) {
            bk.state = 'dizzy';
            bk.stateTimer = 2.2;
            bk.speech = this.pickLine('dizzy');
            bk.speechTimer = 1.8;
            this.emit('turbo_bonk', { bakraId: bk.id, x: bk.x, z: bk.z, line: bk.speech });
          } else {
            bk.state = 'roam';
            bk.chargeCd = 3.8;
          }
        }
        continue;
      }

      // Chara Grass Bait Lure
      if (this.chara && dist2D(bk.x, bk.z, this.chara.x, this.chara.z) <= this.chara.radius) {
        bk.state = 'lured';
        const dx = this.chara.x - bk.x;
        const dz = this.chara.z - bk.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.55) {
          const spd = bk.def.speed * 0.9;
          bk.vx = (dx / d) * spd;
          bk.vz = (dz / d) * spd;
          bk.x = clamp(bk.x + bk.vx * dt, ARENA.minX + 0.25, ARENA.maxX - 0.25);
          bk.z = clamp(bk.z + bk.vz * dt, ARENA.minZ + 0.25, ARENA.maxZ - 0.25);
          bk.facing = Math.atan2(bk.vx, bk.vz);
          bk.animPhase += dt * 9;
        } else {
          bk.vx = 0;
          bk.vz = 0;
          bk.animPhase += dt * 5;
        }
        continue;
      } else if (bk.state === 'lured') {
        bk.state = 'roam';
      }

      // Pack Bodyguard Teamwork! While player chases/tethers one Bakra, another free Bakra flanks & charges!
      if (this.tetheredId && this.backupCd <= 0) {
        const dp = dist2D(bk.x, bk.z, p.x, p.z);
        if (dp <= 4.4 && dp >= 1.2) {
          this.backupCd = 5.2;
          bk.state = 'windup';
          bk.stateTimer = 0.8;
          bk.speech = this.pickLine('backup');
          bk.speechTimer = 1.2;
          this.emit('turbo_windup', { bakraId: bk.id, x: bk.x, z: bk.z, line: bk.speech, backup: true });
          continue;
        }
      }

      // Turbo Bakra solo headbutt telegraph
      if (bk.type === 'turbo') {
        bk.chargeCd = Math.max(0, bk.chargeCd - dt);
        const dp = dist2D(bk.x, bk.z, p.x, p.z);
        if (bk.chargeCd <= 0 && dp < 4.3 && dp > 1.2) {
          bk.state = 'windup';
          bk.stateTimer = 0.85;
          bk.speech = this.pickLine('charge');
          bk.speechTimer = 1.1;
          this.emit('turbo_windup', { bakraId: bk.id, x: bk.x, z: bk.z, line: bk.speech });
          continue;
        }
      }

      // Sabzi Chor raid
      let raidGoal = null;
      if (bk.type === 'sabzi') {
        bk.raidCd = Math.max(0, bk.raidCd - dt);
        if (bk.raidCd <= 0) {
          raidGoal = (bk.penSlot % 2 === 0) ? ARENA.sabziCart : ARENA.clothesline;
          if (dist2D(bk.x, bk.z, raidGoal.x, raidGoal.z) <= 1.25) {
            bk.raidCd = 8.5;
            this.propertyWrecks += 1;
            const isCart = raidGoal === ARENA.sabziCart;
            if (!isCart) bk.hasDupatta = true;
            const line = this.pickLine(isCart ? 'sabzi' : 'clothes');
            bk.speech = line;
            bk.speechTimer = 1.6;
            this.emit(isCart ? 'sabzi_raid' : 'clothes_raid', { bakraId: bk.id, x: raidGoal.x, z: raidGoal.z, line });
          }
        }
      }

      // Naughty Roam / Flee (with cheeky zig-zag sway!)
      const dPlayer = dist2D(bk.x, bk.z, p.x, p.z);
      let vx = bk.vx;
      let vz = bk.vz;
      if (dPlayer < 2.9) {
        const fx = bk.x - p.x;
        const fz = bk.z - p.z;
        const fd = Math.hypot(fx, fz) || 1;
        const zig = Math.sin(this.elapsed * 4.5 + bk.penSlot * 2.1) * 0.45;
        vx = ((fx / fd) + (-fz / fd) * zig) * bk.def.speed;
        vz = ((fz / fd) + (fx / fd) * zig) * bk.def.speed;
      } else if (raidGoal) {
        const rx = raidGoal.x - bk.x;
        const rz = raidGoal.z - bk.z;
        const rd = Math.hypot(rx, rz) || 1;
        vx = (rx / rd) * bk.def.speed * 0.92;
        vz = (rz / rd) * bk.def.speed * 0.92;
      } else {
        bk.stateTimer -= dt;
        if (bk.stateTimer <= 0 || Math.hypot(vx, vz) < 0.3) {
          bk.stateTimer = 1.0 + this.rng() * 1.3;
          const ang = this.rng() * Math.PI * 2;
          vx = Math.cos(ang) * bk.def.speed * 0.78;
          vz = Math.sin(ang) * bk.def.speed * 0.78;
        }
      }

      if (isInsidePen(bk.x + vx * dt, bk.z + vz * dt, 0.35)) {
        vz = Math.abs(vz) + 1.5;
      }

      bk.vx = vx;
      bk.vz = vz;
      bk.x = clamp(bk.x + bk.vx * dt, ARENA.minX + 0.3, ARENA.maxX - 0.3);
      bk.z = clamp(bk.z + bk.vz * dt, ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
      this._deflectProp(bk, ARENA.sabziCart);
      this._deflectProp(bk, ARENA.charpai);
      this._deflectProp(bk, ARENA.rickshaw);
      if (Math.hypot(bk.vx, bk.vz) > 0.2) {
        bk.facing = lerpAngle(bk.facing, Math.atan2(bk.vx, bk.vz), 1 - Math.exp(-10 * dt));
        bk.animPhase += dt * 10;
      }
    }
  }
}
