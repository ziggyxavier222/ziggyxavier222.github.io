/**
 * music.js -> window.Game.Music (class Music)
 *
 * Procedural music system with three tracks, a lightweight note sequencer
 * and crossfading between tracks. All notes are generated with OscillatorNode
 * / GainNode — no external audio files.
 *
 * Tracks:
 *   - menu     : synthwave-ish, slow chord progression (Am F C G), pad +
 *                 bass + arpeggio, ~120 BPM.
 *   - racing   : higher energy, faster progression (Am G F Em), sawtooth
 *                 arpeggios, ~140 BPM.
 *   - cruise   : low energy, slow progression (C G Am F), pad + sparse bass,
 *                 ~90 BPM.
 *
 * Plain <script> file (no ES modules). Relies on window.Game.Audio and
 * window.Game.Math.
 *
 * Attached to window.Game.Music.
 *
 * Usage:
 *   const music = new window.Game.Music();
 *   music.play('menu');
 *   music.setVolume(0.6);
 *   music.play('racing');      // crossfades from menu
 *   music.stop();
 */

window.Game = window.Game || {};

window.Game.Music = class Music {
  constructor(options = {}) {
    const Audio = window.Game.Audio;
    const ctx = Audio.context;
    const M = window.Game.Math;
    if (!ctx) return;

    this._ctx = ctx;
    this._Audio = Audio;
    this._M = M;
    this._volume = options.volume != null ? M.clamp(options.volume, 0, 1) : 0.7;
    this._currentName = null;
    this._curGain = null;        // GainNode for the currently playing track
    this._loopTimeout = null;    // setTimeout id for track loop restart

    // Final volume control: outGain -> masterGain.
    this._outGain = ctx.createGain();
    this._outGain.gain.setValueAtTime(this._volume, 0);
    this._outGain.connect(Audio.masterGain);

    // Track definitions.
    this._tracks = {
      menu: this._defineMenu(),
      racing: this._defineRacing(),
      cruise: this._defineCruise(),
    };
  }

  // ------------------------------------------------------------------
  // Track definitions (notes are absolute frequencies in Hz)
  // ------------------------------------------------------------------

  _defineMenu() {
    // Synthwave, 120 BPM. Am - F - C - G, 2 bars each. Loop = 8 s.
    const bpm = 120;
    const progression = [
      { bars: 2, notes: [110, 130.81, 164.81] },   // Am  (A2 C3 E3)
      { bars: 2, notes: [87.31, 110, 130.81] },    // F   (F2 A2 C3)
      { bars: 2, notes: [130.81, 164.81, 196] },   // C   (C3 E3 G3)
      { bars: 2, notes: [98, 123.47, 146.83] },    // G   (G2 B2 D3)
    ];
    return {
      bpm, padGain: 0.05, bassGain: 0.09, arpGain: 0.035, arpeggioStep: 0.25,
      progression,
      loopLen: 8.0,
    };
  }

  _defineRacing() {
    // High energy, 140 BPM. Am - G - F - Em, 1 bar each. Loop = 6.857 s.
    const bpm = 140;
    const progression = [
      { bars: 1, notes: [110, 130.81, 164.81] },   // Am
      { bars: 1, notes: [98, 123.47, 146.83] },    // G
      { bars: 1, notes: [87.31, 110, 130.81] },    // F
      { bars: 1, notes: [82.41, 98, 123.47] },     // Em
    ];
    const bar = 4 * (60 / bpm);
    return {
      bpm, padGain: 0.07, bassGain: 0.11, arpGain: 0.05, arpeggioStep: bar / 16,
      progression,
      loopLen: progression.reduce((s, c) => s + c.bars * bar, 0),
    };
  }

  _defineCruise() {
    // Low energy, 90 BPM. C - G - Am - F, 2 bars each. Loop = 21.333 s.
    const bpm = 90;
    const progression = [
      { bars: 2, notes: [130.81, 164.81, 196] },   // C   (C3 E3 G3)
      { bars: 2, notes: [196, 246.94, 293.66] },   // G   (G3 B3 D4)
      { bars: 2, notes: [110, 130.81, 164.81] },   // Am  (A2 C3 E3)
      { bars: 2, notes: [174.61, 220, 261.63] },   // F   (F3 A3 C4)
    ];
    const bar = 4 * (60 / bpm);
    return {
      bpm, padGain: 0.04, bassGain: 0.06, arpGain: 0, arpeggioStep: 0,
      progression,
      loopLen: progression.reduce((s, c) => s + c.bars * bar, 0),
    };
  }

  // ------------------------------------------------------------------
  // Sequencer
  // ------------------------------------------------------------------

  /**
   * Build the note events for one loop of a track.
   * Events are relative to the loop start (seconds).
   * @return {Object} { events: Array<{t,f,dur,gain,type}>, loopLen: number }
   * @private
   */
  _buildEvents(track) {
    const events = [];
    const beatDur = 60 / track.bpm;
    let cursor = 0;

    for (const chord of track.progression) {
      const chordLen = chord.bars * 4 * beatDur;
      const root = chord.notes[0];

      // Pad: full chord held across the chord.
      for (const f of chord.notes) {
        events.push({ t: cursor, f, dur: chordLen * 0.92, gain: track.padGain, type: 'triangle' });
      }

      // Bass: root note on every beat.
      const beats = chord.bars * 4;
      for (let b = 0; b < beats; b++) {
        const bt = cursor + b * beatDur;
        events.push({
          t: bt,
          f: root * 0.5, // one octave down
          dur: beatDur * 0.6,
          gain: track.bassGain,
          type: 'sine',
        });
      }

      // Arpeggio (menu / racing only).
      if (track.arpeggioStep > 0) {
        const steps = Math.floor(chordLen / track.arpeggioStep);
        for (let s = 0; s < steps; s++) {
          const st = cursor + s * track.arpeggioStep;
          const f = chord.notes[s % chord.notes.length];
          events.push({
            t: st,
            f,
            dur: track.arpeggioStep * 0.75,
            gain: track.arpGain,
            type: 'square',
          });
        }
      }

      cursor += chordLen;
    }

    return { events, loopLen: cursor };
  }

  /**
   * Schedule a single note into a destination gain node.
   * @private
   */
  _note(t, freq, dur, gain, type, dest) {
    const ctx = this._ctx;
    const Audio = this._Audio;
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain * this._volume, t);
    g.gain.linearRampToValueAtTime(0, t + dur); // note release

    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /**
   * (Re)start a track loop into a gain node, beginning at `start`.
   * @private
   */
  _playLoop(name, gainNode, start) {
    const track = this._tracks[name];
    const built = this._buildEvents(track);
    for (const e of built.events) {
      this._note(start + e.t, e.f, e.dur, e.gain, e.type, gainNode);
    }
    this._active = { name, gainNode, start, loopLen: built.loopLen };
    clearTimeout(this._loopTimeout);
    this._loopTimeout = setTimeout(() => {
      // Only restart if this track/gain is still the active one.
      if (this._active && this._active.name === name && this._active.gainNode === gainNode) {
        this._playLoop(name, gainNode, start + built.loopLen);
      }
    }, built.loopLen * 1000);
  }

  /**
   * Play (or crossfade to) a named track.
   * @param {string} name 'menu' | 'racing' | 'cruise'
   * @return {Music} this
   */
  play(name) {
    const track = this._tracks[name];
    if (!track) return this;
    if (name === this._currentName && this._curGain) return this;

    const Audio = this._Audio;
    const ctx = this._ctx;
    if (!ctx) return this;
    Audio.resume();

    const now = ctx.currentTime;
    const fade = 1.2; // seconds

    // Fade out the current track.
    if (this._curGain) {
      this._curGain.gain.linearRampToValueAtTime(0, now + fade);
      const old = this._curGain;
      setTimeout(() => {
        try { old.disconnect(); } catch (e) {}
      }, (fade + 0.6) * 1000);
    }

    // Create the gain node for the next track (starts silent, fades in).
    const nextGain = ctx.createGain();
    nextGain.gain.setValueAtTime(0, now);
    nextGain.gain.linearRampToValueAtTime(this._volume, now + fade);
    nextGain.connect(this._outGain);

    this._playLoop(name, nextGain, now);
    this._curGain = nextGain;
    this._currentName = name;
    return this;
  }

  /** Stop the current track with a short fade-out. */
  stop() {
    const now = this._ctx ? this._ctx.currentTime : 0;
    const fade = 1.0;
    if (this._curGain) {
      this._curGain.gain.linearRampToValueAtTime(0, now + fade);
    }
    clearTimeout(this._loopTimeout);
    this._loopTimeout = null;
    this._active = null;
    this._currentName = null;
    return this;
  }

  /** Master music volume (0..1). */
  setVolume(v) {
    this._volume = this._M.clamp(v, 0, 1);
    if (this._outGain) this._outGain.gain.value = this._volume;
    return this;
  }

  /** Get the currently playing track name (or null). */
  current() {
    return this._currentName;
  }

  /** Release audio resources. */
  dispose() {
    this.stop();
    try { this._outGain.disconnect(); } catch (e) {}
  }
};
