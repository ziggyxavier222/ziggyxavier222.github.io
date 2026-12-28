/* ==========================================================================
   Open World Driving Simulator - Main Menu
   Play (Free Roam) / Garage / Map / Settings / Profile / Quit.
   Attached to window.Game.MainMenu
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  /**
   * MainMenu - main menu panel controller.
   */
  window.Game.MainMenu = {
    element: null,

    // Callbacks set by the state machine / game core
    onPlay: null,
    onGarage: null,
    onMap: null,
    onSettings: null,
    onProfile: null,
    onQuit: null,

    /**
     * Initialize menu (call once DOM ready).
     */
    init: function () {
      this.element = document.getElementById('main-menu');
      if (!this.element) {
        console.warn('[MainMenu] #main-menu element not found');
        return;
      }
      this._bindButtons();
    },

    /**
     * Bind menu buttons to callbacks.
     * @private
     */
    _bindButtons: function () {
      var self = this;
      var bind = function (id, cbName) {
        var btn = document.getElementById(id);
        if (btn) {
          btn.addEventListener('click', function () {
            if (typeof self[cbName] === 'function') self[cbName]();
          });
        }
      };
      bind('btn-menu-play', 'onPlay');
      bind('btn-menu-garage', 'onGarage');
      bind('btn-menu-map', 'onMap');
      bind('btn-menu-settings', 'onSettings');
      bind('btn-menu-profile', 'onProfile');
      bind('btn-menu-quit', 'onQuit');
    },

    /**
     * Show the main menu.
     */
    open: function () {
      if (this.element) {
        this.element.classList.add('visible');
        this.element.classList.remove('hidden');
        this.element.style.display = 'flex';
      }
    },

    /**
     * Hide the main menu.
     */
    close: function () {
      if (this.element) {
        this.element.classList.remove('visible');
        this.element.classList.add('hidden');
        this.element.style.display = 'none';
      }
    },
  };
})();
