/**
 * engine-sound.js -> window.Game.EngineSound (class EngineSound)
 *
 * Procedural engine audio attached to a vehicle. One fundamental oscillator
 * plus harmonics and a sub-oscillator, all passing through a low-pass filter
 * and a gain node. Pitch scales with engine RPM; gain scales with throttle
 * and engine load. Timbre varies by vehicle category (supercar hyper scream
 * vs. truck low rumble) via the frequency range, detune and filter cutoff.
 *
 * Plain <script> file (no ES modules). Relies on window.Game.Audio (shared
 * AudioContext / master gain), window.Game.Config.VEHICLE and window.Game.Math.
 *
 * Attached to window.Game.EngineSound.
 *
 * Usage:
 *   const engine = new window.Game.EngineSound(vehicle);
 *   engine.start();
 *   eachFrame: engine.update(rpm, throttle, load);
 *   engine.stop();
 */

window.Game = window.Game || {};

window.Game.EngineSound = class EngineSound {
  /**
   * @param {window.Game.Vehicle} vehicle  vehicle to attach to (reads rpm from physics)
   * @param {Object} [options]
   */
  constructor(vehicle, options = {}) {
    this.vehicle = vehicle;

    const C = window.Game.Config.VEHICLE;
    const M = window.Game.Math;
    const Audio = window.Game.Audio;
    const ctx = Audio.context;
    if (!ctx) return;

    this._idleRPM = C.idleRPM;
    this._maxRPM = C.maxRPM;

    // Timbre profile by vehicle category / weight.
    const cat = (vehicle.category || '').toLowerCase();
    const weight = (vehicle.stats && vehicle.stats.weight != null) ? vehicle.stats.weight : 1;
    this._profile = this._profileFor(cat, weight);

    // --- Oscillators -------------------------------------------------
    this._fund = ctx.createOscillator();   // fundamental (sawtooth = engine rasp)
    this._harm2 = ctx.createOscillator();  // 2nd harmonic (detuned for thickness)
    this._harm3 = ctx.createOscillator();  // 3rd harmonic
    this._sub = ctx.createOscillator();    // sub-bass rumble (heavy vehicles)

    this._fund.type = 'sawtooth';
    this._harm2.type = 'sawtooth';
    this._harm3.type = 'sine';
    this._sub.type = 'sine';

    // --- Filter + gain -----------------------------------------------
    this._filter = ctx.createBiquadFilter();
    this._filter.type = 'lowpass';
    this._filter.Q.value = 1;

    this._gain = ctx.createGain();

    // Graph: oscillators -> filter -> gain -> music/master bus
    [this._fund, this._harm2, this._harm3, this._sub].forEach((o) => o.connect(this._filter));
    this._filter.connect(this._gain);
    this._gain.connect(Audio.masterGain);

    // Start silent (autoplay-safe; we gate with gain rather than stop/start).
    const t = ctx.currentTime;
    this._fund.frequency.setValueAtTime(40, t);
    this._harm2.frequency.setValueAtTime(80, t);
    this._harm3.frequency.setValueAtTime(120, t);
    this._sub.frequency.setValueAtTime(20, t);
    this._gain.gain.setValueAtTime(0, t);

    this._fund.start(t);
    this._harm2.start(t);
    this._harm3.start(t);
    this._sub.start(t);

    this._rpm = C.idleRPM;
    this._throttle = 0;
    this._load = 0;
    this._targetGain = 0;
    this._playing = false;
  }

  /**
   * Timbre profile per category.
   * @return {Object} {freqMin, freqMax, detune, cutoffMin, cutoffMax, subLevel, rumble}
   * @private
   */
  _profileFor(cat, weight) {
    if (cat.includes('truck') || cat.includes('pickup') || weight >= 9) {
      // Heavy vehicle: low rumble, thick detune, dark filter.
      return { freqMin: 45, freqMax: 200, detune: 45, cutoffMin: 110, cutoffMax: 850, subLevel: 0.5, rumble: true };
    }
    if (cat.includes('supercar') || cat.includes('hypercar') || weight <= 4) {
      // High-revving scream, clean timbre, bright open filter.
      return { freqMin: 110, freqMax: 560, detune: 4, cutoffMin: 700, cutoffMax: 6000, subLevel: 0.04, rumble: false };
    }
    // Default (sports / sedan / SUV / everyday / classic / off-road).
    return { freqMin: 70, freqMax: 310, detune: 18, cutoffMin: 260, cutoffMax: 1900, subLevel: 0.14, rumble: false };
  }

  /** Start producing sound (ramps gain up to the current target). */
  start() {
    if (this._playing) return;
    this._playing = true;
    const Audio = window.Game.Audio;
    const ctx = Audio.context;
    if (!ctx) return;
    Audio.resume();
    const t = ctx.currentTime;
    this._gain.gain.setTargetAtTime(Math.max(this._targetGain, 0.02), t, 0.06);
  }

  /** Stop producing sound (ramps gain to zero; oscillators keep running silently). */
  stop() {
    if (!this._playing) return;
    this._playing = false;
    const ctx = window.Game.Audio.context;
    if (!ctx) return;
    const t = ctx.currentTime;
    this._gain.gain.setTargetAtTime(0, t, 0.18);
  }

  /**
   * Update engine sound parameters.
   * @param {number} [rpm]      engine RPM (defaults to vehicle.physics.rpm)
   * @param {number} [throttle] 0..1
   * @param {number} [load]     0..1 engine load
   * @return {EngineSound} this
   */
  update(rpm, throttle, load) {
    const M = window.Game.Math;
    const C = window.Game.Config.VEHICLE;
    const ctx = window.Game.Audio.context;
    if (!ctx) return this;

    // Defaults: read from the attached vehicle.
    if (rpm == null && this.vehicle && this.vehicle.physics) {
      rpm = this.vehicle.physics.rpm;
    }
    throttle = throttle != null ? throttle : 0;
    load = load != null ? load : 0;

    rpm = M.clamp(rpm, C.idleRPM, C.maxRPM);
    throttle = M.clamp(throttle, 0, 1);
    load = M.clamp(load, 0, 1);

    const p = this._profile;
    const rpmRatio = (rpm - C.idleRPM) / (C.maxRPM - C.idleRPM); // 0..1

    // ---- Pitch scales with RPM (idle ~80Hz .. redline ~400Hz, category-adjusted) ----
    const baseFreq = p.freqMin + rpmRatio * (p.freqMax - p.freqMin);

    const t = ctx.currentTime;
    const slew = 0.03; // seconds, smooths gear/throttle changes

    this._fund.frequency.setTargetAtTime(baseFreq, t, slew);
    this._harm2.frequency.setTargetAtTime(baseFreq * 2, t, slew);
    this._harm3.frequency.setTargetAtTime(baseFreq * 3, t, slew);
    this._sub.frequency.setTargetAtTime(baseFreq * 0.5, t, slew);

    // ---- Detune for thickness / category character ----
    this._harm2.detune.setTargetAtTime(p.detune, t, 0.05);
    this._harm3.detune.setTargetAtTime(-p.detune * 0.5, t, 0.05);

    // ---- Gain: idle hum + throttle + load (+ rumble for heavy vehicles) ----
    const idleGain = 0.04;
    const throttleGain = 0.34 * throttle;
    const loadGain = 0.14 * load;
    const subGainBoost = p.rumble ? (0.10 + 0.16 * throttle) * p.subLevel : 0.02 * p.subLevel;
    this._targetGain = idleGain + throttleGain + loadGain;
    this._gain.gain.setTargetAtTime(this._targetGain * (1 + subGainBoost), t, 0.05);

    // ---- Filter opens up with RPM and throttle ----
    const cutoff = p.cutoffMin + rpmRatio * (p.cutoffMax - p.cutoffMin) + throttle * 1400;
    this._filter.frequency.setTargetAtTime(M.clamp(cutoff, 40, 9000), t, 0.06);

    this._rpm = rpm;
    this._throttle = throttle;
    this._load = load;
    return this;
  }

  /** Release audio nodes. */
  dispose() {
    const ctx = window.Game.Audio.context;
    const stop = (o) => {
      try { if (o) { o.stop(); o.disconnect(); } } catch (e) {}
    };
    stop(this._fund); stop(this._harm2); stop(this._harm3); stop(this._sub);
    try { this._filter.disconnect(); } catch (e) {}
    try { this._gain.disconnect(); } catch (e) {}
    this._playing = false;
  }
};
