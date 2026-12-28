/* ==========================================================================
   Open World Driving Simulator - UI Manager
   Panel visibility, text, notifications, loading, modals.
   Attached to window.Game.UI
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  /**
   * UI - manages visibility of all HTML panels by id.
   */
  window.Game.UI = {
    // Root elements
    container: null,
    backdrop: null,
    toastContainer: null,

    // Modal state
    modalResolver: null,

    /**
     * Initialize UI manager (call once DOM is ready).
     */
    init: function () {
      this.container = document.getElementById('game-container');
      this.backdrop = document.getElementById('ui-backdrop');
      this.toastContainer = document.getElementById('toast-container');
      if (!this.toastContainer) {
        this.toastContainer = this._createElement('div', {
          id: 'toast-container',
          className: 'ui-panel',
          style: {
            position: 'fixed',
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: '80',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            pointerEvents: 'none',
          },
        });
        document.body.appendChild(this.toastContainer);
      }
    },

    /**
     * Show a panel by id.
     * @param {string} id
     */
    showPanel: function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.classList.add('visible');
        el.classList.remove('hidden');
        el.style.display = el.style.display || 'flex';
      }
    },

    /**
     * Hide a panel by id.
     * @param {string} id
     */
    hidePanel: function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.classList.remove('visible');
        el.classList.add('hidden');
        el.style.display = 'none';
      }
    },

    /**
     * Show or hide a panel.
     * @param {string} id
     * @param {boolean} show
     */
    setPanel: function (id, show) {
      if (show) this.showPanel(id); else this.hidePanel(id);
    },

    /**
     * Set text content of an element by id.
     * @param {string} id
     * @param {string} text
     */
    setText: function (id, text) {
      var el = document.getElementById(id);
      if (el) el.textContent = text;
    },

    /**
     * Set inner HTML of an element by id.
     * @param {string} id
     * @param {string} html
     */
    setHTML: function (id, html) {
      var el = document.getElementById(id);
      if (el) el.innerHTML = html;
    },

    /**
     * Show a notification toast.
     * @param {string} msg
     * @param {Object} opts {type:'info'|'success'|'warning'|'danger', duration:3000}
     */
    showNotification: function (msg, opts) {
      opts = opts || {};
      var type = opts.type || 'info';
      var duration = opts.duration !== undefined ? opts.duration : 3500;

      var toast = this._createElement('div', {
        className: 'toast ' + type,
      });
      toast.textContent = msg;

      if (this.toastContainer) {
        this.toastContainer.appendChild(toast);
        // Force reflow so the animation plays
        /* eslint-disable no-unused-expressions */
        toast.offsetHeight;
        /* eslint-enable no-unused-expressions */
        toast.classList.add('visible');
      }

      var self = this;
      setTimeout(function () {
        toast.style.opacity = '0';
        setTimeout(function () {
          if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 250);
      }, duration);
    },

    /**
     * Show/hide a global loading indicator.
     * @param {boolean} isLoading
     */
    setLoading: function (isLoading) {
      var el = document.getElementById('ui-loading');
      if (!el) {
        el = this._createElement('div', {
          id: 'ui-loading',
          className: 'ui-panel visible',
          style: {
            position: 'fixed',
            inset: '0',
            zIndex: '100',
            background: 'rgba(5, 5, 8, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'column',
            gap: '12px',
          },
        });
        var spinner = this._createElement('div', {
          style: {
            width: '40px',
            height: '40px',
            border: '3px solid #1f2a44',
            borderTopColor: '#3b82f6',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          },
        });
        var txt = this._createElement('div', {
          style: { color: '#e8eaf6', fontSize: '14px', letterSpacing: '1px' },
        });
        txt.textContent = 'Loading...';
        el.appendChild(spinner);
        el.appendChild(txt);
        document.body.appendChild(el);
        var style = document.createElement('style');
        style.textContent = '@keyframes spin{to{transform:rotate(360deg)}}';
        document.head.appendChild(style);
      }
      el.style.display = isLoading ? 'flex' : 'none';
      if (isLoading) el.classList.add('visible'); else el.classList.remove('visible');
    },

    /**
     * Show a modal dialog. Returns a Promise resolved with true/false.
     * @param {Object} opts {title, message, confirmText, cancelText}
     * @returns {Promise<boolean>}
     */
    modal: function (opts) {
      var self = this;
      return new Promise(function (resolve) {
        opts = opts || {};
        var title = opts.title || 'Confirm';
        var message = opts.message || 'Are you sure?';
        var confirmText = opts.confirmText || 'Confirm';
        var cancelText = opts.cancelText || 'Cancel';

        var backdrop = self._createElement('div', { className: 'ui-backdrop visible' });
        var modal = self._createElement('div', { className: 'ui-modal visible' });

        var h2 = self._createElement('h2', {});
        h2.textContent = title;
        var p = self._createElement('p', {});
        p.textContent = message;

        var actions = self._createElement('div', { className: 'ui-actions' });

        var cancelBtn = self._createElement('button', { className: 'btn btn-outline' });
        cancelBtn.textContent = cancelText;
        var confirmBtn = self._createElement('button', { className: 'btn btn-primary' });
        confirmBtn.textContent = confirmText;

        function cleanup() {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          if (modal.parentNode) modal.parentNode.removeChild(modal);
          self.modalResolver = null;
        }

        cancelBtn.addEventListener('click', function () {
          cleanup();
          resolve(false);
        });
        confirmBtn.addEventListener('click', function () {
          cleanup();
          resolve(true);
        });
        backdrop.addEventListener('click', function () {
          cleanup();
          resolve(false);
        });

        actions.appendChild(cancelBtn);
        actions.appendChild(confirmBtn);
        modal.appendChild(h2);
        modal.appendChild(p);
        modal.appendChild(actions);

        if (self.backdrop && self.backdrop.parentNode) {
          self.backdrop.parentNode.insertBefore(backdrop, self.backdrop.nextSibling);
          self.backdrop.parentNode.insertBefore(modal, self.backdrop.nextSibling);
        } else {
          document.body.appendChild(backdrop);
          document.body.appendChild(modal);
        }
      });
    },

    /**
     * Create an element with attributes.
     * @private
     */
    _createElement: function (tag, attrs) {
      var el = document.createElement(tag);
      if (attrs) {
        Object.keys(attrs).forEach(function (key) {
          if (key === 'className') el.className = attrs[key];
          else if (key === 'style') {
            Object.keys(attrs.style).forEach(function (k) { el.style[k] = attrs.style[k]; });
          } else {
            el.setAttribute(key, attrs[key]);
          }
        });
      }
      return el;
    },
  };
})();
