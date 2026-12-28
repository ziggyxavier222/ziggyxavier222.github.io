/* ==========================================================================
   Open World Driving Simulator - Firebase Leaderboards
   Firestore leaderboards with local array fallback.
   Attached to window.Game.FirebaseLeaderboards
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Local fallback leaderboards: mode -> [{uid, displayName, score, date}]
  var LOCAL_BOARDS = {};

  /**
   * FirebaseLeaderboards - submit and fetch top scores.
   */
  window.Game.FirebaseLeaderboards = {
    db: null,
    ready: false,
    offline: true,

    /**
     * Initialize (call after FirebaseAuth init).
     */
    init: function () {
      if (window.firebase && typeof window.firebase.firestore === 'function') {
        try {
          this.db = window.firebase.firestore();
          this.ready = true;
          this.offline = false;
          console.log('[FirebaseLeaderboards] Firestore ready');
        } catch (e) {
          console.warn('[FirebaseLeaderboards] Firestore unavailable, local fallback.', e);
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
     * Submit a score for a mode.
     * @param {string} mode
     * @param {number} score
     * @param {Object} user { uid, displayName }
     * @returns {Promise<void>}
     */
    submitScore: function (mode, score, user) {
      var entry = {
        mode: mode,
        uid: (user && user.uid) ? user.uid : 'local',
        displayName: (user && user.displayName) ? user.displayName : 'Player',
        score: score,
        date: new Date().toISOString(),
      };

      // Local fallback always
      this._localSubmit(mode, entry);

      if (this.ready && !this.offline && this.db) {
        return this.db.collection('leaderboards').add(entry)
          .catch(function (e) { console.warn('[FirebaseLeaderboards] submit failed', e); });
      }
      return Promise.resolve();
    },

    /**
     * Get top scores for a mode.
     * @param {string} mode
     * @param {number} limit
     * @returns {Promise<Array>}
     */
    getTop: function (mode, limit) {
      limit = limit || 10;
      if (this.ready && !this.offline && this.db) {
        return this.db.collection('leaderboards')
          .where('mode', '==', mode)
          .orderBy('score', 'desc')
          .limit(limit)
          .get()
          .then(function (snap) {
            var out = [];
            snap.forEach(function (doc) { out.push(doc.data()); });
            return out;
          })
          .catch(function (e) {
            console.warn('[FirebaseLeaderboards] getTop failed, using local.', e);
            return window.Game.FirebaseLeaderboards._localTop(mode, limit);
          });
      }
      return Promise.resolve(this._localTop(mode, limit));
    },

    /* ---------------- local fallback ---------------- */

    _localSubmit: function (mode, entry) {
      if (!LOCAL_BOARDS[mode]) LOCAL_BOARDS[mode] = [];
      LOCAL_BOARDS[mode].push(entry);
      LOCAL_BOARDS[mode].sort(function (a, b) { return b.score - a.score; });
      if (LOCAL_BOARDS[mode].length > 100) LOCAL_BOARDS[mode].length = 100;
    },

    _localTop: function (mode, limit) {
      var board = LOCAL_BOARDS[mode] || [];
      return board.slice(0, limit);
    },
  };
})();
