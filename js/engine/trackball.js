/**
 * ERGO M575 Trackball Input Engine
 * Tracks pointer position, raw trackball delta/inertia, trajectory trail,
 * flick velocity vector, and left/right button timing.
 */
export class TrackballEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.sensitivity = 1.2;
    this.pointerLockPreferred = false;
    this.isPointerLocked = false;

    this.x = canvas.width * 0.5;
    this.y = canvas.height * 0.45;
    this.vx = 0; // px/sec smoothed
    this.vy = 0;
    this.rawVx = 0;
    this.rawVy = 0;
    this.speed = 0;

    // Virtual ERGO M575 blue ball spin angles (for live HUD animation)
    this.ballRotX = 0;
    this.ballRotY = 0;

    // Button states & visual flash timers
    this.leftDown = false;
    this.rightDown = false;
    this.leftFlash = 0;
    this.rightFlash = 0;

    // Recent trajectory trail points [{x, y, t}]
    this.trail = [];
    this.maxTrailLength = 18;

    // Short velocity sample ring buffer for crisp flick detection
    this._samples = [];

    this._onLeftDownCallbacks = new Set();
    this._onLeftUpCallbacks = new Set();
    this._onRightDownCallbacks = new Set();
    this._onLockChangeCallbacks = new Set();

    this._boundMove = this._handleMouseMove.bind(this);
    this._boundDown = this._handleMouseDown.bind(this);
    this._boundUp = this._handleMouseUp.bind(this);
    this._boundContext = (e) => e.preventDefault();
    this._boundLockChange = this._handlePointerLockChange.bind(this);
    this._boundTouchMove = this._handleTouchMove.bind(this);
    this._boundTouchStart = this._handleTouchStart.bind(this);

    this.attach();
  }

  attach() {
    this.canvas.addEventListener("mousemove", this._boundMove);
    this.canvas.addEventListener("mousedown", this._boundDown);
    window.addEventListener("mouseup", this._boundUp);
    this.canvas.addEventListener("contextmenu", this._boundContext);
    document.addEventListener("pointerlockchange", this._boundLockChange);
    this.canvas.addEventListener("touchmove", this._boundTouchMove, { passive: false });
    this.canvas.addEventListener("touchstart", this._boundTouchStart, { passive: false });
  }

  detach() {
    this.canvas.removeEventListener("mousemove", this._boundMove);
    this.canvas.removeEventListener("mousedown", this._boundDown);
    window.removeEventListener("mouseup", this._boundUp);
    this.canvas.removeEventListener("contextmenu", this._boundContext);
    document.removeEventListener("pointerlockchange", this._boundLockChange);
    this.canvas.removeEventListener("touchmove", this._boundTouchMove);
    this.canvas.removeEventListener("touchstart", this._boundTouchStart);
    this.exitPointerLock();
  }

  setSensitivity(value) {
    this.sensitivity = Math.max(0.5, Math.min(2.5, Number(value) || 1.2));
  }

  requestPointerLock() {
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        this.canvas.requestPointerLock();
      } catch (_) {
        // Ignore if browser rejects pointer lock outside user gesture
      }
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  togglePointerLock() {
    if (this.isPointerLocked) {
      this.exitPointerLock();
    } else {
      this.requestPointerLock();
    }
  }

  onLeftDown(cb) {
    this._onLeftDownCallbacks.add(cb);
    return () => this._onLeftDownCallbacks.delete(cb);
  }

  onLeftUp(cb) {
    this._onLeftUpCallbacks.add(cb);
    return () => this._onLeftUpCallbacks.delete(cb);
  }

  onRightDown(cb) {
    this._onRightDownCallbacks.add(cb);
    return () => this._onRightDownCallbacks.delete(cb);
  }

  onLockChange(cb) {
    this._onLockChangeCallbacks.add(cb);
    return () => this._onLockChangeCallbacks.delete(cb);
  }

  _handlePointerLockChange() {
    this.isPointerLocked = document.pointerLockElement === this.canvas;
    for (const cb of this._onLockChangeCallbacks) {
      cb(this.isPointerLocked);
    }
  }

  _recordMotion(nx, ny, dx, dy) {
    const now = performance.now();
    this.x = Math.max(24, Math.min(this.canvas.width - 24, nx));
    this.y = Math.max(24, Math.min(this.canvas.height - 24, ny));

    // Spin the ERGO M575 blue ball proportional to thumb movement
    this.ballRotX += dx * 0.045;
    this.ballRotY += dy * 0.045;

    this._samples.push({ dx, dy, t: now });
    // Keep samples within last 95ms for responsive flick trajectory
    const cutoff = now - 95;
    while (this._samples.length > 0 && this._samples[0].t < cutoff) {
      this._samples.shift();
    }

    let sumDx = 0;
    let sumDy = 0;
    for (const s of this._samples) {
      sumDx += s.dx;
      sumDy += s.dy;
    }
    const spanSec = Math.max(0.032, (now - (this._samples[0]?.t ?? now)) / 1000);
    this.rawVx = (sumDx / spanSec) * this.sensitivity;
    this.rawVy = (sumDy / spanSec) * this.sensitivity;

    this.trail.push({ x: this.x, y: this.y, t: now });
    if (this.trail.length > this.maxTrailLength) {
      this.trail.shift();
    }
  }

  _handleMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;

    if (this.isPointerLocked) {
      const dx = e.movementX * scaleX * this.sensitivity;
      const dy = e.movementY * scaleY * this.sensitivity;
      this._recordMotion(this.x + dx, this.y + dy, dx, dy);
    } else {
      const nx = (e.clientX - rect.left) * scaleX;
      const ny = (e.clientY - rect.top) * scaleY;
      const dx = nx - this.x;
      const dy = ny - this.y;
      this._recordMotion(nx, ny, dx, dy);
    }
  }

  _handleTouchMove(e) {
    e.preventDefault();
    const touch = e.touches[0];
    if (!touch) return;
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    const nx = (touch.clientX - rect.left) * scaleX;
    const ny = (touch.clientY - rect.top) * scaleY;
    this._recordMotion(nx, ny, nx - this.x, ny - this.y);
  }

  _handleTouchStart(e) {
    e.preventDefault();
    this._handleTouchMove(e);
    this.leftDown = true;
    this.leftFlash = 1.0;
    const snap = this.getSnapshot();
    for (const cb of this._onLeftDownCallbacks) cb(snap);
    this.leftDown = false;
  }

  _handleMouseDown(e) {
    if (e.button === 0) {
      this.leftDown = true;
      this.leftFlash = 1.0;
      const snap = this.getSnapshot();
      for (const cb of this._onLeftDownCallbacks) cb(snap);
    } else if (e.button === 2) {
      this.rightDown = true;
      this.rightFlash = 1.0;
      const snap = this.getSnapshot();
      for (const cb of this._onRightDownCallbacks) cb(snap);
    }
  }

  _handleMouseUp(e) {
    if (e.button === 0) {
      this.leftDown = false;
      const snap = this.getSnapshot();
      for (const cb of this._onLeftUpCallbacks) cb(snap);
    } else if (e.button === 2) {
      this.rightDown = false;
    }
  }

  /**
   * Call once per animation frame to smoothly decay flick velocity & trail.
   */
  update(dt) {
    const now = performance.now();

    // Smoothly track raw velocity and decay when trackball stops rolling
    const stale =
      this._samples.length === 0 ||
      now - this._samples[this._samples.length - 1].t > 70;

    if (stale) {
      const decay = Math.exp(-10 * dt);
      this.rawVx *= decay;
      this.rawVy *= decay;
    }

    const blend = Math.min(1, dt * 18);
    this.vx += (this.rawVx - this.vx) * blend;
    this.vy += (this.rawVy - this.vy) * blend;
    this.speed = Math.hypot(this.vx, this.vy);

    // Decay button click flashes
    this.leftFlash = Math.max(0, this.leftFlash - dt * 4.5);
    this.rightFlash = Math.max(0, this.rightFlash - dt * 4.5);

    // Trim old trail points (> 280ms old)
    const trailCutoff = now - 280;
    while (this.trail.length > 0 && this.trail[0].t < trailCutoff) {
      this.trail.shift();
    }
  }

  getSnapshot() {
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      speed: this.speed,
      ballRotX: this.ballRotX,
      ballRotY: this.ballRotY,
      leftDown: this.leftDown,
      rightDown: this.rightDown,
      leftFlash: this.leftFlash,
      rightFlash: this.rightFlash,
      isPointerLocked: this.isPointerLocked,
      trail: this.trail,
    };
  }
}

