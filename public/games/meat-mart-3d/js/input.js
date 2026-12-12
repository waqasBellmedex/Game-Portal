/**
 * Mobile-first floating virtual joystick + desktop WASD/Arrow key input handler.
 */
export class InputController {
  constructor(canvas, joystickEl, knobEl, onFirstMove) {
    this.canvas = canvas;
    this.joystickEl = joystickEl;
    this.knobEl = knobEl;
    this.onFirstMove = onFirstMove;
    this.hasMoved = false;

    this.keys = new Set();
    this.pointerActive = false;
    this.pointerId = null;
    this.originX = 0;
    this.originY = 0;
    this.joyX = 0;
    this.joyY = 0;
    this.maxRadius = 46;

    this._bindEvents();
  }

  _markMoved() {
    if (!this.hasMoved) {
      this.hasMoved = true;
      if (this.onFirstMove) this.onFirstMove();
    }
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

    this.canvas.addEventListener("pointerdown", (e) => {
      if (this.pointerActive) return;
      this.pointerActive = true;
      this.pointerId = e.pointerId;
      this.originX = e.clientX;
      this.originY = e.clientY;
      this.joyX = 0;
      this.joyY = 0;

      this.joystickEl.style.left = `${e.clientX}px`;
      this.joystickEl.style.top = `${e.clientY}px`;
      this.joystickEl.classList.add("visible");
      this.knobEl.style.transform = "translate(-50%, -50%)";
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {}
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.pointerActive || e.pointerId !== this.pointerId) return;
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
      if (!this.pointerActive || e.pointerId !== this.pointerId) return;
      this.pointerActive = false;
      this.pointerId = null;
      this.joyX = 0;
      this.joyY = 0;
      this.joystickEl.classList.remove("visible");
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
