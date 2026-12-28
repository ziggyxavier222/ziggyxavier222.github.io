// js/world/weather.js -> window.Game.Weather
// Weather system: sunny/cloudy/rain/fog/storm. setWeather(mode) overrides sky
// colour, fog density (THREE.FogExp2), rain particle system and wet-road grip.
// dayNightCycle(hour 0..23): directional light sun position, ambient dim at
// night, streetlights turn on at night. update(hour, dt) runs each frame.
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  window.Game.Weather = {
    _scene: null,
    _ambientLight: null,
    _directionalLight: null,
    _streetlights: [],   // {mesh, light}
    _rainGroup: null,
    _rainDrops: [],      // {x,y,z,vy,len}
    _mode: 'sunny',
    _targetMode: 'sunny',
    _transition: 0,
    _hour: 12,
    _streetlightsOn: false,

    init: function (scene) {
      if (!THREE) {
        console.warn('Weather: THREE not loaded');
        return this;
      }
      this._scene = scene;

      // Ambient light
      this._ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
      scene.add(this._ambientLight);

      // Directional sun light
      this._directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
      this._directionalLight.position.set(200, 400, 300);
      this._directionalLight.lookAt(0, 0, 0);
      this._directionalLight.castShadow = true;
      var d = 500;
      this._directionalLight.shadow.camera.left = -d;
      this._directionalLight.shadow.camera.right = d;
      this._directionalLight.shadow.camera.top = d;
      this._directionalLight.shadow.camera.bottom = -d;
      scene.add(this._directionalLight);

      // Fog (exp2)
      scene.fog = new THREE.FogExp2(0x87ceeb, Config.WEATHER.sunny.fogDensity);

      // Streetlights placed along roads (created lazily on first night)
      this._buildStreetlights(scene);

      // Rain particle system (hidden until raining)
      this._buildRain(scene);

      // apply initial
      this.setWeather('sunny');
      this.dayNightCycle(this._hour);

      return this;
    },

    // ---- streetlights along roads ----

    _buildStreetlights: function (scene) {
      var Roads = window.Game.Roads;
      var roads = Roads ? Roads.getRoads ? Roads.getRoads() : [] : [];
      var spacing = Config.DAY_NIGHT.streetlightSpacing;
      var color = Config.DAY_NIGHT.streetlightColor;
      var int = Config.DAY_NIGHT.streetlightIntensity;
      var range = Config.DAY_NIGHT.streetlightRange;

      var placed = [];
      roads.forEach(function (road) {
        var steps = Math.max(2, Math.floor(road.length / spacing));
        for (var i = 0; i <= steps; i++) {
          var t = i / steps;
          var p = new THREE.Vector2().lerpVectors(road.start, road.end, t);
          // skip if too close to another light
          var tooClose = placed.some(function (q) { return p.distanceTo(q) < spacing * 0.6; });
          if (tooClose) continue;
          placed.push(p);

          var pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.25, 0.25, 7, 8),
            new THREE.MeshLambertMaterial({ color: 0x777777 }));
          pole.position.set(p.x, 3.5, p.y);
          pole.castShadow = true;
          scene.add(pole);

          var light = new THREE.PointLight(color, 0, range); // intensity 0 = off
          light.position.set(p.x, 7, p.y);
          light.castShadow = false;
          scene.add(light);

          this._streetlights.push({ mesh: pole, light: light, position: p });
        }
      }, this);

      this._setStreetlightsOn(false);
    },

    _setStreetlightsOn: function (on) {
      this._streetlights.forEach(function (sl) {
        sl.light.intensity = on ? Config.DAY_NIGHT.streetlightIntensity : 0;
      });
      this._streetlightsOn = on;
    },

    // ---- rain ----

    _buildRain: function (scene) {
      var group = new THREE.Group();
      var dropCount = 300;
      var geo = new THREE.BufferGeometry();
      var positions = new Float32Array(dropCount * 2 * 3); // line segments: start+end
      var colors = new Float32Array(dropCount * 2 * 3);
      var i;
      for (i = 0; i < dropCount; i++) {
        this._resetDrop(i, positions);
        // line colour light blue
        colors[(i * 2) * 3] = 0.6; colors[(i * 2) * 3 + 1] = 0.75; colors[(i * 2) * 3 + 2] = 0.95;
        colors[(i * 2 + 1) * 3] = 0.6; colors[(i * 2 + 1) * 3 + 1] = 0.75; colors[(i * 2 + 1) * 3 + 2] = 0.95;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      var mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6 });
      var lines = new THREE.LineSegments(geo, mat);
      lines.frustumCulled = false;
      group.add(lines);
      scene.add(group);
      this._rainGroup = group;
      this._rainDrops = [];
      this._positions = positions;
      this._dropCount = dropCount;
      group.visible = false;
    },

    _resetDrop: function (i, positions) {
      var W = Config.WORLD_SIZE / 2;
      var x = MathU.randomRange(-W, W);
      var z = MathU.randomRange(-W, W);
      var y = MathU.randomRange(10, 80);
      var len = MathU.randomRange(1.5, 4);
      var vy = MathU.randomRange(12, 24);
      positions[(i * 2) * 3] = x;
      positions[(i * 2) * 3 + 1] = y;
      positions[(i * 2) * 3 + 2] = z;
      positions[(i * 2 + 1) * 3] = x;
      positions[(i * 2 + 1) * 3 + 1] = y - len;
      positions[(i * 2 + 1) * 3 + 2] = z;
      this._rainDrops[i] = { x: x, y: y, z: z, vy: vy, len: len };
    },

    _updateRain: function (dt) {
      if (!this._rainGroup) return;
      var raining = (this._mode === 'rain' || this._mode === 'storm');
      this._rainGroup.visible = raining;
      if (!raining) return;
      var positions = this._positions;
      var W = Config.WORLD_SIZE / 2;
      for (var i = 0; i < this._dropCount; i++) {
        var drop = this._rainDrops[i];
        drop.y -= drop.vy;
        if (drop.y < 0) {
          drop.y = MathU.randomRange(20, 100);
          drop.x = MathU.randomRange(-W, W);
          drop.z = MathU.randomRange(-W, W);
          drop.vy = MathU.randomRange(12, 24);
        }
        var idx = i * 2;
        positions[idx * 3] = drop.x;
        positions[idx * 3 + 1] = drop.y;
        positions[idx * 3 + 2] = drop.z;
        positions[(idx + 1) * 3] = drop.x;
        positions[(idx + 1) * 3 + 1] = drop.y - drop.len;
        positions[(idx + 1) * 3 + 2] = drop.z;
      }
      this._rainGroup.children[0].geometry.attributes.position.needsUpdate = true;
    },

    // ---- weather modes ----

    setWeather: function (mode) {
      if (!Config.WEATHER[mode]) {
        console.warn('Weather: unknown mode ' + mode);
        return this;
      }
      this._targetMode = mode;
      this._transition = 0;
      this._applyMode(mode, 1);
      return this;
    },

    _applyMode: function (mode, t) {
      t = t || 1;
      var def = Config.WEATHER[mode];
      var scene = this._scene;

      // sky colour
      if (scene.background) {
        scene.background.setHex(def.sky);
      }
      // fog colour + density
      if (scene.fog) {
        scene.fog.color.setHex(def.fog);
        scene.fog.density = def.fogDensity;
      }

      this._mode = mode;
    },

    isWet: function () {
      return this._mode === 'rain' || this._mode === 'storm';
    },

    getMode: function () {
      return this._mode;
    },

    // ---- day / night cycle ----

    dayNightCycle: function (hour) {
      this._hour = MathU.clamp(hour, 0, 23);
      var dl = this._directionalLight;
      var al = this._ambientLight;
      if (!dl || !al) return;

      // sun angle: hour 6 -> sunrise, 12 -> noon, 18 -> sunset
      // angle in radians around X/Z; 0 = noon (sun overhead)
      var dayStart = Config.DAY_NIGHT.dayStartHour;
      var nightStart = Config.DAY_NIGHT.nightStartHour;
      var isDay = hour >= dayStart && hour < nightStart;

      var t = (hour - dayStart) / (nightStart - dayStart); // 0..1 across day
      t = MathU.clamp(t, 0, 1);
      var angle = (t - 0.5) * Math.PI; // -PI/2 .. PI/2

      var sunX = Math.sin(angle);
      var sunY = Math.max(0, Math.cos(angle));
      var sunZ = -Math.cos(angle);

      dl.position.set(sunX * 800, sunY * 800 + 200, sunZ * 800);
      dl.lookAt(0, 0, 0);
      dl.intensity = isDay ? Config.DAY_NIGHT.sunIntensity : Config.DAY_NIGHT.nightSunIntensity;
      dl.color.setHex(isDay ? Config.DAY_NIGHT.daySun : Config.DAY_NIGHT.nightSun);

      var ambInt = isDay ? 0.7 : 0.25;
      var ambColor = isDay ? Config.DAY_NIGHT.dayAmbient : Config.DAY_NIGHT.nightAmbient;
      al.intensity = ambInt;
      al.color.setHex(ambColor);

      // streetlights on at night
      var night = hour < dayStart || hour >= nightStart;
      this._setStreetlightsOn(night);

      return this;
    },

    // per-frame update
    update: function (hour, dt) {
      dt = dt || 0;
      if (hour !== undefined) {
        this.dayNightCycle(hour);
      }
      this._updateRain(dt);
      return this;
    },

    // expose lights for World coordination
    getDirectionalLight: function () { return this._directionalLight; },
    getAmbientLight: function () { return this._ambientLight; },

    dispose: function () {
      if (!this._scene) return;
      try { this._scene.remove(this._ambientLight); } catch (e) {}
      try { this._scene.remove(this._directionalLight); } catch (e) {}
      this._streetlights.forEach(function (sl) {
        try { this._scene.remove(sl.mesh); } catch (e) {}
        try { this._scene.remove(sl.light); } catch (e) {}
      }, this);
      try { this._scene.remove(this._rainGroup); } catch (e) {}
      this._streetlights = [];
      this._rainDrops = [];
      this._ambientLight = null;
      this._directionalLight = null;
      this._rainGroup = null;
    }

  };

})();
