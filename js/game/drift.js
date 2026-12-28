/* ==========================================================================
   Open World Driving Simulator - Drift
   Drift zones, scoring, combos, tandem rival. Attached to window.Game.Drift
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Scoring constants
  var SCORE_SCALE = 0.01; // scales angle * speed * dt into readable points
  var COMBO_BASE = 1.0;
  var COMBO_MAX = 4.0;
  var COMBO_BUILD_RATE = 0.4; // combo per second of sustained drift

  // Default zone template
  function defaultZone() {
    return {
      id: 'drift-1',
      name: 'Downtown Corner',
      center: { x: 0, z: 0 },
      radius: 40,
      targetAngle: 25, // degrees
      highScore: 0,
    };
  }

  /**
   * Drift - manages drift scoring in a zone.
   */
  window.Game.Drift = {
    active: false,
    zone: null,

    // Session state
    score: 0,
    combo: COMBO_BASE,
    comboTime: 0, // seconds drifting in current combo
    isDrifting: false,
    driftAngle: 0, // degrees
    speedKmh: 0,
    duration: 0, // total drift time in session (seconds)

    // Tandem rival / ghost benchmark
    rival: null,
    rivalScore: 0,

    // High score board (local)
    highScores: [], // [{zoneId, score, date}]

    // Callbacks
    onScoreUpdate: null,
    onComboChange: null,
    onZoneEnter: null,
    onZoneExit: null,

    /**
     * Start a drift session in a zone.
     * @param {Object} zone
     */
    start: function (zone) {
      this.stop();
      this.zone = zone || defaultZone();
      this.active = true;
      this.score = 0;
      this.combo = COMBO_BASE;
      this.comboTime = 0;
      this.isDrifting = false;
      this.driftAngle = 0;
      this.speedKmh = 0;
      this.duration = 0;
      this.rivalScore = 0;
      if (typeof this.onZoneEnter === 'function') {
        this.onZoneEnter(this.zone);
      }
      console.log('[Drift] zone started:', this.zone.name);
    },

    /**
     * Update drift scoring each frame.
     * Score = driftAngle * speedKmh * dt * combo * scale, accumulated over time.
     * @param {number} dt seconds
     * @param {Object} vehicle - {speedKmh, driftAngle, isDrifting, position:{x,z}}
     */
    update: function (dt, vehicle) {
      if (!this.active || !this.zone) return;

      var speed = vehicle && vehicle.speedKmh !== undefined ? vehicle.speedKmh : 0;
      var angle = vehicle && vehicle.driftAngle !== undefined ? Math.abs(vehicle.driftAngle) : 0;
      var drifting = vehicle && vehicle.isDrifting !== undefined ? vehicle.isDrifting : false;

      this.speedKmh = speed;
      this.driftAngle = angle;

      // Determine if inside zone (simple distance check)
      var inZone = true;
      if (vehicle && vehicle.position && this.zone.center) {
        var dx = vehicle.position.x - this.zone.center.x;
        var dz = vehicle.position.z - this.zone.center.z;
        var r = this.zone.radius || 40;
        inZone = dx * dx + dz * dz <= r * r;
      }

      if (!inZone) drifting = false;

      var wasDrifting = this.isDrifting;
      // Count as drifting only when angle and speed exceed thresholds
      this.isDrifting = drifting && angle > 8 && speed > 15;

      if (this.isDrifting && !wasDrifting) {
        // Just began drifting: reset combo for this streak
        this.comboTime = 0;
        this.combo = COMBO_BASE;
      }

      if (this.isDrifting) {
        this.duration += dt;
        this.comboTime += dt;
        // Build combo over time while drifting, capped
        this.combo = Math.min(COMBO_MAX, COMBO_BASE + this.comboTime * COMBO_BUILD_RATE);

        // Score increment: angle * speed * dt * combo * scale
        var points = angle * speed * dt * this.combo * SCORE_SCALE;
        this.score += points;

        // Tandem AI rival/ghost gains score as a benchmark
        this.rivalScore += speed * dt * 0.05 * (this.rival ? 1 : 0.6);
      } else if (wasDrifting && !this.isDrifting) {
        // Grip regained: reset combo
        this.combo = COMBO_BASE;
        this.comboTime = 0;
      }

      if (typeof this.onScoreUpdate === 'function') {
        this.onScoreUpdate({
          score: this.getScore(),
          combo: this.combo,
          angle: this.driftAngle,
          speed: this.speedKmh,
          drifting: this.isDrifting,
        });
      }
      if (typeof this.onComboChange === 'function' && this.isDrifting !== wasDrifting) {
        this.onComboChange(this.combo, this.isDrifting);
      }
    },

    /**
     * Get current session score (floored integer).
     * @returns {number}
     */
    getScore: function () {
      return Math.floor(this.score);
    },

    /**
     * Get rival benchmark score.
     * @returns {number}
     */
    getRivalScore: function () {
      return Math.floor(this.rivalScore);
    },

    /**
     * Set a tandem rival target score.
     * @param {Object} rival - {name, score}
     */
    setRival: function (rival) {
      this.rival = rival || null;
      this.rivalScore = rival && rival.score !== undefined ? rival.score : 0;
    },

    /**
     * End the drift session and record high score.
     */
    stop: function () {
      if (!this.active) return;
      this._recordHighScore();
      this.active = false;
      this.zone = null;
      if (typeof this.onZoneExit === 'function') {
        this.onZoneExit(this.getScore());
      }
    },

    /**
     * Record high score for the current zone.
     * @private
     */
    _recordHighScore: function () {
      if (!this.zone) return;
      var score = this.getScore();
      var now = new Date().toISOString();
      var existing = this.highScores.find(function (h) { return h.zoneId === this.zone.id; }, this);
      if (existing) {
        if (score > existing.score) {
          existing.score = score;
          existing.date = now;
        }
      } else {
        this.highScores.push({ zoneId: this.zone.id, score: score, date: now });
      }
      this.highScores.sort(function (a, b) { return b.score - a.score; });
      if (this.highScores.length > 50) this.highScores.length = 50;
      this.zone.highScore = Math.max(this.zone.highScore || 0, score);
    },

    /**
     * Get top scores for a zone (or all zones).
     * @param {string} zoneId
     * @returns {Array}
     */
    getHighScores: function (zoneId) {
      if (zoneId) {
        return this.highScores.filter(function (h) { return h.zoneId === zoneId; });
      }
      return this.highScores.slice();
    },

    /**
     * Get the zone high score.
     * @returns {number}
     */
    getZoneHighScore: function () {
      return this.zone ? (this.zone.highScore || 0) : 0;
    },
  };
})();
