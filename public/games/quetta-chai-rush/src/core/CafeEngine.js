/**
 * Pure decoupled game simulation core for Quetta Chai Rush.
 * Zero DOM or Three.js imports; deterministic fixed-timestep simulation.
 */

export const SAVE_VERSION = 1;
export const MAX_HANDS = 2;
export const MAX_QUEUE = 3;
export const MAX_HEARTS = 3;
export const LAST_SPAWN_CUTOFF = 8;

export const STATIONS = {
  chai: { id: 'chai', x: -2.4, z: -2.75 },
  tawa: { id: 'tawa', x: -0.15, z: -2.75 },
  tuck: { id: 'tuck', x: 3.15, z: -2.35 },
  bin: { id: 'bin', x: -3.95, z: -2.5 },
};

export const TABLE_POSITIONS = [
  { id: 0, x: -2.65, z: 0.15, standX: -1.65, standZ: 0.15 },
  { id: 1, x: 2.55, z: 0.25, standX: 1.55, standZ: 0.25 },
  { id: 2, x: -2.1, z: 2.65, standX: -1.1, standZ: 2.45 },
  { id: 3, x: 1.95, z: 2.65, standX: 1.0, standZ: 2.45 },
];

export const QUEUE_POSITIONS = [
  { x: -3.9, z: 4.5 },
  { x: -2.8, z: 4.75 },
  { x: -1.7, z: 4.9 },
];

export function createDefaultSave() {
  return {
    v: SAVE_VERSION,
    coins: 0,
    stars: {},
    unlockedShift: 0,
    lastShift: 0,
    outfit: 'classic',
    ownedOutfits: ['classic'],
    upgrades: { chappals: 0, tawa: 0, samovar: 0, dimagh: 0, tuck: 0 },
    sound: 1,
    music: 1,
    tutStep: 0,
  };
}

export function parseSave(raw, config) {
  const base = createDefaultSave();
  if (!raw || typeof raw !== 'string') return base;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.v !== SAVE_VERSION) return base;
    const coins = Number.isFinite(parsed.coins) && parsed.coins >= 0 ? Math.floor(parsed.coins) : 0;
    const maxShift = Math.max(0, (config?.shifts?.length ?? 20) - 1);
    const unlockedShift = clampInt(parsed.unlockedShift, 0, maxShift, 0);
    const lastShift = clampInt(parsed.lastShift, 0, unlockedShift, 0);
    const upgrades = { ...base.upgrades };
    if (parsed.upgrades && typeof parsed.upgrades === 'object') {
      for (const up of config?.upgrades ?? []) {
        upgrades[up.id] = clampInt(parsed.upgrades[up.id], 0, up.maxLevel, 0);
      }
    }
    const validOutfits = new Set((config?.outfits ?? []).map((o) => o.id));
    const ownedOutfits = Array.isArray(parsed.ownedOutfits)
      ? parsed.ownedOutfits.filter((id) => validOutfits.has(id))
      : ['classic'];
    if (!ownedOutfits.includes('classic')) ownedOutfits.unshift('classic');
    const outfit = ownedOutfits.includes(parsed.outfit) ? parsed.outfit : 'classic';
    const stars = {};
    if (parsed.stars && typeof parsed.stars === 'object') {
      for (const [k, v] of Object.entries(parsed.stars)) {
        const idx = Number(k);
        if (Number.isInteger(idx) && idx >= 0 && idx <= maxShift && Number.isInteger(v)) {
          stars[idx] = v & 7;
        }
      }
    }
    return {
      v: SAVE_VERSION,
      coins,
      stars,
      unlockedShift,
      lastShift,
      outfit,
      ownedOutfits,
      upgrades,
      sound: parsed.sound === 0 ? 0 : 1,
      music: parsed.music === 0 ? 0 : 1,
      tutStep: clampInt(parsed.tutStep, 0, 5, 0),
    };
  } catch {
    return base;
  }
}

