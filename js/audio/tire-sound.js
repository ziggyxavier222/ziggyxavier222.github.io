/**
 * tire-sound.js -> window.Game.TireSound (class TireSound)
 *
 * Procedural tire audio attached to a vehicle:
 *   - Rolling noise: bandpass-filtered white noise whose gain scales with
 *     road speed and whose texture changes with surface.
 *   - Screech: a tonal triangle oscillator triggered when lateral slip is
 *     high (e.g. drifting / hard cornering), pitch rising with slip.
 *   - Surface textures: asphalt (dull), gravel (crunchy/bright), sand (soft),
 *     grass (muffled), wet / ice (variants).
 *
 * Plain <script> file (no ES modules). Relies on window.Game.Audio,
 * window.Game.Math and the vehicle's physics (speed / lateralSlip / surface).
 *
 * Attached to window.Game.TireSound.
 *
 * Usage:
 *   const tires = new window.Game.TireSound(vehicle);
 *   eachFrame: tires.update(speed, slip, surface);
 */

window.Game = window.Game || {};

window.Game.TireSound = class TireSound {
  /**
   * @param {window.Game.Vehicle} vehicle vehicle to attach to
   * @param {Object} [options]
   */
  constructor(vehicle, options = {}) {
    this.vehicle = vehicle;

    const Audio = window.Game.Audio;
    const ctx = Audio.context;
    if (!ctx) return;

    // Shared looping white-noise buffer used for rolling texture.
    this._noiseBuffer = Audio.makeNoiseBuffer(2.0);

    // --- Rolling noise chain -----------------------------------------
    this._rollSource = ctx.createBufferSource();
    this._rollSource.buffer = this._noiseBuffer;
    this._rollSource.loop = true;

    this._rollFilter = ctx.createBiquadFilter();
    this._rollFilter.type = 'bandpass';
    this._rollFilter.Q.value = 1.0;

    this._rollGain = ctx.createGain();

    // --- Screech (tonal) chain ---------------------------------------
    this._screechOsc = ctx.createOscillator();
    this._screechOsc.type = 'triangle';

    this._screechFilter = ctx.createBiquadFilter();
    this._screechFilter.type = 'lowpass';

    this._screechGain = ctx.createGain();

    // Graph: roll noise -> bandpass -> gain -> master
    this._rollSource.connect(this._rollFilter).connect(this._rollGain).connect(Audio.masterGain);
    // Graph: screech osc -> lowpass -> gain -> master
    this._screechOsc.connect(this._screechFilter).connect(this._screechGain).connect(Audio.masterGain);

    const t = ctx.currentTime;
    this._rollSource.start(t);
    this._screechOsc.start(t);
    this._rollGain.gain.setValueAtTime(0, t);
    this._screechGain.gain.setValueAtTime(0, t);

    this._speed = 0;
    this._slip = 0;
    this._surface = 'asphalt';
  }

  /**
   * Surface-specific texture profile.
   * @return {Object} {cutoff, q, gain, screech}
   * @private
   */
  _surfaceProfile(surface) {
    const profiles = {
      asphalt: { cutoff: 1100, q: 1.0, gain: 1.00, screech: 1.0 },   // dull road roar
      dirt:    { cutoff: 1400, q: 1.2, gain: 0.90, screech: 0.6 },   // loose dirt
      gravel:  { cutoff: 2200, q: 0.8, gain: 1.10, screech: 0.4 },   // crunchy / bright
      sand:    { cutoff: 700,  q: 1.5, gain: 0.50, screech: 0.2 },   // soft, muffled
      grass:   { cutoff: 550,  q: 1.8, gain: 0.35, screech: 0.1 },   // very muffled
      wet:     { cutoff: 900,  q: 1.1, gain: 0.85, screech: 1.1 },   // slick road roar
      ice:     { cutoff: 600,  q: 2.0, gain: 0.20, screech: 0.9 },   // quiet, high screech potential
    };
    return profiles[surface] || profiles.asphalt;
  }

  /**
   * Update tire sound.
   * @param {number} [speed]   m/s (defaults to vehicle.physics.speed)
   * @param {number} [slip]    lateral slip m/s (defaults to vehicle.physics.lateralSlip)
   * @param {string} [surface] surface key (defaults to vehicle._surface)
   * @return {TireSound} this
   */
  update(speed, slip, surface) {
    const M = window.Game.Math;
    const ctx = window.Game.Audio.context;
    if (!ctx) return this;

    // Defaults: read from the attached vehicle.
    if (speed == null && this.vehicle && this.vehicle.physics) {
      speed = this.vehicle.physics.speed;
    }
    if (slip == null && this.vehicle && this.vehicle.physics) {
      slip = this.vehicle.physics.lateralSlip;
    }
    if (surface == null && this.vehicle && this.vehicle._surface != null) {
      surface = this.vehicle._surface;
    }

    speed = Math.abs(speed || 0);
    slip = slip || 0;
    surface = surface || 'asphalt';

    const t = ctx.currentTime;
    const prof = this._surfaceProfile(surface);

    // ---- Rolling noise: gain proportional to speed, slight pitch rise ----
    const rollRatio = M.clamp(speed / 30, 0, 1); // 0 at standstill, 1 at 30 m/s
    const rollGain = rollRatio * 0.16 * prof.gain;

    this._rollFilter.frequency.setTargetAtTime(prof.cutoff, t, 0.06);
    this._rollFilter.Q.setTargetAtTime(prof.q, t, 0.06);
    this._rollGain.gain.setTargetAtTime(rollGain, t, 0.08);
    // Faster wheel spin -> slightly higher noise "pitch" (rumble).
    this._rollSource.playbackRate.setTargetAtTime(1 + speed * 0.015, t, 0.15);

    // ---- Screech: triggered by high lateral slip (drifting / hard corner) ----
    const slipRatio = M.clamp(Math.abs(slip) / 8, 0, 1); // 8 m/s slip ~ full screech
    const screechActive = speed > 1.5 && slipRatio > 0.18;
    const screechGain = screechActive
      ? (0.10 + 0.45 * slipRatio) * prof.screech
      : 0;
    const screechFreq = 1600 + slipRatio * 2600; // 1.6 kHz .. 4.2 kHz

    this._screechOsc.frequency.setTargetAtTime(screechFreq, t, 0.05);
    this._screechFilter.frequency.setTargetAtTime(2600 + slipRatio * 2400, t, 0.05);
    this._screechGain.gain.setTargetAtTime(screechGain, t, 0.04);

    this._speed = speed;
    this._slip = slip;
    this._surface = surface;
    return this;
  }

  /** Release audio nodes. */
  dispose() {
    try {
      if (this._rollSource) { this._rollSource.stop(); this._rollSource.disconnect(); }
      if (this._screechOsc) { this._screechOsc.stop(); this._screechOsc.disconnect(); }
      this._rollFilter.disconnect(); this._rollGain.disconnect();
      this._screechFilter.disconnect(); this._screechGain.disconnect();
    } catch (e) {}
  }
};
