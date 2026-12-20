// Pure decoupled core engine for Bakra Bhaag Gaya!
// Zero DOM, zero Three.js imports — 100% unit-testable in Node.

export const ARENA = {
  minX: -4.6,
  maxX: 4.6,
  minZ: -3.3,
  maxZ: 3.7,
  pen: { x: 0, z: -2.35, halfW: 1.35, halfD: 0.92 },
  sabziCart: { x: 3.85, z: 0.85, r: 0.95 },
  clothesline: { x: -3.65, z: -1.15, r: 0.95 },
  charpai: { x: -3.75, z: 1.55, r: 0.85 },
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
    this.timeLeft = 68;
    this.elapsed = 0;
    this.hearts = 3;
    this.maxHearts = 3;
    this.starsEarned = 0;
    this.propertyWrecks = 0;
    this.stylishCatches = 0;

    // Eid Fever (3x streak ties -> 6s zero-snap golden super pull!)
    this.feverStreak = 0;
    this.feverTimer = 0;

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
      animPhase: 0,
      celebrateTimer: 0,
    };

    // Lasso & Rope Physics
    this.tetheredId = null;
    this.ropeTension = 0; // 0..1 (snaps at 1 unless Eid Fever!)
    this.lassoFlight = null; // { sx, sz, tx, tz, x, z, targetId, t, dur }
    this.lassoCd = 0;

    // Chara Grass Bait
    this.chara = null; // { x, z, timer, radius }
    this.charaCd = 0;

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

  // Upgrade stats
  getMoveSpeed() {
    const lv = this.save.upgrades.chappal || 0;
    const base = 4.4 + lv * 0.4;
    return this.feverTimer > 0 ? base * 1.26 : base;
  }

  getLassoRange() {
    const lv = this.save.upgrades.rope || 0;
    const base = 3.55 + lv * 0.55;
    return this.feverTimer > 0 ? base + 1.1 : base;
  }

  getTensionScale() {
    if (this.feverTimer > 0) return 0; // Zero snap in Eid Fever!
    const lv = this.save.upgrades.rope || 0;
    return Math.max(0.55, 1.0 - lv * 0.14);
  }

  getCharaCooldown() {
    const lv = this.save.upgrades.chara || 0;
    return Math.max(3.8, 7.2 - lv * 1.1);
  }

  getCharaRadius() {
    const lv = this.save.upgrades.chara || 0;
    return 3.3 + lv * 0.7;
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

    this.player.x = 0;
    this.player.z = 2.4;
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
    this.player.celebrateTimer = 0;

    this.tetheredId = null;
    this.ropeTension = 0;
    this.lassoFlight = null;
    this.lassoCd = 0;
    this.chara = null;
    this.charaCd = 0;
    this.tiedCount = 0;

    this._spawnBakras();
    this._spawnHelpers();
    this.emit('level_start', { levelIndex: idx, name: this.level.name, totalBakras: this.bakras.length });
  }

  _spawnBakras() {
    const spots = [
      { x: -2.6, z: 0.4 },
      { x: 2.5, z: 0.2 },
      { x: -1.8, z: 2.6 },
      { x: 2.3, z: 2.4 },
      { x: 0.2, z: 0.1 },
      { x: -3.2, z: -0.4 },
    ];
    this.bakras = (this.level.bakras || ['desi', 'desi']).map((typeKey, i) => {
      const def = this.config.bakraTypes[typeKey] || this.config.bakraTypes.desi;
      const sp = spots[i % spots.length];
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

  /** Click/tap anywhere on the gali:
   *  - Click near a runaway Bakra -> immediately throws Rassi if in range, or auto-runs & auto-lassos on arrival!
   *  - While tethered & clicking near Khunta Pen -> auto-pulls Bakra straight into the Pen!
   *  - Otherwise auto-runs smoothly to clicked gali spot!
   */
  commandClickGround(wx, wz) {
    if (this.phase !== 'playing') return;
    const cx = clamp(wx, ARENA.minX, ARENA.maxX);
    const cz = clamp(wz, ARENA.minZ, ARENA.maxZ);

    // If already tethered and clicking near Khunta Pen, auto-pull straight to Pen!
    if (this.tetheredId && isInsidePen(cx, cz, 1.15)) {
      this.player.targetBakraId = null;
      this.player.targetX = ARENA.pen.x;
      this.player.targetZ = ARENA.pen.z;
      this.player.targetKind = 'pen';
      return;
    }

    // If not tethered, check if clicking near any free Bakra (1.45u snap radius)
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
        if (distToPlayer <= this.getLassoRange() && !this.lassoFlight && this.lassoCd <= 0) {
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

  /** Primary Action Button (RASSI! / YANK! / Space):
   *  - If already tethered -> POWER YANK! Reels stubborn Bakra toward the Khunta Pen!
   *  - If free -> Hurls glowing spinning Rassi Lasso at nearest/specified Bakra in range!
   */
  throwLasso(preferredBakraId = null) {
    if (this.phase !== 'playing' || this.player.stunTimer > 0) return false;

    // If already tethered, pressing RASSI! performs a tactile Power Yank toward player/pen!
    if (this.tetheredId) {
      return this.yankRope();
    }

    if (this.lassoFlight || this.lassoCd > 0) return false;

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

    this.lassoCd = 0.35;
    if (target) {
      const dx = target.x - this.player.x;
      const dz = target.z - this.player.z;
      this.player.facing = Math.atan2(dx, dz);
      this.lassoFlight = {
        sx: this.player.x,
        sz: this.player.z,
        tx: target.x,
        tz: target.z,
        x: this.player.x,
        z: this.player.z,
        targetId: target.id,
        t: 0,
        dur: 0.22,
      };
      this.emit('lasso_thrown', { targetId: target.id });
    } else {
      // Throw straight ahead as visual feedback (miss)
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
        t: 0,
        dur: 0.22,
      };
      this.emit('lasso_thrown', { targetId: null });
    }
    return true;
  }

  yankRope() {
    if (!this.tetheredId || this.player.yankCd > 0) return false;
    const bk = this.bakras.find((b) => b.id === this.tetheredId);
    if (!bk || bk.state !== 'tethered') return false;

    const lv = this.save.upgrades.rope || 0;
    this.player.yankCd = 0.42;
    const pullAmt = 0.78 + lv * 0.16;
    // Pull Bakra cleanly toward player (and slightly toward pen!)
    const tx = this.player.x * 0.65 + ARENA.pen.x * 0.35;
    const tz = this.player.z * 0.65 + ARENA.pen.z * 0.35;
    const dx = tx - bk.x;
    const dz = tz - bk.z;
    const d = Math.hypot(dx, dz) || 1;
    bk.x = clamp(bk.x + (dx / d) * Math.min(pullAmt, d), ARENA.minX + 0.3, ARENA.maxX - 0.3);
    bk.z = clamp(bk.z + (dz / d) * Math.min(pullAmt, d), ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
    this.ropeTension = Math.max(0, this.ropeTension - 0.14);
    this.emit('rope_yank', { bakraId: bk.id, x: bk.x, z: bk.z });

    // Immediate pen check on yank (Tie-Race Priority!)
    if (isInsidePen(bk.x, bk.z, 0.25)) {
      this._tieBakra(bk);
    }
    return true;
  }

  /** Secondary Action Button (CHARA / E): Toss fresh grass bait to lure runaway Bakras! */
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
    bk.speech = this.pickLine('bleat');
    bk.speechTimer = 1.4;
    this.player.targetBakraId = null;

    if (wasDizzy) {
      this.stylishCatches += 1;
      this._awardCoins(35, 'Dizzy Turbo Catch!');
      this.emit('stylish_catch', { bakraId: bk.id, x: bk.x, z: bk.z, line: 'SHABAASH!! +35' });
    }
    this.emit('bakra_lassoed', { bakraId: bk.id, type: bk.type, x: bk.x, z: bk.z, line: bk.speech });
  }

  _tieBakra(bk) {
    if (bk.state === 'tied') return;
    bk.state = 'tied';
    bk.hasDupatta = false;
    // Arrange tied Bakras neatly inside the Khunta Pen
    const cols = 3;
    const col = this.tiedCount % cols;
    const row = Math.floor(this.tiedCount / cols);
    bk.x = ARENA.pen.x + (col - 1) * 0.72;
    bk.z = ARENA.pen.z + (row === 0 ? -0.25 : 0.35);
    bk.vx = 0;
    bk.vz = 0;
    bk.facing = 0;

    if (this.tetheredId === bk.id) {
      this.tetheredId = null;
      this.ropeTension = 0;
    }
    this.tiedCount += 1;
    this.feverStreak += 1;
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

  _hitPlayer(bk) {
    const p = this.player;
    if (p.invulnTimer > 0) return;
    this.hearts = Math.max(0, this.hearts - 1);
    p.invulnTimer = 1.45;
    p.stunTimer = 0.42;
    this.feverStreak = 0;

    // Knockback clamped cleanly inside arena bounds
    const dx = p.x - bk.x;
    const dz = p.z - bk.z;
    const d = Math.hypot(dx, dz) || 1;
    p.x = clamp(p.x + (dx / d) * 1.15, ARENA.minX + 0.3, ARENA.maxX - 0.3);
    p.z = clamp(p.z + (dz / d) * 1.15, ARENA.minZ + 0.3, ARENA.maxZ - 0.3);

    // If holding another Bakra, drop rope cleanly (no ghost rope)
    if (this.tetheredId) {
      const held = this.bakras.find((b) => b.id === this.tetheredId);
      this._snapRope(held);
    }

    this.emit('player_hit', { hearts: this.hearts, x: p.x, z: p.z, line: this.pickLine('hit') });
    if (this.hearts <= 0) {
      this._triggerGameOver('headbutted');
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
    if (this.chara) {
      this.chara.timer -= dt;
      if (this.chara.timer <= 0) this.chara = null;
    }

    this._stepPlayer(dt);
    this._stepLassoFlight(dt);
    this._stepHelpers(dt);
    this._stepBakras(dt);
  }

  _stepPlayer(dt) {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.yankCd > 0) p.yankCd = Math.max(0, p.yankCd - dt);

    // If auto-chasing a clicked distant Bakra, dynamically track it & auto-lasso when in range!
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
        if (dist2D(p.x, p.z, bk.x, bk.z) <= this.getLassoRange() * 0.92 && !this.lassoFlight && this.lassoCd <= 0) {
          this.throwLasso(bk.id);
        }
      }
    }

    let speed = this.getMoveSpeed();
    // Heavy tethered Bakra slows player slightly based on pullResist (less with Chappal Grip upgrade)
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

    const spdNow = Math.hypot(p.vx, p.vz);
    if (spdNow > 0.2) p.animPhase += dt * (7 + spdNow * 1.15);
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
          this._attachTether(bk);
        }
      }
    }
  }

  _stepHelpers(dt) {
    for (const h of this.helpers) {
      // Find farthest untied, untethered Bakra and herd it toward the Khunta Pen!
      let target = null;
      let bestD = -1;
      for (const bk of this.bakras) {
        if (bk.state === 'tied' || bk.state === 'tethered') continue;
        const d = dist2D(bk.x, bk.z, ARENA.pen.x, ARENA.pen.z);
        if (d > bestD) { bestD = d; target = bk; }
      }
      if (!target) continue;
      // Aim just behind the Bakra (opposite side from Pen) to push it inward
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
      // Gently nudge nearby Bakra toward Pen
      if (dist2D(h.x, h.z, target.x, target.z) <= 1.45 && target.state === 'roam') {
        target.x = clamp(target.x - (px / pd) * 1.4 * dt, ARENA.minX + 0.3, ARENA.maxX - 0.3);
        target.z = clamp(target.z - (pz / pd) * 1.4 * dt, ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
      }
    }
  }

  _stepBakras(dt) {
    const p = this.player;
    // Process tethered Bakra FIRST so Pen Tie-Up always takes priority over same-tick headbutt! (Invariant #2)
    const ordered = [...this.bakras].sort((a, b) => (a.state === 'tethered' ? -1 : b.state === 'tethered' ? 1 : 0));

    for (const bk of ordered) {
      if (this.phase !== 'playing') return;
      if (bk.speechTimer > 0) {
        bk.speechTimer = Math.max(0, bk.speechTimer - dt);
        if (bk.speechTimer <= 0) bk.speech = '';
      }
      if (bk.state === 'tied') continue;

      if (bk.state === 'tethered') {
        // Live Rope Tug-of-War Physics!
        const dx = p.x - bk.x;
        const dz = p.z - bk.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const maxRope = 2.05;
        // Stubborn Bakra tries to pull slightly away from Khunta Pen!
        const awayX = bk.x - ARENA.pen.x;
        const awayZ = bk.z - ARENA.pen.z;
        const awayD = Math.hypot(awayX, awayZ) || 1;
        const resistSpd = bk.def.pullResist * 1.35 * (this.feverTimer > 0 ? 0.15 : 1);
        bk.vx = (awayX / awayD) * resistSpd;
        bk.vz = (awayZ / awayD) * resistSpd;

        // If rope is taut (dist > maxRope), player reels Bakra smoothly along!
        if (dist > maxRope) {
          const pull = dist - maxRope;
          bk.x += (dx / dist) * pull * 0.92;
          bk.z += (dz / dist) * pull * 0.92;
          this.ropeTension += bk.def.tensionRate * this.getTensionScale() * dt;
        } else {
          // Relax tension slightly when slack or moving calmly
          this.ropeTension = Math.max(0.05, this.ropeTension - 0.12 * dt);
        }

        bk.x = clamp(bk.x + bk.vx * dt, ARENA.minX + 0.25, ARENA.maxX - 0.25);
        bk.z = clamp(bk.z + bk.vz * dt, ARENA.minZ + 0.25, ARENA.maxZ - 0.25);
        bk.facing = Math.atan2(dx, dz);
        bk.animPhase += dt * 11;

        // PRIORITY CHECK: Tie-Up inside Khunta Pen beats rope snap! (Invariant #2)
        if (isInsidePen(bk.x, bk.z, 0.25) || (isInsidePen(p.x, p.z, 0.1) && dist2D(bk.x, bk.z, ARENA.pen.x, ARENA.pen.z) <= 2.15)) {
          this._tieBakra(bk);
          continue;
        }
        if (this.ropeTension >= 1.0 && this.feverTimer <= 0) {
          this._snapRope(bk);
        }
        continue;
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
          bk.stateTimer = 1.15;
          this.emit('turbo_charge', { bakraId: bk.id, x: bk.x, z: bk.z });
        }
        continue;
      }

      if (bk.state === 'charge') {
        bk.stateTimer -= dt;
        const cSpd = 6.9;
        bk.vx = bk.chargeDirX * cSpd;
        bk.vz = bk.chargeDirZ * cSpd;
        const nextX = bk.x + bk.vx * dt;
        const nextZ = bk.z + bk.vz * dt;
        const hitWall = nextX <= ARENA.minX + 0.28 || nextX >= ARENA.maxX - 0.28 || nextZ <= ARENA.minZ + 0.28 || nextZ >= ARENA.maxZ - 0.28;
        bk.x = clamp(nextX, ARENA.minX + 0.25, ARENA.maxX - 0.25);
        bk.z = clamp(nextZ, ARENA.minZ + 0.25, ARENA.maxZ - 0.25);
        const hitProp = this._deflectProp(bk, ARENA.sabziCart) || this._deflectProp(bk, ARENA.charpai);
        bk.animPhase += dt * 18;

        // Hit Player with Headbutt!
        if (dist2D(bk.x, bk.z, p.x, p.z) <= 0.82 && p.invulnTimer <= 0) {
          this._hitPlayer(bk);
          bk.state = 'roam';
          bk.chargeCd = 4.2;
          continue;
        }

        // Invariant #6: Wall or prop bonk -> Dizzy for 2.2s!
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

      // Chara Grass Bait Lure!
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

      // Turbo Bakra Headbutt Telegraph trigger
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

      // Sabzi Chor Bakra raids Uncle's Sabzi Thela or Aunty's Clothesline!
      let raidGoal = null;
      if (bk.type === 'sabzi') {
        bk.raidCd = Math.max(0, bk.raidCd - dt);
        if (bk.raidCd <= 0) {
          raidGoal = (bk.penSlot % 2 === 0) ? ARENA.sabziCart : ARENA.clothesline;
          const dr = dist2D(bk.x, bk.z, raidGoal.x, raidGoal.z);
          if (dr <= 1.25) {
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

      // Default Roam / Flee from Player (stay outside Khunta Pen on their own!)
      const dPlayer = dist2D(bk.x, bk.z, p.x, p.z);
      let vx = bk.vx;
      let vz = bk.vz;
      if (dPlayer < 2.6) {
        const fx = bk.x - p.x;
        const fz = bk.z - p.z;
        const fd = Math.hypot(fx, fz) || 1;
        vx = (fx / fd) * bk.def.speed;
        vz = (fz / fd) * bk.def.speed;
      } else if (raidGoal) {
        const rx = raidGoal.x - bk.x;
        const rz = raidGoal.z - bk.z;
        const rd = Math.hypot(rx, rz) || 1;
        vx = (rx / rd) * bk.def.speed * 0.92;
        vz = (rz / rd) * bk.def.speed * 0.92;
      } else {
        bk.stateTimer -= dt;
        if (bk.stateTimer <= 0 || Math.hypot(vx, vz) < 0.3) {
          bk.stateTimer = 1.2 + this.rng() * 1.6;
          const ang = this.rng() * Math.PI * 2;
          vx = Math.cos(ang) * bk.def.speed * 0.72;
          vz = Math.sin(ang) * bk.def.speed * 0.72;
        }
      }

      // Keep free Bakras gently away from the Khunta Pen
      if (isInsidePen(bk.x + vx * dt, bk.z + vz * dt, 0.35)) {
        vz = Math.abs(vz) + 1.5;
      }

      bk.vx = vx;
      bk.vz = vz;
      bk.x = clamp(bk.x + bk.vx * dt, ARENA.minX + 0.3, ARENA.maxX - 0.3);
      bk.z = clamp(bk.z + bk.vz * dt, ARENA.minZ + 0.3, ARENA.maxZ - 0.3);
      this._deflectProp(bk, ARENA.sabziCart);
      this._deflectProp(bk, ARENA.charpai);
      if (Math.hypot(bk.vx, bk.vz) > 0.2) {
        bk.facing = lerpAngle(bk.facing, Math.atan2(bk.vx, bk.vz), 1 - Math.exp(-10 * dt));
        bk.animPhase += dt * 10;
      }
    }
  }
}
