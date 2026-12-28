/* ==========================================================================
   Open World Driving Simulator - Progression
   XP/levels, vehicle unlocks, achievements. Attached to window.Game.Progression
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // XP required per level: level N needs base * (N-1)^exponent
  var XP_BASE = 500;
  var XP_EXPONENT = 1.5;

  // Vehicles unlockable by level (id -> required level)
  var VEHICLE_UNLOCKS = {
    'sedan-stock': 1,
    'coupe-sport': 4,
    'muscle-classic': 7,
    'hatch-hot': 10,
    'suv-offroad': 13,
    'supercar-gt': 18,
    'drift-sr': 22,
    'hypercar': 30,
  };

  // Achievements
  var ACHIEVEMENTS = [
    { id: 'first-miles', name: 'First Miles', condition: 'Drive 1 km total', unlocked: false, xp: 50 },
    { id: 'speed-demon', name: 'Speed Demon', condition: 'Reach 250 km/h', unlocked: false, xp: 100 },
    { id: 'drift-king', name: 'Drift King', condition: 'Score 50,000 drift points', unlocked: false, xp: 150 },
    { id: 'clean-getaway', name: 'Clean Getaway', condition: 'Escape a level 5 pursuit', unlocked: false, xp: 200 },
    { id: 'collector', name: 'Collector', condition: 'Own 5 vehicles', unlocked: false, xp: 100 },
    { id: 'circuit-champ', name: 'Circuit Champ', condition: 'Win 10 circuit races', unlocked: false, xp: 150 },
    { id: 'perfect-park', name: 'Perfect Park', condition: 'Complete a parking challenge with no collisions', unlocked: false, xp: 50 },
  ];

  /**
   * Progression - XP, levels, unlocks, achievements.
   */
  window.Game.Progression = {
    xp: 0,
    level: 1,
    totalXpEarned: 0,

    // Persisted progress
    ownedVehicleIds: ['sedan-stock'],
    currentVehicleId: 'sedan-stock',
    unlocks: {}, // vehicleId -> required level

    achievements: [], // mutable copies of ACHIEVEMENTS

    // Callbacks
    onLevelUp: null,
    onUnlock: null,
    onAchievement: null,

    /**
     * Initialize progression (call after load).
     */
    init: function () {
      // Build unlock map
      this.unlocks = {};
      Object.keys(VEHICLE_UNLOCKS).forEach(function (vid) {
        this.unlocks[vid] = VEHICLE_UNLOCKS[vid];
      }, this);

      // Copy achievements so we can mutate unlocked state
      this.achievements = ACHIEVEMENTS.map(function (a) {
        return {
          id: a.id,
          name: a.name,
          condition: a.condition,
          unlocked: a.unlocked,
          xp: a.xp,
        };
      });

      this._recomputeLevel();
    },

    /**
     * Add XP and handle level ups.
     * @param {number} amt
     * @returns {Object|null} {level, oldLevel} if leveled up
     */
    addXP: function (amt) {
      if (!amt || amt <= 0) return null;
      var oldLevel = this.level;
      this.xp += amt;
      this.totalXpEarned += amt;
      this._recomputeLevel();

      if (this.level > oldLevel && typeof this.onLevelUp === 'function') {
        this.onLevelUp({ level: this.level, oldLevel: oldLevel });
      }
      this._checkAchievements();
      return this.level > oldLevel ? { level: this.level, oldLevel: oldLevel } : null;
    },

    /**
     * Recompute level from current xp.
     * @private
     */
    _recomputeLevel: function () {
      var level = 1;
      var needed = this.xpForLevel(level + 1);
      while (this.xp >= needed) {
        level += 1;
        needed = this.xpForLevel(level + 1);
      }
      this.level = level;
    },

    /**
     * XP required to reach a given level (from level 1).
     * @param {number} targetLevel
     * @returns {number}
     */
    xpForLevel: function (targetLevel) {
      if (targetLevel <= 1) return 0;
      return Math.floor(XP_BASE * Math.pow(targetLevel - 1, XP_EXPONENT));
    },

    /**
     * XP remaining until next level.
     * @returns {number}
     */
    nextLevelXP: function () {
      var needed = this.xpForLevel(this.level + 1);
      return Math.max(0, needed - this.xp);
    },

    /**
     * Progress fraction toward next level (0..1).
     * @returns {number}
     */
    progressToNext: function () {
      var needed = this.xpForLevel(this.level + 1);
      var prev = this.xpForLevel(this.level);
      var range = needed - prev;
      if (range <= 0) return 1;
      return Math.min(1, Math.max(0, (this.xp - prev) / range));
    },

    /**
     * Check if a vehicle is unlocked at current level.
     * @param {string} vehicleId
     * @returns {boolean}
     */
    isUnlocked: function (vehicleId) {
      var req = this.unlocks[vehicleId];
      return req !== undefined && this.level >= req;
    },

    /**
     * Unlock a vehicle (grant ownership).
     * @param {string} vehicleId
     * @returns {boolean}
     */
    unlockVehicle: function (vehicleId) {
      if (this.ownedVehicleIds.indexOf(vehicleId) !== -1) return false;
      if (!this.isUnlocked(vehicleId)) return false;
      this.ownedVehicleIds.push(vehicleId);
      if (typeof this.onUnlock === 'function') {
        this.onUnlock(vehicleId);
      }
      this._checkAchievements();
      return true;
    },

    /**
     * Set current / equipped vehicle.
     * @param {string} vehicleId
     */
    setCurrentVehicle: function (vehicleId) {
      if (this.ownedVehicleIds.indexOf(vehicleId) === -1) return;
      this.currentVehicleId = vehicleId;
    },

    /**
     * Check achievement conditions against current state.
     * @private
     */
    _checkAchievements: function () {
      // Collector: owning 5 vehicles
      var collector = this.achievements.find(function (a) { return a.id === 'collector'; });
      if (collector && !collector.unlocked && this.ownedVehicleIds.length >= 5) {
        this._award(collector);
      }
    },

    /**
     * Award an achievement (grant XP).
     * @param {Object} ach
     * @private
     */
    _award: function (ach) {
      ach.unlocked = true;
      this.addXP(ach.xp || 0);
      if (typeof this.onAchievement === 'function') {
        this.onAchievement(ach);
      }
    },

    /**
     * Mark an achievement as manually completed (called by game systems).
     * @param {string} id
     */
    completeAchievement: function (id) {
      var ach = this.achievements.find(function (a) { return a.id === id; });
      if (ach && !ach.unlocked) {
        this._award(ach);
      }
    },

    /**
     * Serialize progression state for saving.
     * @returns {Object}
     */
    serialize: function () {
      return {
        xp: this.xp,
        level: this.level,
        totalXpEarned: this.totalXpEarned,
        ownedVehicleIds: this.ownedVehicleIds.slice(),
        currentVehicleId: this.currentVehicleId,
        unlocks: Object.assign({}, this.unlocks),
        achievements: this.achievements.map(function (a) {
          return { id: a.id, unlocked: a.unlocked };
        }),
      };
    },

    /**
     * Load progression from serialized state.
     * @param {Object} data
     */
    deserialize: function (data) {
      if (!data) return;
      this.xp = data.xp || 0;
      this.totalXpEarned = data.totalXpEarned || 0;
      this.level = data.level || 1;
      this.ownedVehicleIds = data.ownedVehicleIds || ['sedan-stock'];
      this.currentVehicleId = data.currentVehicleId || 'sedan-stock';
      this.unlocks = data.unlocks || {};
      if (data.achievements) {
        data.achievements.forEach(function (saved) {
          var ach = this.achievements.find(function (a) { return a.id === saved.id; });
          if (ach) ach.unlocked = !!saved.unlocked;
        }, this);
      }
      this._recomputeLevel();
    },
  };

  // Expose definitions for UI/garage to read
  window.Game.Progression.VEHICLE_UNLOCKS = VEHICLE_UNLOCKS;
  window.Game.Progression.ACHIEVEMENTS = ACHIEVEMENTS;
})();
