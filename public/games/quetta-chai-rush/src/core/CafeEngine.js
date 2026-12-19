/**
 * Pure decoupled game simulation core for Quetta Chai Rush (Crisp v3).
 * Features: 1->4 Tray, Auto-Pickup near ready stations, Multi-Paan Stock,
 * Hireable Chacha Shopkeeper + Direct Paan Walk-Up Customers, and
 * hilarious "Main Khud Le Aata Hoon!" self-service Paan walk-ups.
 */

export const SAVE_VERSION = 1;
export const BASE_TRAY_CAPACITY = 1;
export const MAX_TRAY_CAPACITY = 4;
export const MAX_TAWA_CAPACITY = 4;
export const MAX_CHAI_ON_TRAY = 2;
export const MAX_PARATHA_ON_TRAY = 2;
export const MAX_QUEUE = 3;
export const MAX_HEARTS = 3;
export const LAST_SPAWN_CUTOFF = 8;
export const GARAM_SLIDE_RANGE = 1.95;
export const AUTO_PICKUP_RANGE = 1.25;

export const STATIONS = {
  chai: { id: 'chai', x: -2.4, z: -2.75 },
  tawa: { id: 'tawa', x: -0.15, z: -2.75 },
  tuck: { id: 'tuck', x: 3.15, z: -2.35 },
  bin: { id: 'bin', x: -3.95, z: -2.5 },
};

export const PAAN_WINDOW = { x: 3.25, z: -1.35 };

// Shifted downward so top tables & their bubbles never cover Chai/Tawa/Paan station badges!
export const TABLE_POSITIONS = [
  { id: 0, x: -2.65, z: 0.98, standX: -1.6, standZ: 0.98 },
  { id: 1, x: 2.55, z: 1.02, standX: 1.5, standZ: 1.02 },
  { id: 2, x: -2.15, z: 3.15, standX: -1.15, standZ: 2.95 },
  { id: 3, x: 1.95, z: 3.15, standX: 1.0, standZ: 2.95 },
];

