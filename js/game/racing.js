/* ==========================================================================
   Open World Driving Simulator - Racing
   Street / circuit / drag / highway races. Attached to window.Game.Racing
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Race states
  var STATE = {
    COUNTDOWN: 'countdown',
    ACTIVE: 'active',
    FINISHED: 'finished',
  };

  // Default race definition template
  function defaultRaceDef() {
    return {
      id: 'race-1',
      name: 'City Sprint',
      type: 'street', // street | circuit | drag | highway
      laps: 3,
      checkpoints: [], // [{x, z, radius?}, ...] in world space
      reward: { cash: 500, xp: 150 },
    };
  }

  /**
   * Racing - manages a single race session.
   */
  window.Game.Racing = {
    state: STATE.COUNTDOWN,
    raceDef: null,

    // Countdown
    countdown: 3,
    countdownTimer: 0,

    // Timing
    startTime: 0,
    lapTimes: [], // per-lap times for the player
    bestLap: null,
    currentLap: 0,
    totalLaps: 0,

    // Checkpoint progress
    currentCheckpointIndex: 0,
    checkpointsPassed: 0,

    // Results
    positions: [], // [{vehicleId, position, laps, time, finished}]
    leaderboard: [], // sorted array of results
    finished: false,

    // Callbacks (wired by main game loop / UI)
    onCountdownTick: null,
    onLapComplete: null,
    onRaceFinish: null,
    onCheckpointPass: null,

    /**
     * Start a race.
     * @param {Object} raceDef
     */
    start: function (raceDef) {
      this.raceDef = raceDef || defaultRaceDef();
      this.state = STATE.COUNTDOWN;
      this.countdown = 3;
      this.countdownTimer = 0;
      this.startTime = performance.now();
      this.lapTimes = [];
      this.bestLap = null;
      this.currentLap = 1;
      this.totalLaps = Math.max(1, this.raceDef.laps || 1);
      this.currentCheckpointIndex = 0;
      this.checkpointsPassed = 0;
      this.positions = [];
      this.leaderboard = [];
      this.finished = false;

      if (typeof this.onCountdownTick === 'function') {
        this.onCountdownTick(this.countdown);
      }
      console.log('[Racing] race started:', this.raceDef.name);
    },

    /**
     * Update race logic each frame.
     * @param {number} dt seconds
     * @param {Object} playerVehicle - {position:{x,z}, id}
     */
    update: function (dt, playerVehicle) {
      if (this.state === STATE.FINISHED) return;

      if (this.state === STATE.COUNTDOWN) {
        this.countdownTimer += dt;
        if (this.countdownTimer >= 1) {
          this.countdownTimer = 0;
          this.countdown -= 1;
          if (this.countdown <= 0) {
            this.state = STATE.ACTIVE;
            this.countdown = 0;
            this.startTime = performance.now();
            if (typeof this.onCountdownTick === 'function') {
              this.onCountdownTick('GO');
            }
          } else {
            if (typeof this.onCountdownTick === 'function') {
              this.onCountdownTick(this.countdown);
            }
          }
        }
        return;
      }

      // Active race: track checkpoints & laps
      if (playerVehicle && this.raceDef.checkpoints && this.raceDef.checkpoints.length) {
        this._updateCheckpoints(playerVehicle);
      }

      // Update finishing positions
      this._updatePositions(playerVehicle);

      // Check finish condition (circuit / street / highway)
      if (
        this.raceDef.type !== 'drag' &&
        this.currentLap > this.totalLaps &&
        !this.finished
      ) {
        this.finish();
      }
    },

    /**
     * Internal: advance checkpoint/lap progress for the player.
     * @private
     */
    _updateCheckpoints: function (vehicle) {
      var cps = this.raceDef.checkpoints;
      var cp = cps[this.currentCheckpointIndex];
      if (!cp) return;

      var pos = vehicle.position || (vehicle.mesh ? vehicle.mesh.position : null);
      if (!pos) return;

      var dx = pos.x - cp.x;
      var dz = pos.z - cp.z;
      var distSq = dx * dx + dz * dz;
      var radius = cp.radius || 12;
      if (distSq <= radius * radius) {
        this.checkpointsPassed += 1;
        if (typeof this.onCheckpointPass === 'function') {
          this.onCheckpointPass(this.currentCheckpointIndex + 1, cps.length);
        }

        this.currentCheckpointIndex += 1;

        // Lap completed when we loop back to the start checkpoint
        if (this.currentCheckpointIndex >= cps.length) {
          this.currentCheckpointIndex = 0;
          this.currentLap += 1;
          var lapTime = (performance.now() - this.startTime) / 1000;
          this.lapTimes.push(lapTime);
          if (this.bestLap === null || lapTime < this.bestLap) {
            this.bestLap = lapTime;
          }
          this.startTime = performance.now();
          if (typeof this.onLapComplete === 'function') {
            this.onLapComplete(this.currentLap, this.totalLaps, lapTime);
          }
        }
      }
    },

    /**
     * Internal: compute finishing positions (simple approximation).
     * @private
     */
    _updatePositions: function (vehicle) {
      var playerId = vehicle && vehicle.id ? vehicle.id : 'player';
      var entry = this.positions.find(function (p) { return p.vehicleId === playerId; });
      if (!entry) {
        entry = { vehicleId: playerId, position: 1, laps: 0, time: 0, finished: false };
        this.positions.push(entry);
      }
      entry.laps = this.currentLap;
      entry.time = this.getRaceTime();
    },

    /**
     * Finish the race and compute results + leaderboard.
     */
    finish: function () {
      if (this.finished) return;
      this.finished = true;
      this.state = STATE.FINISHED;

      // Build leaderboard sorted by laps desc then time asc
      var board = this.positions.slice().sort(function (a, b) {
        if (b.laps !== a.laps) return b.laps - a.laps;
        return a.time - b.time;
      });
      board.forEach(function (e, i) {
        e.position = i + 1;
        e.finished = true;
      });
      this.leaderboard = board;
      this.positions = board;

      console.log('[Racing] race finished. Leaderboard:', this.leaderboard);
      if (typeof this.onRaceFinish === 'function') {
        this.onRaceFinish(this.leaderboard);
      }
    },

    /**
     * Stop the race.
     */
    stop: function () {
      this.state = STATE.FINISHED;
      this.finished = true;
    },

    /**
     * Get elapsed race time in seconds.
     * @returns {number}
     */
    getRaceTime: function () {
      if (this.state === STATE.COUNTDOWN) return 0;
      var end = this.finished ? this.startTime : performance.now();
      var completed = this.lapTimes.reduce(function (sum, t) { return sum + t; }, 0);
      var current = this.state === STATE.ACTIVE ? (end - this.startTime) / 1000 : 0;
      return completed + current;
    },

    /**
     * Format seconds as mm:ss.ms.
     * @param {number} seconds
     * @returns {string}
     */
    formatTime: function (seconds) {
      var m = Math.floor(seconds / 60);
      var s = Math.floor(seconds % 60);
      var ms = Math.floor((seconds % 1) * 100);
      return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' +
        (ms < 10 ? '0' : '') + ms;
    },

    /**
     * Get cash/xp reward for a finishing position.
     * @param {number} position 1-based
     * @returns {Object} {cash, xp}
     */
    getReward: function (position) {
      var base = (this.raceDef && this.raceDef.reward) || { cash: 500, xp: 150 };
      var positionMultiplier = Math.max(0.4, 1 - (position - 1) * 0.12);
      return {
        cash: Math.round(base.cash * positionMultiplier),
        xp: Math.round(base.xp * positionMultiplier),
      };
    },
  };
})();
