export const WORLD_W = 1280;
export const WORLD_H = 720;
export const GROUND_Y = 615;
export const SLING_X = 215;
export const SLING_Y = 472;
export const MAX_PULL = 122;
export const DEAD_ZONE = 18;
export const GRAVITY = 880;
export const LAUNCH_SCALE = 7.9;
export const SETTLE_TIMEOUT = 4.2;

export const MATERIAL_STATS = {
  clay: { hp: 38, mass: 0.9, score: 250, restitution: 0.12 },
  wood: { hp: 78, mass: 1.5, score: 350, restitution: 0.16 },
  stone: { hp: 145, mass: 2.8, score: 500, restitution: 0.1 },
  tnt: { hp: 28, mass: 1.3, score: 600, restitution: 0.14 },
};

export const AMMO_STATS = {
  chappal: { r: 32, mass: 2.3, dmg: 1.45, name: 'Flying Chappal', power: 'Heavy Smasher' },
  ladoo: { r: 28, mass: 1.4, dmg: 1.0, name: 'Bouncy Ladoo', power: 'Tap: 3x Split' },
  samosa: { r: 30, mass: 1.75, dmg: 1.35, name: 'Turbo Samosa', power: 'Tap: Rocket Dash' },
  phataka: { r: 31, mass: 2.1, dmg: 1.25, name: 'Phataka Bomb', power: 'Tap: Blast!' },
};

/**
 * Validates and normalizes persisted save data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {number} totalLevels
 */
export function sanitizeSave(raw, totalLevels) {
  const maxLvl = Math.max(1, totalLevels);
  const fallback = {
    version: 1,
    level: 1,
    maxUnlockedLevel: 1,
    stars: {},
    bestScores: {},
    muted: false,
  };
  if (!raw || typeof raw !== 'object') return fallback;
  const o = /** @type {Record<string, unknown>} */ (raw);
  const int = (v, min, max, def) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min ? Math.min(max, v) : def;
  const level = int(o.level, 1, maxLvl, 1);
  const maxUnlockedLevel = Math.max(level, int(o.maxUnlockedLevel, 1, maxLvl, level));
  const muted = typeof o.muted === 'boolean' ? o.muted : false;
  /** @type {Record<string, number>} */
  const stars = {};
  if (o.stars && typeof o.stars === 'object') {
    for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (o.stars))) {
      const n = Number(k);
      if (Number.isInteger(n) && n >= 1 && n <= maxLvl && typeof v === 'number' && v >= 1 && v <= 3) {
        stars[String(n)] = Math.floor(v);
      }
    }
  }
  /** @type {Record<string, number>} */
  const bestScores = {};
  if (o.bestScores && typeof o.bestScores === 'object') {
    for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (o.bestScores))) {
      const n = Number(k);
      if (Number.isInteger(n) && n >= 1 && n <= maxLvl && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        bestScores[String(n)] = Math.floor(v);
      }
    }
  }
  return { version: 1, level, maxUnlockedLevel, stars, bestScores, muted };
}

/**
 * Computes clamped slingshot pull vector & initial launch velocity.
 * @param {number} px
 * @param {number} py
 */
export function computeLaunch(px, py) {
  let dx = SLING_X - px;
  let dy = SLING_Y - py;
  const dist = Math.hypot(dx, dy);
  if (dist < DEAD_ZONE) {
    return { valid: false, pullX: SLING_X, pullY: SLING_Y, vx: 0, vy: 0, power: 0 };
  }
  const clamped = Math.min(MAX_PULL, dist);
  const scale = clamped / dist;
  dx *= scale;
  dy *= scale;
  return {
    valid: true,
    pullX: SLING_X - dx,
    pullY: SLING_Y - dy,
    vx: dx * LAUNCH_SCALE,
    vy: dy * LAUNCH_SCALE,
    power: clamped / MAX_PULL,
  };
}

/**
 * Predicts dotted trajectory points from launch velocity.
 * @param {number} startX
 * @param {number} startY
 * @param {number} vx
 * @param {number} vy
 * @param {number} [count]
 */
export function predictTrajectory(startX, startY, vx, vy, count = 16) {
  const pts = [];
  for (let i = 1; i <= count; i++) {
    const t = i * 0.055;
    const x = startX + vx * t;
    const y = startY + vy * t + 0.5 * GRAVITY * t * t;
    if (y > GROUND_Y || x > WORLD_W + 60) break;
    pts.push({ x, y });
  }
  return pts;
}

/**
 * Pure decoupled 2D physics & game-state engine for Monkey Mango Siege.
 */
