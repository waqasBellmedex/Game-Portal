/**
 * Mobile-first floating virtual joystick + two-finger pinch-to-zoom + desktop wheel/WASD.
 */
export class InputController {
  constructor(canvas, joystickEl, knobEl, onFirstMove, onZoomFactor) {
    this.canvas = canvas;
    this.joystickEl = joystickEl;
    this.knobEl = knobEl;
    this.onFirstMove = onFirstMove;
    this.onZoomFactor = onZoomFactor;
    this.hasMoved = false;

    this.keys = new Set();
    this.activePointers = new Map();
    this.joyPointerId = null;
    this.originX = 0;
    this.originY = 0;
    this.joyX = 0;
    this.joyY = 0;
    this.maxRadius = 46;
    this.lastPinchDist = null;

    this._bindEvents();
  }

  _markMoved() {
    if (!this.hasMoved) {
      this.hasMoved = true;
      if (this.onFirstMove) this.onFirstMove();
    }
  }

  _clearJoystick() {
    this.joyPointerId = null;
    this.joyX = 0;
    this.joyY = 0;
    this.joystickEl.classList.remove("visible");
  }

  _pinchDistance() {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return null;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  _bindEvents() {
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (
        ["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(
          k
        )
      ) {
        this.keys.add(k);
        this._markMoved();
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        if (!this.onZoomFactor) return;
        const factor = e.deltaY > 0 ? 1.08 : 0.92;
        this.onZoomFactor(factor);
      },
      { passive: false }
    );

    this.canvas.addEventListener("pointerdown", (e) => {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {}

      if (this.activePointers.size === 2) {
        this._clearJoystick();
        this.lastPinchDist = this._pinchDistance();
        return;
      }

      if (this.activePointers.size === 1 && this.joyPointerId === null) {
        this.joyPointerId = e.pointerId;
        this.originX = e.clientX;
        this.originY = e.clientY;
        this.joyX = 0;
        this.joyY = 0;

        this.joystickEl.style.left = `${e.clientX}px`;
        this.joystickEl.style.top = `${e.clientY}px`;
        this.joystickEl.classList.add("visible");
        this.knobEl.style.transform = "translate(-50%, -50%)";
      }
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.activePointers.size >= 2) {
        const dist = this._pinchDistance();
        if (dist && this.lastPinchDist && dist > 10 && this.onZoomFactor) {
          this.onZoomFactor(this.lastPinchDist / dist);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (e.pointerId !== this.joyPointerId) return;
      const dx = e.clientX - this.originX;
      const dy = e.clientY - this.originY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, this.maxRadius);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      this.knobEl.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;

      if (dist > 6) {
        this.joyX = kx / this.maxRadius;
        this.joyY = ky / this.maxRadius;
        this._markMoved();
      } else {
        this.joyX = 0;
        this.joyY = 0;
      }
    });

    const release = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDist = null;
      }
      if (e.pointerId === this.joyPointerId) {
        this._clearJoystick();
      }
    };

    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);
  }

  getMoveVector() {
    let x = this.joyX;
    let z = this.joyY;

    if (this.keys.has("arrowleft") || this.keys.has("a")) x -= 1;
    if (this.keys.has("arrowright") || this.keys.has("d")) x += 1;
    if (this.keys.has("arrowup") || this.keys.has("w")) z -= 1;
    if (this.keys.has("arrowdown") || this.keys.has("s")) z += 1;

    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z, magnitude: Math.min(len, 1) };
  }
}
