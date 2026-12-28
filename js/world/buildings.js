// js/world/buildings.js -> window.Game.Buildings
// Procedural city buildings, suburbs houses, gas stations, parking lots,
// dealership markers, bridges and tunnels. Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  window.Game.Buildings = {
    _scene: null,
    _meshes: [],

    init: function (scene) {
      if (!THREE) {
        console.warn('Buildings: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._meshes = [];

      this._cityBuildings(scene);
      this._suburbsHouses(scene);
      this._gasStations(scene);
      this._parkingLots(scene);
      this._dealershipMarkers(scene);
      this._bridges(scene);
      this._tunnels(scene);

      return this;
    },

    // ---- internal helpers ----

    _addBox: function (w, h, d, color, x, y, z, opts) {
      opts = opts || {};
      var geo = new THREE.BoxGeometry(w, h, d);
      var mat = new THREE.MeshLambertMaterial({ color: color });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      if (opts.castShadow !== false) mesh.castShadow = true;
      if (opts.receiveShadow !== false) mesh.receiveShadow = true;
      this._scene.add(mesh);
      this._meshes.push(mesh);
      return mesh;
    },

    _addCylinder: function (rTop, rBot, h, color, x, y, z, opts) {
      opts = opts || {};
      var geo = new THREE.CylinderGeometry(rTop, rBot, h, 12);
      var mat = new THREE.MeshLambertMaterial({ color: color });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      if (opts.castShadow !== false) mesh.castShadow = true;
      if (opts.receiveShadow !== false) mesh.receiveShadow = true;
      this._scene.add(mesh);
      this._meshes.push(mesh);
      return mesh;
    },

    // ---- City buildings: grid of extruded boxes, varying height ----
    _cityBuildings: function (scene) {
      var cx = -800, cz = -800; // city centre
      var hx = 500, hz = 500;
      var spacing = 46;
      var colors = [0xe8e8e8, 0xdcdcdc, 0xf0f0f0, 0xb0c4de, 0xaaaaaa, 0x9fb3c8];

      var startX = cx - hx + 60;
      var startZ = cz - hz + 60;
      var endX = cx + hx - 60;
      var endZ = cz + hz - 60;

      for (var x = startX; x <= endX; x += spacing) {
        for (var z = startZ; z <= endZ; z += spacing) {
          // Skip the exact road intersection centres loosely
          if (Math.abs(x - cx) < 30 && Math.abs(z - cz) < 30) continue;
          var height = MathU.randomInt(18, 130);
          var w = MathU.randomInt(26, 42);
          var d = MathU.randomInt(26, 42);
          var color = MathU.pick(colors);
          var y = height / 2;
          this._addBox(w, height, d, color, x, y, z);
          // Roof cap (slightly darker)
          var roof = this._addBox(w * 1.06, 4, d * 1.06, color * 0.85, x, height + 2, z);
          roof.castShadow = true;
          roof.receiveShadow = true;
          // Occasional window detail (tall thin box)
          if (Math.random() > 0.7) {
            this._addBox(3, height * 0.6, 1, 0x334455, x - w / 2 - 1.6, height * 0.4, z);
          }
        }
      }
    },

    // ---- Suburbs houses: smaller, with a pitched roof ----
    _suburbsHouses: function (scene) {
      var cx = 900, cz = -800;
      var hx = 440, hz = 440;
      var spacing = 56;
      var colors = [0xe6d5a8, 0xd4a373, 0xc9a880, 0xf5deb3, 0xdeb887];

      var startX = cx - hx + 40;
      var startZ = cz - hz + 40;
      var endX = cx + hx - 40;
      var endZ = cz + hz - 40;

      for (var x = startX; x <= endX; x += spacing) {
        for (var z = startZ; z <= endZ; z += spacing) {
          var height = MathU.randomInt(6, 11);
          var w = MathU.randomInt(16, 24);
          var d = MathU.randomInt(16, 24);
          var color = MathU.pick(colors);
          this._addBox(w, height, d, color, x, height / 2, z);
          // roof (pitched: box on top)
          var rh = 6;
          this._addBox(w * 1.2, rh, d * 1.2, 0x6b4423, x, height + rh / 2, z);
          // chimney
          if (Math.random() > 0.6) {
            this._addBox(2, 4, 2, 0x555555, x + w / 2 - 2, height + rh + 2, z);
          }
        }
      }
    },

    // ---- Gas stations: canopy on poles + pumps ----
    _gasStations: function (scene) {
      var stations = [
        { x: -700, z: -700 },
        { x: 1100, z: -700 },
        { x: 200, z: 1300 }
      ];
      stations.forEach(function (s) {
        var canopyW = 34, canopyD = 22, canopyH = 7;
        var poleH = canopyH;
        // canopy roof
        this._addBox(canopyW, 1.2, canopyD, 0x222222, s.x, canopyH, s.z);
        // four corner poles
        var px = [s.x - canopyW / 2 + 2, s.x + canopyW / 2 - 2];
        var pz = [s.z - canopyD / 2 + 2, s.z + canopyD / 2 - 2];
        px.forEach(function (x) {
          pz.forEach(function (z) {
            this._addCylinder(0.6, 0.6, poleH, 0x999999, x, poleH / 2, z);
          }, this);
        }, this);
        // pumps (two)
        var pumpColor = 0xff4444;
        this._addBox(1.2, 2.2, 0.8, pumpColor, s.x - 6, 1.1, s.z - 4);
        this._addBox(1.2, 2.2, 0.8, pumpColor, s.x + 6, 1.1, s.z + 4);
        // sign pole
        this._addCylinder(0.4, 0.4, 10, 0x777777, s.x, 5, s.z);
        this._addBox(6, 1.2, 0.4, 0xffdd00, s.x, 10.6, s.z);
      }, this);
    },

    // ---- Parking lots: marked asphalt + poles ----
    _parkingLots: function (scene) {
      var lots = [
        { x: -400, z: -650, w: 120, d: 90 },
        { x: 1300, z: -600, w: 100, d: 80 },
        { x: -1400, z: 1000, w: 90, d: 70 }
      ];
      lots.forEach(function (l) {
        // lot surface
        this._addBox(l.w, 0.6, l.d, 0x4a4a4a, l.x, 0.3, l.z);
        // white parking lines
        var lineCount = Math.floor(l.w / 8);
        for (var i = 0; i < lineCount; i++) {
          var lx = l.x - l.w / 2 + 4 + i * 8;
          this._addBox(0.3, 0.7, 4, 0xffffff, lx, 0.61, l.z);
        }
        // light poles
        for (var i = 0; i < 4; i++) {
          var px = l.x + MathU.randomRange(-l.w / 2 + 6, l.w / 2 - 6);
          var pz = l.z + MathU.randomRange(-l.d / 2 + 6, l.d / 2 - 6);
          this._addCylinder(0.35, 0.35, 7, 0x888888, px, 3.5, pz);
        }
      }, this);
    },

    // ---- Dealership markers: floating flags ----
    _dealershipMarkers: function (scene) {
      var flags = [
        { x: -900, z: -900, color: 0xff4444 },
        { x: 1000, z: -900, color: 0x44ff44 },
        { x: 1400, z: 1200, color: 0x4444ff }
      ];
      flags.forEach(function (f) {
        // pole
        this._addCylinder(0.25, 0.25, 10, 0x777777, f.x, 5, f.z);
        // flag (plane) - use a thin box
        this._addBox(4, 3, 0.2, f.color, f.x + 2, 8, f.z);
        // store userData for bobbing animation
        var mesh = this._meshes[this._meshes.length - 1];
        mesh.userData.bob = { baseY: 8, speed: 2 + Math.random(), offset: Math.random() * Math.PI * 2 };
      }, this);
    },

    // ---- Bridge: raised road over a ravine with pillars ----
    _bridges: function (scene) {
      var bridge = { x: 400, z: -300, length: 260, width: 14, height: 18 };
      var y = bridge.height;
      // bridge deck
      this._addBox(bridge.length, 2, bridge.width, 0x3a3a3a, bridge.x, y + 1, bridge.z);
      // railings
      this._addBox(bridge.length, 0.8, 0.6, 0xeeeeee, bridge.x, y + 1.4, bridge.z - bridge.width / 2 - 0.4);
      this._addBox(bridge.length, 0.8, 0.6, 0xeeeeee, bridge.x, y + 1.4, bridge.z + bridge.width / 2 + 0.4);
      // pillars
      var pillarCount = 5;
      for (var i = 0; i < pillarCount; i++) {
        var px = bridge.x - bridge.length / 2 + (i / (pillarCount - 1)) * bridge.length;
        this._addCylinder(1.2, 1.2, y, 0x888888, px, y / 2, bridge.z);
      }
    },

    // ---- Tunnel: road through a hill ----
    _tunnels: function (scene) {
      var tunnel = { x: -200, z: 1400, length: 60, width: 14, height: 14 };
      // tunnel portal (dark box)
      this._addBox(tunnel.width, tunnel.height, tunnel.length, 0x1a1a1a, tunnel.x, tunnel.height / 2, tunnel.z);
      // hill mounds on sides
      this._addBox(40, 16, 60, 0x5b8a4a, tunnel.x - 55, 8, tunnel.z);
      this._addBox(40, 16, 60, 0x5b8a4a, tunnel.x + 55, 8, tunnel.z);
    },

    // Public API ---------------------------------------------------------

    getMeshes: function () {
      return this._meshes;
    },

    dispose: function () {
      if (!this._scene) return;
      this._meshes.forEach(function (m) {
        try { this._scene.remove(m); } catch (e) {}
      }, this);
      this._meshes = [];
    }

  };

})();
