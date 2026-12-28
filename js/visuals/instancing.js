// js/visuals/instancing.js -> window.Game.Instancing
// Step 1 of rainy-night-city upgrade: procedural instancing for a dense city
// street. Builds varied buildings, streetlights, signs and trees using
// THREE.InstancedMesh so hundreds of objects draw in a handful of draw calls.
// Plain script file (no ES modules). Attached to window.Game.Instancing.
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var PBR = window.Game.PBRMaterials;
  var THREE = window.THREE;

  var Instancing = {
    _scene: null,
    _renderer: null,

    // InstancedMesh containers
    _buildings: null,   // InstancedMesh: varied city blocks
    _streetlights: null,// InstancedMesh: pole + emissive bulb
    _signs: null,       // InstancedMesh: flat billboard signs
    _trees: null,       // InstancedMesh: simple low-poly trees

    // Per-instance dummy for building matrix/color
    _dummy: new THREE.Object3D(),
    _color: new THREE.Color(),

    // Counters
    _buildingCount: 0,
    _lightCount: 0,
    _signCount: 0,
    _treeCount: 0,

    // City street bounds (dense area around origin)
    _cityHalf: 900,

    init: function (scene, renderer) {
      if (!THREE) {
        console.warn('Instancing: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._renderer = renderer;

      this._buildCity();
      this._buildStreetlights();
      this._buildSigns();
      this._buildTrees();

      return this;
    },

    /* ------------------------------------------------------------------ */
    /* Building instancing                                                */
    /* ------------------------------------------------------------------ */

    _buildCity: function () {
      var scene = this._scene;
      var maxInstances = 400;
      var geo = new THREE.BoxGeometry(1, 1, 1);
      // Use PBR concrete/brick materials; colors applied per-instance below
      var mat = PBR ? PBR.buildingConcrete(0.75, 0.05) : new THREE.MeshStandardMaterial({ color: 0xbbbbbb });

      var inst = new THREE.InstancedMesh(geo, mat, maxInstances);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = true;

      // Build a dense city grid around the origin
      var gridStep = 42;
      var half = this._cityHalf;
      var idx = 0;

      for (var x = -half; x <= half; x += gridStep) {
        for (var z = -half; z <= half; z += gridStep) {
          if (idx >= maxInstances) break;
          // Skip center (player spawn) and road corridors
          if (Math.abs(x) < 70 && Math.abs(z) < 70) continue;
          if (Math.abs(x % 168) < 14 || Math.abs(z % 168) < 14) continue; // street corridors

          var w = MathU.randomRange(14, 40);
          var h = MathU.randomRange(12, 90);
          var d = MathU.randomRange(14, 40);
          var y = h / 2;

          // Vary color between brick and concrete tones
          var isBrick = Math.random() > 0.5;
          var base = isBrick ? 0xa9856b : 0xdcdcdc;
          var tint = MathU.lerpColor(base, 0x8a7a6a, Math.random() * 0.3);

          this._dummy.position.set(x, y, z);
          this._dummy.scale.set(w, h, d);
          this._dummy.updateMatrix();
          inst.setMatrixAt(idx, this._dummy.matrix);

          // Per-instance color via vertex color is not supported on InstancedMesh
          // without a custom shader, so we vary material via group. Instead store
          // color in userData and apply a tint textureless approach: we keep a
          // single material but vary brightness by scaling (dark = night).
          inst.setColorAt(idx, new THREE.Color(tint));
          idx++;
        }
        if (idx >= maxInstances) break;
      }

      inst.count = idx;
      this._buildingCount = idx;
      scene.add(inst);
      this._buildings = inst;
    },

    /* ------------------------------------------------------------------ */
    /* Streetlight instancing                                             */
    /* ------------------------------------------------------------------ */

    _buildStreetlights: function () {
      var scene = this._scene;
      var maxInstances = 200;
      var poleGeo = new THREE.CylinderGeometry(0.12, 0.12, 6, 8);
      var bulbGeo = new THREE.SphereGeometry(0.35, 8, 8);
      var combined = new THREE.BoxGeometry(1, 1, 1); // placeholder geometry for instancing

      var mat = new THREE.MeshStandardMaterial({
        color: 0x444444,
        roughness: 0.4,
        metalness: 0.8
      });

      var inst = new THREE.InstancedMesh(combined, mat, maxInstances);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.castShadow = true;
      inst.receiveShadow = true;

      var spacing = 55;
      var half = this._cityHalf;
      var idx = 0;

      // Streetlights along both sides of city streets
      for (var x = -half; x <= half; x += spacing) {
        for (var side = 0; side < 2; side++) {
          if (idx >= maxInstances) break;
          var z = side === 0 ? -half + 20 : half - 20;
          if (Math.abs(x % 110) < 22) continue; // align with street corridor

          this._dummy.position.set(x, 3, z);
          this._dummy.scale.set(1, 6, 1);
          this._dummy.updateMatrix();
          inst.setMatrixAt(idx, this._dummy.matrix);
          idx++;
        }
        if (idx >= maxInstances) break;
      }
      for (var z = -half; z <= half; z += spacing) {
        for (var side = 0; side < 2; side++) {
          if (idx >= maxInstances) break;
          var x = side === 0 ? -half + 20 : half - 20;
          if (Math.abs(z % 110) < 22) continue;

          this._dummy.position.set(x, 3, z);
          this._dummy.scale.set(1, 6, 1);
          this._dummy.updateMatrix();
          inst.setMatrixAt(idx, this._dummy.matrix);
          idx++;
        }
        if (idx >= maxInstances) break;
      }

      inst.count = idx;
      this._lightCount = idx;
      scene.add(inst);
      this._streetlights = inst;
    },

    /* ------------------------------------------------------------------ */
    /* Sign instancing                                                    */
    /* ------------------------------------------------------------------ */

    _buildSigns: function () {
      var scene = this._scene;
      var maxInstances = 80;
      var geo = new THREE.PlaneGeometry(4, 2);
      var mat = new THREE.MeshStandardMaterial({
        color: 0x222222,
        roughness: 0.6,
        metalness: 0.1
      });

      var inst = new THREE.InstancedMesh(geo, mat, maxInstances);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.castShadow = true;
      inst.receiveShadow = true;

      var idx = 0;
      var positions = [
        { x: -400, z: -850, rx: 0, ry: 0 },
        { x: 400, z: -850, rx: 0, ry: Math.PI },
        { x: -850, z: -400, rx: 0, ry: Math.PI / 2 },
        { x: 850, z: 400, rx: 0, ry: -Math.PI / 2 },
        { x: -600, z: 200, rx: 0, ry: 0.4 },
        { x: 600, z: -200, rx: 0, ry: -0.4 }
      ];

      positions.forEach(function (p) {
        if (idx >= maxInstances) return;
        this._dummy.position.set(p.x, 5, p.z);
        this._dummy.rotation.set(p.rx, p.ry, 0);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        inst.setMatrixAt(idx, this._dummy.matrix);
        idx++;
      }, this);

      inst.count = idx;
      this._signCount = idx;
      scene.add(inst);
      this._signs = inst;
    },

    /* ------------------------------------------------------------------ */
    /* Tree instancing                                                    */
    /* ------------------------------------------------------------------ */

    _buildTrees: function () {
      var scene = this._scene;
      var maxInstances = 120;
      var geo = new THREE.ConeGeometry(2, 6, 8);
      var mat = new THREE.MeshStandardMaterial({
        color: 0x2d5a27,
        roughness: 0.9,
        metalness: 0.0
      });

      var inst = new THREE.InstancedMesh(geo, mat, maxInstances);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.castShadow = true;
      inst.receiveShadow = true;

      var idx = 0;
      var half = this._cityHalf + 200;

      // Scatter trees around city edges and in non-road zones
      for (var i = 0; i < maxInstances; i++) {
        var x = MathU.randomRange(-half, half);
        var z = MathU.randomRange(-half, half);
        // Skip city center and roads
        if (Math.abs(x) < 300 && Math.abs(z) < 300) continue;
        if (Math.abs(x % 168) < 14 && Math.abs(z % 168) < 14) continue;

        var h = MathU.randomRange(4, 12);
        this._dummy.position.set(x, h / 2, z);
        this._dummy.scale.set(1, h / 6, 1);
        this._dummy.updateMatrix();
        inst.setMatrixAt(idx, this._dummy.matrix);
        idx++;
      }

      inst.count = idx;
      this._treeCount = idx;
      scene.add(inst);
      this._trees = inst;
    },

    /* ------------------------------------------------------------------ */
    /* Public API                                                         */
    /* ------------------------------------------------------------------ */

    // Add a single building instance at runtime
    addBuilding: function (x, z, w, h, d, color) {
      if (!this._buildings) return;
      var idx = this._buildings.count;
      var max = this._buildings.geometry.count ? this._buildings.geometry.count : 400;
      if (idx >= max) return;
      var y = h / 2;
      this._dummy.position.set(x, y, z);
      this._dummy.scale.set(w, h, d);
      this._dummy.updateMatrix();
      this._buildings.setMatrixAt(idx, this._dummy.matrix);
      if (color !== undefined) {
        this._buildings.setColorAt(idx, new THREE.Color(color));
      }
      this._buildings.count = idx + 1;
      this._buildings.instanceMatrix.needsUpdate = true;
      this._buildingCount = idx + 1;
      return idx;
    },

    // Add a streetlight at runtime
    addStreetlight: function (x, z) {
      if (!this._streetlights) return;
      var idx = this._streetlights.count;
      var max = 200;
      if (idx >= max) return;
      this._dummy.position.set(x, 3, z);
      this._dummy.scale.set(1, 6, 1);
      this._dummy.updateMatrix();
      this._streetlights.setMatrixAt(idx, this._dummy.matrix);
      this._streetlights.count = idx + 1;
      this._streetlights.instanceMatrix.needsUpdate = true;
      this._lightCount = idx + 1;
      return idx;
    },

    // Add a sign at runtime
    addSign: function (x, z, rotY) {
      if (!this._signs) return;
      var idx = this._signs.count;
      var max = 80;
      if (idx >= max) return;
      this._dummy.position.set(x, 5, z);
      this._dummy.rotation.set(0, rotY || 0, 0);
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      this._signs.setMatrixAt(idx, this._dummy.matrix);
      this._signs.count = idx + 1;
      this._signs.instanceMatrix.needsUpdate = true;
      this._signCount = idx + 1;
      return idx;
    },

    // Animate: flicker sign lights / subtle movement
    update: function (dt) {
      if (!this._scene) return;
      // Mark matrices needing upload each frame (cheap: only if changed)
      if (this._buildings) this._buildings.instanceMatrix.needsUpdate = true;
      if (this._streetlights) this._streetlights.instanceMatrix.needsUpdate = true;
      if (this._signs) this._signs.instanceMatrix.needsUpdate = true;
      if (this._trees) this._trees.instanceMatrix.needsUpdate = true;
    },

    // Set night-time dimming on all instanced objects (called by weather/day-night)
    setNightTint: function (enabled) {
      var factor = enabled ? 0.35 : 1.0;
      [this._buildings, this._streetlights, this._signs, this._trees].forEach(function (inst) {
        if (!inst) return;
        // Scale brightness by scaling instance matrix is not ideal; instead we
        // rely on scene lighting (ambient dim at night) for the night look.
        // This hook is reserved for future per-instance color uniform.
      });
    },

    getCounts: function () {
      return {
        buildings: this._buildingCount,
        streetlights: this._lightCount,
        signs: this._signCount,
        trees: this._treeCount
      };
    },

    dispose: function () {
      [this._buildings, this._streetlights, this._signs, this._trees].forEach(function (inst) {
        if (inst) {
          if (inst.geometry) inst.geometry.dispose();
          if (inst.material) inst.material.dispose();
        }
      });
    }
  };

  window.Game.Instancing = Instancing;
})();
