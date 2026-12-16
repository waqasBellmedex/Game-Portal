import { BOARD_W, BOARD_H, SCREW_R } from '../core/ScrewPhysicsEngine.js';

const BAR_STYLES = {
  coral: { top: '#FB7185', bot: '#BE123C', rim: '#FECDD3', alpha: 0.88 },
  blue: { top: '#60A5FA', bot: '#1D4ED8', rim: '#BFDBFE', alpha: 0.9 },
  gold: { top: '#FCD34D', bot: '#B45309', rim: '#FEF3C7', alpha: 0.9 },
  emerald: { top: '#34D399', bot: '#047857', rim: '#A7F3D0', alpha: 0.88 },
  violet: { top: '#C084FC', bot: '#6D28D9', rim: '#E9D5FF', alpha: 0.88 },
};

/**
 * HiDPI 60fps Canvas renderer for Nuts & Bolts: Screw Physics Puzzle.
 */
export class PegboardCanvasRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('../core/ScrewPhysicsEngine.js').ScrewPhysicsEngine} engine
   * @param {{ audio: import('./AudioEngine.js').AudioEngine, onStateChange: () => void, onWin: () => void, onLose: () => void }} hooks
   */
  constructor(canvas, engine, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.hooks = hooks;

    this.width = 340;
    this.height = 440;
    this.dpr = 1;
    this.boardBox = { x: 20, y: 20, scale: 1 };

    this.flyingScrew = null; // { fromX, fromY, toX, toY, color, t }
    this.sparks = [];
    this.pulse = 0;

    this._lastTs = performance.now();
    this._bindEvents();
    this.resize();
    this._loop(this._lastTs);
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = Math.max(220, rect.width);
    this.height = Math.max(260, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    const scale = Math.min((this.width - 16) / BOARD_W, (this.height - 16) / BOARD_H);
    this.boardBox = {
      x: (this.width - BOARD_W * scale) / 2,
      y: (this.height - BOARD_H * scale) / 2,
      scale,
    };
  }

  _clientToBoard(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    return {
      x: (cx - this.boardBox.x) / this.boardBox.scale,
      y: (cy - this.boardBox.y) / this.boardBox.scale,
    };
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.engine.status !== 'playing') return;
      const pt = this._clientToBoard(e.clientX, e.clientY);

      let bestHole = -1;
      let bestDist = 26;
      for (const h of this.engine.holes) {
        const d = Math.hypot(pt.x - h.x, pt.y - h.y);
        if (d < bestDist) {
          bestDist = d;
          bestHole = h.id;
        }
      }
      if (bestHole === -1) return;

      const res = this.engine.tapHole(bestHole);
      if (res.action === 'select') {
        this.hooks.audio.playUnscrew();
      } else if (res.action === 'move') {
        const fh = this.engine.holes[res.from];
        const th = this.engine.holes[res.to];
        this.flyingScrew = {
          fromX: fh.x,
          fromY: fh.y,
          toX: th.x,
          toY: th.y,
          color: th.screw?.color || 'silver',
          t: 0,
        };
        this.hooks.audio.playBoxComplete();
      } else if (res.action === 'blocked') {
        this.hooks.audio.playBlocked();
      }
      this.hooks.onStateChange();
    });

    window.addEventListener('resize', () => this.resize());
  }

  _emitSparks(x, y, color = '#FDE047') {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 110;
      this.sparks.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 0.35, color });
    }
  }

  _loop(ts) {
    const dt = Math.min(0.033, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this._update(dt);
    this._draw();
    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    this.pulse += dt * 4.5;
    const events = this.engine.step(dt);
    for (const ev of events) {
      if (ev.type === 'clink') {
        this._emitSparks(ev.x, ev.y);
        this.hooks.audio.playBlocked();
      } else if (ev.type === 'bar_fallen') {
        this.hooks.audio.playPlateDrop();
        this.hooks.onStateChange();
      } else if (ev.type === 'win') {
        this.hooks.audio.playWin();
        this.hooks.onWin();
      } else if (ev.type === 'lose') {
        this.hooks.audio.playLose();
        this.hooks.onLose();
      }
    }

    if (this.flyingScrew) {
      this.flyingScrew.t += dt * 7;
      if (this.flyingScrew.t >= 1) this.flyingScrew = null;
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) this.sparks.splice(i, 1);
    }
  }

  _drawPegboard(ctx) {
    ctx.save();
    // Outer wood frame
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    const woodGrad = ctx.createLinearGradient(0, 0, BOARD_W, BOARD_H);
    woodGrad.addColorStop(0, '#B46934');
    woodGrad.addColorStop(0.5, '#8B4D22');
    woodGrad.addColorStop(1, '#5D3114');
    ctx.fillStyle = woodGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, BOARD_W, BOARD_H, 20);
    ctx.fill();
    ctx.restore();

    // Inner brushed dark-steel plate
    const pad = 12;
    const steelGrad = ctx.createLinearGradient(0, pad, BOARD_W, BOARD_H - pad);
    steelGrad.addColorStop(0, '#474F59');
    steelGrad.addColorStop(0.5, '#2C323A');
    steelGrad.addColorStop(1, '#1E2329');
    ctx.fillStyle = steelGrad;
    ctx.beginPath();
    ctx.roundRect(pad, pad, BOARD_W - pad * 2, BOARD_H - pad * 2, 12);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle vertical brushed-metal sheen lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.025)';
    ctx.lineWidth = 1;
    for (let x = pad + 8; x < BOARD_W - pad; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, pad + 4);
      ctx.lineTo(x, BOARD_H - pad - 4);
      ctx.stroke();
    }
    ctx.restore();

    // 4 decorative corner rivets
    [
      [pad + 12, pad + 12],
      [BOARD_W - pad - 12, pad + 12],
      [pad + 12, BOARD_H - pad - 12],
      [BOARD_W - pad - 12, BOARD_H - pad - 12],
    ].forEach(([rx, ry]) => {
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.arc(rx, ry, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  _drawHoleSocket(ctx, hole) {
    const isEmpty = hole.screw === null;
    const blocked = isEmpty && this.engine.isHoleBlocked(hole.id);
    const showTargetGlow = isEmpty && !blocked && this.engine.selectedHoleId !== null;

    ctx.save();
    if (showTargetGlow) {
      const glowR = SCREW_R + 7 + Math.sin(this.pulse * 2) * 2.5;
      ctx.beginPath();
      ctx.arc(hole.x, hole.y, glowR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Metallic socket ring
    ctx.beginPath();
    ctx.arc(hole.x, hole.y, SCREW_R + 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#64748B';
    ctx.fill();

    // Dark recessed bore
    ctx.beginPath();
    ctx.arc(hole.x, hole.y, SCREW_R - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#0B0F17';
    ctx.fill();
    ctx.restore();
  }

  _drawBar(ctx, bar) {
    const st = BAR_STYLES[bar.color] || BAR_STYLES.blue;
    ctx.save();
    ctx.translate(bar.x, bar.y);
    ctx.rotate(bar.angle);

    // Drop shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;

    ctx.globalAlpha = st.alpha;
    const grad = ctx.createLinearGradient(0, -bar.halfWidth, 0, bar.halfWidth);
    grad.addColorStop(0, st.top);
    grad.addColorStop(1, st.bot);
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.roundRect(-bar.halfLen, -bar.halfWidth, bar.halfLen * 2, bar.halfWidth * 2, bar.halfWidth);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = st.rim;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Specular glass highlight strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.beginPath();
    ctx.roundRect(
      -bar.halfLen + 6,
      -bar.halfWidth + 3,
      bar.halfLen * 2 - 12,
      bar.halfWidth * 0.45,
      bar.halfWidth * 0.3
    );
    ctx.fill();

    // Pin holes punched through the bar
    for (const pin of bar.localPins) {
      ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
      ctx.beginPath();
      ctx.arc(pin.lx, 0, SCREW_R - 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawScrew(ctx, x, y, color, selected = false) {
    ctx.save();
    ctx.translate(x, y);
    if (selected) {
      const s = 1.24 + Math.sin(this.pulse * 2.5) * 0.05;
      ctx.scale(s, s);
      ctx.shadowColor = 'rgba(253, 224, 71, 0.85)';
      ctx.shadowBlur = 14;
    } else {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
    }

    // Washer
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(0, 0, SCREW_R + 2, 0, Math.PI * 2);
    ctx.fill();

    // Metallic screw head
    const grad = ctx.createRadialGradient(-3, -3, 1, 0, 0, SCREW_R);
    if (color === 'gold') {
      grad.addColorStop(0, '#FEF08A');
      grad.addColorStop(0.5, '#F59E0B');
      grad.addColorStop(1, '#92400E');
    } else {
      grad.addColorStop(0, '#F8FAFC');
      grad.addColorStop(0.55, '#94A3B8');
      grad.addColorStop(1, '#475569');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, SCREW_R - 0.5, 0, Math.PI * 2);
    ctx.fill();

    // Recessed hex Allen socket
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = color === 'gold' ? '#78350F' : '#1E293B';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const hx = Math.cos(a) * 4.8;
      const hy = Math.sin(a) * 4.8;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _draw() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.translate(this.boardBox.x, this.boardBox.y);
    ctx.scale(this.boardBox.scale, this.boardBox.scale);

    this._drawPegboard(ctx);

    for (const h of this.engine.holes) {
      this._drawHoleSocket(ctx, h);
    }

    for (const bar of this.engine.bars) {
      if (!bar.fallen) this._drawBar(ctx, bar);
    }

    for (const h of this.engine.holes) {
      if (!h.screw) continue;
      if (this.flyingScrew && this.flyingScrew.toX === h.x && this.flyingScrew.toY === h.y) continue;
      this._drawScrew(ctx, h.x, h.y, h.screw.color, this.engine.selectedHoleId === h.id);
    }

    if (this.flyingScrew) {
      const t = this.flyingScrew.t;
      const fx = this.flyingScrew.fromX + (this.flyingScrew.toX - this.flyingScrew.fromX) * t;
      const fy = this.flyingScrew.fromY + (this.flyingScrew.toY - this.flyingScrew.fromY) * t - Math.sin(t * Math.PI) * 18;
      this._drawScrew(ctx, fx, fy, this.flyingScrew.color, true);
    }

    for (const s of this.sparks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life / 0.35);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }
}
