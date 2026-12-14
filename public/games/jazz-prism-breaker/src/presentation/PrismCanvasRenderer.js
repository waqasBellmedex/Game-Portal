import { FIELD_W, FIELD_H, HAZARD_Y } from '../core/PrismBreakerEngine.js';

const BRICK_THEMES = {
  R: { base: '#E11D48', light: '#FDA4AF', dark: '#881337', glow: 'rgba(225, 29, 72, 0.7)' },
  G: { base: '#F59E0B', light: '#FDE68A', dark: '#92400E', glow: 'rgba(245, 158, 11, 0.7)' },
  C: { base: '#06B6D4', light: '#A5F3FC', dark: '#155E75', glow: 'rgba(6, 182, 212, 0.7)' },
  V: { base: '#A855F7', light: '#E9D5FF', dark: '#581C87', glow: 'rgba(168, 85, 247, 0.7)' },
};

/**
 * HiDPI 60fps Canvas renderer with cut-crystal glass bricks, glass shatter shards,
 * plasma comet ball, metallic gold/crimson paddle, and jagged bottom laser hazard.
 */
export class PrismCanvasRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('../core/PrismBreakerEngine.js').PrismBreakerEngine} engine
   * @param {{ audio: import('./AudioEngine.js').AudioEngine, onWin: () => void, onLose: () => void, onScore: () => void }} hooks
   */
  constructor(canvas, engine, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.hooks = hooks;

    this.scale = 1;
    this.dpr = 1;
    this.shards = [];
    this.flashes = [];
    this.trail = [];
    this.keys = { left: false, right: false };
    this.activePointerId = null;
    this.laserPhase = 0;

    this._lastTs = performance.now();
    this._bindEvents();
    this.resize();
    this._loop(this._lastTs);
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const availW = Math.max(200, rect.width);
    const availH = Math.max(240, rect.height);
    const scale = Math.min(availW / FIELD_W, availH / FIELD_H);
    const cssW = Math.floor(FIELD_W * scale);
    const cssH = Math.floor(FIELD_H * scale);

    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.scale = scale;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
  }

  _clientToFieldX(clientX) {
    const rect = this.canvas.getBoundingClientRect();
    return ((clientX - rect.left) / Math.max(1, rect.width)) * FIELD_W;
  }

  _bindEvents() {
    const onDown = (e) => {
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unsupported
      }
      this.engine.setPaddleX(this._clientToFieldX(e.clientX));
      if (this.engine.status === 'ready') {
        this.engine.launchBall();
        this.hooks.audio.playPaddle();
      }
    };

    const onMove = (e) => {
      if (e.pointerId !== this.activePointerId && e.pointerType !== 'mouse') return;
      if (this.engine.status === 'ready' || this.engine.status === 'playing') {
        this.engine.setPaddleX(this._clientToFieldX(e.clientX));
      }
    };

    const onUp = (e) => {
      if (e.pointerId === this.activePointerId) {
        this.activePointerId = null;
      }
    };

    this.canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', () => {
      this.activePointerId = null;
      this.keys.left = false;
      this.keys.right = false;
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = true;
      if ((e.key === ' ' || e.key === 'Enter') && this.engine.status === 'ready') {
        this.engine.launchBall();
        this.hooks.audio.playPaddle();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
    });
    window.addEventListener('resize', () => this.resize());
  }

  clearEffects() {
    this.shards = [];
    this.flashes = [];
    this.trail = [];
  }

  _emitGlassShatter(x, y, size, colorCode, destroyed) {
    const theme = BRICK_THEMES[colorCode] || BRICK_THEMES.C;
    const count = destroyed ? 16 : 6;

    this.flashes.push({
      x,
      y,
      r: size * 0.25,
      maxR: destroyed ? size * 1.45 : size * 0.85,
      life: 0.26,
      maxLife: 0.26,
      color: theme.light,
    });

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = (destroyed ? 95 : 55) + Math.random() * 195;
      const sSize = (destroyed ? 5 : 3) + Math.random() * 7;
      // Sharp triangular glass shard polygon
      const pts = [
        [0, -sSize],
        [sSize * (0.45 + Math.random() * 0.45), sSize * 0.7],
        [-sSize * (0.4 + Math.random() * 0.4), sSize * 0.55],
      ];
      this.shards.push({
        x: x + (Math.random() - 0.5) * size * 0.4,
        y: y + (Math.random() - 0.5) * size * 0.4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 45,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        pts,
        fill: Math.random() < 0.45 ? 'rgba(255,255,255,0.68)' : theme.light,
        stroke: '#FFFFFF',
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
      });
    }
  }

  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this._update(dt);
    this._draw();
    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    this.laserPhase += dt * 10;

    if (this.keys.left) this.engine.setPaddleX(this.engine.paddle.x - 420 * dt);
    if (this.keys.right) this.engine.setPaddleX(this.engine.paddle.x + 420 * dt);

    const events = this.engine.step(dt);
    if (events.wallHit) this.hooks.audio.playWall();
    if (events.paddleHit) this.hooks.audio.playPaddle();

    for (const hit of events.brickHits) {
      this._emitGlassShatter(hit.x, hit.y, hit.w, hit.color, hit.destroyed);
      if (hit.destroyed) this.hooks.audio.playGlassShatter(this.engine.combo);
      else this.hooks.audio.playGlassClink();
      this.hooks.onScore();
    }

    if (events.won) {
      this.hooks.audio.playWin();
      this.hooks.onWin();
    } else if (events.lost) {
      this.hooks.audio.playLose();
      this.hooks.onLose();
    }

    if (this.engine.status === 'playing') {
      this.trail.push({ x: this.engine.ball.x, y: this.engine.ball.y });
      if (this.trail.length > 14) this.trail.shift();
    } else if (this.engine.status === 'ready') {
      this.trail = [];
    }

    for (const b of this.engine.bricks) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 6);
    }

    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.vy += 360 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vrot * dt;
      s.life -= dt;
      if (s.life <= 0) this.shards.splice(i, 1);
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) this.flashes.splice(i, 1);
    }
  }

  _drawHexBackdrop(ctx) {
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);

    // Subtle carbon-hex pattern
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
    ctx.lineWidth = 1;
    const r = 14;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    ctx.beginPath();
    for (let col = 0; col * dx < FIELD_W + r; col++) {
      for (let row = 0; row * dy < FIELD_H + r; row++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 1 ? dy / 2 : 0);
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k;
          const px = cx + r * Math.cos(a);
          const py = cy + r * Math.sin(a);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawGlassBrick(ctx, b) {
    const t = BRICK_THEMES[b.color] || BRICK_THEMES.C;
    const { x, y, w, h } = b;
    const r = 5;
    const bevel = Math.max(4, w * 0.16);

    ctx.save();
    // Outer neon glass glow
    ctx.shadowColor = t.glow;
    ctx.shadowBlur = 10;

    // Translucent crystal base
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, t.light);
    grad.addColorStop(0.45, t.base);
    grad.addColorStop(1, t.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Faceted crystal bevels (top specular, bottom shadow)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 2);
    ctx.lineTo(x + w - 2, y + 2);
    ctx.lineTo(x + w - bevel, y + bevel);
    ctx.lineTo(x + bevel, y + bevel);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.moveTo(x + bevel, y + h - bevel);
    ctx.lineTo(x + w - bevel, y + h - bevel);
    ctx.lineTo(x + w - 2, y + h - 2);
    ctx.lineTo(x + 2, y + h - 2);
    ctx.closePath();
    ctx.fill();

    // Inner crystal gem square
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.fillRect(x + bevel, y + bevel, w - bevel * 2, h - bevel * 2);
    ctx.strokeRect(x + bevel, y + bevel, w - bevel * 2, h - bevel * 2);

    // Diagonal glass gloss reflection streak
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.beginPath();
    ctx.moveTo(x + 3, y + h * 0.42);
    ctx.lineTo(x + w * 0.42, y + 3);
    ctx.lineTo(x + w * 0.6, y + 3);
    ctx.lineTo(x + 3, y + h * 0.6);
    ctx.closePath();
    ctx.fill();

    // Outer crisp glass rim
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(x + 0.6, y + 0.6, w - 1.2, h - 1.2, r);
    ctx.stroke();

    // Cracks if armored & damaged
    if (b.maxHp > 1 && b.hp < b.maxHp) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.2, y + h * 0.2);
      ctx.lineTo(x + w * 0.52, y + h * 0.48);
      ctx.lineTo(x + w * 0.78, y + h * 0.32);
      ctx.moveTo(x + w * 0.52, y + h * 0.48);
      ctx.lineTo(x + w * 0.4, y + h * 0.82);
      ctx.stroke();
    }

    if (b.hp > 1) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.hp), x + w / 2, y + h / 2 + 0.5);
    }

    if (b.flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${b.flash * 0.7})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPaddle(ctx) {
    const p = this.engine.paddle;
    const x = p.x - p.w / 2;
    const y = p.y;

    ctx.save();
    ctx.shadowColor = 'rgba(225, 29, 72, 0.65)';
    ctx.shadowBlur = 14;

    // Crimson plasma core
    const coreGrad = ctx.createLinearGradient(x, y, x, y + p.h);
    coreGrad.addColorStop(0, '#FB7185');
    coreGrad.addColorStop(0.5, '#E11D48');
    coreGrad.addColorStop(1, '#881337');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, p.w, p.h, p.h / 2);
    ctx.fill();

    // Metallic gold end caps & top rail
    ctx.shadowBlur = 0;
    const goldGrad = ctx.createLinearGradient(x, y, x, y + p.h);
    goldGrad.addColorStop(0, '#FDE68A');
    goldGrad.addColorStop(0.5, '#F59E0B');
    goldGrad.addColorStop(1, '#B45309');
    ctx.fillStyle = goldGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, 14, p.h, p.h / 2);
    ctx.roundRect(x + p.w - 14, y, 14, p.h, p.h / 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(253, 230, 138, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, p.w - 2, p.h - 2, p.h / 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawLaserHazard(ctx) {
    ctx.save();
    ctx.strokeStyle = '#FB7185';
    ctx.shadowColor = 'rgba(225, 29, 72, 0.9)';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const segs = 22;
    for (let i = 0; i <= segs; i++) {
      const lx = (FIELD_W * i) / segs;
      const jitter = i === 0 || i === segs ? 0 : Math.sin(this.laserPhase + i * 1.9) * 5.5;
      const ly = HAZARD_Y + jitter;
      if (i === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    ctx.stroke();
    ctx.restore();
  }

  _draw() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.scale * this.dpr, this.scale * this.dpr);

    this._drawHexBackdrop(ctx);

    // Side metallic rails
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, FIELD_W - 4, FIELD_H - 4);

    for (const b of this.engine.bricks) {
      if (b.hp > 0) this._drawGlassBrick(ctx, b);
    }

    // Glass shatter flashes
    for (const f of this.flashes) {
      const p = 1 - f.life / f.maxLife;
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r + (f.maxR - f.r) * p, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Glass shards
    for (const s of this.shards) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = Math.max(0, Math.min(1, s.life / 0.35));
      ctx.fillStyle = s.fill;
      ctx.strokeStyle = s.stroke;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      s.pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Comet trail
    for (let i = 0; i < this.trail.length; i++) {
      const pt = this.trail[i];
      const frac = (i + 1) / this.trail.length;
      ctx.save();
      ctx.globalAlpha = frac * 0.45;
      ctx.fillStyle = '#FCD34D';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, this.engine.ball.r * frac * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Plasma ball
    const ball = this.engine.ball;
    ctx.save();
    ctx.shadowColor = 'rgba(253, 224, 71, 0.95)';
    ctx.shadowBlur = 16;
    const bGrad = ctx.createRadialGradient(ball.x - 2, ball.y - 2, 1, ball.x, ball.y, ball.r);
    bGrad.addColorStop(0, '#FFFFFF');
    bGrad.addColorStop(0.55, '#FDE047');
    bGrad.addColorStop(1, '#F59E0B');
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this._drawPaddle(ctx);
    this._drawLaserHazard(ctx);

    if (this.engine.status === 'ready') {
      ctx.save();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TAP OR DRAG TO LAUNCH', FIELD_W / 2, FIELD_H * 0.66);
      ctx.restore();
    }

    ctx.restore();
  }
}