export class SiegeEngine {
  /**
   * @param {Array<any>} levels
   * @param {unknown} [savedState]
   */
  constructor(levels, savedState = null) {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error('SiegeEngine requires at least 1 level');
    }
    this.levels = levels;
    const save = sanitizeSave(savedState, levels.length);
    this.maxUnlockedLevel = save.maxUnlockedLevel;
    this.stars = { ...save.stars };
    this.bestScores = { ...save.bestScores };
    this.muted = save.muted;
    this.nextId = 1;
    this.loadLevel(save.level);
  }

  get level() {
    return this.levels[this.levelIndex];
  }

  get aliveMonkeys() {
    let n = 0;
    for (const m of this.monkeys) if (m.alive) n++;
    return n;
  }

  loadLevel(id) {
    const idx = Math.max(0, Math.min(this.levels.length - 1, Math.floor(id) - 1));
    this.levelIndex = idx;
    const lvl = this.level;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
    this.score = 0;
    this.lastResult = null;
    this.ammoQueue = [...lvl.ammo];
    this.loadedAmmo = this.ammoQueue.shift() || null;
    this.pull = null; // { x, y, vx, vy, valid }
    this.projectiles = [];
    this.turnTimer = 0;
    this.quietTimer = 0;
    this.events = []; // consumed by renderer/audio each frame

    this.blocks = lvl.blocks.map((b) => {
      const st = MATERIAL_STATS[b.material] || MATERIAL_STATS.wood;
      return {
        id: this.nextId++,
        material: b.material,
        shape: b.shape || (b.material === 'clay' ? 'pot' : 'box'),
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        vx: 0,
        vy: 0,
        angle: 0,
        vAngle: 0,
        hp: st.hp,
        maxHp: st.hp,
        mass: st.mass,
        alive: true,
      };
    });

    this.monkeys = lvl.monkeys.map((m) => ({
      id: this.nextId++,
      kind: m.kind || 'scout',
      x: m.x,
      y: m.y,
      r: m.kind === 'boss' ? 42 : 34,
      vx: 0,
      vy: 0,
      hp: m.kind === 'boss' ? 85 : 36,
      maxHp: m.kind === 'boss' ? 85 : 36,
      alive: true,
      panic: 0,
    }));
  }

  restart() {
    this.loadLevel(this.level.id);
  }

  beginPull(x, y) {
    if (this.status !== 'playing' || !this.loadedAmmo || this.projectiles.length > 0) return false;
    this.updatePull(x, y);
    return true;
  }

  updatePull(x, y) {
    if (this.status !== 'playing' || !this.loadedAmmo) return;
    const res = computeLaunch(x, y);
    this.pull = { x: res.pullX, y: res.pullY, vx: res.vx, vy: res.vy, valid: res.valid };
  }

  cancelPull() {
    this.pull = null;
  }

  releasePull() {
    if (this.status !== 'playing' || !this.loadedAmmo || !this.pull) return false;
    const p = this.pull;
    this.pull = null;
    if (!p.valid) return false; // EC-1: dead-zone cancel

    const kind = this.loadedAmmo;
    const st = AMMO_STATS[kind] || AMMO_STATS.chappal;
    this.loadedAmmo = null;
    this.turnTimer = 0;
    this.quietTimer = 0;

    this.projectiles.push({
      id: this.nextId++,
      kind,
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      r: st.r,
      mass: st.mass,
      dmg: st.dmg,
      angle: 0,
      vAngle: kind === 'chappal' ? 14 : 6,
      abilityUsed: false,
      hitOnce: false,
      fuseTimer: -1,
      trail: [],
      alive: true,
    });
    this.events.push({ type: 'launch', kind, x: p.x, y: p.y });
    return true;
  }

  /**
   * EC-2: Trigger mid-air special ability at most once before impact (or anytime for Phataka).
   */
  triggerAbility() {
    if (this.status !== 'playing' || this.projectiles.length === 0) return false;
    const main = this.projectiles.find((p) => p.alive && !p.abilityUsed);
    if (!main) return false;
    if (main.hitOnce && main.kind !== 'phataka') return false;

    if (main.kind === 'ladoo') {
      main.abilityUsed = true;
      const spread = [-0.26, 0.26];
      const speed = Math.hypot(main.vx, main.vy);
      const baseAngle = Math.atan2(main.vy, main.vx);
      for (const da of spread) {
        this.projectiles.push({
          ...main,
          id: this.nextId++,
          r: 23,
          mass: 1.05,
          vx: Math.cos(baseAngle + da) * speed * 1.04,
          vy: Math.sin(baseAngle + da) * speed * 1.04,
          abilityUsed: true,
          trail: [],
        });
      }
      this.events.push({ type: 'split', x: main.x, y: main.y });
      return true;
    }

    if (main.kind === 'samosa') {
      main.abilityUsed = true;
      const speed = Math.max(520, Math.hypot(main.vx, main.vy));
      const ang = Math.atan2(main.vy, main.vx);
      main.vx = Math.cos(ang) * speed * 2.15;
      main.vy = Math.sin(ang) * speed * 1.35;
      main.dmg = 2.1;
      main.vAngle = 18;
      this.events.push({ type: 'dash', x: main.x, y: main.y });
      return true;
    }

    if (main.kind === 'phataka') {
      main.abilityUsed = true;
      this._explode(main.x, main.y, 185, 190);
      main.alive = false;
      return true;
    }

    return false;
  }

  _explode(cx, cy, radius, maxDmg) {
    this.events.push({ type: 'explosion', x: cx, y: cy, radius });
    for (const b of this.blocks) {
      if (!b.alive) continue;
      const dx = b.x - cx;
      const dy = b.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < radius) {
        const falloff = 1 - dist / radius;
        const nx = dist > 1 ? dx / dist : 0;
        const ny = dist > 1 ? dy / dist : -1;
        b.vx += nx * 560 * falloff / Math.sqrt(b.mass);
        b.vy += (ny * 560 - 180) * falloff / Math.sqrt(b.mass);
        b.vAngle += (nx >= 0 ? 1 : -1) * 5 * falloff;
        this._damageBlock(b, maxDmg * falloff);
      }
    }
    for (const m of this.monkeys) {
      if (!m.alive) continue;
      const dx = m.x - cx;
      const dy = m.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < radius + m.r) {
        const falloff = Math.max(0.25, 1 - dist / (radius + m.r));
        m.vx += (dist > 1 ? dx / dist : 0) * 480 * falloff;
        m.vy -= 260 * falloff;
        this._damageMonkey(m, maxDmg * 0.9 * falloff);
      }
    }
  }

  _damageBlock(b, amount) {
    if (!b.alive || amount < 6) return;
    b.hp -= amount;
    if (b.hp <= 0) {
      b.alive = false;
      const st = MATERIAL_STATS[b.material] || MATERIAL_STATS.wood;
      this.score += st.score;
      this.events.push({ type: 'break', material: b.material, x: b.x, y: b.y, score: st.score });
      if (b.material === 'tnt') {
        this._explode(b.x, b.y, 195, 210);
      }
    }
  }

  _damageMonkey(m, amount) {
    if (!m.alive || amount < 5) return;
    m.hp -= amount;
    m.panic = 1.2;
    if (m.hp <= 0) {
      m.alive = false;
      const pts = m.kind === 'boss' ? 1200 : 800;
      this.score += pts;
      this.events.push({ type: 'monkey_ko', kind: m.kind, x: m.x, y: m.y, score: pts });
    }
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  step(dt) {
    if (this.status !== 'playing') return;
    const clamped = Math.min(0.05, Math.max(0, dt));
    const subSteps = 3;
    const h = clamped / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this._stepPhysics(h);
    }

    // Update monkey panic mood
    for (const m of this.monkeys) {
      if (!m.alive) continue;
      m.panic = Math.max(0, m.panic - clamped);
      for (const p of this.projectiles) {
        if (p.alive && Math.hypot(p.x - m.x, p.y - m.y) < 190) {
          m.panic = Math.max(m.panic, 0.7);
        }
      }
      if (Math.hypot(m.vx, m.vy) > 45) m.panic = Math.max(m.panic, 0.6);
    }

    // EC-5: Immediate win check once all monkeys are KO'd
    if (this.aliveMonkeys === 0) {
      this._finishWin();
      return;
    }

    // Check turn settling if a shot is in flight
    if (this.projectiles.length > 0) {
      this.turnTimer += clamped;
      const anyMoving =
        this.projectiles.some((p) => p.alive && Math.hypot(p.vx, p.vy) > 22) ||
        this.blocks.some((b) => b.alive && Math.hypot(b.vx, b.vy) > 24) ||
        this.monkeys.some((m) => m.alive && Math.hypot(m.vx, m.vy) > 24);

      if (!anyMoving) this.quietTimer += clamped;
      else this.quietTimer = 0;

      // EC-3: Never softlock — settle once quiet for 0.65s or after SETTLE_TIMEOUT
      if (this.quietTimer >= 0.65 || this.turnTimer >= SETTLE_TIMEOUT) {
        this.projectiles = [];
        this.turnTimer = 0;
        this.quietTimer = 0;
        if (this.aliveMonkeys === 0) {
          this._finishWin();
        } else if (this.ammoQueue.length > 0) {
          this.loadedAmmo = this.ammoQueue.shift();
        } else {
          this.status = 'lost';
          this.lastResult = { won: false, score: this.score, stars: 0 };
          this.events.push({ type: 'lose' });
        }
      }
    }
  }

  _stepPhysics(dt) {
    // 1. Projectiles
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.vAngle * dt;
      if (p.trail.length === 0 || Math.hypot(p.x - p.trail[p.trail.length - 1].x, p.y - p.trail[p.trail.length - 1].y) > 16) {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 26) p.trail.shift();
      }
      if (p.fuseTimer > 0) {
        p.fuseTimer -= dt;
        if (p.fuseTimer <= 0) {
          this._explode(p.x, p.y, 185, 190);
          p.alive = false;
          continue;
        }
      }
      // Ground bounce
      if (p.y + p.r > GROUND_Y) {
        p.y = GROUND_Y - p.r;
        if (Math.abs(p.vy) > 90) {
          this.events.push({ type: 'thud', x: p.x, y: GROUND_Y });
        }
        p.vy = -p.vy * 0.36;
        p.vx *= 0.78;
        p.vAngle *= 0.72;
        p.hitOnce = true;
        if (p.kind === 'phataka' && p.fuseTimer < 0) p.fuseTimer = 0.8;
      }
      // EC-4: Out-of-bounds despawn
      if (p.x > WORLD_W + 140 || p.x < -140 || p.y > WORLD_H + 140) {
        p.alive = false;
      }
    }

    // 2. Blocks
    for (const b of this.blocks) {
      if (!b.alive) continue;
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.vAngle * dt;
      b.vx *= 0.992;
      b.vAngle *= 0.95;

      const halfH = b.h / 2;
      if (b.y + halfH > GROUND_Y) {
        const impact = Math.abs(b.vy);
        b.y = GROUND_Y - halfH;
        if (impact > 210) this._damageBlock(b, (impact - 170) * 0.16);
        b.vy = 0;
        b.vx *= 0.76;
        b.vAngle *= 0.68;
        b.angle *= 0.85;
      }
      if (b.x > WORLD_W + 120 || b.x < -120) {
        b.alive = false;
      }
    }

    // 3. Monkeys
    for (const m of this.monkeys) {
      if (!m.alive) continue;
      m.vy += GRAVITY * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vx *= 0.985;
      if (m.y + m.r > GROUND_Y) {
        const impact = Math.abs(m.vy);
        m.y = GROUND_Y - m.r;
        if (impact > 180) this._damageMonkey(m, (impact - 150) * 0.25);
        m.vy = 0;
        m.vx *= 0.75;
      }
      // EC-4: Monkey knocked off rooftop
      if (m.x > WORLD_W + 40 || m.x < -40 || m.y > WORLD_H + 40) {
        this._damageMonkey(m, 999);
      }
    }

    // 4. Block-vs-Block stacking & collisions
    for (let i = 0; i < this.blocks.length; i++) {
      const a = this.blocks[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.blocks.length; j++) {
        const b = this.blocks[j];
        if (!b.alive) continue;
        const ox = a.w / 2 + b.w / 2 - Math.abs(a.x - b.x);
        const oy = a.h / 2 + b.h / 2 - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) {
          if (oy < ox) {
            const sign = a.y < b.y ? -1 : 1;
            const totalM = a.mass + b.mass;
            a.y += sign * oy * (b.mass / totalM);
            b.y -= sign * oy * (a.mass / totalM);
            const relVy = a.vy - b.vy;
            if (Math.abs(relVy) > 190) {
              const dmg = (Math.abs(relVy) - 160) * 0.14;
              this._damageBlock(a, dmg);
              this._damageBlock(b, dmg);
            }
            const avgVy = (a.vy * a.mass + b.vy * b.mass) / totalM;
            a.vy = avgVy * 0.2;
            b.vy = avgVy * 0.2;
            a.vx *= 0.88;
            b.vx *= 0.88;
          } else {
            const sign = a.x < b.x ? -1 : 1;
            const totalM = a.mass + b.mass;
            a.x += sign * ox * (b.mass / totalM);
            b.x -= sign * ox * (a.mass / totalM);
            const relVx = a.vx - b.vx;
            if (Math.abs(relVx) > 150) {
              const dmg = (Math.abs(relVx) - 120) * 0.16;
              this._damageBlock(a, dmg);
              this._damageBlock(b, dmg);
            }
            const avgVx = (a.vx * a.mass + b.vx * b.mass) / totalM;
            a.vx = avgVx * 0.55;
            b.vx = avgVx * 0.55;
          }
        }
      }
    }

    // 5. Monkey-vs-Block support & crush
    for (const m of this.monkeys) {
      if (!m.alive) continue;
      for (const b of this.blocks) {
        if (!b.alive) continue;
        const cx = Math.max(b.x - b.w / 2, Math.min(m.x, b.x + b.w / 2));
        const cy = Math.max(b.y - b.h / 2, Math.min(m.y, b.y + b.h / 2));
        const dx = m.x - cx;
        const dy = m.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < m.r) {
          const pen = m.r - dist;
          const nx = dist > 0.01 ? dx / dist : 0;
          const ny = dist > 0.01 ? dy / dist : -1;
          m.x += nx * pen;
          m.y += ny * pen;
          const relSpeed = Math.hypot(b.vx - m.vx, b.vy - m.vy);
          if (relSpeed > 115) {
            this._damageMonkey(m, (relSpeed - 85) * 0.34);
          }
          if (ny < -0.5) {
            m.vy = Math.min(m.vy, b.vy);
            m.vx = m.vx * 0.8 + b.vx * 0.2;
          } else {
            m.vx += nx * 40;
          }
        }
      }
    }

    // 6. Projectile-vs-Block & Projectile-vs-Monkey collisions
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      for (const b of this.blocks) {
        if (!b.alive) continue;
        const cx = Math.max(b.x - b.w / 2, Math.min(p.x, b.x + b.w / 2));
        const cy = Math.max(b.y - b.h / 2, Math.min(p.y, b.y + b.h / 2));
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < p.r) {
          const nx = dist > 0.01 ? dx / dist : -1;
          const ny = dist > 0.01 ? dy / dist : 0;
          const pen = p.r - dist;
          p.x += nx * pen * 0.6;
          p.y += ny * pen * 0.6;

          const relSpeed = Math.hypot(p.vx - b.vx, p.vy - b.vy);
          const damage = relSpeed * 0.14 * p.dmg;
          const impulse = (relSpeed * p.mass) / (p.mass + b.mass);
          b.vx -= nx * impulse * 0.95;
          b.vy -= ny * impulse * 0.65;
          b.vAngle += (ny >= 0 ? -1 : 1) * Math.min(6, relSpeed * 0.01);

          // Samosa dash pierces through weak blocks!
          const wasHp = b.hp;
          this._damageBlock(b, damage);
          if (!(p.kind === 'samosa' && p.abilityUsed && !b.alive && wasHp < 95)) {
            p.vx = p.vx * 0.48 + nx * impulse * 0.35;
            p.vy = p.vy * 0.48 + ny * impulse * 0.35;
          }
          p.hitOnce = true;
          this.events.push({ type: 'hit', material: b.material, x: cx, y: cy });
          if (p.kind === 'phataka' && p.fuseTimer < 0) p.fuseTimer = 0.7;
        }
      }

      for (const m of this.monkeys) {
        if (!m.alive) continue;
        const dx = m.x - p.x;
        const dy = m.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < p.r + m.r) {
          const speed = Math.hypot(p.vx, p.vy);
          m.vx += (dist > 1 ? dx / dist : 1) * speed * 0.65;
          m.vy -= 140;
          this._damageMonkey(m, Math.max(45, speed * 0.18 * p.dmg));
          p.vx *= 0.55;
          p.vy *= 0.55;
          p.hitOnce = true;
          if (p.kind === 'phataka' && p.fuseTimer < 0) p.fuseTimer = 0.5;
        }
      }
    }
  }

  _finishWin() {
    this.status = 'won';
    const unused = (this.loadedAmmo ? 1 : 0) + this.ammoQueue.length;
    const ammoBonus = unused * 1000;
    this.score += ammoBonus;
    const [s1, s2, s3] = this.level.starScores;
    const stars = this.score >= s3 ? 3 : this.score >= s2 ? 2 : this.score >= s1 ? 1 : 1;
    const key = String(this.level.id);
    this.stars[key] = Math.max(this.stars[key] || 0, stars);
    this.bestScores[key] = Math.max(this.bestScores[key] || 0, this.score);
    this.maxUnlockedLevel = Math.max(
      this.maxUnlockedLevel,
      Math.min(this.levels.length, this.level.id + 1)
    );
    this.lastResult = { won: true, score: this.score, ammoBonus, unused, stars };
    this.events.push({ type: 'win', stars, score: this.score });
  }

  exportSave() {
    return {
      version: 1,
      level: this.level.id,
      maxUnlockedLevel: this.maxUnlockedLevel,
      stars: { ...this.stars },
      bestScores: { ...this.bestScores },
      muted: this.muted,
    };
  }
}
