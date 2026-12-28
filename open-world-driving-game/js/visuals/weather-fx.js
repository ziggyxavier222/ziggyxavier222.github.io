// js/visuals/weather-fx.js -> window.Game.WeatherFX.WeatherEffects
// Step 5 of rainy-night-city pipeline:
//   - Rain streaks (THREE.Points, falling streaks with wind)
//   - Volumetric streetlight beams (additive cones + glow particles visible through fog)
//   - Player headlight beams (from vehicle forward)
//   - Weather-driven fog density and color
// Plain script file (no ES modules). Attached to window.Game.WeatherFX.
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var THREE = window.THREE;

  var WeatherEffects = {
    _scene: null,
    _world: null,
    _rain: null,
    _beams: [],
    _rainEnabled: false,
    _rainIntensity: 0,
    _fogEnabled: true,
    _lowQuality: false,

    init: function (scene, world) {
      if (!THREE) {
        console.warn('WeatherFX: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._world = world;
      this._initRain();
      return this;
    },

    setLowQuality: function (on) {
      this._lowQuality = on !== false;
      if (this._rain) {
        this._rain.visible = this._lowQuality ? false : this._rain.visible;
      }
      return this;
    },

    /* ------------------------------------------------------------------ */
    /* Rain                                                               */
    /* ------------------------------------------------------------------ */

    _initRain: function () {
      var count = this._lowQuality ? 1000 : 4000;
      var positions = new Float32Array(count * 3);
      var velocities = new Float32Array(count * 3);
      var lifetimes = new Float32Array(count);

      var range = this._lowQuality ? 200 : 400;
      for (var i = 0; i < count; i++) {
        this._resetRainDrop(positions, velocities, lifetimes, i, true, range);
      }

      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('velocity', new THREE.BufferAttribute(velocities, 3));
      geo.setAttribute('lifetime', new THREE.BufferAttribute(lifetimes, 1));

      var mat = new THREE.PointsMaterial({
        color: 0xaaaaee,
        size: this._lowQuality ? 0.2 : 0.15,
        transparent: true,
        opacity: 0.6,
        sizeAttenuation: true
      });

      this._rain = new THREE.Points(geo, mat);
      this._rain.frustumCulled = false;
      this._rain.visible = false;
      this._scene.add(this._rain);

      this._rainPositions = positions;
      this._rainVelocities = velocities;
      this._rainLifetimes = lifetimes;
      this._rainCount = count;
    },

    _resetRainDrop: function (pos, vel, life, idx, randomize, range) {
      var base = idx * 3;
      if (randomize) {
        pos[base] = Math.random() * range * 2 - range;
        pos[base + 1] = Math.random() * 60 + 10;
        pos[base + 2] = Math.random() * range * 2 - range;
        vel[base] = (Math.random() - 0.5) * 2;
        vel[base + 1] = -(15 + Math.random() * 20);
        vel[base + 2] = (Math.random() - 0.5) * 2;
        life[idx] = Math.random();
      }
    },

    setRain: function (on, intensity) {
      this._rainEnabled = on !== false;
      this._rainIntensity = intensity !== undefined ? intensity : (on ? 1 : 0);
      if (this._rain) {
        this._rain.visible = this._rainEnabled && this._rainIntensity > 0 && !this._lowQuality;
      }
      return this;
    },

    /* ------------------------------------------------------------------ */
    /* Volumetric beams                                                   */
    /* ------------------------------------------------------------------ */

    addBeam: function (position, target, color, intensity) {
      if (!THREE) return null;
      var len = position.distanceTo(target);
      var coneGeo = new THREE.ConeGeometry(0.3, len, 6, 1, true);
      coneGeo.rotateX(Math.PI / 2);
      coneGeo.translate(0, len / 2, 0); // cone base at position, tip at target
      var coneMat = new THREE.MeshBasicMaterial({
        color: color !== undefined ? color : 0xffeecc,
        transparent: true,
        opacity: 0.04,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var cone = new THREE.Mesh(coneGeo, coneMat);

      var pcount = this._lowQuality ? 10 : 30;
      var pgeo = new THREE.BufferGeometry();
      var ppos = new Float32Array(pcount * 3);
      for (var i = 0; i < pcount; i++) {
        ppos[i * 3] = (Math.random() - 0.5) * 0.5;
        ppos[i * 3 + 1] = Math.random() * len;
        ppos[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
      }
      pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
      var pmat = new THREE.PointsMaterial({
        color: color !== undefined ? color : 0xffeecc,
        size: 0.12,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var particles = new THREE.Points(pgeo, pmat);

      var group = new THREE.Group();
      group.add(cone);
      group.add(particles);
      if (this._scene) this._scene.add(group);

      // Build a matrix that aims the cone from position toward target
      var dir = new THREE.Vector3().subVectors(target, position).normalize();
      var up = new THREE.Vector3(0, 1, 0);
      var targetQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      group.position.copy(position);
      group.quaternion.copy(targetQuat);
      group.updateMatrixWorld();

      var beam = {
        group: group,
        cone: cone,
        particles: particles,
        position: position.clone(),
        target: target.clone(),
        color: color !== undefined ? color : 0xffeecc,
        intensity: intensity !== undefined ? intensity : 1.0,
        visible: true
      };
      this._beams.push(beam);
      return beam;
    },

    _clearBeams: function () {
      this._beams.forEach(function (b) {
        if (b.group && b.group.parent) b.group.parent.remove(b.group);
        if (b.cone && b.cone.geometry) b.cone.geometry.dispose();
        if (b.cone && b.cone.material) b.cone.material.dispose();
        if (b.particles && b.particles.geometry) b.particles.geometry.dispose();
        if (b.particles && b.particles.material) b.particles.material.dispose();
      });
      this._beams = [];
    },

    /* ------------------------------------------------------------------ */
    /* Update                                                             */
    /* ------------------------------------------------------------------ */

    update: function (weather, rainIntensity, streetlights, headlights) {
      var dt = 0.016;

      // --- Rain ---
      if (this._rain && this._rainPositions) {
        var rainOn = (weather === 'rain' || weather === 'storm') && rainIntensity > 0 && !this._lowQuality;
        if (rainOn !== this._rainEnabled) {
          this.setRain(rainOn, rainIntensity);
        }
        if (this._rainEnabled && this._rain.visible) {
          var count = this._rainCount;
          var pos = this._rainPositions;
          var vel = this._rainVelocities;
          var life = this._rainLifetimes;
          var attrPos = this._rain.geometry.attributes.position;
          for (var i = 0; i < count; i++) {
            var b = i * 3;
            pos[b] += vel[b] * dt;
            pos[b + 1] += vel[b + 1] * dt;
            pos[b + 2] += vel[b + 2] * dt;
            life[i] += dt * 0.5;
            if (pos[b + 1] < -5 || life[i] > 1) {
              this._resetRainDrop(pos, vel, life, i, false, 400);
              pos[b + 1] = 60;
            }
          }
          attrPos.needsUpdate = true;
          this._rain.material.opacity = 0.3 + rainIntensity * 0.5;
        }
      }

      // --- Volumetric beams ---
      this._updateBeams(streetlights, headlights, weather, rainIntensity);

      // --- Fog ---
      if (this._fogEnabled && this._scene) {
        var fogDensity = 0.0001;
        var fogColor = 0x6b7c93;
        if (weather === 'fog') { fogDensity = 0.0014; fogColor = 0xa9a9a9; }
        else if (weather === 'rain' || weather === 'storm') { fogDensity = 0.00018; fogColor = 0x4a5a70; }
        else if (weather === 'cloudy') { fogDensity = 0.00008; fogColor = 0xb0c4de; }
        else if (weather === 'sunny') { fogDensity = 0.00004; fogColor = 0x87ceeb; }
        this._scene.fog = new THREE.FogExp2(fogColor, fogDensity);
      }
    },

    _updateBeams: function (streetlights, headlights, weather, rainIntensity) {
      var isNight = (weather === 'storm' || rainIntensity > 0);
      var beamVisible = isNight || rainIntensity > 0;

      this._clearBeams();

      var add = function (pos, target, color, intensity) {
        if (!pos || !target) return;
        if (!beamVisible) return;
        var beam = this.addBeam(pos, target, color, intensity);
        // Dim beams in daylight
        if (beam) {
          beam.group.visible = beamVisible;
          beam.cone.material.opacity = 0.04 * intensity * (beamVisible ? 1 : 0.1);
          beam.particles.material.opacity = 0.35 * intensity * (beamVisible ? 1 : 0.1);
        }
      }.bind(this);

      // Streetlights: shine downward
      if (streetlights && Array.isArray(streetlights)) {
        streetlights.forEach(function (sl) {
          var p = sl.position || sl;
          var t = p.clone();
          t.y -= 6;
          add(p, t, 0xffeecc, sl.intensity || 1.0);
        });
      }

      // Headlights: from player vehicle forward
      if (headlights && headlights.position && headlights.direction) {
        var p = headlights.position.clone();
        var t = p.clone().add(headlights.direction.clone().multiplyScalar(35));
        add(p, t, 0xffffff, headlights.intensity || 1.0);
      }
    },

    /* ------------------------------------------------------------------ */
    /* Public API                                                         */
    /* ------------------------------------------------------------------ */

    toggleFog: function (on) {
      this._fogEnabled = on !== false;
      if (!on && this._scene) this._scene.fog = null;
      return this;
    },

    dispose: function () {
      this._clearBeams();
      if (this._rain && this._rain.geometry) this._rain.geometry.dispose();
      if (this._rain && this._rain.material) this._rain.material.dispose();
    }
  };

  window.Game.WeatherFX = window.Game.WeatherFX || {};
  window.Game.WeatherFX.WeatherEffects = WeatherEffects;
  window.Game.WeatherFX = WeatherEffects;

})();