export const QUEUE_POSITIONS = [
  { x: -3.9, z: 4.65 },
  { x: -2.8, z: 4.8 },
  { x: -1.7, z: 4.95 },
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
    upgrades: { tray: 0, shopkeeper: 0, parathamaker: 0, tuck: 0, chappals: 0, tawa: 0, samovar: 0, dimagh: 0 },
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

export function normalizeHandItem(entry) {
  if (typeof entry === 'string') return { id: entry, special: null };
  return { id: entry.id, special: entry.special || null };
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
    this.clutchSaves = 0;
    this.paanWalkupsServed = 0;
    this.result = null;

    this.hitstop = 0;
    this.slowMo = 0;
    this.loadShedding = 0;
    this.chachaLuckyTimer = 0;
    this.cricketFever = 0;
    this.rainTimer = 0;
    this.streetEventCooldown = 12;
    this.khataRunner = null;
    this.khataCooldown = 0;
    this.streetCat = null;

    this.chotu = this._makeChotu();
    this.chaiStation = { cups: 2, maxCups: 2, brewProgress: 0, goldTimer: 0, goldCooldown: 5.5 };
    this.paanStation = { stock: 1, maxStock: 1, prepProgress: 0 };
    this.tawaSlots = [];
    this.tables = [];
    this.queue = [];
    this.stormingOut = [];
    this.paanWalkups = [];
    this.spawnTimer = 1.0;
    this.paanWalkupTimer = 7.0;
    this.ustadCookCooldown = 0.6;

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
      mood: 15,
      moodState: 'neutral',
      garamTimer: 0,
      busyTimer: 0,
      autoPickupCooldown: 0,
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

  hasShopkeeper() {
    return (this.getUpgrades().shopkeeper || 0) >= 1;
  }

  hasParathaMaker() {
    return (this.getUpgrades().parathamaker || 0) >= 1;
  }

  /** Tawa pan expands 1 -> 2 -> 3 -> 4 parathas simultaneously! */
  getTawaCapacity() {
    const up = this.getUpgrades();
    return clamp(1 + (up.tawa || 0), 1, MAX_TAWA_CAPACITY);
  }

  getChaiMaxCups() {
    const up = this.getUpgrades();
    return clamp(2 + Math.floor(((up.samovar || 0) + 1) / 2), 2, 4);
  }

  getPaanMaxStock() {
    const up = this.getUpgrades();
    const base = 1 + Math.min(2, Math.floor(((up.tuck || 0) + 1) / 2)) + (this.hasShopkeeper() ? 1 : 0);
    return clamp(base, 1, 3);
  }

  getPaanPrepTime() {
    const up = this.getUpgrades();
    const base = this.hasShopkeeper() ? 1.8 : 3.2;
    return Math.max(0.7, base * (1 - 0.1 * (up.tuck || 0)));
  }

  getTrayCapacity() {
    const up = this.getUpgrades();
    return clamp(BASE_TRAY_CAPACITY + (up.tray || 0), BASE_TRAY_CAPACITY, MAX_TRAY_CAPACITY);
  }

  getChotuSpeed() {
    const up = this.getUpgrades();
    const base = 4.7 * (1 + 0.08 * (up.chappals || 0));
    return this.chotu.moodState === 'garam' ? base * 1.35 : base;
  }

  getTawaCookTime() {
    const up = this.getUpgrades();
    const base = this.config.items.paratha.cookTime;
    return Math.max(1.25, base * (1 - 0.08 * (up.tawa || 0)));
  }

  getChaiBrewTime() {
    const up = this.getUpgrades();
    const base = this.config.items.chai.prepTime;
    return Math.max(0.6, base * (1 - 0.1 * (up.samovar || 0)));
  }

  getTuckPrepTime() {
    const up = this.getUpgrades();
    if (this.hasShopkeeper()) return 0.05;
    return Math.max(0.08, this.config.items.tuck.prepTime * (1 - 0.14 * (up.tuck || 0)));
  }

  getTipMultiplier() {
    const moodMult = this.chotu.moodState === 'khush' ? 2.0 : this.chotu.moodState === 'garam' ? 0.9 : 1.0;
    const comboMult = 1 + Math.min(4, Math.max(0, this.combo - 1)) * 0.15;
    const blackoutMult = this.loadShedding > 0 ? 2.0 : 1.0;
    const cricketMult = this.cricketFever > 0 ? 1.3 : 1.0;
    return moodMult * comboMult * blackoutMult * cricketMult;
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
    this.clutchSaves = 0;
    this.paanWalkupsServed = 0;
    this.result = null;
    this.events = [];

    this.hitstop = 0;
    this.slowMo = 0;
    this.loadShedding = 0;
    this.chachaLuckyTimer = 0;
    this.cricketFever = 0;
    this.rainTimer = 0;
    this.streetEventCooldown = 11 + this.rng() * 5;
    this.khataRunner = null;
    this.khataCooldown = 0;
    this.streetCat = null;

    const up = this.getUpgrades();
    this.chotu = this._makeChotu();
    const maxCups = this.getChaiMaxCups();
    this.chaiStation = {
      cups: maxCups,
      maxCups,
      brewProgress: 0,
      goldTimer: 0,
      goldCooldown: 4.5,
    };

    const maxPaan = this.getPaanMaxStock();
    this.paanStation = {
      stock: maxPaan,
      maxStock: maxPaan,
      prepProgress: 0,
    };

    const slotCount = this.getTawaCapacity();
    this.tawaSlots = Array.from({ length: slotCount }, (_, i) => this._makeTawaSlot(i));
    this.ustadCookCooldown = 0.5;

    this.tables = TABLE_POSITIONS.slice(0, this.shift.seats).map((t) => ({
      ...t,
      customer: null,
      tipCoins: 0,
      dirtyCups: 0,
      chairKnocked: 0,
    }));
    this.queue = [];
    this.stormingOut = [];
    this.paanWalkups = [];
    this.spawnTimer = 0.7;
    this.paanWalkupTimer = 5.5;

    this.spawnCustomer();
    this._emit('shift_start', { shiftIndex: safeIdx });
  }

  _pick(arr) {
    return arr[Math.floor(this.rng() * arr.length) % arr.length];
  }

  spawnCustomer(forcedArchetype = null, forcedOrder = null) {
    if (this.timeLeft <= LAST_SPAWN_CUTOFF) return null;
    const emptyTable = this.tables.find((t) => !t.customer);
    if (!emptyTable && this.queue.length >= MAX_QUEUE) return null;

    const archId = forcedArchetype || this._pick(this.shift.archetypes);
    const arch = this.config.archetypes[archId] || this.config.archetypes.driver;
    const allowed = this.shift.items;

    let order;
    if (Array.isArray(forcedOrder) && forcedOrder.length > 0) {
      order = [...forcedOrder];
    } else {
      const wantTwo = this.rng() < this.shift.doubleChance;
      const first = this._pick(allowed);
      order = [first];
      if (wantTwo) {
        let second = this._pick(allowed);
        if (second === 'tuck' && first === 'tuck') second = 'chai';
        order.push(second);
      }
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
      frustrationStage: 0,
      arguing: false,
      calmCooldown: 0,
      calmedOnce: false,
      fetchedPaanSelf: false,
      selfServedPaan: false,
      paanWaitTimer: 0,
      fussySip: false,
      fussyTimer: 0,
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

  /** Spawns a direct walk-up customer straight to Chacha's Paan Shop once shopkeeper is hired! */
  spawnPaanWalkup() {
    if (!this.hasShopkeeper() || this.paanWalkups.length >= 2 || this.timeLeft <= LAST_SPAWN_CUTOFF) return null;
    const archId = this._pick(['driver', 'friends', 'office', 'vip']);
    const walker = {
      id: this.nextCustomerId++,
      archetype: archId,
      state: 'walking_in', // walking_in -> buying -> leaving
      x: 5.4,
      z: 3.4,
      facing: -Math.PI * 0.75,
      walkPhase: 0,
      waitTimer: 1.5,
      speech: 'Chacha meetha paan!',
      speechTimer: 2.0,
      skinTone: Math.floor(this.rng() * 4),
    };
    this.paanWalkups.push(walker);
    this._emit('paan_walkup_spawn', { id: walker.id });
    return walker;
  }

  _layoutQueue() {
    this.queue.forEach((c, idx) => {
      const p = QUEUE_POSITIONS[Math.min(idx, QUEUE_POSITIONS.length - 1)];
      c.targetX = p.x;
      c.targetZ = p.z;
    });
  }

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
    // Instant Fussy Uncle Chai-Splash fix on tap!
    if (tbl.customer && tbl.customer.fussySip) {
      return this.fixFussySip(tableId);
    }
    this.chotu.target = { kind: 'table', id: tableId, x: tbl.standX, z: tbl.standZ };
    return true;
  }

  /** Tap the sneaky Khata / Udhaar runner before they escape! */
  catchKhataRunner() {
    if (this.mode !== 'play' || this.paused || !this.khataRunner || this.khataRunner.caught) return false;
    const kr = this.khataRunner;
    kr.caught = true;
    kr.timer = 0.7;
    const bonus = kr.billAmount * 2;
    this.coinsEarned += bonus;
    this.hitstop = 0.05;
    this._setChotuSpeech('Oye bill de ke ja!', 1.5);
    kr.speech = 'Sorry bhai le lo!';
    this._emit('khata_caught', { x: kr.x, z: kr.z, bonus });
    return true;
  }

  /** Tap the cheeky mohalla cat to shoo it away for a lucky coin! */
  shooStreetCat() {
    if (this.mode !== 'play' || this.paused || !this.streetCat || this.streetCat.shooed) return false;
    const cat = this.streetCat;
    cat.shooed = true;
    cat.jumpTimer = 0.85;
    const bonus = 20;
    this.coinsEarned += bonus;
    this._setChotuSpeech('Bhaag billi!', 1.2);
    this._emit('cat_shooed', { x: cat.x, z: cat.z, bonus });
    return true;
  }

  /** One quick tap makes Chotu do a high-arc splash for a fussy Uncle! */
  fixFussySip(tableId) {
    const tbl = this.tables.find((t) => t.id === tableId);
    if (!tbl || !tbl.customer || !tbl.customer.fussySip) return false;
    const cust = tbl.customer;
    cust.fussySip = false;
    cust.fussyTimer = 0;
    cust.state = 'leaving_happy';
    cust.happyTimer = 0.8;
    cust.speech = 'Wah ab maza aaya!';
    cust.speechTimer = 1.4;
    const bonus = 25;
    this.coinsEarned += bonus;
    this.hitstop = 0.04;
    this._setChotuSpeech('Ab check karo!', 1.3);
    this._changeMood(14, 'fussy_fix');
    this._emit('fussy_fixed', { tableId, x: tbl.x, z: tbl.z, bonus });
    return true;
  }

  _changeMood(delta, reason = '') {
    const up = this.getUpgrades();
    const adj = delta > 0 ? delta * (1 + 0.12 * (up.dimagh || 0)) : delta * Math.max(0.55, 1 - 0.08 * (up.dimagh || 0));
    this.chotu.mood = clamp(this.chotu.mood + adj, -100, 100);
    const prev = this.chotu.moodState;
    if (this.chotu.mood >= 40) {
      this.chotu.moodState = 'khush';
      this.chotu.garamTimer = 0;
    } else if (this.chotu.mood <= -35) {
      this.chotu.moodState = 'garam';
      this.chotu.garamTimer = 6.5;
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

  _sweepTable(tbl) {
    if (tbl.tipCoins <= 0 && tbl.dirtyCups <= 0) return false;
    const coins = tbl.tipCoins;
    tbl.tipCoins = 0;
    tbl.dirtyCups = 0;
    if (coins > 0) {
      this.coinsEarned += coins;
      this._emit('sweep_coins', { tableId: tbl.id, x: tbl.x, z: tbl.z, coins });
    }
    return true;
  }

  _makeTawaSlot(id) {
    return {
      id,
      state: 'empty',
      progress: 0,
      readyTimer: 0,
      flipped: false,
      crispy: false,
      flipWindow: false,
      flipAnim: 0,
    };
  }

  _countOnTray(itemId) {
    let n = 0;
    for (const h of this.chotu.hands) {
      if (normalizeHandItem(h).id === itemId) n++;
    }
    return n;
  }

  /** Free slots remaining on tray respecting per-item caps (max 2 chai, max 2 paratha) */
  _roomForItem(itemId) {
    const freeSlots = Math.max(0, this.getTrayCapacity() - this.chotu.hands.length);
    if (itemId === 'chai') return Math.min(freeSlots, Math.max(0, MAX_CHAI_ON_TRAY - this._countOnTray('chai')));
    if (itemId === 'paratha') return Math.min(freeSlots, Math.max(0, MAX_PARATHA_ON_TRAY - this._countOnTray('paratha')));
    return freeSlots;
  }

  /** How many more units of itemId waiting customers currently need minus what Chotu already holds */
  _pendingDemandFor(itemId) {
    let needed = 0;
    for (const tbl of this.tables) {
      const cust = tbl.customer;
      if (!cust || cust.state === 'leaving_happy' || cust.state === 'storming_out') continue;
      for (const it of this._remainingOrder(cust)) {
        if (it === itemId) needed++;
      }
    }
    return Math.max(0, needed - this._countOnTray(itemId));
  }

  _tryAutoPickupNear() {
    const c = this.chotu;
    const cap = this.getTrayCapacity();
    if (c.autoPickupCooldown > 0 || c.busyTimer > 0 || c.hands.length >= cap) return false;

    // 1. Auto-scoop READY golden/crispy paratha(s) when near Tawa (hard-capped at max 2 parathas on tray!)
    const tawaDist = Math.hypot(c.x - STATIONS.tawa.x, c.z - (STATIONS.tawa.z + 0.85));
    if (tawaDist <= AUTO_PICKUP_RANGE) {
      const readySlots = this.tawaSlots.filter((s) => s.state === 'ready');
      const room = this._roomForItem('paratha');
      if (readySlots.length > 0 && room > 0) {
        const demand = this._pendingDemandFor('paratha');
        const takeCount = Math.min(room, readySlots.length, Math.max(1, demand));
        let anyCrispy = false;
        for (let i = 0; i < takeCount; i++) {
          const slot = readySlots[i];
          const wasCrispy = slot.crispy;
          if (wasCrispy) anyCrispy = true;
          slot.state = 'empty';
          slot.progress = 0;
          slot.readyTimer = 0;
          slot.flipped = false;
          slot.crispy = false;
          slot.flipWindow = false;
          c.hands.push({ id: 'paratha', special: wasCrispy ? 'crispy' : null });
        }
        c.autoPickupCooldown = 0.55;
        c.anim = 'flip';
        c.animTimer = 0.3;
        this._setChotuSpeech(takeCount > 1 ? `${takeCount} Parathas!` : anyCrispy ? 'Crispy Scoop!' : 'Garam Paratha!', 1.0);
        if (this.save.tutStep === 0) this.save.tutStep = 1;
        this._emit('auto_pickup', { item: 'paratha', count: takeCount, crispy: anyCrispy, x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        return true;
      }
    }

    // 2. Auto-scoop ready Paan when walking right up to Paan Counter!
    const tuckDist = Math.hypot(c.x - STATIONS.tuck.x, c.z - (STATIONS.tuck.z + 0.85));
    if (tuckDist <= AUTO_PICKUP_RANGE && this.paanStation.stock > 0 && this.chachaLuckyTimer <= 0) {
      if (!c.target || c.target.id === 'tuck') {
        const freeSlots = cap - c.hands.length;
        const demand = this._pendingDemandFor('tuck');
        const takeCount = Math.min(freeSlots, this.paanStation.stock, Math.max(1, demand));
        this.paanStation.stock -= takeCount;
        for (let i = 0; i < takeCount; i++) c.hands.push({ id: 'tuck', special: null });
        c.autoPickupCooldown = 0.55;
        c.anim = 'tuck';
        c.animTimer = 0.28;
        this._setChotuSpeech(takeCount > 1 ? `${takeCount} Paan!` : 'Meetha Paan!', 0.9);
        this._emit('auto_pickup', { item: 'tuck', count: takeCount, x: STATIONS.tuck.x, z: STATIONS.tuck.z });
        return true;
      }
    }

    return false;
  }

  _interactStation(stationId) {
    const c = this.chotu;
    const cap = this.getTrayCapacity();

    if (stationId === 'bin') {
      if (c.hands.length > 0) {
        const dropped = normalizeHandItem(c.hands.pop());
        c.anim = 'drop';
        c.animTimer = 0.28;
        this._emit('drop', { item: dropped.id });
        return true;
      }
      return false;
    }

    if (stationId === 'chai') {
      if (c.hands.length >= cap) {
        this._setChotuSpeech(cap === 1 ? 'Upgrade Tray!' : 'Tray full!', 1.1);
        this._emit('hands_full', { capacity: cap });
        return false;
      }
      const room = this._roomForItem('chai');
      if (room <= 0) {
        this._setChotuSpeech('Max 2 Chai!', 1.0);
        this._emit('item_cap', { item: 'chai', max: MAX_CHAI_ON_TRAY });
        return false;
      }
      if (this.chaiStation.cups > 0) {
        const demand = this._pendingDemandFor('chai');
        const takeCount = Math.min(room, this.chaiStation.cups, Math.max(1, demand));
        this.chaiStation.cups -= takeCount;
        const isKarak = this.chaiStation.goldTimer > 0;
        if (isKarak) {
          this.chaiStation.goldTimer = 0;
          this.chaiStation.goldCooldown = 7.0;
          this.hitstop = 0.04;
        }
        for (let i = 0; i < takeCount; i++) {
          c.hands.push({ id: 'chai', special: isKarak && i === 0 ? 'karak' : null });
        }
        c.autoPickupCooldown = 0.4;
        c.anim = 'pour';
        c.animTimer = 0.38;
        this._setChotuSpeech(takeCount > 1 ? `${takeCount} Chais utha li!` : isKarak ? 'Special Phenta!' : 'Chai aayi!', 1.1);
        if (this.save.tutStep === 0) this.save.tutStep = 1;
        this._emit(isKarak ? 'karak_pour' : 'pour', { x: STATIONS.chai.x, z: STATIONS.chai.z, special: isKarak, count: takeCount });
        return true;
      }
      this.chaiStation.brewProgress = Math.min(1, this.chaiStation.brewProgress + 0.38);
      this._emit('sizzle', { x: STATIONS.chai.x, z: STATIONS.chai.z });
      return true;
    }

    if (stationId === 'tawa') {
      const burntSlot = this.tawaSlots.find((s) => s.state === 'burnt');
      if (burntSlot) {
        burntSlot.state = 'empty';
        burntSlot.progress = 0;
        burntSlot.readyTimer = 0;
        burntSlot.flipped = false;
        burntSlot.crispy = false;
        burntSlot.flipWindow = false;
        c.anim = 'drop';
        c.animTimer = 0.3;
        this._setChotuSpeech('Jal gaya!', 1.1);
        this._emit('drop', { item: 'burnt_paratha', x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        return true;
      }

      const flipSlot = this.tawaSlots.find((s) => s.state === 'cooking' && s.flipWindow && !s.flipped);
      if (flipSlot) {
        flipSlot.flipped = true;
        flipSlot.crispy = true;
        flipSlot.flipWindow = false;
        flipSlot.flipAnim = 1.35;
        flipSlot.progress = Math.min(0.95, flipSlot.progress + 0.28);
        this.hitstop = 0.045;
        c.anim = 'flip';
        c.animTimer = 0.35;
        this._setChotuSpeech('CRISPY FLIP!', 1.1);
        this._emit('crispy_flip', { slotId: flipSlot.id, x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        return true;
      }

      const readySlots = this.tawaSlots.filter((s) => s.state === 'ready');
      if (readySlots.length > 0) {
        if (c.hands.length >= cap) {
          this._setChotuSpeech(cap === 1 ? 'Upgrade Tray!' : 'Tray full!', 1.1);
          this._emit('hands_full', { capacity: cap });
          return false;
        }
        const room = this._roomForItem('paratha');
        if (room <= 0) {
          this._setChotuSpeech('Max 2 Paratha!', 1.0);
          this._emit('item_cap', { item: 'paratha', max: MAX_PARATHA_ON_TRAY });
          return false;
        }
        const demand = this._pendingDemandFor('paratha');
        const takeCount = Math.min(room, readySlots.length, Math.max(1, demand));
        let anyCrispy = false;
        for (let i = 0; i < takeCount; i++) {
          const slot = readySlots[i];
          if (slot.crispy) anyCrispy = true;
          slot.state = 'empty';
          slot.progress = 0;
          slot.readyTimer = 0;
          slot.flipped = false;
          slot.crispy = false;
          slot.flipWindow = false;
          c.hands.push({ id: 'paratha', special: slot.crispy ? 'crispy' : null });
        }
        c.autoPickupCooldown = 0.45;
        c.anim = 'flip';
        c.animTimer = 0.35;
        this._setChotuSpeech(takeCount > 1 ? `${takeCount} Parathas!` : anyCrispy ? 'Crispy Paratha!' : 'Garam paratha!', 1.1);
        if (this.save.tutStep === 0) this.save.tutStep = 1;
        this._emit('pickup_paratha', { x: STATIONS.tawa.x, z: STATIONS.tawa.z, crispy: anyCrispy, count: takeCount });
        return true;
      }

      const emptySlot = this.tawaSlots.find((s) => s.state === 'empty');
      if (emptySlot) {
        emptySlot.state = 'cooking';
        emptySlot.progress = 0;
        emptySlot.readyTimer = 0;
        emptySlot.flipped = false;
        emptySlot.crispy = false;
        emptySlot.flipWindow = false;
        c.anim = 'flip';
        c.animTimer = 0.3;
        this._emit('sizzle', { x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        return true;
      }
      return false;
    }

    if (stationId === 'tuck') {
      // Special Chacha Lucky Paan Bell!
      if (this.chachaLuckyTimer > 0) {
        this.chachaLuckyTimer = 0;
        this.hitstop = 0.05;
        if (c.moodState === 'garam') {
          c.mood = 20;
          c.moodState = 'neutral';
          c.garamTimer = 0;
        } else {
          this._changeMood(25, 'lucky_paan');
        }
        let calmed = 0;
        for (const tbl of this.tables) {
          if (tbl.customer && tbl.customer.state === 'seated') {
            tbl.customer.patience = Math.min(tbl.customer.maxPatience, tbl.customer.patience + tbl.customer.maxPatience * 0.38);
            tbl.customer.arguing = false;
            tbl.customer.frustrationStage = 0;
            tbl.customer.calmCooldown = 6.0;
            calmed++;
          }
        }
        this._setChotuSpeech('Chacha Special Paan!', 1.5);
        this._emit('lucky_paan_claimed', { x: STATIONS.tuck.x, z: STATIONS.tuck.z, calmed });
        return true;
      }

      if (c.hands.length >= cap) {
        this._setChotuSpeech(cap === 1 ? 'Upgrade Tray!' : 'Tray full!', 1.1);
        this._emit('hands_full', { capacity: cap });
        return false;
      }

      // Multi-Paan Scoop! Smart demand-aware pickup (min 1) so Chotu can mix Chai + Paratha + Paan!
      const freeSlots = cap - c.hands.length;
      if (this.paanStation.stock > 0) {
        const demand = this._pendingDemandFor('tuck');
        const takeCount = Math.min(freeSlots, this.paanStation.stock, Math.max(1, demand));
        this.paanStation.stock -= takeCount;
        for (let i = 0; i < takeCount; i++) c.hands.push({ id: 'tuck', special: null });
        c.busyTimer = this.getTuckPrepTime();
        c.autoPickupCooldown = 0.5;
        c.anim = 'tuck';
        c.animTimer = 0.35;
        this._setChotuSpeech(takeCount > 1 ? `${takeCount} Paan utha liye!` : 'Chacha se le aaya!', 1.1);
        this._emit('tuck', { x: STATIONS.tuck.x, z: STATIONS.tuck.z, count: takeCount });
        return true;
      }

      // If counter stock is 0, prep 1 fresh Paan directly (slower without shopkeeper!)
      c.busyTimer = this.hasShopkeeper() ? 0.2 : 0.65;
      c.hands.push({ id: 'tuck', special: null });
      c.autoPickupCooldown = 0.5;
      c.anim = 'tuck';
      c.animTimer = 0.35;
      this._setChotuSpeech('Taza Paan banaya!', 1.1);
      this._emit('tuck', { x: STATIONS.tuck.x, z: STATIONS.tuck.z, count: 1 });
      return true;
    }

    return false;
  }

  _remainingOrder(cust) {
    const remaining = [...cust.order];
    for (const s of cust.served) {
      const idx = remaining.indexOf(s);
      if (idx !== -1) remaining.splice(idx, 1);
    }
    return remaining;
  }

  _hasMatchingHandItem(cust) {
    const remaining = this._remainingOrder(cust);
    return this.chotu.hands.some((h) => remaining.includes(normalizeHandItem(h).id));
  }

  _interactTable(tableId, viaSlide = false) {
    const tbl = this.tables.find((t) => t.id === tableId);
    if (!tbl) return false;

    if (tbl.tipCoins > 0) this._sweepTable(tbl);

    const cust = tbl.customer;
    if (!cust || cust.state !== 'seated') return false;

    const c = this.chotu;
    const remaining = this._remainingOrder(cust);

    let deliveredCount = 0;
    let specialBonusMult = 1.0;
    let hadKarak = false;
    let hadCrispy = false;
    let slidItemId = null;

    for (let i = c.hands.length - 1; i >= 0; i--) {
      const entry = normalizeHandItem(c.hands[i]);
      const needIdx = remaining.indexOf(entry.id);
      if (needIdx !== -1) {
        c.hands.splice(i, 1);
        cust.served.push(entry.id);
        remaining.splice(needIdx, 1);
        deliveredCount++;
        slidItemId = entry.id;
        if (entry.special === 'karak') {
          specialBonusMult = Math.max(specialBonusMult, this.config.items.chai.specialMultiplier || 1.6);
          hadKarak = true;
        }
        if (entry.special === 'crispy') {
          specialBonusMult = Math.max(specialBonusMult, this.config.items.paratha.specialMultiplier || 1.5);
          hadCrispy = true;
        }
      }
    }

    if (deliveredCount > 0) {
      c.anim = viaSlide ? 'slide' : 'serve';
      c.animTimer = 0.38;
      if (this.save.tutStep < 2) this.save.tutStep = 2;

      if (viaSlide) {
        this.hitstop = 0.055;
        this._setChotuSpeech('LO BHAI PAKRO!', 1.3);
        this._emit('plate_slide', {
          tableId, fromX: c.x, fromZ: c.z, toX: tbl.x, toZ: tbl.z, item: slidItemId,
        });
      }

      if (remaining.length === 0) {
        this._completeOrder(tbl, cust, specialBonusMult, hadKarak, hadCrispy, viaSlide);
      } else {
        const heal = hadKarak ? 0.36 : 0.24;
        cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * heal);
        cust.arguing = false;
        cust.frustrationStage = cust.patience / cust.maxPatience < 0.5 ? 1 : 0;
        if (!viaSlide) this._setChotuSpeech(hadKarak ? 'Special Phenta!' : 'Baqi abhi aaya!', 1.1);
        this._emit('serve_partial', { tableId, x: tbl.x, z: tbl.z, hadKarak, hadCrispy });
      }
      return true;
    }

    if (cust.arguing || cust.frustrationStage >= 1) {
      if (c.moodState === 'garam') {
        c.anim = 'argue';
        c.animTimer = 0.5;
        this.hitstop = 0.04;
        this._setChotuSpeech('Khud bana lo bhai!', 1.5);
        cust.speech = 'Tameez se baat karo!';
        cust.speechTimer = 1.6;
        this._emit('clapback', { tableId, x: tbl.x, z: tbl.z });
        return true;
      }
      if (!cust.calmedOnce) {
        const up = this.getUpgrades();
        const boost = 0.34 + 0.05 * (up.dimagh || 0);
        cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * boost);
        cust.arguing = false;
        cust.frustrationStage = 0;
        cust.calmCooldown = 7.0;
        cust.calmedOnce = true;
        this.calmsDone++;
        c.anim = 'calm';
        c.animTimer = 0.4;
        this._setChotuSpeech('Bas 1 min bhai!', 1.3);
        cust.speech = 'Chalo jaldi karo!';
        cust.speechTimer = 1.4;
        this._changeMood(12, 'calm');
        this._emit('calm', { tableId, x: tbl.x, z: tbl.z });
        return true;
      }
    }
    return false;
  }

  _completeOrder(tbl, cust, specialBonusMult, hadKarak, hadCrispy, viaSlide) {
    const arch = this.config.archetypes[cust.archetype] || this.config.archetypes.driver;
    const up = this.getUpgrades();
    let base = 0;
    for (const itemId of cust.order) {
      const def = this.config.items[itemId];
      if (!def) continue;
      let val = def.price;
      if (itemId === 'tuck') val *= 1 + 0.14 * (up.tuck || 0);
      // Rainstorm Barish Bonus: +50% on Chai & Paratha!
      if (this.rainTimer > 0 && (itemId === 'chai' || itemId === 'paratha')) val *= 1.5;
      base += val;
    }

    const speedRatio = clamp(cust.patience / cust.maxPatience, 0, 1);
    const isClutch = !cust.selfServedPaan && speedRatio > 0 && speedRatio <= 0.18;
    // If customer had to get up and fetch their own Paan, they skip tips (base price only)!
    const fastTip = cust.selfServedPaan ? 0 : (speedRatio > 0.55 ? Math.round(base * 0.32 * arch.tipBonus) : 0);
    const clutchBonus = isClutch ? Math.round(base * 0.45) : 0;
    this.combo++;
    this.comboTimer = 8.5;

    const totalEarned = cust.selfServedPaan
      ? Math.max(6, Math.round(base))
      : Math.max(6, Math.round((base + fastTip + clutchBonus) * specialBonusMult * this.getTipMultiplier()));

    const instantPay = Math.round(totalEarned * 0.75);
    const tableTip = cust.selfServedPaan ? 0 : Math.max(2, totalEarned - instantPay);

    this.coinsEarned += instantPay;
    if (tableTip > 0) tbl.tipCoins += tableTip;
    tbl.dirtyCups = Math.min(3, tbl.dirtyCups + 1);
    this.ordersServed++;
    if (this.save.tutStep < 3) this.save.tutStep = 3;

    if (isClutch) {
      this.clutchSaves++;
      this.slowMo = 0.45;
      this.hitstop = 0.06;
      this._emit('clutch_save', { tableId: tbl.id, x: tbl.x, z: tbl.z, bonus: clutchBonus });
    } else if (this.combo >= 3 || hadKarak || hadCrispy) {
      this.hitstop = 0.04;
    }

    if (this.chotu.moodState === 'garam') {
      this.chotu.mood = 0;
      this.chotu.moodState = 'neutral';
      this.chotu.garamTimer = 0;
      if (!viaSlide) this._setChotuSpeech('Lo bhai, thanda ho gaya!', 1.2);
      this._emit('mood_change', { from: 'garam', to: 'neutral', reason: 'clean_serve' });
    } else if (!cust.selfServedPaan) {
      this._changeMood(speedRatio > 0.5 || hadKarak || hadCrispy ? 22 : 13, 'serve');
      if (!viaSlide) this._setChotuSpeech(this.chotu.moodState === 'khush' ? 'Khush raho bhai!' : 'Shukriya!', 1.1);
    }

    // Funny Event 1: Sneaky "Khata / Udhaar" runner (~24% on friends/driver once per cooldown!)
    const canKhata = !this.khataRunner && this.khataCooldown <= 0 && !cust.selfServedPaan && (cust.archetype === 'friends' || cust.archetype === 'driver');
    if (canKhata && this.rng() < 0.28) {
      const khataLines = this.config.khataLines || ['Khata likh le!'];
      this.khataRunner = {
        id: cust.id,
        archetype: cust.archetype,
        skinTone: cust.skinTone,
        x: tbl.x,
        z: tbl.z,
        facing: -Math.PI / 2,
        walkPhase: 0,
        billAmount: Math.max(18, instantPay),
        speech: this._pick(khataLines),
        caught: false,
        timer: 4.5,
      };
      this.khataCooldown = 20;
      tbl.customer = null;
      this._seatNextQueued(tbl);
      this._emit('khata_start', { x: tbl.x, z: tbl.z, line: this.khataRunner.speech });
      return;
    }

    // Funny Event 5: Fussy Uncle Sip Reaction (~24% when serving Chai to office/vip!)
    const canFussy = !cust.selfServedPaan && cust.order.includes('chai') && (cust.archetype === 'office' || cust.archetype === 'vip');
    if (canFussy && this.rng() < 0.26) {
      const fussyLines = this.config.fussyLines || ['Cheeni kam hai!'];
      cust.fussySip = true;
      cust.fussyTimer = 4.2;
      cust.state = 'fussy_wait';
      cust.arguing = false;
      cust.speech = this._pick(fussyLines);
      cust.speechTimer = 4.2;
      this._emit('fussy_start', { tableId: tbl.id, x: tbl.x, z: tbl.z, line: cust.speech });
    } else {
      cust.state = 'leaving_happy';
      cust.arguing = false;
      cust.frustrationStage = 0;
      cust.happyTimer = 0.75;
      cust.speech = cust.selfServedPaan ? 'Khud hi le liya!' : isClutch ? 'Bach gaya!' : this._pick(arch.lines.happy);
      cust.speechTimer = 1.4;
    }

    this._emit('serve', {
      tableId: tbl.id,
      x: tbl.x,
      z: tbl.z,
      earned: instantPay,
      tableTip,
      combo: this.combo,
      khush: this.chotu.moodState === 'khush',
      hadKarak,
      hadCrispy,
      isClutch,
      selfServed: cust.selfServedPaan,
      blackout: this.loadShedding > 0,
      rain: this.rainTimer > 0,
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

  triggerStreetEvent(kind) {
    if (kind === 'loadShedding') {
      this.loadShedding = 6.5;
      for (const tbl of this.tables) {
        if (tbl.customer && tbl.customer.state === 'seated') {
          tbl.customer.speech = 'UPS on karo bhai!';
          tbl.customer.speechTimer = 2.0;
        }
      }
      this._emit('load_shedding_start', { duration: 6.5 });
      return true;
    }
    if (kind === 'officeRush') {
      let spawned = 0;
      for (let i = 0; i < 3; i++) if (this.spawnCustomer('office')) spawned++;
      if (spawned > 0) {
        this._emit('office_rush', { count: spawned });
        return true;
      }
      return false;
    }
    if (kind === 'chachaLucky') {
      this.chachaLuckyTimer = 7.5;
      this._emit('chacha_lucky_start', { duration: 7.5, x: STATIONS.tuck.x, z: STATIONS.tuck.z });
      return true;
    }
    if (kind === 'cricketFever') {
      this.cricketFever = 5.5;
      for (const tbl of this.tables) {
        if (tbl.customer && tbl.customer.state === 'seated') {
          tbl.customer.speech = 'SIXER!! Zindabad!';
          tbl.customer.speechTimer = 2.4;
          tbl.customer.arguing = false;
        }
      }
      this._emit('cricket_fever_start', { duration: 5.5 });
      return true;
    }
    if (kind === 'barish') {
      this.rainTimer = 9.0;
      for (const tbl of this.tables) {
        if (tbl.customer && tbl.customer.state === 'seated') {
          tbl.customer.speech = 'Mausam ban gaya!';
          tbl.customer.speechTimer = 2.2;
        }
      }
      this._emit('barish_start', { duration: 9.0 });
      return true;
    }
    if (kind === 'streetCat' && !this.streetCat) {
      const targetTbl = this.tables.find((t) => t.tipCoins > 0) || this.tables[0];
      this.streetCat = {
        x: 5.1,
        z: 2.3,
        targetX: targetTbl.x + 0.5,
        targetZ: targetTbl.z + 0.35,
        tableId: targetTbl.id,
        facing: -Math.PI / 2,
        phase: 0,
        shooed: false,
        jumpTimer: 0,
        speech: 'Meow?',
      };
      this._emit('cat_spawn', { x: 5.1, z: 2.3 });
      return true;
    }
    return false;
  }

  step(rawDt) {
    if (this.mode !== 'play' || this.paused) return;
    const clamped = Math.min(0.05, Math.max(0, rawDt));

    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - clamped);
      return;
    }
    let dt = clamped;
    if (this.slowMo > 0) {
      this.slowMo = Math.max(0, this.slowMo - clamped);
      dt *= 0.42;
    }

    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    // Street event timers
    if (this.loadShedding > 0) {
      this.loadShedding = Math.max(0, this.loadShedding - dt);
      if (this.loadShedding === 0) this._emit('load_shedding_end');
    }
    if (this.chachaLuckyTimer > 0) this.chachaLuckyTimer = Math.max(0, this.chachaLuckyTimer - dt);
    if (this.cricketFever > 0) this.cricketFever = Math.max(0, this.cricketFever - dt);
    if (this.rainTimer > 0) this.rainTimer = Math.max(0, this.rainTimer - dt);
    if (this.khataCooldown > 0) this.khataCooldown = Math.max(0, this.khataCooldown - dt);

    // Update Sneaky Khata Runner
    if (this.khataRunner) {
      const kr = this.khataRunner;
      if (kr.caught) {
        kr.timer -= dt;
        if (kr.timer <= 0) this.khataRunner = null;
      } else {
        kr.x -= 2.15 * dt;
        kr.z += (4.2 - kr.z) * Math.min(1, dt * 1.4);
        kr.facing = -Math.PI / 2;
        kr.walkPhase += dt * 12;
        kr.timer -= dt;
        if (kr.x < -5.8 || kr.timer <= 0) {
          this._emit('khata_escaped', { x: kr.x, z: kr.z });
          this.khataRunner = null;
        }
      }
    }

    // Update Cheeky Mohalla Street Cat
    if (this.streetCat) {
      const cat = this.streetCat;
      cat.phase += dt * 11;
      if (cat.shooed) {
        cat.x += 5.2 * dt;
        cat.facing = Math.PI / 2;
        cat.jumpTimer -= dt;
        if (cat.jumpTimer <= 0 || cat.x > 6.4) this.streetCat = null;
      } else {
        const dx = cat.targetX - cat.x;
        const dz = cat.targetZ - cat.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0.2) {
          const tbl = this.tables.find((t) => t.id === cat.tableId);
          if (tbl && tbl.tipCoins > 0) tbl.tipCoins = Math.max(0, tbl.tipCoins - 5);
          cat.shooed = true;
          cat.jumpTimer = 0.7;
          this._emit('cat_swipe', { x: cat.x, z: cat.z });
        } else {
          cat.x += (dx / d) * Math.min(d, 1.55 * dt);
          cat.z += (dz / d) * Math.min(d, 1.55 * dt);
          cat.facing = Math.atan2(dx, dz);
        }
      }
    }

    this.streetEventCooldown -= dt;
    const allowedEvents = this.shift.events || [];
    if (this.streetEventCooldown <= 0 && this.timeLeft > 14 && allowedEvents.length > 0) {
      this.triggerStreetEvent(this._pick(allowedEvents));
      this.streetEventCooldown = 18 + this.rng() * 8;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    const c = this.chotu;
    if (c.speechTimer > 0) { c.speechTimer -= dt; if (c.speechTimer <= 0) c.speech = ''; }
    if (c.animTimer > 0) { c.animTimer -= dt; if (c.animTimer <= 0) c.anim = 'idle'; }
    if (c.busyTimer > 0) c.busyTimer = Math.max(0, c.busyTimer - dt);
    if (c.autoPickupCooldown > 0) c.autoPickupCooldown = Math.max(0, c.autoPickupCooldown - dt);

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

    // Chai auto-brew + Golden Phenta Bubble
    if (this.chaiStation.cups < this.chaiStation.maxCups) {
      this.chaiStation.brewProgress += dt / this.getChaiBrewTime();
      if (this.chaiStation.brewProgress >= 1) {
        this.chaiStation.brewProgress = 0;
        this.chaiStation.cups++;
        this._emit('chai_ready', { x: STATIONS.chai.x, z: STATIONS.chai.z });
      }
    }
    if (this.chaiStation.goldTimer > 0) {
      this.chaiStation.goldTimer = Math.max(0, this.chaiStation.goldTimer - dt);
    } else if (this.chaiStation.cups > 0) {
      this.chaiStation.goldCooldown -= dt;
      if (this.chaiStation.goldCooldown <= 0) {
        this.chaiStation.goldTimer = 2.8;
        this.chaiStation.goldCooldown = 7.5 + this.rng() * 3.0;
        this._emit('chai_gold_ready', { x: STATIONS.chai.x, z: STATIONS.chai.z });
      }
    }

    // Multi-Paan Counter auto-stocking
    this.paanStation.maxStock = this.getPaanMaxStock();
    if (this.paanStation.stock < this.paanStation.maxStock) {
      this.paanStation.prepProgress += dt / this.getPaanPrepTime();
      if (this.paanStation.prepProgress >= 1) {
        this.paanStation.prepProgress = 0;
        this.paanStation.stock++;
        this._emit('paan_ready', { x: STATIONS.tuck.x, z: STATIONS.tuck.z, stock: this.paanStation.stock });
      }
    }

    // Direct Walk-Up Paan Shop Customers (when Chacha Shopkeeper is hired!)
    if (this.hasShopkeeper() && this.timeLeft > LAST_SPAWN_CUTOFF) {
      this.paanWalkupTimer -= dt;
      if (this.paanWalkupTimer <= 0) {
        this.spawnPaanWalkup();
        this.paanWalkupTimer = 7.5 + this.rng() * 4.5;
      }
    }
    for (let i = this.paanWalkups.length - 1; i >= 0; i--) {
      const w = this.paanWalkups[i];
      if (w.speechTimer > 0) { w.speechTimer -= dt; if (w.speechTimer <= 0) w.speech = ''; }
      if (w.state === 'walking_in') {
        const dx = PAAN_WINDOW.x - w.x;
        const dz = PAAN_WINDOW.z - w.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0.16) {
          w.x = PAAN_WINDOW.x;
          w.z = PAAN_WINDOW.z;
          w.state = 'buying';
          w.facing = Math.PI;
          w.waitTimer = 1.4;
        } else {
          w.x += (dx / d) * Math.min(d, 2.9 * dt);
          w.z += (dz / d) * Math.min(d, 2.9 * dt);
          w.facing = Math.atan2(dx, dz);
          w.walkPhase += dt * 8;
        }
      } else if (w.state === 'buying') {
        w.waitTimer -= dt;
        if (w.waitTimer <= 0) {
          w.state = 'leaving';
          const up = this.getUpgrades();
          const pay = Math.round(15 * (1 + 0.14 * (up.tuck || 0)));
          this.coinsEarned += pay;
          this.paanWalkupsServed++;
          w.speech = 'Shukriya Chacha!';
          w.speechTimer = 1.5;
          this._emit('paan_walkup_served', { x: PAAN_WINDOW.x, z: PAAN_WINDOW.z, coins: pay });
        }
      } else if (w.state === 'leaving') {
        w.x += 3.2 * dt;
        w.z += 1.6 * dt;
        w.facing = Math.atan2(3.2, 1.6);
        w.walkPhase += dt * 8;
        if (w.x > 6.2) this.paanWalkups.splice(i, 1);
      }
    }

    // Hireable Ustad Parathawala: auto-cooks & stacks parathas strictly up to Tawa pan size (1..4) and keeps them warm!
    const hasUstad = this.hasParathaMaker();
    if (hasUstad) {
      this.ustadCookCooldown -= dt;
      if (this.ustadCookCooldown <= 0) {
        const emptySlot = this.tawaSlots.find((s) => s.state === 'empty');
        if (emptySlot) {
          emptySlot.state = 'cooking';
          emptySlot.progress = 0;
          emptySlot.readyTimer = 0;
          emptySlot.flipped = false;
          emptySlot.crispy = false;
          emptySlot.flipWindow = false;
          this.ustadCookCooldown = 0.85;
          this._emit('sizzle', { x: STATIONS.tawa.x, z: STATIONS.tawa.z, auto: true });
        }
      }
    }

    // Tawa cooking, active Crispy Flip window & burn (Ustad keeps ready parathas warm so they never burn!)
    const cookTime = this.getTawaCookTime();
    const readyWindow = this.config.items.paratha.readyWindow;
    for (const slot of this.tawaSlots) {
      if (slot.flipAnim > 0) slot.flipAnim = Math.max(0, slot.flipAnim - dt * 2.4);
      if (slot.state === 'cooking') {
        slot.progress += dt / cookTime;
        slot.flipWindow = !slot.flipped && slot.progress >= 0.36 && slot.progress <= 0.74;
        if (!slot.flipped && slot.progress > 0.74) {
          slot.flipped = true;
          slot.flipWindow = false;
          slot.flipAnim = 1.0;
          if (hasUstad && this.rng() < 0.3) slot.crispy = true;
          this._emit('flip', { slotId: slot.id, x: STATIONS.tawa.x, z: STATIONS.tawa.z });
        }
        if (slot.progress >= 1) {
          slot.progress = 1;
          slot.state = 'ready';
          slot.flipWindow = false;
          slot.readyTimer = 0;
          this._emit('paratha_ready', { slotId: slot.id, x: STATIONS.tawa.x, z: STATIONS.tawa.z, crispy: slot.crispy });
        }
      } else if (slot.state === 'ready') {
        if (!hasUstad) {
          slot.readyTimer += dt;
          if (slot.readyTimer >= readyWindow) {
            slot.state = 'burnt';
            this._changeMood(-28, 'burnt_paratha');
            this._setChotuSpeech('Uff! Paratha jal gaya!', 1.5);
            this._emit('burn', { slotId: slot.id, x: STATIONS.tawa.x, z: STATIONS.tawa.z });
          }
        }
      }
    }

    // Move Chotu toward target + Garam Plate-Slide + Auto-Pickup near ready stations!
    if (c.target && c.busyTimer <= 0) {
      const dx = c.target.x - c.x;
      const dz = c.target.z - c.z;
      const dist = Math.hypot(dx, dz);
      const speed = this.getChotuSpeed();

      if (c.target.kind === 'table' && c.moodState === 'garam' && dist <= GARAM_SLIDE_RANGE && dist > 0.4) {
        const tbl = this.tables.find((t) => t.id === c.target.id);
        if (tbl && tbl.customer && tbl.customer.state === 'seated' && this._hasMatchingHandItem(tbl.customer)) {
          c.facing = Math.atan2(dx, dz);
          const tid = c.target.id;
          c.target = null;
          c.vx = 0;
          c.vz = 0;
          c.run = 0;
          this._interactTable(tid, true);
        }
      }

      if (c.target) {
        if (dist <= speed * dt + 0.12) {
          c.x = c.target.x;
          c.z = c.target.z;
          c.vx = 0;
          c.vz = 0;
          c.run = 0;
          const arrived = c.target;
          c.target = null;
          if (arrived.kind === 'station') this._interactStation(arrived.id);
          else if (arrived.kind === 'table') this._interactTable(arrived.id, false);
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
      }
    } else {
      c.vx = 0;
      c.vz = 0;
      c.run = Math.max(0, c.run - dt * 8);
    }

    // Smooth auto-pickup when near ready Paratha / Paan!
    this._tryAutoPickupNear();

    // Auto-sweep waiting coin tips whenever Chotu zooms close to a table
    for (const tbl of this.tables) {
      if (tbl.chairKnocked > 0) tbl.chairKnocked = Math.max(0, tbl.chairKnocked - dt);
      if (tbl.tipCoins > 0 && Math.hypot(tbl.x - c.x, tbl.z - c.z) < 1.85) {
        this._sweepTable(tbl);
      }
    }

    // Spawn customers on cadence
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.timeLeft > LAST_SPAWN_CUTOFF) {
      const seatedCount = this.tables.filter((t) => t.customer).length;
      if (seatedCount < this.tables.length || this.queue.length < MAX_QUEUE) this.spawnCustomer();
      this.spawnTimer = this.shift.spawnEvery * (0.85 + this.rng() * 0.3);
    }

    let arguingCount = 0;
    for (const tbl of this.tables) {
      if (tbl.customer && tbl.customer.state === 'seated' && tbl.customer.arguing) arguingCount++;
    }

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

    for (let i = this.stormingOut.length - 1; i >= 0; i--) {
      const s = this.stormingOut[i];
      s.x -= 3.8 * dt;
      s.z += (4.4 - s.z) * Math.min(1, dt * 2.5);
      s.facing = -Math.PI / 2;
      s.walkPhase += dt * 13;
      s.happyTimer -= dt;
      if (s.happyTimer <= 0 || s.x < -6.2) this.stormingOut.splice(i, 1);
    }

    // Update seated + self-service Paan walking customers!
    const selfLines = this.config.selfServiceLines || ['Rehne de yar!'];
    const chotuReplies = this.config.chotuReplies || ['Bill de jana!'];
    const emptyLines = this.config.emptyShopLines || ['Dukaan khali?!'];

    for (const tbl of this.tables) {
      const cust = tbl.customer;
      if (!cust) continue;
      if (cust.speechTimer > 0) { cust.speechTimer -= dt; if (cust.speechTimer <= 0) cust.speech = ''; }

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
      } else if (cust.state === 'walking_to_paan') {
        // Customer got up saying "Main khud hi le aata hoon!" and walks to Chacha's Paan Shop!
        cust.patience = Math.max(1, cust.patience - dt * 0.3);
        const tx = PAAN_WINDOW.x - 0.35;
        const tz = PAAN_WINDOW.z + 0.1;
        const dx = tx - cust.x;
        const dz = tz - cust.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0.18) {
          cust.x = tx;
          cust.z = tz;
          cust.facing = Math.PI;
          cust.state = 'at_paan';
          cust.paanWaitTimer = 0.9;
        } else {
          cust.x += (dx / d) * Math.min(d, 3.2 * dt);
          cust.z += (dz / d) * Math.min(d, 3.2 * dt);
          cust.facing = Math.atan2(dx, dz);
          cust.walkPhase += dt * 9;
        }
      } else if (cust.state === 'at_paan') {
        cust.paanWaitTimer -= dt;
        if (cust.paanWaitTimer <= 0) {
          if (this.hasShopkeeper()) {
            // Chacha hands them their own Paan — saves your heart, but skips tip!
            const rem = this._remainingOrder(cust);
            if (rem.includes('tuck')) cust.served.push('tuck');
            cust.selfServedPaan = true;
            cust.patience = Math.min(cust.maxPatience, cust.patience + cust.maxPatience * 0.25);
            cust.arguing = false;
            cust.frustrationStage = 0;
            cust.speech = 'Khud le liya!';
            cust.speechTimer = 1.8;
            this._emit('self_paan_got', { tableId: tbl.id, x: cust.x, z: cust.z });
          } else {
            // Shopkeeper not hired -> empty Paan counter! Customer fumes!
            cust.patience = Math.max(1.5, cust.patience - cust.maxPatience * 0.18);
            cust.arguing = true;
            cust.frustrationStage = 2;
            const line = this._pick(emptyLines);
            cust.speech = line;
            cust.speechTimer = 2.2;
            this._emit('self_paan_empty', { tableId: tbl.id, x: cust.x, z: cust.z, line });
          }
          cust.state = 'walking_back';
        }
      } else if (cust.state === 'walking_back') {
        cust.patience = Math.max(1, cust.patience - dt * 0.3);
        const dx = tbl.x - cust.x;
        const dz = tbl.z - cust.z;
        const d = Math.hypot(dx, dz);
        if (d <= 0.16) {
          cust.x = tbl.x;
          cust.z = tbl.z;
          cust.state = 'seated';
          cust.facing = tbl.x < 0 ? Math.PI * 0.3 : -Math.PI * 0.3;
          // If Paan was their ONLY item and they fetched it themselves, finish cleanly at base price!
          if (this._remainingOrder(cust).length === 0) {
            this._completeOrder(tbl, cust, 1.0, false, false, false);
          }
        } else {
          cust.x += (dx / d) * Math.min(d, 3.2 * dt);
          cust.z += (dz / d) * Math.min(d, 3.2 * dt);
          cust.facing = Math.atan2(dx, dz);
          cust.walkPhase += dt * 9;
        }
      } else if (cust.state === 'seated') {
        const arch = this.config.archetypes[cust.archetype] || this.config.archetypes.driver;
        if (cust.calmCooldown > 0) cust.calmCooldown = Math.max(0, cust.calmCooldown - dt);
        const stress = arguingCount > (cust.arguing ? 1 : 0) ? 1.18 : 1.0;
        // Cricket Match Fever pauses ALL customer patience timers!
        if (this.cricketFever <= 0) cust.patience -= dt * stress;

        const ratio = cust.patience / cust.maxPatience;

        // Hilarious "Yar Khan, main khud hi le aata hoon!" self-service Paan walk-up!
        const remOrder = this._remainingOrder(cust);
        if (!cust.fetchedPaanSelf && remOrder.includes('tuck') && ratio <= 0.42 && ratio > 0.12) {
          cust.fetchedPaanSelf = true;
          cust.state = 'walking_to_paan';
          const line = this._pick(selfLines);
          cust.speech = line;
          cust.speechTimer = 3.2;
          this._setChotuSpeech(this._pick(chotuReplies), 2.2);
          this._emit('self_paan_start', { tableId: tbl.id, x: tbl.x, z: tbl.z, line });
          continue;
        }

        if (cust.frustrationStage === 0 && ratio < 0.5 && cust.calmCooldown <= 0) {
          cust.frustrationStage = 1;
          if (arch.lines.impatient) {
            cust.speech = this._pick(arch.lines.impatient);
            cust.speechTimer = 2.0;
          }
          this._emit('impatient', { tableId: tbl.id, x: tbl.x, z: tbl.z });
        }
        if (!cust.arguing && cust.calmCooldown <= 0 && ratio <= arch.arguesAt) {
          cust.arguing = true;
          cust.frustrationStage = 2;
          cust.speech = this._pick(arch.lines.argue);
          cust.speechTimer = 2.8;
          this.hitstop = 0.04;
          this._changeMood(-24, 'argument');
          this._emit('table_slam', { tableId: tbl.id, x: tbl.x, z: tbl.z, archetype: cust.archetype });
          this._emit('argue', { tableId: tbl.id, x: tbl.x, z: tbl.z, archetype: cust.archetype });
        }

        if (cust.patience <= 0) {
          cust.state = 'storming_out';
          cust.arguing = false;
          cust.happyTimer = 1.6;
          cust.speech = 'Kabhi wapis nahi aunga!';
          cust.speechTimer = 1.6;
          tbl.chairKnocked = 2.2;
          tbl.customer = null;
          this.stormingOut.push(cust);

          this.walkouts++;
          this.combo = 0;
          this.hearts = Math.max(0, this.hearts - 1);
          this._changeMood(-32, 'walkout');
          this._emit('walkout', { tableId: tbl.id, x: tbl.x, z: tbl.z, hearts: this.hearts });
          if (this.hearts <= 0) {
            this._finishShift(false, 'hearts');
            return;
          }
          this._seatNextQueued(tbl);
        }
      } else if (cust.state === 'fussy_wait') {
        cust.fussyTimer -= dt;
        if (cust.fussyTimer <= 0) {
          cust.fussySip = false;
          cust.state = 'leaving_happy';
          cust.happyTimer = 0.5;
        }
      } else if (cust.state === 'leaving_happy') {
        cust.happyTimer -= dt;
        if (cust.happyTimer <= 0) {
          tbl.customer = null;
          this._seatNextQueued(tbl);
        }
      }
    }

    if (this.timeLeft <= 0) {
      for (const tbl of this.tables) this._sweepTable(tbl);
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
      clutchSaves: this.clutchSaves,
      paanWalkupsServed: this.paanWalkupsServed,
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
    // Live-apply shopkeeper, parathamaker, tawa pan size, samovar & paan max stock immediately if upgraded mid-shift!
    this.paanStation.maxStock = this.getPaanMaxStock();
    this.chaiStation.maxCups = this.getChaiMaxCups();
    const targetSlots = this.getTawaCapacity();
    while (this.tawaSlots.length < targetSlots) {
      this.tawaSlots.push(this._makeTawaSlot(this.tawaSlots.length));
    }
    if (upgradeId === 'shopkeeper') {
      this.paanStation.stock = this.paanStation.maxStock;
      this._emit('shopkeeper_hired', { x: STATIONS.tuck.x, z: STATIONS.tuck.z });
    } else if (upgradeId === 'parathamaker') {
      this.ustadCookCooldown = 0.2;
      this._emit('paratha_maker_hired', { x: STATIONS.tawa.x, z: STATIONS.tawa.z });
    }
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
