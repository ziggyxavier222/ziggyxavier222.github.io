/* ==========================================================================
   Open World Driving Simulator - Economy
   Cash currency, spending, daily challenges, race rewards. Attached to window.Game.Economy
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Daily challenge pool
  var CHALLENGE_POOL = [
    { id: 'daily-drift', objective: 'Score 10,000 drift points in one session', reward: 300 },
    { id: 'daily-race', objective: 'Finish top 3 in any race', reward: 250 },
    { id: 'daily-distance', objective: 'Drive 25 km total', reward: 200 },
    { id: 'daily-evasion', objective: 'Escape a police pursuit', reward: 400 },
    { id: 'daily-stunt', objective: 'Complete 3 stunt jumps', reward: 220 },
  ];

  // Base race cash reward by position (1-based index)
  var RACE_REWARD_BASE = [1000, 700, 500, 350, 250, 150, 100, 50];

  /**
   * Economy - cash currency and rewards.
   */
  window.Game.Economy = {
    cash: 0,
    dailyChallenges: [],

    // Callbacks
    onCashChange: null,
    onChallengeComplete: null,

    /**
     * Initialize economy (call after load).
     * @param {number} startingCash
     */
    init: function (startingCash) {
      this.cash = startingCash || 0;
      this._rollDailyChallenges();
      if (typeof this.onCashChange === 'function') {
        this.onCashChange(this.cash);
      }
    },

    /**
     * Get current cash.
     * @returns {number}
     */
    getCash: function () {
      return this.cash;
    },

    /**
     * Add cash.
     * @param {number} amt
     * @returns {number} new cash total
     */
    addCash: function (amt) {
      if (!amt) return this.cash;
      this.cash += amt;
      if (typeof this.onCashChange === 'function') {
        this.onCashChange(this.cash);
      }
      return this.cash;
    },

    /**
     * Spend cash if sufficient funds.
     * @param {number} amt
     * @returns {boolean} true if purchase succeeded
     */
    spend: function (amt) {
      if (!amt || amt <= 0) return false;
      if (this.cash < amt) return false;
      this.cash -= amt;
      if (typeof this.onCashChange === 'function') {
        this.onCashChange(this.cash);
      }
      return true;
    },

    /**
     * Compute race reward by finishing position.
     * @param {number} position 1-based
     * @param {number} multiplier optional bonus (e.g. from mode)
     * @returns {Object} {cash, xp}
     */
    rewardRace: function (position, multiplier) {
      var base = RACE_REWARD_BASE[position - 1] || RACE_REWARD_BASE[RACE_REWARD_BASE.length - 1];
      var mult = multiplier || 1;
      return {
        cash: Math.round(base * mult),
        xp: Math.round((base / 5) * mult),
      };
    },

    /**
     * Roll a new set of daily challenges.
     * @private
     */
    _rollDailyChallenges: function () {
      this.dailyChallenges = CHALLENGE_POOL.slice().sort(function () { return Math.random() - 0.5; }).slice(0, 3).map(function (c) {
        return { id: c.id, objective: c.objective, reward: c.reward, completed: false };
      });
    },

    /**
     * Mark a daily challenge complete and grant reward.
     * @param {string} id
     * @returns {number|null} cash reward granted
     */
    completeChallenge: function (id) {
      var chal = this.dailyChallenges.find(function (c) { return c.id === id; });
      if (!chal || chal.completed) return null;
      chal.completed = true;
      this.addCash(chal.reward);
      if (typeof this.onChallengeComplete === 'function') {
        this.onChallengeComplete(chal);
      }
      return chal.reward;
    },

    /**
     * Get completion fraction of daily challenges.
     * @returns {number}
     */
    dailyProgress: function () {
      if (this.dailyChallenges.length === 0) return 0;
      var done = this.dailyChallenges.filter(function (c) { return c.completed; }).length;
      return done / this.dailyChallenges.length;
    },

    /**
     * Serialize economy state.
     * @returns {Object}
     */
    serialize: function () {
      return {
        cash: this.cash,
        dailyChallenges: this.dailyChallenges.slice(),
      };
    },

    /**
     * Load economy state.
     * @param {Object} data
     */
    deserialize: function (data) {
      if (!data) return;
      this.cash = data.cash || 0;
      if (data.dailyChallenges) this.dailyChallenges = data.dailyChallenges.slice();
      else this._rollDailyChallenges();
    },
  };
})();
