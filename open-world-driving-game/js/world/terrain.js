// js/world/terrain.js -> window.Game.Terrain
// Procedural ground: a large base plane divided into coloured biome zones,
// each with a surface type. Simple raised ridges/boxes for mountains.
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  window.Game.Terrain = {
    _scene: null,
    _meshes: [],
    _zones: [],            // {id, name, type, surface, cx, cz, hx, hz, color, mesh}
    _baseMesh: null,

    // biome definitions used when no explicit zone list is provided
    _defaultZones: function () {
      var W = Config.WORLD_SIZE / 2;
      return [
        { id: 'countryside', name: 'Countryside', type: 'biome', surface: 'grass',
          cx: -1200, cz: 1200, hx: 500, hz: 400, color: Config.BIOMES.countryside.color },
        { id: 'forest', name: 'Forest', type: 'biome', surface: 'dirt',
          cx: -1500, cz: 700, hx: 450, hz: 450, color: Config.BIOMES.forest.color },
        { id: 'city', name: 'City', type: 'city', surface: 'asphalt',
          cx: -800, cz: -800, hx: 520, hz: 520, color: Config.BIOMES.city.color },
        { id: 'suburbs', name: 'Suburbs', type: 'suburbs', surface: 'grass',
          cx: 900, cz: -800, hx: 460, hz: 460, color: Config.BIOMES.suburbs.color },
        { id: 'industrial', name: 'Industrial', type: 'industrial', surface: 'concrete',
          cx: 100, cz: -1500, hx: 420, hz: 320, color: Config.BIOMES.industrial.color },
        { id: 'highway', name: 'Highway', type: 'highway', surface: 'asphalt',
          cx: 0, cz: 1500, hx: 1500, hz: 220, color: Config.BIOMES.highway.color },
        { id: 'mountain', name: 'Mountain', type: 'mountain', surface: 'gravel',
          cx: 1500, cz: 100, hx: 360, hz: 360, color: Config.BIOMES.mountain.color },
        { id: 'desert', name: 'Desert', type: 'desert', surface: 'sand',
          cx: 1750, cz: -1400, hx: 360, hz: 260, color: Config.BIOMES.desert.color },
        { id: 'beach', name: 'Beach', type: 'beach', surface: 'sand',
          cx: -1700, cz: -1500, hx: 300, hz: 200, color: Config.BIOMES.beach.color },
        { id: 'racetrack', name: 'Racetrack', type: 'racetrack', surface: 'asphalt',
          cx: 1200, cz: 1050, hx: 300, hz: 300, color: Config.BIOMES.racetrack.color }
      ];
    },

    init: function (scene) {
      if (!THREE) {
        console.warn('Terrain: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._meshes = [];
      this._zones = this._defaultZones();

      // Base ground plane covering the whole world (grass colour)
      this._baseMesh = this._makeGroundPlane(
        Config.TERRAIN_SIZE, Config.TERRAIN_SIZE,
        Config.BIOMES.countryside.color, 0, 0, 0);
      scene.add(this._baseMesh);
      this._meshes.push(this._baseMesh);

      // Draw each biome zone on top of the base
      var self = this;
      this._zones.forEach(function (zone) {
        var mw = zone.hx * 2, mh = zone.hz * 2;
        var mesh = self._makeGroundPlane(mw, mh, zone.color, zone.cx, 0.01, zone.cz);
        scene.add(mesh);
        self._meshes.push(mesh);
        zone.mesh = mesh;
      });

      // Mountain height variation: raised ridges + a few peaks inside mountain zone
      this._addMountains(scene);

      return this;
    },

    _makeGroundPlane: function (w, d, color, x, y, z) {
      var geo = new THREE.PlaneGeometry(w, d);
      var mat = new THREE.MeshLambertMaterial({ color: color });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      return mesh;
    },

    _addBox: function (scene, w, h, d, color, x, y, z, receiveShadow, castShadow) {
      var geo = new THREE.BoxGeometry(w, h, d);
      var mat = new THREE.MeshLambertMaterial({ color: color });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      if (receiveShadow) mesh.receiveShadow = true;
      if (castShadow) mesh.castShadow = true;
      scene.add(mesh);
      this._meshes.push(mesh);
      return mesh;
    },

    _addMountains: function (scene) {
      var mz = this._zones.find(function (z) { return z.id === 'mountain'; });
      if (!mz) return;
      var cx = mz.cx, cz = mz.cz;
      var color = Config.BIOMES.mountain.color;
      var shadow = true;

      // A few big peaks
      this._addBox(scene, 120, 160, 140, color, cx - 100, 80, cz - 60, shadow, shadow);
      this._addBox(scene, 100, 130, 110, color, cx + 150, 60, cz + 120, shadow, shadow);
      this._addBox(scene, 140, 190, 160, color, cx - 220, 100, cz + 200, shadow, shadow);
      this._addBox(scene, 90, 110, 100, color, cx + 240, 40, cz - 180, shadow, shadow);

      // Ridges (long thin raised boxes)
      var ridges = [
        { w: 300, h: 60, d: 40, x: cx - 260, y: 30, z: cz, rx: 0 },
        { w: 40, h: 80, d: 320, x: cx + 180, y: 40, z: cz - 150, rx: 0 },
        { w: 260, h: 50, d: 30, x: cx + 60, y: 20, z: cz + 280, rx: 0 },
        { w: 50, h: 70, d: 260, x: cx - 180, y: 30, z: cz + 180, rx: 0 }
      ];
      ridges.forEach(function (r) {
        var mesh = this._addBox(scene, r.w, r.h, r.d, color, r.x, r.y, r.z, shadow, shadow);
        if (r.rx) mesh.rotation.x = r.rx;
      }, this);
    },

    // Public API ---------------------------------------------------------

    getZones: function () {
      return this._zones;
    },

    // Surface type at world (x,z). Returns one of Config.SURFACE_GRIP keys.
    getSurfaceTypeAt: function (x, z) {
      // Check zones from last-drawn (topmost) to first
      for (var i = this._zones.length - 1; i >= 0; i--) {
        var zone = this._zones[i];
        if (MathU.pointInRect(x, z, zone.cx, zone.cz, zone.hx, zone.hz)) {
          return zone.surface;
        }
      }
      return 'grass';
    },

    dispose: function () {
      if (!this._scene) return;
      this._meshes.forEach(function (m) {
        try { this._scene.remove(m); } catch (e) {}
      }, this);
      if (this._baseMesh) {
        try { this._scene.remove(this._baseMesh); } catch (e) {}
      }
      this._meshes = [];
      this._zones = [];
      this._baseMesh = null;
    }
  };

})();
