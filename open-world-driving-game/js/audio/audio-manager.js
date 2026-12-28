/**
 * audio-manager.js -> window.Game.Audio (class AudioManager)
 *
 * Central audio system for the Open World Driving Simulator.
 *
 * All audio is generated procedurally via the Web Audio API — no external
 * audio files are required. The manager owns the shared AudioContext, the
 * master gain, a reverb send (ConvolverNode with a procedural impulse
 * response), and the audio listener.
 *
 * Plain <script> file (no ES modules). Relies on window.THREE,
 * window.Game.Config and window.Game.Math being available globally.
 *
 * Attached to window.Game.Audio (the AudioManager class).
 *
 * Usage:
 *   const audio = new window.Game.Audio();
 *   audio.init();                  // create context, gains, convolver, listener
 *   audio.playSound('crash', 0.8, vehicle.position);
 *   audio.setMasterVolume(0.7);
 *   audio.update(camera.position, { forward: cameraDirection, up: cameraUp });
 */

window.Game = window.Game || {};

window.Game.Audio = class AudioManager {
  // ------------------------------------------------------------------
  // Shared (lazily created) audio graph. Stored on the class so that
  // sub-systems (EngineSound, TireSound, ...) can hook into the same
  // context / master gain even before an AudioManager instance exists.
  // ------------------------------------------------------------------

  static _ctx = null;           // AudioContext
  static _masterGain = null;    // -> destination
  static _musicGain = null;     // -> masterGain (music bus)
  static _reverbGain = null;    // -> masterGain (reverb return)
  static _convolver = null;     // -> reverbGain (procedural IR)
  static _sounds = new Map();   // name -> AudioBuffer (loaded procedural tones)

  /** Shared AudioContext, created on first access (respects autoplay policy). */
  static get ctx() {
    if (!AudioManager._ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      try {
        AudioManager._ctx = Ctx ? new Ctx() : null;
      } catch (e) {
        console.warn('AudioManager: could not create AudioContext', e);
        AudioManager._ctx = null;
      }
    }
    return AudioManager._ctx;
  }

  /** Master gain connected to the destination. */
  static get masterGain() {
    if (!AudioManager._masterGain && AudioManager._ctx) {
      AudioManager._masterGain = AudioManager._ctx.createGain();
      AudioManager._masterGain.connect(AudioManager._ctx.destination);
      AudioManager._masterGain.gain.value = 1;
    }
    return AudioManager._masterGain;
  }

  /** Music bus -> masterGain. */
  static get musicGain() {
    if (!AudioManager._musicGain && AudioManager._ctx) {
      AudioManager._musicGain = AudioManager._ctx.createGain();
      AudioManager._musicGain.connect(AudioManager.masterGain);
      AudioManager._musicGain.gain.value = 1;
    }
    return AudioManager._musicGain;
  }

  /** Reverb return -> masterGain. */
  static get reverbGain() {
    if (!AudioManager._reverbGain && AudioManager._ctx) {
      AudioManager._reverbGain = AudioManager._ctx.createGain();
      AudioManager._reverbGain.connect(AudioManager.masterGain);
      AudioManager._reverbGain.gain.value = 0.25;
    }
    return AudioManager._reverbGain;
  }

  /** Convolver with a procedural impulse response -> reverbGain. */
  static get convolver() {
    if (!AudioManager._convolver && AudioManager._ctx) {
      AudioManager._convolver = AudioManager._ctx.createConvolver();
      AudioManager._convolver.connect(AudioManager.reverbGain);
      AudioManager._convolver.buffer = AudioManager._makeImpulseResponse();
    }
    return AudioManager._convolver;
  }

  /** Resume the context if it was suspended by the browser autoplay policy. */
  static resume() {
    const ctx = AudioManager.ctx;
    if (ctx && ctx.state === 'suspended') {
      ctx.resume();
    }
  }

  /** Create a white-noise AudioBuffer (seconds long, mono). */
  static makeNoiseBuffer(seconds) {
    const ctx = AudioManager.ctx;
    if (!ctx) return null;
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  /** Generate a short procedural "beep" tone buffer (used as loadSound fallback). */
  static makeToneBuffer(name) {
    const ctx = AudioManager.ctx;
    if (!ctx) return null;
    const len = Math.floor(ctx.sampleRate * 0.35);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    // Derive a pitch from the name so different sounds have different tones.
    let h = 0;
    for (let i = 0; i < name.length; i++) {
      h = ((h << 5) - h + name.charCodeAt(i)) | 0;
    }
    const freq = 150 + (Math.abs(h) % 600); // 150..750 Hz
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const env = Math.min(t / 0.05, 1) * Math.exp(-t * 5); // quick attack, decay
      d[i] = Math.sin(2 * Math.PI * freq * t) * env * 0.3;
    }
    return buf;
  }

  /** Build a stereo procedural impulse response (noise + exponential decay). */
  static _makeImpulseResponse() {
    const ctx = AudioManager.ctx;
    const duration = 1.5;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const noise = (Math.random() * 2 - 1);
        const decay = Math.exp(-t * 4.0);
        // One early reflection for a bit of room character.
        let refl = 0;
        const rt = t - 0.05;
        if (rt > 0) {
          refl = 0.35 * Math.exp(-rt * 4.0) * (Math.random() * 2 - 1);
        }
        d[i] = (noise + refl) * decay;
      }
      // Normalise to avoid clipping, kill the first/last sample to prevent clicks.
      let peak = 0;
      for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
      if (peak > 0) {
        for (let i = 0; i < len; i++) d[i] /= peak;
      }
      d[0] = 0;
      d[len - 1] = 0;
    }
    return buf;
  }

  /** Set a PannerNode position using modern audio params when available. */
  static _setPannerPosition(panner, pos, t) {
    const x = pos.x, y = pos.y, z = pos.z;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(t, x);
      panner.positionY.setValueAtTime(t, y);
      panner.positionZ.setValueAtTime(t, z);
    } else if (panner.setPosition) {
      panner.setPosition(x, y, z);
    }
  }

  /** Set the AudioListener position + orientation. */
  static _setListener(listener, position, orientation, t) {
    if (position) {
      const { x, y, z } = position;
      if (listener.positionX) {
        listener.positionX.setValueAtTime(t, x);
        listener.positionY.setValueAtTime(t, y);
        listener.positionZ.setValueAtTime(t, z);
      } else if (listener.setPosition) {
        listener.setPosition(x, y, z);
      }
    }
    if (orientation && orientation.forward && orientation.up) {
      const f = orientation.forward;
      const u = orientation.up;
      if (listener.forwardX) {
        listener.forwardX.setValueAtTime(t, f.x);
        listener.forwardY.setValueAtTime(t, f.y);
        listener.forwardZ.setValueAtTime(t, f.z);
        listener.upX.setValueAtTime(t, u.x);
        listener.upY.setValueAtTime(t, u.y);
        listener.upZ.setValueAtTime(t, u.z);
      } else if (listener.setOrientation) {
        listener.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
      }
    }
  }

  // ------------------------------------------------------------------
  // Instance
  // ------------------------------------------------------------------

  constructor() {
    this._masterVolume = 1;
    this._musicVolume = 1;
    this._sfxVolume = 1;
    this._muted = false;
  }

  /** Create / ensure the audio graph exists. Call after a user gesture. */
  init() {
    // Touch all shared nodes so they exist before anything plays.
    AudioManager.ctx;
    AudioManager.masterGain;
    AudioManager.musicGain;
    AudioManager.reverbGain;
    AudioManager.convolver;
    this.setMasterVolume(this._masterVolume);
    this.setMusicVolume(this._musicVolume);
    return this;
  }

  /** Register (or create) a named sound buffer. */
  loadSound(name, buffer) {
    const ctx = AudioManager.ctx;
    if (!ctx) return this;
    let b = buffer;
    if (!(b && b instanceof AudioBuffer)) {
      b = AudioManager.makeToneBuffer(name);
    }
    if (b) AudioManager._sounds.set(name, b);
    return this;
  }

  /**
   * Play a named sound, spatialised if a position is given.
   * @param {string} name      sound name (loaded via loadSound, or procedural tone)
   * @param {number} [volume]  0..1 gain multiplier
   * @param {Object} [position] {x,y,z} world position for panning
   * @return {AudioNode|null} the source node (or null if audio unavailable)
   */
  playSound(name, volume, position) {
    const ctx = AudioManager.ctx;
    if (!ctx) return null;
    AudioManager.resume();

    const t = ctx.currentTime;
    const vol = ((volume != null ? volume : 1) * this._sfxVolume *
      (this._muted ? 0 : 1));
    if (vol <= 0) return null;

    let source;
    const buffer = AudioManager._sounds.get(name);
    if (buffer) {
      source = ctx.createBufferSource();
      source.buffer = buffer;
    } else {
      // Procedural placeholder tone for any unloaded name.
      source = ctx.createOscillator();
      source.type = 'sine';
      let h = 0;
      for (let i = 0; i < name.length; i++) {
        h = ((h << 5) - h + name.charCodeAt(i)) | 0;
      }
      source.frequency.setValueAtTime(150 + (Math.abs(h) % 900), t);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 4;
    panner.maxDistance = 120;
    panner.rolloffFactor = 1;
    if (position) {
      AudioManager._setPannerPosition(panner, position, t);
    }

    // Direct path + reverb send.
    source.connect(gain);
    gain.connect(panner);
    panner.connect(AudioManager.masterGain);
    panner.connect(AudioManager.convolver);

    const dur = buffer ? buffer.duration : 0.5;
    source.start(t);
    source.stop(t + dur + 0.05);

    const src = source;
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
        panner.disconnect();
      } catch (e) {}
    };
    return src;
  }

  setMasterVolume(v) {
    this._masterVolume = window.Game.Math.clamp(v, 0, 1);
    const g = AudioManager.masterGain;
    if (g) g.gain.value = this._muted ? 0 : this._masterVolume;
    return this;
  }

  setMusicVolume(v) {
    this._musicVolume = window.Game.Math.clamp(v, 0, 1);
    const g = AudioManager.musicGain;
    if (g) g.gain.value = this._musicVolume;
    return this;
  }

  setSfxVolume(v) {
    this._sfxVolume = window.Game.Math.clamp(v, 0, 1);
    return this;
  }

  mute() {
    this._muted = true;
    const g = AudioManager.masterGain;
    if (g) g.gain.value = 0;
    return this;
  }

  unmute() {
    this._muted = false;
    const g = AudioManager.masterGain;
    if (g) g.gain.value = this._masterVolume;
    return this;
  }

  /**
   * Update the audio listener to match the camera.
   * @param {THREE.Vector3} listenerPosition
   * @param {Object} listenerOrientation { forward: THREE.Vector3, up: THREE.Vector3 }
   */
  update(listenerPosition, listenerOrientation) {
    const ctx = AudioManager.ctx;
    if (!ctx) return this;
    const listener = ctx.listener;
    if (!listener) return this;
    AudioManager._setListener(listener, listenerPosition, listenerOrientation, ctx.currentTime);
    return this;
  }

  /** Release audio resources. */
  dispose() {
    try {
      if (AudioManager._masterGain) AudioManager._masterGain.disconnect();
      if (AudioManager._musicGain) AudioManager._musicGain.disconnect();
      if (AudioManager._reverbGain) AudioManager._reverbGain.disconnect();
      if (AudioManager._convolver) AudioManager._convolver.disconnect();
    } catch (e) {}
    AudioManager._sounds.clear();
  }
};