export function upgradeCost(upDef, level) {
  return Math.round((upDef.baseCost * Math.pow(upDef.growth, level)) / 5) * 5;
}

export function countBits(mask) {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
}

export function totalStars(save) {
  return Object.values(save.stars || {}).reduce((acc, m) => acc + countBits(m), 0);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function clampInt(v, min, max, fallback) {
  if (!Number.isFinite(v)) return fallback;
  return clamp(Math.floor(v), min, max);
}

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class CafeEngine {
  constructor(config, save = createDefaultSave(), rngSeed = 1337) {
    this.config = config;
    this.save = save;
    this.rng = createRng(rngSeed);
    this.events = [];
    this.nextCustomerId = 1;
    this.mode = 'hub';
    this.paused = false;
    this.shiftIndex = 0;
    this.shift = config.shifts[0];
    this.timeLeft = this.shift.duration;
    this.elapsed = 0;
    this.hearts = MAX_HEARTS;
    this.coinsEarned = 0;
    this.ordersServed = 0;
    this.walkouts = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.calmsDone = 0;
    this.result = null;

    this.chotu = this._makeChotu();
    this.chaiStation = { cups: 2, maxCups: 2, brewProgress: 0 };
    this.tawaSlots = [];
    this.tables = [];
    this.queue = [];
    this.spawnTimer = 1.0;

    this.startShift(0);
  }

  _makeChotu() {
    return {
      x: 0,
      z: -0.9,
      vx: 0,
      vz: 0,
      facing: 0,
      run: 0,
      phase: 0,
      hands: [],
      target: null,
      pendingTarget: null,
      mood: 15, // -100..100: >=40 khush, <=-35 garam
      moodState: 'neutral',
      garamTimer: 0,
      busyTimer: 0,
      anim: 'idle',
      animTimer: 0,
      speech: '',
      speechTimer: 0,
    };
  }

  _emit(type, payload = {}) {
    this.events.push({ type, ...payload });
  }

  drainEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getUpgrades() {
    return this.save.upgrades || createDefaultSave().upgrades;
  }

  getChotuSpeed() {
    const up = this.getUpgrades();
    const base = 4.6 * (1 + 0.08 * up.chappals);
    return this.chotu.moodState === 'garam' ? base * 1.35 : base;
  }

  getTawaCookTime() {
    const up = this.getUpgrades();
    const base = this.config.items.paratha.cookTime;
    return Math.max(1.25, base * (1 - 0.08 * up.tawa));
  }

  getChaiBrewTime() {
    const up = this.getUpgrades();
    const base = this.config.items.chai.prepTime;
    return Math.max(0.65, base * (1 - 0.1 * up.samovar));
  }

  getTuckPrepTime() {
    const up = this.getUpgrades();
    return Math.max(0.05, this.config.items.tuck.prepTime * (1 - 0.16 * up.tuck));
  }

  getTipMultiplier() {
    const moodMult = this.chotu.moodState === 'khush' ? 2.0 : this.chotu.moodState === 'garam' ? 0.85 : 1.0;
    const comboMult = 1 + Math.min(4, Math.max(0, this.combo - 1)) * 0.15;
    return moodMult * comboMult;
  }

  startShift(index, seed = null) {
    const safeIdx = clampInt(index, 0, this.config.shifts.length - 1, 0);
    if (seed !== null) this.rng = createRng(seed);
    this.shiftIndex = safeIdx;
    this.shift = this.config.shifts[safeIdx];
    this.save.lastShift = safeIdx;
    this.mode = 'play';
    this.paused = false;
    this.timeLeft = this.shift.duration;
    this.elapsed = 0;
    this.hearts = MAX_HEARTS;
    this.coinsEarned = 0;
    this.ordersServed = 0;
    this.walkouts = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.calmsDone = 0;
    this.result = null;
    this.events = [];

    const up = this.getUpgrades();
    this.chotu = this._makeChotu();
    this.chaiStation = {
      cups: 2 + (up.samovar >= 3 ? 1 : 0),
      maxCups: 2 + (up.samovar >= 3 ? 1 : 0),
      brewProgress: 0,
    };

    const slotCount = up.tawa >= 1 ? 2 : 1;
    this.tawaSlots = Array.from({ length: slotCount }, (_, i) => ({
      id: i,
      state: 'empty', // empty | cooking | ready | burnt
      progress: 0,
      readyTimer: 0,
      flipped: false,
      flipAnim: 0,
    }));

    this.tables = TABLE_POSITIONS.slice(0, this.shift.seats).map((t) => ({
      ...t,
      customer: null,
    }));
    this.queue = [];
    this.spawnTimer = 0.7;

    // Spawn 1 welcoming customer right away so gameplay has zero dead air
    this.spawnCustomer();
    this._emit('shift_start', { shiftIndex: safeIdx });
  }

  _pick(arr) {
    return arr[Math.floor(this.rng() * arr.length) % arr.length];
  }

  spawnCustomer() {
    if (this.timeLeft <= LAST_SPAWN_CUTOFF) return null;
    const emptyTable = this.tables.find((t) => !t.customer);
    if (!emptyTable && this.queue.length >= MAX_QUEUE) return null;

    const archId = this._pick(this.shift.archetypes);
    const arch = this.config.archetypes[archId] || this.config.archetypes.driver;
    const allowed = this.shift.items;

    // Build 1 or 2 item order
    const wantTwo = this.rng() < this.shift.doubleChance;
    const first = this._pick(allowed);
    const order = [first];
    if (wantTwo) {
      let second = this._pick(allowed);
      if (second === 'tuck' && first === 'tuck') second = 'chai';
      order.push(second);
    }

    const maxPatience = arch.patience * this.shift.patienceScale;
    const customer = {
      id: this.nextCustomerId++,
      archetype: arch.id,
      name: arch.name,
      order,
      served: [],
      patience: maxPatience,
      maxPatience,
      arguing: false,
      calmCooldown: 0,
      calmedOnce: false,
      state: emptyTable ? 'walking_in' : 'queued',
      tableId: emptyTable ? emptyTable.id : -1,
      x: -4.8,
      z: 4.5,
      facing: Math.PI / 2,
      walkPhase: 0,
      speech: this._pick(arch.lines.order),
      speechTimer: 2.2,
      happyTimer: 0,
      skinTone: Math.floor(this.rng() * 4),
    };

    if (emptyTable) {
      emptyTable.customer = customer;
    } else {
      this.queue.push(customer);
      this._layoutQueue();
    }
    this._emit('spawn', { customerId: customer.id, archetype: arch.id });
    return customer;
  }

  _layoutQueue() {
    this.queue.forEach((c, idx) => {
      const p = QUEUE_POSITIONS[Math.min(idx, QUEUE_POSITIONS.length - 1)];
      c.targetX = p.x;
      c.targetZ = p.z;
    });
  }

  /**
   * Player command: tap a station ('chai' | 'tawa' | 'tuck' | 'bin') or a table (0..3).
   */
  commandStation(stationId) {
    if (this.mode !== 'play' || this.paused) return false;
    const st = STATIONS[stationId];
    if (!st) return false;
    this.chotu.target = { kind: 'station', id: stationId, x: st.x, z: st.z + 0.85 };
    return true;
  }

  commandTable(tableId) {
    if (this.mode !== 'play' || this.paused) return false;
    const tbl = this.tables.find((t) => t.id === tableId);
    if (!tbl) return false;
    this.chotu.target = { kind: 'table', id: tableId, x: tbl.standX, z: tbl.standZ };
    return true;
  }

  _changeMood(delta, reason = '') {
    const up = this.getUpgrades();
    const adj = delta > 0 ? delta * (1 + 0.12 * up.dimagh) : delta * Math.max(0.55, 1 - 0.08 * up.dimagh);
    this.chotu.mood = clamp(this.chotu.mood + adj, -100, 100);
    const prev = this.chotu.moodState;
    if (this.chotu.mood >= 40) {
      this.chotu.moodState = 'khush';
      this.chotu.garamTimer = 0;
    } else if (this.chotu.mood <= -35) {
      this.chotu.moodState = 'garam';
      this.chotu.garamTimer = 6.0;
    } else if (this.chotu.moodState === 'garam' && this.chotu.mood > -15) {
      this.chotu.moodState = 'neutral';
      this.chotu.garamTimer = 0;
    } else if (this.chotu.moodState === 'khush' && this.chotu.mood < 25) {
      this.chotu.moodState = 'neutral';
    }
    if (prev !== this.chotu.moodState) {
      this._emit('mood_change', { from: prev, to: this.chotu.moodState, reason });
    }
  }

  _setChotuSpeech(text, dur = 1.6) {
    this.chotu.speech = text;
    this.chotu.speechTimer = dur;
  }

  _interactStation(stationId) {
    const c = this.chotu;
    if (stationId === 'bin') {
      if (c.hands.length > 0) {
        const dropped = c.hands.pop();
        c.anim = 'drop';
        c.animTimer = 0.28;
        this._emit('drop', { item: dropped });
        return true;
      }
      return false;
    }

    if (stationId === 'chai') {
      if (c.hands.length >= MAX_HANDS) {
        this._setChotuSpeech('Haath full!', 1.0);
        this._emit('hands_full');
        return false;
      }
      if (this.chaiStation.cups > 0) {
        this.chaiStation.cups--;
        c.hands.push('chai');
        c.anim = 'pour';
        c.animTimer = 0.35;
        this._setChotuSpeech('Chai aayi!', 1.0);
        if (this.save.tutStep === 0) this.save.tutStep = 1;
        this._emit('pour', { x: STATIONS.chai.x, z: STATIONS.chai.z });
        return true;
      }
      // Brewing not done yet — hurry boost on tap
      this.chaiStation.brewProgress = Math.min(1, this.chaiStation.brewProgress + 0.35);
      this._emit('sizzle', { x: STATIONS.chai.x, z: STATIONS.chai.z });
      return true;
    }

    if (stationId === 'tawa') {
      // Priority 1: Clear any burnt slot immediately (never deadlocks even if hands full!)
      const burntSlot = this.tawaSlots.find((s) => s.state === 'burnt');
      if (burntSlot) {
        burntSlot.state = 'empty';
        burntSlot.progress = 0;
        burntSlot.readyTimer = 0;
        burntSlot.flipped = false;
        c.anim = 'drop';
        c.animTimer = 0.3;
        this._setChotuSpeech('Jal gaya!', 1.1);
        this._emit('drop', { item: 'burnt_paratha', x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        return true;
      }

      // Priority 2: Pick up ready golden paratha if hands have space
      const readySlot = this.tawaSlots.find((s) => s.state === 'ready');
      if (readySlot) {
        if (c.hands.length >= MAX_HANDS) {
          this._setChotuSpeech('Haath full!', 1.0);
          this._emit('hands_full');
          return false;
        }
        readySlot.state = 'empty';
        readySlot.progress = 0;
        readySlot.readyTimer = 0;
        readySlot.flipped = false;
        c.hands.push('paratha');
        c.anim = 'flip';
        c.animTimer = 0.35;
        this._setChotuSpeech('Garam paratha!', 1.1);
        if (this.save.tutStep === 0) this.save.tutStep = 1;
        this._emit('pickup_paratha', { x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        return true;
      }

      // Priority 3: Start cooking in an empty tawa slot
      const emptySlot = this.tawaSlots.find((s) => s.state === 'empty');
      if (emptySlot) {
        emptySlot.state = 'cooking';
        emptySlot.progress = 0;
        emptySlot.readyTimer = 0;
        emptySlot.flipped = false;
        c.anim = 'flip';
        c.animTimer = 0.3;
        this._emit('sizzle', { x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        return true;
      }
      return false;
    }

    if (stationId === 'tuck') {
      if (c.hands.length >= MAX_HANDS) {
        this._setChotuSpeech('Haath full!', 1.0);
        this._emit('hands_full');
        return false;
      }
      c.busyTimer = this.getTuckPrepTime();
      c.hands.push('tuck');
      c.anim = 'tuck';
      c.animTimer = 0.35;
      this._setChotuSpeech('Chacha se le aaya!', 1.1);
      this._emit('tuck', { x: STATIONS.tuck.x, z: STATIONS.tuck.z });
      return true;
    }

    return false;
  }

  _interactTable(tableId) {
    const tbl = this.tables.find((t) => t.id === tableId);
    if (!tbl || !tbl.customer) return false;
    const cust = tbl.customer;
    // Walkout race protection: only serve seated customers
    if (cust.state !== 'seated') return false;

    const c = this.chotu;
    // Check if any item in Chotu's hands matches a needed item in customer's order
    const remaining = [...cust.order];
    for (const s of cust.served) {
      const idx = remaining.indexOf(s);
      if (idx !== -1) remaining.splice(idx, 1);
    }

    let deliveredCount = 0;
    for (let i = c.hands.length - 1; i >= 0; i--) {
      const item = c.hands[i];
      const needIdx = remaining.indexOf(item);
      if (needIdx !== -1) {
        c.hands.splice(i, 1);
        cust.served.push(item);
        remaining.splice(needIdx, 1);
        deliveredCount++;
      }
    }

    if (deliveredCount > 0) {
      c.anim = 'serve';
      c.animTimer = 0.35;
      if (this.save.tutStep < 2) this.save.tutStep = 2;

      if (remaining.length === 0) {
        // Complete order!
        this._completeOrder(tbl, cust);
      } else {
        // Partial match: customer gets small patience boost & waits for second item
        cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * 0.22);
        cust.arguing = false;
        this._setChotuSpeech('Baqi abhi aaya!', 1.1);
        this._emit('serve_partial', { tableId, x: tbl.x, z: tbl.z });
      }
      return true;
    }

    // No matching item: if customer is arguing, Chotu tries to calm OR argues back if Garam!
    if (cust.arguing) {
      if (c.moodState === 'garam') {
        c.anim = 'argue';
        c.animTimer = 0.5;
        this._setChotuSpeech('Khud bana lo bhai!', 1.5);
        cust.speech = 'Tameez se baat karo!';
        cust.speechTimer = 1.6;
        this._emit('clapback', { tableId, x: tbl.x, z: tbl.z });
        return true;
      }
      if (!cust.calmedOnce) {
        const up = this.getUpgrades();
        const boost = 0.32 + 0.05 * up.dimagh;
        cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * boost);
        cust.arguing = false;
        cust.calmCooldown = 7.0;
        cust.calmedOnce = true;
        this.calmsDone++;
        c.anim = 'calm';
        c.animTimer = 0.4;
        this._setChotuSpeech('Bas 1 min bhai!', 1.3);
        cust.speech = 'Chalo jaldi karo!';
        cust.speechTimer = 1.4;
        this._changeMood(10, 'calm');
        this._emit('calm', { tableId, x: tbl.x, z: tbl.z });
        return true;
      }
    }
    return false;
  }

  _completeOrder(tbl, cust) {
    const arch = this.config.archetypes[cust.archetype] || this.config.archetypes.driver;
    const up = this.getUpgrades();
    let base = 0;
    for (const itemId of cust.order) {
      const def = this.config.items[itemId];
      if (!def) continue;
      let val = def.price;
      if (itemId === 'tuck') val *= 1 + 0.14 * up.tuck;
      base += val;
    }

    const speedRatio = clamp(cust.patience / cust.maxPatience, 0, 1);
    const fastTip = speedRatio > 0.55 ? Math.round(base * 0.3 * arch.tipBonus) : 0;
    this.combo++;
    this.comboTimer = 8.5;
    const earned = Math.max(5, Math.round((base + fastTip) * this.getTipMultiplier()));

    this.coinsEarned += earned;
    this.ordersServed++;
    if (this.save.tutStep < 3) this.save.tutStep = 3;

    // Clean serve cools Garam mood immediately & boosts toward Khush!
    if (this.chotu.moodState === 'garam') {
      this.chotu.mood = 0;
      this.chotu.moodState = 'neutral';
      this.chotu.garamTimer = 0;
      this._setChotuSpeech('Lo bhai, thanda ho gaya!', 1.2);
      this._emit('mood_change', { from: 'garam', to: 'neutral', reason: 'clean_serve' });
    } else {
      this._changeMood(speedRatio > 0.5 ? 20 : 12, 'serve');
      this._setChotuSpeech(this.chotu.moodState === 'khush' ? 'Khush raho bhai!' : 'Shukriya!', 1.1);
    }

    cust.state = 'leaving_happy';
    cust.arguing = false;
    cust.happyTimer = 0.75;
    cust.speech = this._pick(arch.lines.happy);
    cust.speechTimer = 1.2;

    this._emit('serve', {
      tableId: tbl.id,
      x: tbl.x,
      z: tbl.z,
      earned,
      combo: this.combo,
      khush: this.chotu.moodState === 'khush',
    });
  }

  _seatNextQueued(tbl) {
    if (this.queue.length === 0) return;
    const next = this.queue.shift();
    next.tableId = tbl.id;
    next.state = 'walking_in';
    tbl.customer = next;
    this._layoutQueue();
  }

  step(rawDt) {
    if (this.mode !== 'play' || this.paused) return;
    const dt = Math.min(0.05, Math.max(0, rawDt));
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Chotu speech & anim timers
    const c = this.chotu;
    if (c.speechTimer > 0) {
      c.speechTimer -= dt;
      if (c.speechTimer <= 0) c.speech = '';
    }
    if (c.animTimer > 0) {
      c.animTimer -= dt;
      if (c.animTimer <= 0) c.anim = 'idle';
    }
    if (c.busyTimer > 0) c.busyTimer = Math.max(0, c.busyTimer - dt);

    // Garam mood auto-cooldown (edge case: never locks out player)
    if (c.moodState === 'garam') {
      c.garamTimer -= dt;
      if (c.garamTimer <= 0) {
        c.mood = -10;
        c.moodState = 'neutral';
        c.garamTimer = 0;
        this._emit('mood_change', { from: 'garam', to: 'neutral', reason: 'cooldown' });
      }
    } else if (c.moodState === 'khush') {
      c.mood = Math.max(20, c.mood - dt * 1.4);
      if (c.mood < 25) {
        c.moodState = 'neutral';
        this._emit('mood_change', { from: 'khush', to: 'neutral', reason: 'decay' });
      }
    }

    // Chai station auto-brew
    if (this.chaiStation.cups < this.chaiStation.maxCups) {
      this.chaiStation.brewProgress += dt / this.getChaiBrewTime();
      if (this.chaiStation.brewProgress >= 1) {
        this.chaiStation.brewProgress = 0;
        this.chaiStation.cups++;
        this._emit('chai_ready', { x: STATIONS.chai.x, z: STATIONS.chai.z });
      }
    }

    // Tawa cooking & burn progression
    const cookTime = this.getTawaCookTime();
    const readyWindow = this.config.items.paratha.readyWindow;
    for (const slot of this.tawaSlots) {
      if (slot.flipAnim > 0) slot.flipAnim = Math.max(0, slot.flipAnim - dt * 2.4);
      if (slot.state === 'cooking') {
        slot.progress += dt / cookTime;
        if (!slot.flipped && slot.progress >= 0.5) {
          slot.flipped = true;
          slot.flipAnim = 1;
          this._emit('flip', { slotId: slot.id, x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        }
        if (slot.progress >= 1) {
          slot.progress = 1;
          slot.state = 'ready';
          slot.readyTimer = 0;
          this._emit('paratha_ready', { slotId: slot.id, x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        }
      } else if (slot.state === 'ready') {
        slot.readyTimer += dt;
        if (slot.readyTimer >= readyWindow) {
          slot.state = 'burnt';
          this._changeMood(-28, 'burnt_paratha');
          this._setChotuSpeech('Uff! Paratha jal gaya!', 1.5);
          this._emit('burn', { slotId: slot.id, x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        }
      }
    }

    // Move Chotu toward current target
    if (c.target && c.busyTimer <= 0) {
      const dx = c.target.x - c.x;
      const dz = c.target.z - c.z;
      const dist = Math.hypot(dx, dz);
      const speed = this.getChotuSpeed();
      if (dist <= speed * dt + 0.12) {
        c.x = c.target.x;
        c.z = c.target.z;
        c.vx = 0;
        c.vz = 0;
        c.run = 0;
        const arrived = c.target;
        c.target = null;
        if (arrived.kind === 'station') {
          this._interactStation(arrived.id);
        } else if (arrived.kind === 'table') {
          this._interactTable(arrived.id);
        }
      } else {
        const nx = dx / dist;
        const nz = dz / dist;
        c.vx = nx * speed;
        c.vz = nz * speed;
        c.x = clamp(c.x + c.vx * dt, -4.4, 4.2);
        c.z = clamp(c.z + c.vz * dt, -2.5, 4.2);
        c.facing = Math.atan2(nx, nz);
        c.run = 1;
        c.phase += dt * speed * 2.6;
      }
    } else {
      c.vx = 0;
      c.vz = 0;
      c.run = Math.max(0, c.run - dt * 8);
    }

    // Spawn customers on cadence
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.timeLeft > LAST_SPAWN_CUTOFF) {
      const seatedCount = this.tables.filter((t) => t.customer).length;
      if (seatedCount < this.tables.length || this.queue.length < MAX_QUEUE) {
        this.spawnCustomer();
      }
      this.spawnTimer = this.shift.spawnEvery * (0.85 + this.rng() * 0.3);
    }

    // Count arguing tables for cross-table stress
    let arguingCount = 0;
    for (const tbl of this.tables) {
      if (tbl.customer && tbl.customer.state === 'seated' && tbl.customer.arguing) {
        arguingCount++;
      }
    }

    // Update queue walking
    for (const q of this.queue) {
      if (q.targetX !== undefined) {
        const dx = q.targetX - q.x;
        const dz = q.targetZ - q.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.08) {
          q.x += (dx / d) * Math.min(d, 2.8 * dt);
          q.z += (dz / d) * Math.min(d, 2.8 * dt);
          q.facing = Math.atan2(dx, dz);
          q.walkPhase += dt * 7;
        }
      }
    }

    // Update seated/walking customers
    for (const tbl of this.tables) {
      const cust = tbl.customer;
      if (!cust) continue;
      if (cust.speechTimer > 0) {
        cust.speechTimer -= dt;
        if (cust.speechTimer <= 0) cust.speech = '';
      }

      if (cust.state === 'walking_in') {
        const dx = tbl.x - cust.x;
        const dz = tbl.z - cust.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0.14) {
          cust.x = tbl.x;
          cust.z = tbl.z;
          cust.state = 'seated';
          cust.facing = tbl.x < 0 ? Math.PI * 0.3 : -Math.PI * 0.3;
        } else {
          cust.x += (dx / d) * Math.min(d, 3.4 * dt);
          cust.z += (dz / d) * Math.min(d, 3.4 * dt);
          cust.facing = Math.atan2(dx, dz);
          cust.walkPhase += dt * 8;
        }
      } else if (cust.state === 'seated') {
        const arch = this.config.archetypes[cust.archetype] || this.config.archetypes.driver;
        if (cust.calmCooldown > 0) cust.calmCooldown = Math.max(0, cust.calmCooldown - dt);
        const stress = arguingCount > (cust.arguing ? 1 : 0) ? 1.18 : 1.0;
        cust.patience -= dt * stress;

        const ratio = cust.patience / cust.maxPatience;
        if (!cust.arguing && cust.calmCooldown <= 0 && ratio <= arch.arguesAt) {
          cust.arguing = true;
          cust.speech = this._pick(arch.lines.argue);
          cust.speechTimer = 2.6;
          this._changeMood(-22, 'argument');
          this._emit('argue', { tableId: tbl.id, x: tbl.x, z: tbl.z, archetype: cust.archetype });
        }

        if (cust.patience <= 0) {
          cust.state = 'leaving_angry';
          cust.arguing = false;
          cust.happyTimer = 0.65;
          cust.speech = 'Koi service nahi!';
          cust.speechTimer = 1.4;
          this.walkouts++;
          this.combo = 0;
          this.hearts = Math.max(0, this.hearts - 1);
          this._changeMood(-30, 'walkout');
          this._emit('walkout', { tableId: tbl.id, x: tbl.x, z: tbl.z, hearts: this.hearts });
          if (this.hearts <= 0) {
            this._finishShift(false, 'hearts');
            return;
          }
        }
      } else if (cust.state === 'leaving_happy' || cust.state === 'leaving_angry') {
        cust.happyTimer -= dt;
        if (cust.happyTimer <= 0) {
          tbl.customer = null;
          this._seatNextQueued(tbl);
        }
      }
    }

    // End of shift check
    if (this.timeLeft <= 0) {
      const won = this.ordersServed >= this.shift.goalOrders || this.coinsEarned >= this.shift.goalCoins;
      this._finishShift(won, won ? 'complete' : 'quota');
    }
  }

  _finishShift(won, reason) {
    this.mode = 'result';
    let mask = 0;
    if (won) {
      mask = 1;
      if (this.coinsEarned >= this.shift.goalCoins) mask |= 2;
      if (this.walkouts === 0) mask |= 4;
      const prev = this.save.stars[this.shiftIndex] || 0;
      const newStars = countBits(mask & ~prev);
      this.save.stars[this.shiftIndex] = prev | mask;
      const bonus = 25 + newStars * 20;
      this.coinsEarned += bonus;
      if (this.shiftIndex + 1 > this.save.unlockedShift && this.shiftIndex + 1 < this.config.shifts.length) {
        this.save.unlockedShift = this.shiftIndex + 1;
      }
    }
    this.save.coins += this.coinsEarned;
    this.result = {
      won,
      reason,
      mask,
      coinsEarned: this.coinsEarned,
      ordersServed: this.ordersServed,
      goalOrders: this.shift.goalOrders,
      goalCoins: this.shift.goalCoins,
      walkouts: this.walkouts,
      shiftIndex: this.shiftIndex,
    };
    this._emit(won ? 'shift_win' : 'shift_fail', this.result);
  }

  buyUpgrade(upgradeId) {
    const def = this.config.upgrades.find((u) => u.id === upgradeId);
    if (!def) return false;
    const lvl = this.save.upgrades[upgradeId] || 0;
    if (lvl >= def.maxLevel) return false;
    const cost = upgradeCost(def, lvl);
    if (this.save.coins < cost) return false;
    this.save.coins -= cost;
    this.save.upgrades[upgradeId] = lvl + 1;
    return true;
  }

  selectOrBuyOutfit(outfitId) {
    const def = this.config.outfits.find((o) => o.id === outfitId);
    if (!def) return false;
    if (!this.save.ownedOutfits.includes(outfitId)) {
      if (this.save.coins < def.cost) return false;
      this.save.coins -= def.cost;
      this.save.ownedOutfits.push(outfitId);
    }
    this.save.outfit = outfitId;
    return true;
  }
}
