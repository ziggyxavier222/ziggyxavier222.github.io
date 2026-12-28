/* ==========================================================================
   Open World Driving Simulator - Police Pursuit
   Wanted levels, police AI pursuit, escape conditions. Attached to window.Game.Police
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Wanted level config
  var WANTED_CONFIG = [
    { level: 0, policeCount: 0, roadblock: false, cooldown: 0 },
    { level: 1, policeCount: 1, roadblock: false, cooldown: 8 },
    { level: 2, policeCount: 2, roadblock: false, cooldown: 10 },
    { level: 3, policeCount: 3, roadblock: true, cooldown: 12 },
    { level: 4, policeCount: 4, roadblock: true, cooldown: 15 },
    { level: 5, policeCount: 6, roadblock: true, cooldown: 20 },
  ];

  var ESCAPE_DISTANCE = 600; // world units to break pursuit
  var LOS_LOSE_TIME = 6; // seconds out of line of sight to cool down per level

  // Default spawn points (would be replaced by world/police spawn data)
  var DEFAULT_SPAWNS = [
    { x: 120, z: 40 },
    { x: -120, z: -40 },
    { x: 200, z: -150 },
  ];

  /**
   * Police - manages pursuit state and AI police units.
   */
  window.Game.Police = {
    active: false,
    wantedLevel: 0,
    wantedLevelTarget: 0,

    // Timers
    chaseTime: 0, // seconds in active pursuit
    losTimer: 0, // seconds without line of sight
    increaseTimer: 0, // seconds for reckless accumulation

    // Units
    units: [], // [{id, position:{x,z}, target, active, speed}]
    nextUnitId: 1,

    // Escape
    escapeDistance: ESCAPE_DISTANCE,
    escaped: false,

    // Callbacks
    onWantedChange: null,
    onPursuitStart: null,
    onPursuitEnd: null,
    onUnitSpawn: null,
    onRoadblock: null,

    /**
     * Start a pursuit.
     */
    startPursuit: function () {
      if (this.active) return;
      this.active = true;
      this.wantedLevel = Math.max(1, this.wantedLevel);
      this.chaseTime = 0;
      this.losTimer = 0;
      this.escaped = false;
      this._spawnUnits();
      if (typeof this.onPursuitStart === 'function') {
        this.onPursuitStart(this.wantedLevel);
      }
      this._notifyWanted();
      console.log('[Police] pursuit started, wanted level', this.wantedLevel);
    },

    /**
     * Update pursuit each frame.
     * @param {number} dt seconds
     * @param {Object|Array} playerPos - {x, z} or object with .position
     * @param {boolean} reckless - player driving recklessly / crashing near police
     */
    update: function (dt, playerPos, reckless) {
      if (!this.active) {
        // Passive wanted decay when not in pursuit
        if (this.wantedLevel > 0) {
          this.increaseTimer += dt;
          if (!reckless && this.increaseTimer > 5) {
            this._setWantedLevel(Math.max(0, this.wantedLevel - 1));
            this.increaseTimer = 0;
          }
        }
        return;
      }

      this.chaseTime += dt;

      // Normalize player position
      var pp = this._normalizePos(playerPos);
      if (!pp) return;

      // Reckless driving raises wanted level over time
      if (reckless) {
        this.increaseTimer += dt;
        var threshold = Math.max(2, 8 - this.wantedLevel * 1.5);
        if (this.increaseTimer > threshold) {
          this._setWantedLevel(Math.min(5, this.wantedLevel + 1));
          this.increaseTimer = 0;
        }
      } else {
        this.increaseTimer = 0;
      }

      // Line of sight check (simple distance-based proxy)
      var los = this._hasLineOfSight(pp);
      if (los) {
        this.losTimer = 0;
      } else {
        this.losTimer += dt;
      }

      // Escape conditions
      var distToNearest = this._distanceToNearestUnit(pp);
      if (distToNearest > this.escapeDistance) {
        this._endPursuit('escape-distance');
        return;
      }
      if (this.losTimer >= LOS_LOSE_TIME + this.wantedLevel) {
        this._endPursuit('lost-sight');
        return;
      }

      // Update units (simple intercept steering toward player)
      var cfg = WANTED_CONFIG[Math.min(5, this.wantedLevel)] || WANTED_CONFIG[5];
      this._ensureUnitCount(cfg.policeCount);
      this._updateUnits(dt, pp);

      // Roadblocks at high levels (chance per frame after chase has been going)
      if (cfg.roadblock && this.chaseTime > 10 && Math.random() < 0.02) {
        this._triggerRoadblock();
      }
    },

    /**
     * Check if pursuit is active.
     * @returns {boolean}
     */
    isActive: function () {
      return this.active;
    },

    /**
     * End the pursuit.
     * @param {string} reason
     * @private
     */
    _endPursuit: function (reason) {
      this.active = false;
      this.escaped = true;
      this.chaseTime = 0;
      this.losTimer = 0;
      // Wanted level cooldown: drop by 1 after escape
      this._setWantedLevel(Math.max(0, this.wantedLevel - 1));
      this.units = [];
      if (typeof this.onPursuitEnd === 'function') {
        this.onPursuitEnd(reason, this.wantedLevel);
      }
      console.log('[Police] pursuit ended:', reason);
    },

    /**
     * Set wanted level (0..5) and spawn/despawn units accordingly.
     * @param {number} level
     * @private
     */
    _setWantedLevel: function (level) {
      level = Math.min(5, Math.max(0, level));
      if (level === this.wantedLevel) return;
      this.wantedLevel = level;
      this._notifyWanted();
      if (level === 0 && this.active) {
        this._endPursuit('wanted-zero');
      } else if (level > 0 && !this.active) {
        this.startPursuit();
      } else {
        // Adjust unit count to match new level
        var cfg = WANTED_CONFIG[level];
        this._ensureUnitCount(cfg.policeCount);
      }
    },

    /**
     * Notify listeners of wanted level change.
     * @private
     */
    _notifyWanted: function () {
      if (typeof this.onWantedChange === 'function') {
        this.onWantedChange(this.wantedLevel);
      }
    },

    /**
     * Spawn initial police units.
     * @private
     */
    _spawnUnits: function () {
      var cfg = WANTED_CONFIG[Math.min(5, this.wantedLevel)] || WANTED_CONFIG[1];
      this._ensureUnitCount(cfg.policeCount);
    },

    /**
     * Ensure active unit count matches wanted level config.
     * @param {number} count
     * @private
     */
    _ensureUnitCount: function (count) {
      while (this.units.length < count) {
        var spawn = DEFAULT_SPAWNS[this.units.length % DEFAULT_SPAWNS.length];
        var unit = {
          id: 'police-' + this.nextUnitId++,
          position: { x: spawn.x, z: spawn.z },
          target: null,
          active: true,
          speed: 18 + Math.random() * 6,
        };
        this.units.push(unit);
        if (typeof this.onUnitSpawn === 'function') {
          this.onUnitSpawn(unit);
        }
      }
      while (this.units.length > count) {
        this.units.pop();
      }
    },

    /**
     * Simple intercept steering: each unit drives toward the player.
     * @param {number} dt
     * @param {Object} pp {x, z}
     * @private
     */
    _updateUnits: function (dt, pp) {
      this.units.forEach(function (unit) {
        if (!unit.active) return;
        var dx = pp.x - unit.position.x;
        var dz = pp.z - unit.position.z;
        var dist = Math.sqrt(dx * dx + dz * dz) || 1;
        unit.position.x += (dx / dist) * unit.speed * dt;
        unit.position.z += (dz / dist) * unit.speed * dt;
        unit.target = { x: pp.x, z: pp.z };
      });
    },

    /**
     * Distance from player to nearest police unit.
     * @param {Object} pp {x, z}
     * @returns {number}
     * @private
     */
    _distanceToNearestUnit: function (pp) {
      var min = Infinity;
      this.units.forEach(function (u) {
        var dx = pp.x - u.position.x;
        var dz = pp.z - u.position.z;
        var d = Math.sqrt(dx * dx + dz * dz);
        if (d < min) min = d;
      });
      return min === Infinity ? this.escapeDistance + 1 : min;
    },

    /**
     * Line of sight proxy: true if any unit is close to player.
     * @param {Object} pp {x, z}
     * @returns {boolean}
     * @private
     */
    _hasLineOfSight: function (pp) {
      return this._distanceToNearestUnit(pp) < 90;
    },

    /**
     * Normalize player position input to {x, z}.
     * @private
     */
    _normalizePos: function (playerPos) {
      if (!playerPos) return null;
      if (playerPos.x !== undefined && playerPos.z !== undefined) return playerPos;
      if (playerPos.position) return playerPos.position;
      return null;
    },

    /**
     * Trigger a roadblock (visual + gameplay blocker).
     * @private
     */
    _triggerRoadblock: function () {
      if (typeof this.onRoadblock === 'function') {
        this.onRoadblock();
      }
    },

    /**
     * Force end pursuit (player busted).
     */
    bust: function () {
      if (!this.active) return;
      this._endPursuit('busted');
    },

    /**
     * Get wanted level config for display.
     * @returns {Object}
     */
    getConfig: function () {
      return WANTED_CONFIG[Math.min(5, this.wantedLevel)] || WANTED_CONFIG[0];
    },
  };
})();
