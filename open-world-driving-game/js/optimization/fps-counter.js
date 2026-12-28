/**
 * fps-counter.js - On-screen FPS overlay
 * Attached to window.Game.FPSCounter
 *
 * Creates a small overlay element (#fps-counter), measures frames per second
 * using requestAnimationFrame timestamps, and updates the text every 0.5s.
 * Colour coding: green > 45 fps, yellow 30-45 fps, red < 30 fps.
 * Plain script file (no ES modules). Relies on nothing but the DOM.
 */
window.Game = window.Game || {};

window.Game.FPSCounter = class FPSCounter {
  /**
   * @param {Object} [opts]
   * @param {string|HTMLElement} [opts.container] element or id to attach into
   * @param {boolean} [opts.visible=true] initial visibility
   * @param {number} [opts.updateInterval=0.5] seconds between text refreshes
   */
  constructor(opts) {
    opts = opts || {};
    this._el = null;
    this._container = null;
    this._visible = opts.visible !== false;
    this._updateInterval = Math.max(0.1, Number(opts.updateInterval) || 0.5);

    this._frameCount = 0;
    this._lastTime = performance.now();
    this._lastUpdate = this._lastTime;
    this._fps = 0;
    this._running = false;
    this._raf = null;

    if (opts.container) this.attachTo(opts.container);
    if (this._visible) this.show(); else this.hide();
  }

  /* ---------- element ---------- */

  _ensureElement() {
    if (this._el) return this._el;
    const el = document.createElement('div');
    el.id = 'fps-counter';
    el.className = 'fps-counter';
    el.textContent = 'FPS: --';
    Object.assign(el.style, {
      position: 'fixed',
      top: '10px',
      right: '10px',
      zIndex: '1000',
      padding: '6px 10px',
      borderRadius: '6px',
      background: 'rgba(5, 5, 8, 0.65)',
      color: '#e8eaf6',
      fontFamily: 'SF Mono, Menlo, Consolas, monospace',
      fontSize: '13px',
      fontWeight: '700',
      lineHeight: '1',
      pointerEvents: 'none',
      userSelect: 'none',
      whiteSpace: 'nowrap',
      display: this._visible ? 'block' : 'none',
    });
    document.body.appendChild(el);
    this._el = el;
    return el;
  }

  /**
   * Attach (or re-attach) the counter to a container element or element id.
   * Falls back to document.body.
   */
  attachTo(container) {
    this._ensureElement();
    let target = document.body;
    if (container) {
      target = typeof container === 'string' ? document.getElementById(container) : container;
      if (!(target instanceof HTMLElement)) target = document.body;
    }
    if (this._el.parentNode) this._el.parentNode.removeChild(this._el);
    target.appendChild(this._el);
    this._container = target;
    this._el.style.display = this._visible ? 'block' : 'none';
    return this;
  }

  /* ---------- measurement ---------- */

  /** Start the requestAnimationFrame measurement loop. */
  start() {
    if (this._running) return this;
    this._running = true;
    this._lastTime = performance.now();
    this._lastUpdate = this._lastTime;
    this._frameCount = 0;

    const loop = () => {
      if (!this._running) return;
      const now = performance.now();
      this._frameCount++;

      if (now - this._lastUpdate >= this._updateInterval * 1000) {
        const dt = (now - this._lastUpdate) / 1000 || 0.001;
        this._fps = this._frameCount / dt;
        this._updateText();
        this._frameCount = 0;
        this._lastUpdate = now;
      }
      this._lastTime = now;
      this._raf = requestAnimationFrame(loop);
    };

    this._raf = requestAnimationFrame(loop);
    return this;
  }

  /** Stop the measurement loop. */
  stop() {
    this._running = false;
    if (this._raf !== null) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
    }
    return this;
  }

  _updateText() {
    if (!this._el) return;
    const fps = Math.round(this._fps);
    this._el.textContent = 'FPS: ' + fps;
    if (fps > 45) this._el.style.color = '#10b981';   // green
    else if (fps >= 30) this._el.style.color = '#f59e0b'; // yellow
    else this._el.style.color = '#ef4444';             // red
  }

  /* ---------- visibility ---------- */

  /**
   * Show or hide the overlay. With no argument, toggles current state.
   * @param {boolean} [show]
   */
  toggle(show) {
    if (show === undefined) show = !this._visible;
    this._visible = Boolean(show);
    this._ensureElement();
    this._el.style.display = this._visible ? 'block' : 'none';
    return this;
  }

  show() { return this.toggle(true); }
  hide() { return this.toggle(false); }

  isVisible() { return this._visible; }
  getFPS() { return this._fps; }
  getElement() { return this._el; }

  dispose() {
    this.stop();
    if (this._el && this._el.parentNode) this._el.parentNode.removeChild(this._el);
    this._el = null;
    this._container = null;
  }
};
