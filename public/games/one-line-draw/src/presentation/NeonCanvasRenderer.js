const WIN_WORDS = ['FABULOUS!', 'PERFECT!', 'BRILLIANT!', 'GENIUS!'];
const CONFETTI_COLORS = ['#EC4899', '#8B5CF6', '#22C55E', '#F59E0B', '#3B82F6', '#06B6D4'];

function distPointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * HiDPI 60fps 2D Canvas renderer + touch/pointer controller for One-Line Draw.
 */
export class NeonCanvasRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('../core/OneLineEngine.js').OneLineEngine} engine
   * @param {{ onStateChange: () => void, onWin: () => void, audio: import('./AudioEngine.js').AudioEngine }} hooks
   */
  constructor(canvas, engine, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.hooks = hooks;

    this.width = 360;
    this.height = 460;
    this.dpr = 1;
    this.boardBox = { x: 20, y: 20, size: 320 };

    this.activePointerId = null;
    this.pointerPos = null;
    this.prevPointerPos = null;

    this.sparkles = [];
    this.confetti = [];
    this.winBanner = null; // { word, alpha, scale }
    this.hintPulse = 0;

    this._raf = 0;
    this._lastTs = performance.now();

    this._bindEvents();
    this.resize();
    this._loop(this._lastTs);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(200, rect.width);
    this.height = Math.max(200, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    const pad = Math.min(this.width, this.height) * 0.08;
    const size = Math.max(120, Math.min(this.width - pad * 2, this.height - pad * 2));
    this.boardBox = {
      x: (this.width - size) / 2,
      y: (this.height - size) / 2,
      size,
    };
  }

  _vertexToScreen(idx) {
    const [nx, ny] = this.engine.currentLevel.vertices[idx];
    return {
      x: this.boardBox.x + nx * this.boardBox.size,
      y: this.boardBox.y + ny * this.boardBox.size,
    };
  }

  _snapRadius() {
    return Math.max(22, Math.min(34, this.boardBox.size * 0.088));
  }

  _hitTestVertex(x, y, candidates = null) {
    const r = this._snapRadius();
    let best = -1;
    let bestDist = r;
    const list = candidates || this.engine.currentLevel.vertices.map((_, i) => i);
    for (const idx of list) {
      const p = this._vertexToScreen(idx);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d <= bestDist) {
        bestDist = d;
        best = idx;
      }
    }
    return best;
  }

  _getCanvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  _bindEvents() {
    const onDown = (e) => {
      if (this.activePointerId !== null || this.engine.isWon) return;
      const pos = this._getCanvasCoords(e);
      const hit = this._hitTestVertex(pos.x, pos.y);
      if (hit === -1) return;

      this.activePointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
      this.pointerPos = pos;
      this.prevPointerPos = pos;

      if (this.engine.startStroke(hit)) {
        const vp = this._vertexToScreen(hit);
        this._emitSparkles(vp.x, vp.y, 10, '#EC4899');
        this.hooks.audio.playStart();
        this.hooks.onStateChange();
      }
    };

    const onMove = (e) => {
      if (e.pointerId !== this.activePointerId || this.engine.isWon) return;
      const pos = this._getCanvasCoords(e);
      this.prevPointerPos = this.pointerPos || pos;
      this.pointerPos = pos;

      // Ambient sparkles at fingertip
      if (Math.random() < 0.55) {
        this._emitSparkles(pos.x, pos.y, 2, '#C084FC');
      }

      // Check unvisited adjacent vertices using segment proximity (EC-3 fast swipe)
      let progressed = true;
      let guard = 0;
      while (progressed && !this.engine.isWon && guard < 4) {
        progressed = false;
        guard++;
        const neighbors = this.engine.getAvailableNeighbors(this.engine.activeVertex);
        const r = this._snapRadius();
        let bestTarget = -1;
        let bestDist = r;
        for (const n of neighbors) {
          const np = this._vertexToScreen(n);
          const d = distPointToSegment(
            np.x,
            np.y,
            this.prevPointerPos.x,
            this.prevPointerPos.y,
            this.pointerPos.x,
            this.pointerPos.y
          );
          if (d <= bestDist) {
            bestDist = d;
            bestTarget = n;
          }
        }
        if (bestTarget !== -1) {
          const res = this.engine.stepToVertex(bestTarget);
          if (res.moved) {
            progressed = true;
            const np = this._vertexToScreen(bestTarget);
            this._emitSparkles(np.x, np.y, 14, res.won ? '#22C55E' : '#EC4899');
            if (res.won) {
              this.triggerWinCelebration();
              this.hooks.audio.playWin();
              this.hooks.onWin();
            } else {
              this.hooks.audio.playStep(this.engine.visitedEdges.size - 1);
              if (res.deadEnd) this.hooks.audio.playDeadEnd();
            }
            this.hooks.onStateChange();
          }
        }
      }
    };

    const onUpOrCancel = (e) => {
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      this.pointerPos = null;
      this.prevPointerPos = null;
      if (!this.engine.isWon && this.engine.activeVertex !== null) {
        this.engine.resetStroke();
        this.hooks.audio.playReset();
        this.hooks.onStateChange();
      }
    };

    const onBlur = () => {
      if (this.activePointerId !== null) {
        this.activePointerId = null;
        this.pointerPos = null;
        this.prevPointerPos = null;
        this.engine.resetStroke();
        this.hooks.onStateChange();
      }
    };

    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerup', onUpOrCancel);
    this.canvas.addEventListener('pointercancel', onUpOrCancel);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', () => this.resize());
  }

  triggerWinCelebration() {
    this.activePointerId = null;
    this.pointerPos = null;
    const word = WIN_WORDS[(this.engine.currentLevel.id - 1) % WIN_WORDS.length];
    this.winBanner = { word, age: 0 };
    const cx = this.width / 2;
    const cy = this.height * 0.44;
    for (let i = 0; i < 65; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 130 + Math.random() * 260;
      this.confetti.push({
        x: cx + (Math.random() - 0.5) * 40,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        life: 1.5,
      });
    }
  }

  clearCelebration() {
    this.winBanner = null;
    this.confetti = [];
  }

  _emitSparkles(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 85;
      this.sparkles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 1.8 + Math.random() * 2.6,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color,
      });
    }
  }

  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this._update(dt);
    this._draw();
    this._raf = requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    this.hintPulse += dt * 4;
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const s = this.sparkles[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.94;
      s.vy *= 0.94;
      s.life -= dt;
      if (s.life <= 0) this.sparkles.splice(i, 1);
    }
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.vy += 420 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      c.life -= dt;
      if (c.life <= 0) this.confetti.splice(i, 1);
    }
    if (this.winBanner) {
      this.winBanner.age += dt;
    }
  }

  _draw() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const isDark = this.engine.theme === 'dark';
    const { edges, vertices, solutionPath } = this.engine.currentLevel;
    const strokeW = Math.max(10, Math.min(15, this.boardBox.size * 0.036));
    const nodeR = Math.max(7, Math.min(11, this.boardBox.size * 0.026));

    // 1. Unvisited base edges
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isDark ? '#334155' : '#D1D5DB';
    ctx.lineWidth = strokeW;
    ctx.beginPath();
    for (let i = 0; i < edges.length; i++) {
      if (this.engine.visitedEdges.has(i)) continue;
      const a = this._vertexToScreen(edges[i][0]);
      const b = this._vertexToScreen(edges[i][1]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();

    // 2. Hint guide path (if active & not won)
    if (this.engine.hintActive && !this.engine.isWon && solutionPath.length >= 2) {
      const hintVerts = solutionPath.slice(0, 4);
      ctx.save();
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -this.hintPulse * 10;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = strokeW * 0.52;
      ctx.beginPath();
      for (let i = 0; i < hintVerts.length; i++) {
        const p = this._vertexToScreen(hintVerts[i]);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Visited glowing edges
    if (this.engine.visitedEdges.size > 0) {
      ctx.save();
      const grad = ctx.createLinearGradient(
        this.boardBox.x,
        this.boardBox.y,
        this.boardBox.x + this.boardBox.size,
        this.boardBox.y + this.boardBox.size
      );
      if (this.engine.isWon) {
        grad.addColorStop(0, '#10B981');
        grad.addColorStop(1, '#22C55E');
        ctx.shadowColor = 'rgba(34, 197, 94, 0.75)';
      } else {
        grad.addColorStop(0, '#EC4899');
        grad.addColorStop(1, '#8B5CF6');
        ctx.shadowColor = 'rgba(236, 72, 153, 0.65)';
      }
      ctx.shadowBlur = 18;
      ctx.strokeStyle = grad;
      ctx.lineWidth = strokeW;
      ctx.beginPath();
      for (const edgeIdx of this.engine.visitedEdges) {
        const a = this._vertexToScreen(edges[edgeIdx][0]);
        const b = this._vertexToScreen(edges[edgeIdx][1]);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();

      // Inner bright core highlight
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = strokeW * 0.28;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Live elastic preview line to pointer
    if (this.engine.activeVertex !== null && this.pointerPos && !this.engine.isWon) {
      const av = this._vertexToScreen(this.engine.activeVertex);
      ctx.save();
      ctx.strokeStyle = 'rgba(236, 72, 153, 0.55)';
      ctx.lineWidth = strokeW * 0.65;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(av.x, av.y);
      ctx.lineTo(this.pointerPos.x, this.pointerPos.y);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Vertices (nodes)
    const visitedVerts = new Set(this.engine.path);
    for (let i = 0; i < vertices.length; i++) {
      const p = this._vertexToScreen(i);
      const isActive = this.engine.activeVertex === i;
      const isVisited = visitedVerts.has(i);

      ctx.save();
      if (isActive) {
        const pulse = 1 + Math.sin(this.hintPulse * 2.5) * 0.14;
        ctx.beginPath();
        ctx.arc(p.x, p.y, nodeR * 2.1 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = this.engine.isDeadEnd
          ? 'rgba(245, 158, 11, 0.28)'
          : 'rgba(236, 72, 153, 0.25)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, isActive ? nodeR * 1.15 : nodeR, 0, Math.PI * 2);
      ctx.fillStyle = this.engine.isWon
        ? '#22C55E'
        : isActive
          ? this.engine.isDeadEnd
            ? '#F59E0B'
            : '#EC4899'
          : isVisited
            ? '#A855F7'
            : isDark
              ? '#475569'
              : '#CBD5E1';
      ctx.fill();

      ctx.lineWidth = 2.5;
      ctx.strokeStyle = isDark ? '#0F172A' : '#FFFFFF';
      ctx.stroke();
      ctx.restore();
    }

    // 6. Hint numbered badges (1, 2, 3, 4)
    if (this.engine.hintActive && !this.engine.isWon && solutionPath.length >= 2) {
      const hintVerts = solutionPath.slice(0, 4);
      hintVerts.forEach((vIdx, step) => {
        const p = this._vertexToScreen(vIdx);
        const pulse = step === 0 ? 1 + Math.sin(this.hintPulse * 2) * 0.12 : 1;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 12 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(step + 1), p.x, p.y + 0.5);
        ctx.restore();
      });
    }

    // 7. Sparkles
    for (const s of this.sparkles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Confetti
    for (const c of this.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = Math.min(1, c.life * 2);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }

    // 9. Win celebration word banner
    if (this.winBanner) {
      const t = Math.min(1, this.winBanner.age / 0.25);
      const scale = 0.6 + 0.4 * Math.sin((t * Math.PI) / 2);
      ctx.save();
      ctx.translate(this.width / 2, this.height * 0.48);
      ctx.scale(scale, scale);
      ctx.font = '900 36px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeText(this.winBanner.word, 0, 0);
      ctx.fillStyle = '#16A34A';
      ctx.fillText(this.winBanner.word, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }
}
