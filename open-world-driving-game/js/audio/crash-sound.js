/**
 * crash-sound.js -> window.Game.CrashSound (class CrashSound)
 *
 * Procedural crash / impact audio:
 *   - A short noise burst (bandpass filtered) whose timbre depends on the
 *     hit surface (metal clang, glass tinkle, concrete thud).
 *   - A low-frequency sine "thud" scaled by impact force.
 *   - Optional harmonic hits (metal clang / glass tinkle).
 *
 * All gain and duration scale with impulseMagnitude so bigger hits sound
 * louder and longer. Optionally spatialised via a PannerNode.
 *
 * Plain <script> file (no ES modules). Relies on window.Game.Audio and
 * window.Game.Math.
 *
 * Attached to window.Game.CrashSound.
 *
 * Usage:
 *   const crashes = new window.Game.CrashSound();
 *   crashes.playCrash(impulseMagnitude, surface, vehicle.position);
 */

window.Game = window.Game || {};

window.Game.CrashSound = class CrashSound {
  constructor(options = {}) {
    this._volume = options.volume != null ? options.volume : 1;
  }

  /** Overall crash volume multiplier (0..1+). */
  setVolume(v) {
    this._volume = window.Game.Math.clamp(v, 0, 2);
    return this;
  }

  /**
   * Play a crash sound scaled by impact force.
   * @param {number} impulseMagnitude  impact force (approx. N or impulse strength)
   * @param {string} [surface]         'metal' | 'glass' | 'concrete' (default concrete)
   * @param {Object} [position]        {x,y,z} world position for panning
   * @return {CrashSound} this
   */
  playCrash(impulseMagnitude, surface, position) {
    const Audio = window.Game.Audio;
    const ctx = Audio.context;
    const M = window.Game.Math;
    if (!ctx) return this;
    Audio.resume();

    const t = ctx.currentTime;
    const mag = M.clamp(impulseMagnitude, 0, 30); // normalise expected range
    const gain = Math.min(0.7, 0.05 + mag * 0.035) * this._volume;
    const burstDur = 0.08 + mag * 0.025; // 0.08 .. 0.83 s
    const thudDur = 0.25 + mag * 0.02;   // 0.25 .. 0.85 s

    // Pick variant by surface / severity.
    const isMetal = surface === 'metal' || mag > 14;
    const isGlass = surface === 'glass';
    const variant = isGlass ? 'glass' : isMetal ? 'metal' : 'concrete';

    // --- Noise burst ---------------------------------------------------
    const noise = ctx.createBufferSource();
    noise.buffer = Audio.makeNoiseBuffer(0.3);

    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    if (variant === 'glass') {
      nf.frequency.value = 5000; nf.Q.value = 1.0;      // sharp tinkle
    } else if (variant === 'metal') {
      nf.frequency.value = 1000; nf.Q.value = 2.2;      // clang body
    } else {
      nf.frequency.value = 350; nf.Q.value = 1.4;       // concrete thud noise
    }

    const ng = ctx.createGain();
    ng.gain.setValueAtTime(gain * 0.75, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + burstDur);

    noise.connect(nf).connect(ng);
    this._route(ng, position, t);
    noise.start(t);
    noise.stop(t + burstDur);

    // --- Low-frequency thud -------------------------------------------
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(55 + mag * 7, t); // 55 .. 265 Hz

    const tg = ctx.createGain();
    tg.gain.setValueAtTime(gain * 0.95, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + thudDur);

    thud.connect(tg);
    this._route(tg, position, t);
    thud.start(t);
    thud.stop(t + thudDur);

    // --- Harmonic hits for character ----------------------------------
    if (variant === 'metal') {
      this._hit(ctx, t, 900, gain * 0.55, 0.28, 'sine', position);
      this._hit(ctx, t + 0.035, 2400, gain * 0.4, 0.22, 'sine', position);
    } else if (variant === 'glass') {
      this._hit(ctx, t, 3800, gain * 0.65, 0.14, 'sine', position);
      this._hit(ctx, t + 0.02, 5600, gain * 0.45, 0.10, 'sine', position);
    }

    return this;
  }

  /**
   * Play a single short harmonic "hit" oscillator.
   * @private
   */
  _hit(ctx, t, freq, gain, dur, type, position) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    o.connect(g);
    this._route(g, position, t);
    o.start(t);
    o.stop(t + dur);
  }

  /**
   * Route a node to the master bus, through a PannerNode when a position
   * is provided (spatialised crash).
   * @private
   */
  _route(node, position, t) {
    const Audio = window.Game.Audio;
    const ctx = Audio.ctx;
    if (!ctx || !position) {
      node.connect(Audio.masterGain);
      return;
    }
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3;
    panner.maxDistance = 100;
    panner.rolloffFactor = 1;
    Audio._setPannerPosition(panner, position, t);
    node.connect(panner);
    panner.connect(Audio.masterGain);
    panner.connect(Audio.convolver);
  }
};
