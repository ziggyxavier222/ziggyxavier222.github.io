/**
 * responsive-ui.js - Mobile / desktop UI adaptation
 * Attached to window.Game.ResponsiveUI
 *
 * Toggles body classes so CSS can scale the HUD, minimap and buttons for
 * small screens:
 *   .is-mobile / .is-desktop   - breakpoint (default 768px)
 *   .is-landscape / .is-portrait - orientation
 *
 * Handles window resize and orientationchange, and dispatches
 * 'responsiveui:breakpoint' / 'responsiveui:orientation' CustomEvents on
 * window when the state flips (so MobileControls.resize / Engine.onResize
 * etc. can react).
 * Plain script file (no ES modules).
 */
window.Game = window.Game || {};

window.Game.ResponsiveUI = class ResponsiveUI {
  /**
   * @param {Object} [opts]
   * @param {number} [opts.breakpoint=768] max-width considered mobile
   * @param {HTMLElement} [opts.target=document.body] element classes toggle on
   */
  constructor(opts) {
    opts = opts || {};
    this._breakpoint = Number(opts.breakpoint) || 768;
    this._target = opts.target || document.body;
    this._isMobile = false;
    this._isLandscape = null;
    this._mq = null;
    this._omq = null;
    this._bound = {
      resize: () => this._check(),
      orientationchange: () => this._checkOrientation(),
    };
    this._initMedia();
    this._check();
    this._checkOrientation();
    window.addEventListener('resize', this._bound.resize);
    window.addEventListener('orientationchange', this._bound.orientationchange);
  }

  _initMedia() {
    if (!window.matchMedia) return;
    this._mq = window.matchMedia('(max-width: ' + this._breakpoint + 'px)');
    const onChange = (mq, fn) => {
      if (mq.addEventListener) mq.addEventListener('change', fn);
      else if (mq.addListener) mq.addListener(fn);
    };
    onChange(this._mq, () => this._check());
    this._omq = window.matchMedia('(orientation: landscape)');
    onChange(this._omq, () => this._checkOrientation());
  }

  _check() {
    const mobile = this._mq ? this._mq.matches : window.innerWidth <= this._breakpoint;
    const changed = mobile !== this._isMobile;
    this._isMobile = mobile;
    if (this._target) {
      this._target.classList.toggle('is-mobile', mobile);
      this._target.classList.toggle('is-desktop', !mobile);
    }
    if (changed) {
      this._fire('breakpoint', { isMobile: mobile, breakpoint: this._breakpoint });
    }
    return this;
  }

  _checkOrientation() {
    const landscape = this._omq ? this._omq.matches : window.innerWidth > window.innerHeight;
    const changed = landscape !== this._isLandscape;
    this._isLandscape = landscape;
    if (this._target) {
      this._target.classList.toggle('is-landscape', landscape);
      this._target.classList.toggle('is-portrait', !landscape);
    }
    if (changed) {
      this._fire('orientation', { isLandscape: landscape });
    }
    return this;
  }

  _fire(type, detail) {
    try {
      window.dispatchEvent(new CustomEvent('responsiveui:' + type, { detail, bubbles: true }));
    } catch (e) {}
  }

  /* ---------- public API ---------- */

  /** Re-evaluate breakpoint and orientation. */
  refresh() {
    this._check();
    this._checkOrientation();
    return this;
  }

  isMobile() { return this._isMobile; }
  isDesktop() { return !this._isMobile; }
  isLandscape() {
    if (this._isLandscape === null) return window.innerWidth > window.innerHeight;
    return this._isLandscape;
  }
  isPortrait() { return !this.isLandscape(); }
  getBreakpoint() { return this._breakpoint; }

  destroy() {
    window.removeEventListener('resize', this._bound.resize);
    window.removeEventListener('orientationchange', this._bound.orientationchange);
    if (this._mq) {
      try { this._mq.removeEventListener('change', this._check); } catch (e) {}
    }
    if (this._omq) {
      try { this._omq.removeEventListener('change', this._checkOrientation); } catch (e) {}
    }
    if (this._target) {
      this._target.classList.remove('is-mobile', 'is-desktop', 'is-landscape', 'is-portrait');
    }
  }
};
