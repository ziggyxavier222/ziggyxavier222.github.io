/**
 * touch-controls.js - On-screen mobile touch controls
 * Attached to window.Game.Mobile.MobileControls
 *
 * Creates:
 *   - left virtual joystick (steering, feeds Input.setTouchSteer)
 *   - right side buttons: Accel, Brake, Handbrake, Gear Up, Gear Down,
 *     Camera Switch, Reset.
 *   Accel/brake are momentary and feed Input.setTouchAccel / setTouchBrake.
 *   Edge actions (gear, camera, reset, handbrake toggle) fire caller-supplied
 *   callbacks so the game can map them to its own input system.
 *
 * Auto-hides on devices without touch input (detected via 'ontouchstart',
 * navigator.maxTouchPoints or matchMedia('(pointer: coarse)')). resize()
 * fits the screen; called automatically on resize / orientationchange.
 * Plain script file (no ES modules). Relies on window.Game.Input globally.
 */
window.Game = window.Game || {};
window.Game.Mobile = window.Game.Mobile || {};

window.Game.Mobile.MobileControls = class MobileControls {
  /**
   * @param {Object} [opts]
   * @param {HTMLElement|string} [opts.container] host element (default document.body)
   * @param {boolean} [opts.autoDetect=true] hide when no touch input available
   * @param {Function} [opts.onGearUp] [opts.onGearDown] [opts.onCycleCamera]
   * @param {Function} [opts.onReset] [opts.onHandbrake(active)]
   */
  constructor(opts) {
    opts = opts || {};
    this._container = null;
    this._el = null;
    this._joystick = null;
    this._buttons = {};
    this._activePointers = {}; // touch identifier -> {el, type}
    this._enabled = true;
    this._visible = true;
    this._handbrakeOn = false;

    this._onGearUp = opts.onGearUp || null;
    this._onGearDown = opts.onGearDown || null;
    this._onCycleCamera = opts.onCycleCamera || null;
    this._onReset = opts.onReset || null;
    this._onHandbrake = opts.onHandbrake || null;

    this._bound = {
      touchstart: (e) => this._onTouchStart(e),
      touchmove: (e) => this._onTouchMove(e),
      touchend: (e) => this._onTouchEnd(e),
      touchcancel: (e) => this._onTouchEnd(e),
      resize: () => this.resize(),
    };

    const target = opts.container
      ? (typeof opts.container === 'string' ? document.getElementById(opts.container) : opts.container)
      : document.body;
    if (target) this.attachTo(target);

    // Auto-detect touch capability; hide controls on pure mouse/desktop devices
    const touchAvailable =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (opts.autoDetect !== false && !touchAvailable) this.hide();
  }

  /* ---------- DOM ---------- */

  attachTo(container) {
    if (!(container instanceof HTMLElement)) return this;
    this._container = container;
    this._buildUI();
    this.resize();
    this._bindEvents();
    return this;
  }

  _buildUI() {
    if (!this._el) {
      this._el = document.createElement('div');
      this._el.id = 'mobile-controls';
      this._el.className = 'mobile-controls';
      this._container.appendChild(this._el);
    } else {
      this._el.innerHTML = '';
    }
    Object.assign(this._el.style, {
      position: 'fixed',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '200',
      display: this._visible ? 'flex' : 'none',
    });

    // ---- left virtual joystick (steering) ----
    const wrap = document.createElement('div');
    wrap.className = 'joystick-wrap';
    Object.assign(wrap.style, {
      position: 'absolute',
      bottom: '70px',
      left: '40px',
      width: '150px',
      height: '150px',
      pointerEvents: 'none',
    });

    const track = document.createElement('div');
    track.className = 'joystick-track';
    Object.assign(track.style, {
      position: 'absolute',
      inset: '0',
      borderRadius: '50%',
      background: 'rgba(255, 255, 255, 0.10)',
      border: '2px solid rgba(255, 255, 255, 0.35)',
      backdropFilter: 'blur(4px)',
      touchAction: 'none',
    });

    const knob = document.createElement('div');
    knob.className = 'joystick-knob';
    Object.assign(knob.style, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: '60px',
      height: '60px',
      borderRadius: '50%',
      background: 'rgba(255, 255, 255, 0.55)',
      border: '2px solid #ffffff',
      transform: 'translate(-50%, -50%) translate(0, 0)',
      touchAction: 'none',
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.45)',
    });

    track.appendChild(knob);
    wrap.appendChild(track);
    this._el.appendChild(wrap);
    this._joystick = { wrap, track, knob };

    // ---- right side buttons ----
    const panel = document.createElement('div');
    panel.className = 'mobile-buttons';
    Object.assign(panel.style, {
      position: 'absolute',
      bottom: '40px',
      right: '40px',
      pointerEvents: 'none',
    });

    const specs = [
      { id: 'gearup', label: '\u25B2 Gear', action: 'gearup', type: 'momentary' },
      { id: 'camera', label: 'Camera', action: 'camera', type: 'momentary' },
      { id: 'reset', label: 'Reset', action: 'reset', type: 'momentary' },
      { id: 'handbrake', label: 'Handbrake', action: 'handbrake', type: 'toggle' },
      { id: 'brake', label: 'Brake', action: 'brake', type: 'momentary', wide: true },
      { id: 'accel', label: 'Accel', action: 'accel', type: 'momentary', wide: true, primary: true },
    ];
    specs.forEach((spec) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'mobile-btn-' + spec.id;
      btn.className = 'mobile-touch-btn'
        + (spec.primary ? ' mobile-touch-btn-primary' : '')
        + (spec.wide ? ' mobile-touch-btn-wide' : '');
      btn.textContent = spec.label;
      btn.dataset.action = spec.action;
      Object.assign(btn.style, {
        pointerEvents: 'auto',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      });
      panel.appendChild(btn);
      this._buttons[spec.id] = {
        el: btn, action: spec.action, type: spec.type, active: false,
      };
    });
    this._el.appendChild(panel);
  }

  _bindEvents() {
    const el = this._el;
    el.addEventListener('touchstart', this._bound.touchstart, { passive: false });
    el.addEventListener('touchmove', this._bound.touchmove, { passive: false });
    el.addEventListener('touchend', this._bound.touchend, { passive: false });
    el.addEventListener('touchcancel', this._bound.touchcancel, { passive: false });
    window.addEventListener('resize', this._bound.resize);
    window.addEventListener('orientationchange', this._bound.resize);
  }

  /* ---------- touch handling ---------- */

  _findButton(target) {
    let el = target;
    while (el && el !== this._el) {
      if (el.dataset && el.dataset.action && this._buttons[el.id]) {
        return this._buttons[el.id];
      }
      el = el.parentElement;
    }
    return null;
  }

  _isJoystickTarget(target) {
    let el = target;
    const j = this._joystick;
    if (!j) return false;
    while (el && el !== this._el) {
      if (el === j.track || el === j.knob) return true;
      el = el.parentElement;
    }
    return false;
  }

  _onTouchStart(e) {
    if (!this._enabled || !this._visible) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const btn = this._findButton(t.target);
      if (btn) {
        e.preventDefault();
        this._activePointers[t.identifier] = { el: btn.el, type: 'button' };
        this._activateButton(btn);
        continue;
      }
      if (this._isJoystickTarget(t.target)) {
        e.preventDefault();
        this._activePointers[t.identifier] = { el: 'joystick', type: 'joystick' };
        this._updateJoystick(t);
      }
    }
  }

  _onTouchMove(e) {
    if (!this._enabled) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const info = this._activePointers[t.identifier];
      if (!info || info.type !== 'joystick') continue;
      e.preventDefault();
      this._updateJoystick(t);
    }
  }

  _onTouchEnd(e) {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const info = this._activePointers[t.identifier];
      if (!info) continue;
      delete this._activePointers[t.identifier];
      if (info.type === 'button') {
        this._deactivateButton(info.el.id);
      } else if (info.type === 'joystick') {
        this._resetJoystick();
      }
    }
  }

  _activateButton(btn) {
    if (btn.active && btn.type !== 'toggle') return;
    btn.active = true;
    btn.el.classList.add('active');

    const Input = window.Game.Input;
    if (btn.action === 'accel' && Input && typeof Input.setTouchAccel === 'function') {
      Input.setTouchAccel(1);
    }
    if (btn.action === 'brake' && Input && typeof Input.setTouchBrake === 'function') {
      Input.setTouchBrake(1);
    }
    if (btn.action === 'handbrake') {
      this._handbrakeOn = !this._handbrakeOn;
      btn.el.classList.toggle('active', this._handbrakeOn);
      btn.active = this._handbrakeOn;
      if (this._onHandbrake) this._onHandbrake(this._handbrakeOn);
      return;
    }
    if (btn.action === 'gearup' && this._onGearUp) this._onGearUp();
    if (btn.action === 'geardown' && this._onGearDown) this._onGearDown();
    if (btn.action === 'camera' && this._onCycleCamera) this._onCycleCamera();
    if (btn.action === 'reset' && this._onReset) this._onReset();
  }

  _deactivateButton(id) {
    const btn = this._buttons[id];
    if (!btn) return;
    if (btn.action === 'handbrake') return; // toggle state stays until next tap
    btn.active = false;
    btn.el.classList.remove('active');
    const Input = window.Game.Input;
    if (btn.action === 'accel' && Input && typeof Input.setTouchAccel === 'function') {
      Input.setTouchAccel(0);
    }
    if (btn.action === 'brake' && Input && typeof Input.setTouchBrake === 'function') {
      Input.setTouchBrake(0);
    }
  }

  _updateJoystick(t) {
    const j = this._joystick;
    if (!j) return;
    const rect = j.track.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    const clamp = radius * 0.6; // knob travel limit
    let dx = t.clientX - cx;
    let dy = t.clientY - cy;
    const dist = Math.hypot(dx, dy);
    let steer = 0;
    if (dist > 10) { // deadzone
      const scale = Math.min(dist, clamp) / clamp;
      dx = (dx / dist) * clamp;
      steer = dx / clamp; // -1 .. 1
    }
    j.knob.style.transform = 'translate(-50%, -50%) translate(' + dx + 'px, ' + dy + 'px)';
    const Input = window.Game.Input;
    if (Input && typeof Input.setTouchSteer === 'function') {
      Input.setTouchSteer(steer);
    }
  }

  _resetJoystick() {
    const j = this._joystick;
    if (!j) return;
    j.knob.style.transform = 'translate(-50%, -50%) translate(0, 0)';
    const Input = window.Game.Input;
    if (Input && typeof Input.setTouchSteer === 'function') {
      Input.setTouchSteer(0);
    }
  }

  /* ---------- public API ---------- */

  /** Re-layout after screen size/orientation changes. */
  resize() {
    if (!this._el || !this._joystick) return this;
    const j = this._joystick;
    const hasJoystickPointer = Object.values(this._activePointers).some(
      (p) => p.type === 'joystick'
    );
    if (!hasJoystickPointer) {
      j.knob.style.transform = 'translate(-50%, -50%) translate(0, 0)';
    }
    return this;
  }

  show() { this._visible = true; if (this._el) this._el.style.display = 'flex'; return this; }
  hide() { this._visible = false; if (this._el) this._el.style.display = 'none'; return this; }
  isVisible() { return this._visible; }

  enable() { this._enabled = true; return this; }
  disable() {
    this._enabled = false;
    for (const id in this._buttons) this._deactivateButton(id);
    this._resetJoystick();
    return this;
  }
  isEnabled() { return this._enabled; }

  destroy() {
    this.disable();
    if (this._el && this._el.parentNode) this._el.parentNode.removeChild(this._el);
    this._el = null;
    this._joystick = null;
    this._buttons = {};
    window.removeEventListener('resize', this._bound.resize);
    window.removeEventListener('orientationchange', this._bound.resize);
  }
};
