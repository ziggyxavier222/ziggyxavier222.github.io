/* ==========================================================================
   Open World Driving Simulator - Firebase Saves
   Firestore game state persistence with localStorage fallback.
   Attached to window.Game.FirebaseSaves
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  var STORAGE_KEY = 'owd_game_save_v1';

  /**
   * FirebaseSaves - save/load game state.
   */
  window.Game.FirebaseSaves = {
    db: null,
    ready: false,
    offline: true,

    /**
     * Initialize Firestore (call after FirebaseAuth init).
     */
    init: function () {
      if (window.firebase && typeof window.firebase.firestore === 'function') {
        try {
          this.db = window.firebase.firestore();
          this.ready = true;
          this.offline = false;
          console.log('[FirebaseSaves] Firestore ready');
        } catch (e) {
          console.warn('[FirebaseSaves] Firestore unavailable, offline mode.', e);
          this._fallbackOffline();
        }
      } else {
        this._fallbackOffline();
      }
    },

    _fallbackOffline: function () {
      this.ready = true;
      this.offline = true;
      this.db = null;
    },

    /**
     * Save game state for a user.
     * state: { cash, xp, level, ownedVehicleIds, currentVehicle, customizations, unlocks }
     * @param {string} uid
     * @param {Object} state
     * @returns {Promise<void>}
     */
    saveGameState: function (uid, state) {
      if (!uid) return Promise.reject(new Error('No uid'));
      var payload = Object.assign({}, state, { updatedAt: new Date().toISOString() });

      // Always persist locally as backup
      this._localSave(uid, payload);

      if (this.ready && !this.offline && this.db) {
        return this.db.collection('saves').doc(uid).set(payload, { merge: true })
          .catch(function (e) { console.warn('[FirebaseSaves] save failed', e); });
      }
      return Promise.resolve();
    },

    /**
     * Load game state for a user.
     * @param {string} uid
     * @returns {Promise<Object|null>}
     */
    loadGameState: function (uid) {
      if (!uid) return Promise.resolve(null);
      if (this.ready && !this.offline && this.db) {
        return this.db.collection('saves').doc(uid).get()
          .then(function (doc) {
            if (doc.exists) return doc.data();
            return null;
          })
          .catch(function (e) {
            console.warn('[FirebaseSaves] load failed, using local.', e);
            return window.Game.FirebaseSaves._localLoad(uid);
          });
      }
      return Promise.resolve(this._localLoad(uid));
    },

    /**
     * Save a progression snapshot.
     * @param {string} uid
     * @param {Object} progress
     * @returns {Promise<void>}
     */
    saveProgress: function (uid, progress) {
      return this.saveGameState(uid, progress);
    },

    /* ---------------- localStorage fallback ---------------- */

    _localSave: function (uid, payload) {
      try {
        var all = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        all[uid] = payload;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
      } catch (e) {
        console.warn('[FirebaseSaves] localStorage save failed', e);
      }
    },

    _localLoad: function (uid) {
      try {
        var all = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        return all[uid] || null;
      } catch (e) {
        console.warn('[FirebaseSaves] localStorage load failed', e);
        return null;
      }
    },
  };
})();
