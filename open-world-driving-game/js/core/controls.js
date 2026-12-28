/**
 * controls.js - Keyboard + gamepad + touch input system
 * Attached to window.Game.Input
 */
window.Game = window.Game || {};

window.Game.Input = class InputSystem {
  constructor() {
    // Key state: keyed by both Event.code and Event.key for flexibility
    this._keys = {};
    this._prev = {};
    this._just = {};

    // Touch / mobile overrides
    this._touchSteer = 0;
    this._touchAccel = 0;
    this._touchBrake = 0;

    this._gamepad = null;

    const onKeyDown = (e) => this._onKey(e, true);
    const onKeyUp = (e) => this._onKey(e, false);
    this._bound = { keydown: onKeyDown, keyup: onKeyUp };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
  }

  /** Remove listeners. Call when disposing. */
  destroy() {
    window.removeEventListener('keydown', this._bound.keydown);
    window.removeEventListener('keyup', this._bound.keyup);
  }

  _onKey(e, pressed) {
    this._keys[e.code] = pressed;
    this._keys[e.key] = pressed;
  }

  /** True if the key (code or key name) is currently held. */
  isPressed(key) {
    return !!this._keys[key];
  }

  /** True only on the frame the key was first pressed. */
  justPressed(key) {
    return !!this._just[key];
  }

  /* ---------- Polling ---------- */

  /**
   * Call once per frame. Polls the Gamepad API and refreshes edge-triggered
   * just-pressed state.
   * @param {number} dt seconds
   */
  update(dt) {
    this._getGamepad();

    // Edge detection for just-pressed
    this._just = {};
    const cur = this._keys;
    const prev = this._prev;
    for (const code in cur) {
      if (cur[code] && !prev[code]) this._just[code] = true;
    }
    this._prev = Object.assign({}, cur);
  }

  _getGamepad() {
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < gps.length; i++) {
      if (gps[i]) {
        this._gamepad = gps[i];
        return gps[i];
      }
    }
    return null;
  }

  _gpButton(idx) {
    const gp = this._getGamepad();
    return gp && gp.buttons[idx] && gp.buttons[idx].pressed;
  }

  _gpAxis(idx) {
    const gp = this._getGamepad();
    return gp && gp.axes[idx] !== undefined ? gp.axes[idx] : 0;
  }

  /* ---------- Primary controls ---------- */

  /** Steering in [-1, 1] (A/D or arrows, plus touch steer). */
  getSteer() {
    let steer = 0;
    if (this.isPressed('ArrowLeft') || this.isPressed('KeyA') ||
        this.isPressed('a') || this.isPressed('A')) steer -= 1;
    if (this.isPressed('ArrowRight') || this.isPressed('KeyD') ||
        this.isPressed('d') || this.isPressed('D')) steer += 1;
    steer += this._touchSteer;
    return window.Game.Math.clamp(steer, -1, 1);
  }

  /** Throttle in [0, 1] (W/up or touch accel or gamepad RT). */
  getThrottle() {
    let t = 0;
    if (this.isPressed('ArrowUp') || this.isPressed('KeyW') ||
        this.isPressed('w') || this.isPressed('W')) t = 1;
    t = Math.max(t, this._touchAccel);

    // Gamepad right trigger (commonly axis 5, -1..1)
    const rt = this._gpAxis(5);
    if (rt > 0) t = Math.max(t, (rt + 1) / 2);

    return window.Game.Math.clamp(t, 0, 1);
  }

  /** Brake in [0, 1] (S/down or touch brake or gamepad LT). */
  getBrake() {
    let b = 0;
    if (this.isPressed('ArrowDown') || this.isPressed('KeyS') ||
        this.isPressed('s') || this.isPressed('S')) b = 1;
    b = Math.max(b, this._touchBrake);

    // Gamepad left trigger (commonly axis 2, -1..1)
    const lt = this._gpAxis(2);
    if (lt > 0) b = Math.max(b, (lt + 1) / 2);

    return window.Game.Math.clamp(b, 0, 1);
  }

  /** Handbrake (Space or gamepad A / button 0). */
  getHandbrake() {
    return this.isPressed('Space') || this._gpButton(0);
  }

  /* ---------- Gear / camera / reset (edge-triggered) ---------- */

  /** Gear up (Shift or gamepad D-pad up / button 12). */
  getGearUp() {
    return this.justPressed('ShiftLeft') || this.justPressed('ShiftRight') ||
      this._gpButton(12);
  }

  /** Gear down (Ctrl or gamepad D-pad down / button 13). */
  getGearDown() {
    return this.justPressed('ControlLeft') || this.justPressed('ControlRight') ||
      this._gpButton(13);
  }

  /** Cycle camera mode (C). */
  getCycleCamera() {
    return this.justPressed('KeyC');
  }

  /** Reset car (R). */
  getReset() {
    return this.justPressed('KeyR');
  }

  /** Camera preset 1..5 from number keys; 0 if none. */
  getCameraPreset() {
    for (let i = 1; i <= 5; i++) {
      if (this.justPressed('Digit' + i) || this.justPressed('Numpad' + i)) {
        return i;
      }
    }
    return 0;
  }

  /* ---------- Mobile / touch setters ---------- */

  /** Set touch steering in [-1, 1]. */
  setTouchSteer(x) {
    this._touchSteer = window.Game.Math.clamp(x, -1, 1);
  }

  /** Set touch acceleration in [0, 1]. */
  setTouchAccel(v) {
    this._touchAccel = window.Game.Math.clamp(v, 0, 1);
  }

  /** Set touch braking in [0, 1]. */
  setTouchBrake(v) {
    this._touchBrake = window.Game.Math.clamp(v, 0, 1);
  }
};
