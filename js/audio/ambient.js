/**
 * ambient.js -> window.Game.Ambient (class Ambient)
 *
 * Procedural ambient environment audio:
 *   - City traffic hum (low drone + filtered noise), louder by day.
 *   - Wind (bandpass noise with slow amplitude modulation), louder at night /
 *     during storms.
 *   - Rain (filtered noise) when it's raining / storming.
 *   - Night crickets (periodic chirps: noise burst + high pop).
 *   - Distant sirens (occasional pitch sweep), more likely at night.
 *
 * Channel gains crossfade between day/night and weather states via per-frame
 * gain envelopes.
 *
 * Plain <script> file (no ES modules). Relies on window.Game.Audio,
 * window.Game.Math and (optionally) window.Game.Weather modes.
 *
 * Attached to window.Game.Ambient.
 *
 * Usage:
 *   const ambient = new window.Game.Ambient();
 *   eachFrame: ambient.update(weather.getMode(), hour, player.position);
 */

window.Game = window.Game || {};

window.Game.Ambient = class Ambient {
  constructor(options = {}) {
    const Audio = window.Game.Audio;
    const ctx = Audio.context;
    const M = window.Game.Math;
    if (!ctx) return;

    this._ctx = ctx;
    this._M = M;
    this._Audio = Audio;
    this._weather = 'sunny';
    this._timeOfDay = 12;
    this._playerPos = null;
    this._lastTime = null;

    // Per-channel state: { gain: GainNode, target: number, base: number }
    this._channels = {};

    this._addChannel('traffic', 0);
    this._addChannel('wind', 0);
    this._addChannel('rain', 0);
    this._addChannel('crickets', 0);

    // Looping sources (started once, gated by channel gain).
    this._buildTraffic();
    this._buildWind();
    this._buildRain();

    // Event timers (seconds).
    this._cricketTimer = 0;
    this._cricketInterval = 0.9;
    this._sirenTimer = 0;
    this._sirenInterval = 30;
  }

  /** Create a gain node for an ambient channel, wired to the master bus. */
  _addChannel(name, initial) {
    const Audio = this._Audio;
    const gain = this._ctx.createGain();
    gain.gain.setValueAtTime(initial, this._ctx.currentTime);
    gain.connect(Audio.masterGain);
    this._channels[name] = { gain, target: initial, base: initial };
  }

  /** Traffic: low sine drone + lowpass-filtered noise. */
  _buildTraffic() {
    const ctx = this._ctx;
    const Audio = this._Audio;

    // Drone (A1-ish low rumble).
    this._trafficDrone = ctx.createOscillator();
    this._trafficDrone.type = 'sine';
    this._trafficDrone.frequency.setValueAtTime(110, 0);

    // Noise bed.
    this._trafficNoise = ctx.createBufferSource();
    this._trafficNoise.buffer = Audio.makeNoiseBuffer(4);
    this._trafficNoise.loop = true;

    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(700, 0);
    f.Q.value = 1;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, 0);

    this._trafficDrone.connect(g);
    this._trafficNoise.connect(f).connect(g);
    g.connect(this._channels.traffic.gain);

    const t = 0;
    this._trafficDrone.start(t);
    this._trafficNoise.start(t);
  }

  /** Wind: bandpass-filtered noise with slow whoosh modulation. */
  _buildWind() {
    const ctx = this._ctx;
    const Audio = this._Audio;

    this._windNoise = ctx.createBufferSource();
    this._windNoise.buffer = Audio.makeNoiseBuffer(6);
    this._windNoise.loop = true;

    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(400, 0);
    f.Q.value = 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, 0);

    this._windNoise.connect(f).connect(g);
    g.connect(this._channels.wind.gain);

    this._windNoise.start(0);
  }

  /** Rain: high-frequency filtered noise. */
  _buildRain() {
    const ctx = this._ctx;
    const Audio = this._Audio;

    this._rainNoise = ctx.createBufferSource();
    this._rainNoise.buffer = Audio.makeNoiseBuffer(5);
    this._rainNoise.loop = true;

    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(3000, 0);
    f.Q.value = 0.8;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, 0);

    this._rainNoise.connect(f).connect(g);
    g.connect(this._channels.rain.gain);

    this._rainNoise.start(0);
  }

  /** Crossfade a channel toward a target gain (per-second rate). */
  _fade(name, target, rate, dt) {
    const ch = this._channels[name];
    if (!ch) return;
    ch.target = target;
    ch.base = this._M.approach(ch.base, target, rate * dt);
    ch.gain.gain.value = ch.base;
  }

  /**
   * Update ambient mix.
   * @param {string} weather      weather mode (sunny/cloudy/rain/fog/storm)
   * @param {number} timeOfDay    hour 0..23
   * @param {THREE.Vector3} [playerPos] player position (kept for API compatibility)
   * @return {Ambient} this
   */
  update(weather, timeOfDay, playerPos) {
    const ctx = this._ctx;
    const M = this._M;
    const Audio = this._Audio;
    if (!ctx) return this;

    const now = performance.now() * 0.001;
    const dt = this._lastTime == null ? 0 : now - this._lastTime;
    this._lastTime = now;

    this._weather = weather || 'sunny';
    this._timeOfDay = timeOfDay != null ? timeOfDay : 12;
    if (playerPos) this._playerPos = playerPos;

    const isDay = this._timeOfDay >= 6 && this._timeOfDay < 18;
    const isNight = !isDay;
    const raining = this._weather === 'rain' || this._weather === 'storm';
    const storm = this._weather === 'storm';

    // ---- Target gains per state ----
    const trafficTarget = isDay ? 0.10 : 0.02;          // busier by day
    const windTarget = (isNight ? 0.07 : 0.03)
      + (raining ? 0.05 : 0)
      + (storm ? 0.14 : 0);                             // howling at night / storms
    const rainTarget = raining ? 0.15 : 0;
    const cricketTarget = isNight ? 0.10 : 0;

    const fadeRate = 1.5; // per second
    this._fade('traffic', trafficTarget, fadeRate, dt);
    this._fade('wind', windTarget, fadeRate, dt);
    this._fade('rain', rainTarget, fadeRate, dt);
    this._fade('crickets', cricketTarget, fadeRate, dt);

    // ---- Wind whoosh modulation (applied directly each frame) ----
    const windCh = this._channels.wind;
    const whoosh = 1 + 0.45 * Math.sin(now * 1.7) + 0.25 * Math.sin(now * 0.5 + 1);
    windCh.gain.gain.value = Math.max(0, windCh.base * whoosh);

    // ---- Crickets chirps (night only) ----
    if (cricketTarget > 0.01) {
      this._cricketTimer += dt;
      if (this._cricketTimer >= this._cricketInterval) {
        this._cricketTimer = 0;
        this._cricketInterval = 0.7 + Math.random() * 1.2;
        this._playCricket();
      }
    }

    // ---- Distant siren (occasional, more likely at night) ----
    this._sirenTimer += dt;
    const sirenChance = dt * ((isNight ? 0.04 : 0.008) * (1 / this._sirenInterval));
    if (!this._sirenPlaying && Math.random() < sirenChance) {
      this._sirenPlaying = true;
      this._playSiren(() => { this._sirenPlaying = false; });
      this._sirenTimer = 0;
      this._sirenInterval = 18 + Math.random() * 30;
    }

    return this;
  }

  /** One cricket chirp: noise snap + high pop. */
  _playCricket() {
    const ctx = this._ctx;
    const Audio = this._Audio;
    const t = ctx.currentTime;
    const gain = this._channels.crickets.base * 0.6;

    // Noise snap through a highpass (cricket "scratch").
    const n = ctx.createBufferSource();
    n.buffer = Audio.makeNoiseBuffer(0.06);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(4000, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    n.connect(f).connect(g).connect(Audio.masterGain);
    n.start(t);
    n.stop(t + 0.06);

    // High pop.
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(5500 + Math.random() * 1500, t);
    const og = ctx.createGain();
    og.gain.setValueAtTime(gain * 0.7, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(og).connect(Audio.masterGain);
    o.start(t);
    o.stop(t + 0.12);
  }

  _sirenPlaying = false;

  /** Distant siren sweep. */
  _playSiren(onEnd) {
    const ctx = this._ctx;
    const Audio = this._Audio;
    const t = ctx.currentTime;
    const gain = 0.04;

    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    // Sweep up then down over ~2 seconds.
    o.frequency.setValueAtTime(560, t);
    o.frequency.linearRampToValueAtTime(1050, t + 0.9);
    o.frequency.linearRampToValueAtTime(560, t + 2.0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.linearRampToValueAtTime(0, t + 2.0);

    o.connect(g).connect(Audio.masterGain);
    o.start(t);
    o.stop(t + 2.0);

    setTimeout(() => {
      try { o.disconnect(); g.disconnect(); } catch (e) {}
      if (onEnd) onEnd();
    }, 2100);
  }

  /** Release audio resources. */
  dispose() {
    const stop = (o) => { try { if (o) { o.stop(); o.disconnect(); } } catch (e) {} };
    stop(this._trafficDrone); stop(this._trafficNoise);
    stop(this._windNoise); stop(this._rainNoise);
    for (const name of Object.keys(this._channels)) {
      try { this._channels[name].gain.disconnect(); } catch (e) {}
    }
    this._sirenPlaying = false;
  }
};
