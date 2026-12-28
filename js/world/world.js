// js/world/world.js -> window.Game.World
// World coordinator: builds terrain, roads, buildings and ties together
// traffic, weather and collectibles. Exposes dayNightCycle(timeOfDay 0..1),
// getSurfaceTypeAt(x,z) and world bounds.
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  window.Game.World = {
    _scene: null,
    _bounds: { min: -Config.WORLD_SIZE / 2, max: Config.WORLD_SIZE / 2 },
    _zones: [],            // biome zones (from Terrain) with surface types
    _timeOfDay: 0.5,       // 0..1  (0 = midnight, 0.5 = noon, 1 = midnight)
    _subsystems: {},       // references to Terrain, Roads, Buildings, Traffic, Weather, Collectibles

    init: function (scene) {
      if (!THREE) {
        console.warn('World: THREE not loaded');
        return this;
      }
      this._scene = scene;

      // Initialise sub-systems in dependency order
      var Terrain = window.Game.Terrain;
      var Roads = window.Game.Roads;
      var Buildings = window.Game.Buildings;

      if (Terrain) {
        Terrain.init(scene);
        this._subsystems.terrain = Terrain;
        this._zones = Terrain.getZones ? Terrain.getZones() : [];
      }
      if (Roads) {
        Roads.init(scene);
        this._subsystems.roads = Roads;
      }
      if (Buildings) {
        Buildings.init(scene);
        this._subsystems.buildings = Buildings;
      }

      return this;
    },

    // Add a custom biome zone at runtime: {id,name,type,surface,cx,cz,hx,hz,color}
    addBiome: function (zone) {
      if (!zone) return this;
      zone = zone || {};
      zone.cx = zone.cx || 0;
      zone.cz = zone.cz || 0;
      zone.hx = zone.hx || 200;
      zone.hz = zone.hz || 200;
      zone.surface = zone.surface || 'grass';
      zone.color = zone.color || 0x5b8a4a;
      zone.type = zone.type || 'biome';
      this._zones.push(zone);
      var Terrain = this._subsystems.terrain;
      if (Terrain && Terrain.getZones) {
        // keep terrain's list in sync too
        var tz = Terrain.getZones();
        if (tz.indexOf(zone) === -1) tz.push(zone);
      }
      return this;
    },

    // timeOfDay: 0..1 where 0.5 is noon. Sets sun direction + ambient colour.
    // Delegates to Weather when available, otherwise applies directly.
    dayNightCycle: function (timeOfDay) {
      this._timeOfDay = MathU.clamp(timeOfDay, 0, 1);
      var Weather = this._subsystems.weather || window.Game.Weather;
      if (Weather && typeof Weather.dayNightCycle === 'function') {
        // Weather dayNightCycle takes hour 0..23; convert
        var hour = this._timeOfDay * 24;
        Weather.dayNightCycle(hour);
      } else {
        this._applyDayNightDirect(this._timeOfDay);
      }
      return this;
    },

    _applyDayNightDirect: function (t) {
      // Sun arcs across the sky; night = dim ambient
      var angle = (t - 0.5) * Math.PI; // -PI/2 .. PI/2
      var sunX = Math.sin(angle);
      var sunY = Math.cos(angle);
      var sunZ = -Math.cos(angle);

      var DirLight = window.Game.Weather && window.Game.Weather.getDirectionalLight
        ? window.Game.Weather.getDirectionalLight() : null;
      var AmbLight = window.Game.Weather && window.Game.Weather.getAmbientLight
        ? window.Game.Weather.getAmbientLight() : null;

      var isNight = t < 0.3 || t > 0.8;
      var ambColor = isNight ? 0x16162b : 0xffffff;
      var ambInt = isNight ? 0.3 : 0.7;
      var sunInt = isNight ? 0.1 : 1.0;
      var sunColor = isNight ? 0x444466 : 0xffffff;

      if (DirLight) {
        DirLight.position.set(sunX * 800, sunY * 800 + 200, sunZ * 800);
        DirLight.lookAt(0, 0, 0);
        DirLight.intensity = sunInt;
        DirLight.color.setHex(sunColor);
      }
      if (AmbLight) {
        AmbLight.color.setHex(ambColor);
        AmbLight.intensity = ambInt;
      }
    },

    // Surface type at world (x,z). Roads override biomes to asphalt.
    getSurfaceTypeAt: function (x, z) {
      // Nearest road -> asphalt
      var Roads = this._subsystems.roads || window.Game.Roads;
      if (Roads && typeof Roads.nearestRoad === 'function') {
        var nr = Roads.nearestRoad(x, z);
        if (nr && nr.dist < Config.ROAD_WIDTH / 2 + 1) {
          return 'asphalt';
        }
      }
      // Otherwise biome zone (topmost wins)
      for (var i = this._zones.length - 1; i >= 0; i--) {
        var zone = this._zones[i];
        if (MathU.pointInRect(x, z, zone.cx, zone.cz, zone.hx, zone.hz)) {
          return zone.surface;
        }
      }
      return 'grass';
    },

    // Grip multiplier for a surface (respects weather wet override)
    getGrip: function (surface) {
      var Weather = this._subsystems.weather || window.Game.Weather;
      var base = Config.SURFACE_GRIP[surface] || Config.SURFACE_GRIP.grass;
      if (Weather && typeof Weather.isWet === 'function' && Weather.isWet()) {
        return Config.SURFACE_GRIP.wet;
      }
      return base;
    },

    getBounds: function () {
      return { min: this._bounds.min, max: this._bounds.max };
    },

    getTimeOfDay: function () {
      return this._timeOfDay;
    },

    getSubsystem: function (name) {
      return this._subsystems[name] || null;
    },

    getTerrain: function () { return this._subsystems.terrain || null; },
    getRoads: function () { return this._subsystems.roads || null; },
    getBuildings: function () { return this._subsystems.buildings || null; },

    dispose: function () {
      Object.keys(this._subsystems).forEach(function (k) {
        var s = this._subsystems[k];
        if (s && typeof s.dispose === 'function') s.dispose();
      }, this);
      this._subsystems = {};
      this._zones = [];
    }
  };

})();
