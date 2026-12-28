/* ==========================================================================
   Open World Driving Simulator - Game Modes
   Mode registry + lifecycle. Attached to window.Game.GameModes
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // ------------------------------------------------------------------ Modes
  // id/name/objective/rules/reward for each supported mode.
  const MODES = [
    {
      id: 'free-roam',
      name: 'Free Roam',
      objective: 'Explore the open world at your own pace.',
      rules: ['No objectives', 'No time limit', 'Drive anywhere'],
      reward: { cash: 0, xp: 0 },
    },
    {
      id: 'street-racing',
      name: 'Street Racing',
      objective: 'Reach the finish line before rivals through city streets.',
      rules: ['Pass checkpoints in order', 'First to finish wins', 'Traffic is active'],
      reward: { cash: 500, xp: 150 },
    },
    {
      id: 'circuit-racing',
      name: 'Circuit Racing',
      objective: 'Complete the set number of laps on a closed circuit.',
      rules: ['Complete all laps', 'Pass checkpoints each lap', 'Shortcuts disqualify'],
      reward: { cash: 800, xp: 250 },
    },
    {
      id: 'drag-racing',
      name: 'Drag Racing',
      objective: 'Cover a short straight distance faster than your opponent.',
      rules: ['Straight-line only', 'First across the line wins', 'No checkpoints'],
      reward: { cash: 300, xp: 100 },
    },
    {
      id: 'drift-challenges',
      name: 'Drift Challenges',
      objective: 'Score drift points within marked drift zones.',
      rules: ['Maintain drift angle', 'Combo increases over time', 'Straightening resets combo'],
      reward: { cash: 400, xp: 200 },
    },
    {
      id: 'time-trials',
      name: 'Time Trials',
      objective: 'Set the fastest single lap time.',
      rules: ['Fastest lap wins', 'No opponents', 'Ghost replay available'],
      reward: { cash: 350, xp: 120 },
    },
    {
      id: 'highway-racing',
      name: 'Highway Racing',
      objective: 'Race at high speed along the highway, overtaking traffic.',
      rules: ['Stay on highway', 'Reach checkpoints', 'High-speed overtakes bonus'],
      reward: { cash: 600, xp: 200 },
    },
    {
      id: 'police-pursuits',
      name: 'Police Pursuits',
      objective: 'Evade the police and escape the pursuit.',
      rules: ['Lose line of sight or reach escape distance', 'Wanted level rises over time', 'Roadblocks at high levels'],
      reward: { cash: 700, xp: 300 },
    },
    {
      id: 'off-road-racing',
      name: 'Off-Road Racing',
      objective: 'Race across rough terrain and dirt tracks.',
      rules: ['Off-road checkpoints', 'Traction matters', 'Surface affects handling'],
      reward: { cash: 550, xp: 180 },
    },
    {
      id: 'delivery-missions',
      name: 'Delivery Missions',
      objective: 'Transport cargo to the destination within the time limit.',
      rules: ['Deliver on time', 'Cargo damage reduces payout', 'No speeding in zones'],
      reward: { cash: 450, xp: 140 },
    },
    {
      id: 'parking-challenges',
      name: 'Parking Challenges',
      objective: 'Park precisely in the marked spot without collisions.',
      rules: ['Fit within lines', 'Time limit applies', 'Collisions reset attempt'],
      reward: { cash: 200, xp: 80 },
    },
    {
      id: 'stunt-challenges',
      name: 'Stunt Challenges',
      objective: 'Hit jumps and perform aerial stunts for score.',
      rules: ['Land cleanly', 'Distance and rotation score', 'Crashes end attempt'],
      reward: { cash: 300, xp: 110 },
    },
    {
      id: 'traffic-survival',
      name: 'Traffic Survival',
      objective: 'Survive as long as possible in dense traffic.',
      rules: ['Avoid collisions', 'Speed increases over time', 'Last as long as you can'],
      reward: { cash: 250, xp: 90 },
    },
    {
      id: 'multiplayer-racing',
      name: 'Multiplayer Racing',
      objective: 'Race against real players online.',
      rules: ['Matchmaking required', 'Synced checkpoints', 'Leaderboard ranked'],
      reward: { cash: 1000, xp: 400 },
    },
  ];

  // Build lookup by id
  const MODE_BY_ID = {};
  MODES.forEach(function (m) {
    MODE_BY_ID[m.id] = m;
  });

  /**
   * GameModes - mode registry and lifecycle coordinator.
   */
  window.Game.GameModes = {
    // Currently active mode id (null when none)
    activeId: null,
    // Reference to the running mode controller (Racing, Drift, Police, etc.)
    activeController: null,

    /**
     * Return all registered mode definitions (copy).
     * @returns {Array<Object>}
     */
    getAll: function () {
      return MODES.slice();
    },

    /**
     * Return a single mode definition by id.
     * @param {string} id
     * @returns {Object|undefined}
     */
    get: function (id) {
      return MODE_BY_ID[id];
    },

    /**
     * Start a mode by id. Stops any currently running mode first.
     * @param {string} id
     * @returns {Object|undefined} the started mode definition
     */
    startMode: function (id) {
      this.stopMode();
      var mode = this.get(id);
      if (!mode) {
        console.warn('[GameModes] unknown mode id:', id);
        return undefined;
      }
      this.activeId = id;
      console.log('[GameModes] started mode:', mode.name);
      return mode;
    },

    /**
     * Stop the currently running mode.
     */
    stopMode: function () {
      if (this.activeController && typeof this.activeController.stop === 'function') {
        this.activeController.stop();
      }
      this.activeController = null;
      this.activeId = null;
    },

    /**
     * Attach a running mode controller (e.g. Game.Racing, Game.Drift).
     * @param {Object} controller
     */
    setController: function (controller) {
      this.activeController = controller;
    },
  };
})();
