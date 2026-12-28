/**
 * quality-settings.js - Graphics quality presets (LOW / MEDIUM / HIGH)
 * Attached to window.Game.QualitySettings
 *
 * Presets:
 *   LOW   - disables bloom, reflections, volumetric lights, smaller shadow
 *           map, disables rain particles, lower LOD / draw distance
 *   MEDIUM - most effects on, moderate shadow map and draw distance
 *   HIGH  - all effects on, full shadow map and draw distance
 *
 * apply(preset) tells optional subsystems to adjust:
 *   PostProcess (bloom, volumetric), Reflections, WeatherFX/Weather (rain
 *   particles), Culling/LOD (detail + draw distances), Engine renderer
 *   (pixelRatio, shadow map size).
 * Subsystems are optional - missing ones are skipped gracefully so this
 * module is safe to load before the rest of the game systems exist.
 * toggle() cycles LOW -> MEDIUM -> HIGH -> LOW.
 * Plain script file (no ES modules).
 */
window.Game = window.Game || {};

window.Game.QualitySettings = class QualitySettings {
  static get LOW() { return 'low'; }
  static get MEDIUM() { return 'medium'; }
  static get HIGH() { return 'high'; }
  static get PRESETS() { return { LOW: 'low', MEDIUM: 'medium', HIGH: 'high' }; }

  /**
   * @param {Object} [opts]
   * @param {string} [opts.preset='medium'] one of 'low'|'medium'|'high'
   * @param {Object} [opts.engine] window.Game.Engine instance (looked up
   *        globally if omitted)
   */
  constructor(opts) {
    opts = opts || {};
    this._preset = 'medium';
    this._engine = opts.engine || null;
    this.apply(opts.preset || 'medium');
  }

  /* ---------- preset definitions ---------- */

  _configFor(preset) {
    const dpr = window.devicePixelRatio || 1;
    if (preset === 'low') {
      return {
        pixelRatio: 1,
        shadowsEnabled: true,
        shadowMapSize: 512,
        bloom: false,
        volumetric: false,
        postProcess: false,
        reflections: false,
        reflectionQuality: 'low',
        rainParticles: false,
        lodLevel: 'low',
        drawDistance: 400,
        trafficCullDistance: 200,
      };
    }
    if (preset === 'high') {
      return {
        pixelRatio: dpr,
        shadowsEnabled: true,
        shadowMapSize: 2048,
        bloom: true,
        volumetric: true,
        postProcess: true,
        reflections: true,
        reflectionQuality: 'high',
        rainParticles: true,
        lodLevel: 'high',
        drawDistance: 1200,
        trafficCullDistance: 400,
      };
    }
    // medium
    return {
      pixelRatio: Math.min(dpr, 1.5),
      shadowsEnabled: true,
      shadowMapSize: 1024,
      bloom: true,
      volumetric: false,
      postProcess: true,
      reflections: true,
      reflectionQuality: 'medium',
      rainParticles: true,
      lodLevel: 'medium',
      drawDistance: 700,
      trafficCullDistance: 300,
    };
  }

  /* ---------- public API ---------- */

  /**
   * Apply a quality preset to every reachable subsystem.
   * @param {string} preset 'low' | 'medium' | 'high'
   */
  apply(preset) {
    preset = String(preset || this._preset).toLowerCase();
    if (preset !== 'low' && preset !== 'medium' && preset !== 'high') {
      preset = 'medium';
    }
    this._preset = preset;
    const cfg = this._configFor(preset);

    // ---- Engine renderer: pixel ratio + shadow map ----
    const engine = this._engine || window.Game.Engine;
    if (engine && typeof engine.getRenderer === 'function') {
      const renderer = engine.getRenderer();
      if (renderer) {
        if (typeof renderer.setPixelRatio === 'function') {
          renderer.setPixelRatio(cfg.pixelRatio);
        }
        if (renderer.shadowMap) {
          renderer.shadowMap.enabled = Boolean(cfg.shadowsEnabled);
        }
      }
    }
    // Engine sun light shadow map size
    if (engine && typeof engine.getSunLight === 'function') {
      const light = engine.getSunLight();
      if (light && light.shadow) {
        light.shadow.mapSize.width = cfg.shadowMapSize;
        light.shadow.mapSize.height = cfg.shadowMapSize;
        light.shadow.needsUpdate = true;
      }
    }
    // Weather directional light shadow map size (some builds light via Weather)
    const weatherLight = window.Game.Weather && window.Game.Weather.getDirectionalLight
      ? window.Game.Weather.getDirectionalLight() : null;
    if (weatherLight && weatherLight.shadow) {
      weatherLight.shadow.mapSize.width = cfg.shadowMapSize;
      weatherLight.shadow.mapSize.height = cfg.shadowMapSize;
      weatherLight.shadow.needsUpdate = true;
    }

    // ---- PostProcess: bloom / volumetric ----
    const pp = window.Game.PostProcess;
    if (pp) {
      if (typeof pp.setEnabled === 'function') pp.setEnabled(Boolean(cfg.postProcess));
      if (typeof pp.setBloom === 'function') pp.setBloom(Boolean(cfg.bloom));
      if (typeof pp.setVolumetric === 'function') pp.setVolumetric(Boolean(cfg.volumetric));
    }

    // ---- Reflections ----
    const reflections = window.Game.Reflections;
    if (reflections) {
      if (typeof reflections.setEnabled === 'function') {
        reflections.setEnabled(Boolean(cfg.reflections));
      }
      if (typeof reflections.setQuality === 'function') {
        reflections.setQuality(cfg.reflectionQuality);
      }
    }

    // ---- WeatherFX / Weather: rain particles ----
    const wx = window.Game.WeatherFX || window.Game.Weather;
    if (wx) {
      if (typeof wx.setRainParticles === 'function') {
        wx.setRainParticles(Boolean(cfg.rainParticles));
      } else if (typeof wx.setRainEnabled === 'function') {
        wx.setRainEnabled(Boolean(cfg.rainParticles));
      }
    }

    // ---- LOD / Culling ----
    const culling = window.Game.Culling;
    if (culling) {
      if (typeof culling.setLodLevel === 'function') culling.setLodLevel(cfg.lodLevel);
      if (typeof culling.setDrawDistance === 'function') {
        culling.setDrawDistance(cfg.drawDistance);
      }
      if (typeof culling.setTrafficCullDistance === 'function') {
        culling.setTrafficCullDistance(cfg.trafficCullDistance);
      }
    }
    const lod = window.Game.LOD;
    if (lod && typeof lod.setLevel === 'function') {
      lod.setLevel(cfg.lodLevel);
    }

    return this;
  }

  /** Cycle to the next preset (low -> medium -> high -> low). Returns new preset. */
  toggle() {
    const order = ['low', 'medium', 'high'];
    let idx = order.indexOf(this._preset);
    if (idx === -1) idx = 1;
    this.apply(order[(idx + 1) % 3]);
    return this.getCurrent();
  }

  /** Current preset name: 'low' | 'medium' | 'high'. */
  getCurrent() {
    return this._preset;
  }

  /** Copy of the config object for the current preset. */
  getConfig() {
    return Object.assign({}, this._configFor(this._preset));
  }

  /** Wire an Engine instance explicitly (overrides global lookup). */
  setEngine(engine) {
    this._engine = engine || null;
    return this;
  }
};
