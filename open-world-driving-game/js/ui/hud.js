/* ==========================================================================
   Open World Driving Simulator - HUD
   Speedometer, RPM, gear, objective, stats, race info.
   Attached to window.Game.HUD
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Needle rotation range (degrees): -135 (0) to +135 (max speed)
  var NEEDLE_MIN = -135;
  var NEEDLE_MAX = 135;
  var MAX_SPEED_KMH = 280;
  var MAX_RPM = 9000;

  /**
   * HUD - in-game heads-up display.
   */
  window.Game.HUD = {
    // Element refs
    elSpeedValue: null,
    elSpeedUnit: null,
    elNeedle: null,
    elRpmFill: null,
    elRpmNumber: null,
    elGear: null,
    elGearChip: null,
    elObjective: null,
    elObjectiveBanner: null,
    elCash: null,
    elXp: null,
    elRaceInfo: null,
    elRaceLabel: null,
    elRaceValue: null,
    elCountdown: null,

    // Smoothing state
    visible: true,
    currentSpeed: 0,
    targetSpeed: 0,
    currentRpm: 0,
    targetRpm: 0,
    currentGear: 'N',

    /**
     * Initialize HUD (call once DOM ready).
     */
    init: function () {
      this.elSpeedValue = document.getElementById('hud-speed-value');
      this.elSpeedUnit = document.getElementById('hud-speed-unit');
      this.elNeedle = document.getElementById('hud-needle');
      this.elRpmFill = document.getElementById('hud-rpm-fill');
      this.elRpmNumber = document.getElementById('hud-rpm-number');
      this.elGear = document.getElementById('hud-gear');
      this.elGearChip = document.getElementById('hud-gear-chip');
      this.elObjective = document.getElementById('objective-text');
      this.elObjectiveBanner = document.getElementById('objective-banner');
      this.elCash = document.getElementById('hud-cash');
      this.elXp = document.getElementById('hud-xp');
      this.elRaceInfo = document.getElementById('race-info');
      this.elRaceLabel = document.getElementById('race-label');
      this.elRaceValue = document.getElementById('race-value');
      this.elCountdown = document.getElementById('countdown');
    },

    /**
     * Set HUD visibility.
     * @param {boolean} visible
     */
    setVisible: function (visible) {
      this.visible = !!visible;
      var ids = ['hud', 'player-stats', 'objective-banner', 'race-info'];
      ids.forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.style.display = visible ? 'flex' : 'none';
      });
    },

    /**
     * Update HUD each frame.
     * @param {number} dt seconds
     * @param {Object} vehicle - {speedKmh, rpm, gear, position}
     * @param {Object} modeData - {objective, cash, xp, race:{label,value}}
     */
    update: function (dt, vehicle, modeData) {
      if (!this.visible) return;
      modeData = modeData || {};

      // Smooth speed
      var speed = vehicle && vehicle.speedKmh !== undefined ? vehicle.speedKmh : 0;
      this.targetSpeed = speed;
      this.currentSpeed += (this.targetSpeed - this.currentSpeed) * Math.min(1, dt * 10);
      var speedKmh = Math.round(this.currentSpeed);

      // Smooth RPM
      var rpm = vehicle && vehicle.rpm !== undefined ? vehicle.rpm : 0;
      this.targetRpm = rpm;
      this.currentRpm += (this.targetRpm - this.currentRpm) * Math.min(1, dt * 12);
      var rpmValue = Math.round(this.currentRpm);

      // Gear
      var gear = vehicle && vehicle.gear !== undefined ? vehicle.gear : 'N';
      if (gear !== this.currentGear) {
        this.currentGear = gear;
        this._renderGear();
      }

      // Speed text + analog needle
      if (this.elSpeedValue) this.elSpeedValue.textContent = speedKmh;
      if (this.elSpeedUnit) this.elSpeedUnit.textContent = 'km/h';
      this._renderNeedle(speedKmh);

      // RPM bar + number
      var rpmPct = Math.min(1, Math.max(0, rpmValue / MAX_RPM));
      if (this.elRpmFill) this.elRpmFill.style.width = (rpmPct * 100) + '%';
      if (this.elRpmNumber) this.elRpmNumber.textContent = rpmValue;
      if (this.elRpmFill) {
        if (rpmPct > 0.9) {
          this.elRpmFill.style.background = 'linear-gradient(90deg, #ef4444, #fb7185)';
        } else {
          this.elRpmFill.style.background = 'linear-gradient(90deg, #3b82f6, #60a5fa)';
        }
      }

      // Objective banner
      if (modeData.objective && this.elObjective) {
        this.elObjective.textContent = modeData.objective;
        if (this.elObjectiveBanner) {
          this.elObjectiveBanner.classList.add('visible');
        }
      }

      // Cash / XP
      if (modeData.cash !== undefined && this.elCash) {
        this.elCash.textContent = '$' + Math.round(modeData.cash);
      }
      if (modeData.xp !== undefined && this.elXp) {
        this.elXp.textContent = 'XP ' + Math.round(modeData.xp);
      }

      // Race lap / time pill
      if (modeData.race) {
        this._showRaceInfo(true);
        if (this.elRaceLabel) this.elRaceLabel.textContent = modeData.race.label || 'LAP';
        if (this.elRaceValue) this.elRaceValue.textContent = modeData.race.value || '';
      } else {
        this._showRaceInfo(false);
      }
    },

    /**
     * Render gear text + chip styling.
     * @private
     */
    _renderGear: function () {
      var g = this.currentGear;
      var display = g === 0 ? 'R' : (g === 'N' ? 'N' : g);
      if (this.elGear) this.elGear.textContent = display;
      if (this.elGearChip) {
        this.elGearChip.textContent = display;
        if (g === 0) {
          this.elGearChip.classList.add('reverse');
        } else {
          this.elGearChip.classList.remove('reverse');
        }
      }
    },

    /**
     * Rotate speedometer needle based on speed.
     * @param {number} speedKmh
     * @private
     */
    _renderNeedle: function (speedKmh) {
      if (!this.elNeedle) return;
      var pct = Math.min(1, Math.max(0, speedKmh / MAX_SPEED_KMH));
      var deg = NEEDLE_MIN + pct * (NEEDLE_MAX - NEEDLE_MIN);
      this.elNeedle.style.transform = 'translateX(-50%) rotate(' + deg + 'deg)';
    },

    /**
     * Show/hide race lap/time pill.
     * @param {boolean} show
     * @private
     */
    _showRaceInfo: function (show) {
      if (this.elRaceInfo) {
        this.elRaceInfo.classList.toggle('visible', show);
        this.elRaceInfo.style.display = show ? 'flex' : 'none';
      }
    },

    /**
     * Set countdown display text (called by Racing).
     * @param {string|number|null} text
     */
    setCountdown: function (text) {
      if (this.elCountdown) {
        var show = text !== null && text !== undefined;
        this.elCountdown.textContent = text;
        this.elCountdown.classList.toggle('visible', show);
        this.elCountdown.style.display = show ? 'block' : 'none';
      }
    },
  };
})();
