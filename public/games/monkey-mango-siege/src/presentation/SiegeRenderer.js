import {
  WORLD_W,
  WORLD_H,
  GROUND_Y,
  SLING_X,
  SLING_Y,
  predictTrajectory,
} from '../core/SiegeEngine.js';

const INK = '#4A2C1D';

const THEMES = {
  morning: {
    skyTop: '#38B6C7',
    skyMid: '#9FE0D4',
    skyBot: '#FFF3C4',
    sun: '#FFF8D6',
    domeFar: '#D9A77A',
    domeNear: '#C98A5B',
    parapet: '#E2B488',
    floorA: '#F4D5A6',
    floorB: '#E7C18B',
  },
  noon: {
    skyTop: '#2D9CDB',
    skyMid: '#85D3E8',
    skyBot: '#FFE8B6',
    sun: '#FFF5C0',
    domeFar: '#D49A6A',
    domeNear: '#B8764A',
    parapet: '#DDA77B',
    floorA: '#F2CFA0',
    floorB: '#E2B982',
  },
  sunset: {
    skyTop: '#7B3E7A',
    skyMid: '#E87A5D',
    skyBot: '#FFD17A',
    sun: '#FFE699',
    domeFar: '#B45F5A',
    domeNear: '#8F4248',
    parapet: '#C97B63',
    floorA: '#EAB98A',
    floorB: '#D89E6F',
  },
  dusk: {
    skyTop: '#1E2952',
    skyMid: '#5A3E7A',
    skyBot: '#E88B68',
    sun: '#FFD580',
    domeFar: '#4C3666',
    domeNear: '#36264D',
    parapet: '#7A5476',
    floorA: '#C79F89',
    floorB: '#B08572',
  },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Vibrant 2D illustrated HTML5 Canvas renderer & pointer controller for Monkey Mango Siege.
 */
export class SiegeRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('../core/SiegeEngine.js').SiegeEngine} engine
   * @param {{audio: any, onHud: Function, onEnd: Function}} hooks
   */
  constructor(canvas, engine, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.hooks = hooks;
    this.paused = false;

    this.particles = [];
    this.popups = [];
    this.rings = [];
    this.shake = 0;
    this.camX = 0;
    this.userZoom = 1.12;
    this.targetZoom = 1.12;
    this.manualPanX = null;
    this.panPid = null;
    this.panLastX = 0;
    this.baseScale = 1;
    this.viewScale = 1;
    this.viewOffX = 0;
    this.viewOffY = 0;
    this.activePid = null;
    this.time = 0;
    this.lastStatus = 'playing';

    this._bindEvents();
    this.resize();
    this._lastTs = performance.now();
    this._loop(this._lastTs);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, this.canvas.parentElement.clientWidth);
    const h = Math.max(240, this.canvas.parentElement.clientHeight);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;

    // Base scale fits 1280x720; userZoom scales up/down smoothly around the action
    const fitW = w / WORLD_W;
    const fitH = h / WORLD_H;
    this.baseScale = Math.min(fitW, fitH);
    this._applyZoomLayout();
  }

  _applyZoomLayout() {
    this.viewScale = this.baseScale * this.userZoom;
    const visW = this.cssW / this.viewScale;
    const maxCam = Math.max(0, WORLD_W - visW);
    if (maxCam <= 2) {
      this.camX = 0;
      this.viewOffX = (this.cssW - WORLD_W * this.viewScale) * 0.5;
    } else {
      this.camX = Math.max(0, Math.min(maxCam, this.camX));
      this.viewOffX = 0;
    }
    const groundTargetY = this.cssH * (this.cssW < this.cssH * 0.85 ? 0.68 : 0.86);
    this.viewOffY = groundTargetY - GROUND_Y * this.viewScale;
  }

  zoomBy(delta) {
    this.targetZoom = Math.max(0.8, Math.min(1.85, +(this.targetZoom + delta).toFixed(2)));
  }

  resetZoom() {
    this.targetZoom = 1.12;
    this.manualPanX = null;
  }

  _clientToWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    return {
      x: (cx - this.viewOffX) / this.viewScale + this.camX,
      y: (cy - this.viewOffY) / this.viewScale,
    };
  }

  _bindEvents() {
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.paused || this.engine.status !== 'playing') return;
      const pt = this._clientToWorld(e);

      // If projectile is in flight -> tap anywhere triggers special power!
      if (this.engine.projectiles.length > 0) {
        this.engine.triggerAbility();
        return;
      }

      // Grab near slingshot pouch to pull
      if (this.engine.loadedAmmo && Math.hypot(pt.x - SLING_X, pt.y - SLING_Y) < 155) {
        this.activePid = e.pointerId;
        this.manualPanX = null;
        this.engine.beginPull(pt.x, pt.y);
        this.hooks.audio.playStretch();
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      } else {
        // Drag sky to pan camera horizontally when zoomed in
        this.panPid = e.pointerId;
        this.panLastX = e.clientX;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.activePid) {
        const pt = this._clientToWorld(e);
        this.engine.updatePull(pt.x, pt.y);
      } else if (e.pointerId === this.panPid) {
        const dx = e.clientX - this.panLastX;
        this.panLastX = e.clientX;
        const visW = this.cssW / this.viewScale;
        const maxCam = Math.max(0, WORLD_W - visW);
        if (maxCam > 2) {
          this.camX = Math.max(0, Math.min(maxCam, this.camX - dx / this.viewScale));
          this.manualPanX = this.camX;
        }
      }
    });

    const onRelease = (e, cancel) => {
      if (e.pointerId === this.panPid) {
        this.panPid = null;
        return;
      }
      if (e.pointerId !== this.activePid) return;
      this.activePid = null;
      if (cancel) this.engine.cancelPull();
      else {
        this.engine.releasePull();
        this.hooks.onHud();
      }
    };

    this.canvas.addEventListener('pointerup', (e) => onRelease(e, false));
    this.canvas.addEventListener('pointercancel', (e) => onRelease(e, true));
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 0.15 : -0.15);
      },
      { passive: false }
    );
    window.addEventListener('blur', () => {
      this.activePid = null;
      this.panPid = null;
      this.engine.cancelPull();
    });
    window.addEventListener('resize', () => this.resize());
  }

  resetCamera() {
    this.camX = 0;
    this.manualPanX = null;
    this.particles = [];
    this.popups = [];
    this.rings = [];
    this.lastStatus = 'playing';
  }

  _spawnBurst(x, y, colors, count = 14, speed = 260) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90,
        size: 5 + Math.random() * 7,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
        life: 0.65 + Math.random() * 0.45,
        maxLife: 1.0,
      });
    }
  }

  _spawnPopup(x, y, text, color = '#FFE066') {
    this.popups.push({ x, y, text, color, life: 1.05 });
  }

  _handleEvents() {
    for (const ev of this.engine.drainEvents()) {
      if (ev.type === 'launch') {
        this.hooks.audio.playLaunch();
        this._spawnBurst(ev.x, ev.y, ['#FFF4D2', '#FFD166'], 8, 130);
      } else if (ev.type === 'split') {
        this.hooks.audio.playSplit();
        this._spawnBurst(ev.x, ev.y, ['#FBBF24', '#FEF08A', '#F59E0B'], 16, 220);
        this._spawnPopup(ev.x, ev.y - 24, '3x LADOO SPLIT!', '#FDE047');
      } else if (ev.type === 'dash') {
        this.hooks.audio.playDash();
        this._spawnBurst(ev.x, ev.y, ['#FB923C', '#EF4444', '#FDE047'], 18, 280);
        this._spawnPopup(ev.x, ev.y - 24, 'TURBO SAMOSA!', '#FB923C');
      } else if (ev.type === 'hit') {
        this.hooks.audio.playHit(ev.material);
        this._spawnBurst(ev.x, ev.y, ['#E8C391', '#FFF8E7'], 6, 150);
      } else if (ev.type === 'break') {
        this.hooks.audio.playHit(ev.material);
        const pal =
          ev.material === 'clay'
            ? ['#D97742', '#B4532A', '#F3B482']
            : ev.material === 'stone'
              ? ['#9CA3AF', '#6B7280', '#D1D5DB']
              : ev.material === 'tnt'
                ? ['#EF4444', '#FBBF24', '#F97316']
                : ['#C68B59', '#9C6644', '#E6CCB2'];
        this._spawnBurst(ev.x, ev.y, pal, 16, 280);
        this._spawnPopup(ev.x, ev.y - 16, `+${ev.score}`, '#FFFBEB');
        this.hooks.onHud();
      } else if (ev.type === 'explosion') {
        this.hooks.audio.playExplosion();
        this.shake = 0.45;
        this.rings.push({ x: ev.x, y: ev.y, r: 16, maxR: ev.radius, life: 0.42 });
        this._spawnBurst(ev.x, ev.y, ['#EF4444', '#F97316', '#FDE047', '#FFFFFF'], 28, 420);
        this._spawnPopup(ev.x, ev.y - 36, 'BOOM!', '#FF595E');
      } else if (ev.type === 'monkey_ko') {
        this.hooks.audio.playMonkeyKO();
        this.shake = Math.max(this.shake, 0.25);
        this._spawnBurst(ev.x, ev.y, ['#FDE047', '#F59E0B', '#FFFFFF', '#22C55E'], 20, 300);
        this._spawnPopup(ev.x, ev.y - 28, `BONK! +${ev.score}`, '#4ADE80');
        this.hooks.onHud();
      } else if (ev.type === 'win') {
        this.hooks.audio.playWin();
        this.hooks.onHud();
        this.hooks.onEnd(true);
      } else if (ev.type === 'lose') {
        this.hooks.audio.playLose();
        this.hooks.onHud();
        this.hooks.onEnd(false);
      }
    }
  }

  _update(dt) {
    this.time += dt;
    if (!this.paused) {
      this.engine.step(dt);
      this._handleEvents();
    }

    // Smooth zoom & camera pan
    if (Math.abs(this.targetZoom - this.userZoom) > 0.002) {
      this.userZoom += (this.targetZoom - this.userZoom) * Math.min(1, dt * 9);
    } else {
      this.userZoom = this.targetZoom;
    }
    this._applyZoomLayout();

    const visibleWorldW = this.cssW / this.viewScale;
    const maxCamX = Math.max(0, WORLD_W - visibleWorldW);
    if (maxCamX > 5 && this.panPid === null) {
      let targetCamX = this.manualPanX !== null ? this.manualPanX : maxCamX * 0.22;
      if (this.engine.projectiles.length > 0) {
        const lead = this.engine.projectiles.find((p) => p.alive);
        if (lead) {
          this.manualPanX = null;
          targetCamX = Math.max(0, Math.min(maxCamX, lead.x - visibleWorldW * 0.42));
        }
      } else if (this.engine.pull) {
        this.manualPanX = null;
        targetCamX = 0;
      }
      this.camX += (targetCamX - this.camX) * Math.min(1, dt * 5.5);
    }

    this.shake = Math.max(0, this.shake - dt);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy += 640 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.y -= 48 * dt;
      p.life -= dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += (r.maxR - r.r) * Math.min(1, dt * 14);
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
  }

  _drawBackdrop(ctx, th) {
    // Sky gradient (extended far above for tall portrait screens)
    const sg = ctx.createLinearGradient(0, -1200, 0, GROUND_Y);
    sg.addColorStop(0, th.skyTop);
    sg.addColorStop(0.7, th.skyMid);
    sg.addColorStop(1, th.skyBot);
    ctx.fillStyle = sg;
    ctx.fillRect(-400, -1600, WORLD_W + 800, GROUND_Y + 1600);

    // Radiating sunbeams
    ctx.save();
    ctx.translate(610, 465);
    ctx.rotate(this.time * 0.03);
    ctx.fillStyle = 'rgba(255, 250, 210, 0.14)';
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 900, (i * Math.PI * 2) / 14, ((i + 0.45) * Math.PI * 2) / 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Soft sun glow
    ctx.fillStyle = th.sun;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(610, 445, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Fluffy cartoon clouds
    const drawCloud = (cx, cy, s) => {
      ctx.fillStyle = 'rgba(255, 252, 240, 0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
      ctx.arc(cx + 26 * s, cy - 10 * s, 32 * s, 0, Math.PI * 2);
      ctx.arc(cx + 58 * s, cy, 24 * s, 0, Math.PI * 2);
      ctx.fill();
    };
    drawCloud(190 + Math.sin(this.time * 0.12) * 18, 155, 1.05);
    drawCloud(690 + Math.cos(this.time * 0.1) * 20, 120, 0.9);
    drawCloud(1020 + Math.sin(this.time * 0.08) * 14, 165, 1.15);

    // Distant South Asian skyline (domes & minarets)
    ctx.fillStyle = th.domeFar;
    ctx.fillRect(0, 410, WORLD_W, 110);
    // Central onion dome
    ctx.beginPath();
    ctx.arc(430, 390, 56, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(430, 314);
    ctx.lineTo(416, 344);
    ctx.lineTo(444, 344);
    ctx.closePath();
    ctx.fill();
    // Minarets
    [320, 540, 1155].forEach((mx) => {
      ctx.fillRect(mx - 12, 325, 24, 120);
      ctx.beginPath();
      ctx.arc(mx, 325, 16, Math.PI, 0);
      ctx.fill();
    });

    // Nearer rooftop buildings silhouette
    ctx.fillStyle = th.domeNear;
    ctx.fillRect(0, 445, 190, 90);
    ctx.fillRect(1085, 435, 220, 100);

    // Rooftop parapet wall + colorful bunting
    ctx.fillStyle = th.parapet;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.fillRect(-100, 488, WORLD_W + 200, 128);
    ctx.beginPath();
    ctx.moveTo(-100, 488);
    ctx.lineTo(WORLD_W + 100, 488);
    ctx.stroke();

    // Festive bunting flags across parapet
    const flagColors = ['#EF476F', '#FFD166', '#06D6A0', '#118AB2', '#FF9F1C'];
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 502);
    for (let x = 0; x <= WORLD_W; x += 256) {
      ctx.quadraticCurveTo(x + 128, 534, x + 256, 502);
    }
    ctx.stroke();
    let fi = 0;
    for (let x = 22; x < WORLD_W; x += 36) {
      const local = (x % 256) / 256;
      const sag = 4 * local * (1 - local) * 16;
      const fy = 502 + sag;
      ctx.fillStyle = flagColors[fi++ % flagColors.length];
      ctx.beginPath();
      ctx.moveTo(x - 12, fy);
      ctx.lineTo(x + 12, fy);
      ctx.lineTo(x, fy + 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Tiled rooftop ground (extended far below for tall portrait screens)
    ctx.fillStyle = th.floorA;
    ctx.fillRect(-400, GROUND_Y, WORLD_W + 800, WORLD_H - GROUND_Y + 1800);
    ctx.fillStyle = th.floorB;
    for (let x = 0; x < WORLD_W; x += 96) {
      ctx.fillRect(x, GROUND_Y, 48, 36);
      ctx.fillRect(x + 48, GROUND_Y + 36, 48, 42);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-100, GROUND_Y);
    ctx.lineTo(WORLD_W + 100, GROUND_Y);
    ctx.stroke();
  }

  _drawAmmoSprite(ctx, kind, x, y, r, angle = 0, dashing = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;

    if (kind === 'chappal') {
      // Goofy cartoon blue-and-red Flying Chappal with eyes!
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.25, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Red flip-flop strap
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.55);
      ctx.lineTo(r * 0.5, 0);
      ctx.lineTo(-r * 0.3, r * 0.55);
      ctx.stroke();
      // Cute wide cartoon eyes
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-r * 0.52, -r * 0.16, 5.5, 0, Math.PI * 2);
      ctx.arc(-r * 0.52, r * 0.18, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(-r * 0.47, -r * 0.16, 2.5, 0, Math.PI * 2);
      ctx.arc(-r * 0.47, r * 0.18, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'ladoo') {
      // Smiling Golden Bouncy Ladoo
      const g = ctx.createRadialGradient(-5, -5, 3, 0, 0, r);
      g.addColorStop(0, '#FEF08A');
      g.addColorStop(0.6, '#F59E0B');
      g.addColorStop(1, '#D97706');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Boondi texture dots
      ctx.fillStyle = '#FDE047';
      [[-7, -7], [8, -6], [-9, 6], [6, 8], [0, -10]].forEach(([dx, dy]) => {
        ctx.beginPath();
        ctx.arc(dx, dy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      });
      // Happy eyes & smile
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-5, -2, 2.6, 0, Math.PI * 2);
      ctx.arc(5, -2, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 2, 5, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else if (kind === 'samosa') {
      // Fiery glow if dashing
      if (dashing) {
        ctx.fillStyle = 'rgba(249, 115, 22, 0.5)';
        ctx.beginPath();
        ctx.arc(-10, 0, r * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }
      // Crispy golden triangle Turbo Samosa
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.12);
      ctx.quadraticCurveTo(r * 1.15, r * 0.4, r * 1.05, r * 0.85);
      ctx.quadraticCurveTo(0, r * 1.08, -r * 1.05, r * 0.85);
      ctx.quadraticCurveTo(-r * 1.15, r * 0.4, 0, -r * 1.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Determined angry-cute eyebrows & eyes
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-6, 3, 2.6, 0, Math.PI * 2);
      ctx.arc(6, 3, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-10, -2);
      ctx.lineTo(-3, 1);
      ctx.moveTo(10, -2);
      ctx.lineTo(3, 1);
      ctx.stroke();
    } else if (kind === 'phataka') {
      // Red-and-gold striped Phataka Firecracker with sparking fuse
      ctx.fillStyle = '#EF4444';
      roundRect(ctx, -r * 0.65, -r * 0.95, r * 1.3, r * 1.9, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(-r * 0.6, -r * 0.35, r * 1.2, r * 0.28);
      ctx.fillRect(-r * 0.6, r * 0.25, r * 1.2, r * 0.28);
      // Fuse + spark
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.95);
      ctx.quadraticCurveTo(8, -r * 1.35, 14, -r * 1.25);
      ctx.stroke();
      ctx.fillStyle = Math.sin(this.time * 28) > 0 ? '#FEF08A' : '#FB923C';
      ctx.beginPath();
      ctx.arc(14, -r * 1.25, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBlock(ctx, b) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    const dmgRatio = b.hp / b.maxHp;

    if (b.shape === 'pot' || b.material === 'clay') {
      // Terracotta Clay Pot
      ctx.fillStyle = '#D97742';
      ctx.beginPath();
      ctx.ellipse(0, 4, b.w * 0.5, b.h * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Rim
      ctx.fillStyle = '#C25E2E';
      roundRect(ctx, -b.w * 0.34, -b.h * 0.5, b.w * 0.68, b.h * 0.22, 6);
      ctx.fill();
      ctx.stroke();
      // Decorative zigzag
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-b.w * 0.36, 4);
      ctx.lineTo(-b.w * 0.18, -2);
      ctx.lineTo(0, 4);
      ctx.lineTo(b.w * 0.18, -2);
      ctx.lineTo(b.w * 0.36, 4);
      ctx.stroke();
    } else if (b.material === 'tnt') {
      // Bright Red MANGO TNT Crate
      ctx.fillStyle = '#DC2626';
      roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.fillRect(-b.w / 2 + 4, -14, b.w - 8, 28);
      ctx.fillStyle = '#7F1D1D';
      ctx.font = '900 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TNT', 0, 1);
    } else if (b.material === 'stone') {
      ctx.fillStyle = '#9CA3AF';
      roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-b.w / 2 + 4, -b.h / 2 + 4, b.w - 8, 6);
    } else {
      // Slatted Wood Crate / Plank
      ctx.fillStyle = '#C88D55';
      roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(74, 44, 29, 0.35)';
      ctx.lineWidth = 2;
      if (b.w > 46 && b.h > 46) {
        ctx.beginPath();
        ctx.moveTo(-b.w / 2 + 6, -b.h / 2 + 6);
        ctx.lineTo(b.w / 2 - 6, b.h / 2 - 6);
        ctx.moveTo(b.w / 2 - 6, -b.h / 2 + 6);
        ctx.lineTo(-b.w / 2 + 6, b.h / 2 - 6);
        ctx.stroke();
      }
    }

    // Crack lines when damaged
    if (dmgRatio < 0.65) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-b.w * 0.25, -b.h * 0.15);
      ctx.lineTo(0, 0);
      ctx.lineTo(b.w * 0.22, b.h * 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawMonkey(ctx, m) {
    ctx.save();
    ctx.translate(m.x, m.y);
    const r = m.r;
    const isPanic = m.panic > 0.05;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;

    // Ears
    ctx.fillStyle = '#9C5A34';
    ctx.beginPath();
    ctx.arc(-r * 0.92, -r * 0.1, r * 0.34, 0, Math.PI * 2);
    ctx.arc(r * 0.92, -r * 0.1, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = '#9C5A34';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tan muzzle/face
    ctx.fillStyle = '#F5CBA7';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.2, r * 0.72, r * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boss crown
    if (m.kind === 'boss') {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(-14, -r * 0.85);
      ctx.lineTo(-10, -r * 1.32);
      ctx.lineTo(0, -r * 1.02);
      ctx.lineTo(10, -r * 1.32);
      ctx.lineTo(14, -r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (isPanic) {
      // Wide panicked eyes + open O-mouth + sweat drop!
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.14, r * 0.28, 0, Math.PI * 2);
      ctx.arc(r * 0.32, -r * 0.14, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(-r * 0.32, -r * 0.14, r * 0.1, 0, Math.PI * 2);
      ctx.arc(r * 0.32, -r * 0.14, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#991B1B';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.42, r * 0.28, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Sweat drop
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(r * 0.85, -r * 0.72, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Cool dark sunglasses + cheeky grin + tiny mango!
      ctx.fillStyle = '#111827';
      roundRect(ctx, -r * 0.72, -r * 0.38, r * 0.62, r * 0.38, 5);
      ctx.fill();
      roundRect(ctx, r * 0.1, -r * 0.38, r * 0.62, r * 0.38, 5);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, -r * 0.2);
      ctx.lineTo(r * 0.1, -r * 0.2);
      ctx.stroke();
      // Smug grin
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, r * 0.28, r * 0.34, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Tiny golden mango held at side
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.ellipse(-r * 0.86, r * 0.52, 8, 10, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSlingshot(ctx) {
    const pull = this.engine.pull;
    const px = pull ? pull.x : SLING_X;
    const py = pull ? pull.y : SLING_Y;

    // Back wooden fork
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.fillStyle = '#8B5A2B';
    ctx.beginPath();
    ctx.moveTo(SLING_X + 6, GROUND_Y);
    ctx.lineTo(SLING_X + 6, SLING_Y + 40);
    ctx.lineTo(SLING_X + 28, SLING_Y - 12);
    ctx.lineTo(SLING_X + 12, SLING_Y - 16);
    ctx.lineTo(SLING_X - 4, SLING_Y + 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Back elastic band
    if (this.engine.loadedAmmo) {
      ctx.strokeStyle = '#5C3A21';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(SLING_X + 20, SLING_Y - 8);
      ctx.lineTo(px, py);
      ctx.stroke();
    }

    // Dotted trajectory preview when aiming
    if (pull && pull.valid) {
      const pts = predictTrajectory(pull.x, pull.y, pull.vx, pull.vy, 16);
      pts.forEach((pt, i) => {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.92 - i * 0.045})`;
        ctx.strokeStyle = 'rgba(74, 44, 29, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(3, 6.2 - i * 0.2), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    }

    // Loaded projectile in pouch
    if (this.engine.loadedAmmo) {
      const st = { chappal: 32, ladoo: 28, samosa: 30, phataka: 31 };
      this._drawAmmoSprite(ctx, this.engine.loadedAmmo, px, py, st[this.engine.loadedAmmo] || 28, 0);
    }

    // Front wooden fork
    ctx.fillStyle = '#A66E38';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(SLING_X - 10, GROUND_Y);
    ctx.lineTo(SLING_X - 10, SLING_Y + 42);
    ctx.lineTo(SLING_X - 30, SLING_Y - 10);
    ctx.lineTo(SLING_X - 14, SLING_Y - 15);
    ctx.lineTo(SLING_X + 4, SLING_Y + 38);
    ctx.lineTo(SLING_X + 4, GROUND_Y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Front elastic band
    if (this.engine.loadedAmmo) {
      ctx.strokeStyle = '#6F4526';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(SLING_X - 22, SLING_Y - 8);
      ctx.lineTo(px, py);
      ctx.stroke();
    }

    // Waiting ammo queue lined up on the rooftop
    this.engine.ammoQueue.forEach((kind, idx) => {
      const qx = SLING_X - 78 - idx * 54;
      const bounce = Math.abs(Math.sin(this.time * 3 + idx * 1.4)) * 5;
      this._drawAmmoSprite(ctx, kind, Math.max(34, qx), GROUND_Y - 26 - bounce, 23, 0);
    });
  }

  _render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * 14 * (this.shake / 0.45) : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * 14 * (this.shake / 0.45) : 0;

    ctx.translate(this.viewOffX + shakeX, this.viewOffY + shakeY);
    ctx.scale(this.viewScale, this.viewScale);
    ctx.translate(-this.camX, 0);

    const th = THEMES[this.engine.level.theme] || THEMES.morning;
    this._drawBackdrop(ctx, th);

    // Blocks & Monkeys
    for (const b of this.engine.blocks) if (b.alive) this._drawBlock(ctx, b);
    for (const m of this.engine.monkeys) if (m.alive) this._drawMonkey(ctx, m);

    // Slingshot & Queued Ammo
    this._drawSlingshot(ctx);

    // Flying projectiles + trails
    for (const p of this.engine.projectiles) {
      p.trail.forEach((pt, idx) => {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.25 + (idx / p.trail.length) * 0.55})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
      if (p.alive) {
        this._drawAmmoSprite(ctx, p.kind, p.x, p.y, p.r, p.angle, p.kind === 'samosa' && p.abilityUsed);
      }
    }

    // Explosion shockwave rings
    for (const r of this.rings) {
      ctx.strokeStyle = `rgba(255, 209, 102, ${Math.max(0, r.life / 0.42)})`;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }

    // Score & Action Popups
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
  }

  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this._update(dt);
    this._render();
    requestAnimationFrame((t) => this._loop(t));
  }
}
