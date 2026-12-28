// js/visuals/reflections.js -> window.Game.Reflections.PlanarReflection
// Wet-road planar reflection: mirrored second camera rendered to a
// WebGLRenderTarget with a clipping plane, applied to dedicated wet-road
// decal strips that sit on top of actual road surfaces.
// Step 3 of rainy-night-city pipeline.
// Plain script file (no ES modules). Attached to window.Game.Reflections.
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var THREE = window.THREE;

  var PlanarReflection = {
    _scene: null,
    _renderer: null,
    _camera: null,
    _renderTarget: null,
    _reflectionCamera: null,
    _clipPlane: null,
    _decalMeshes: [],   // wet-road decal planes that receive the reflection
    _enabled: false,    // off by default; enabled when weather is wet
    _size: { width: 1024, height: 1024 },
    _roadGrid: null,    // cached road ribbons for decal placement

    init: function (scene, renderer, camera) {
      if (!THREE) {
        console.warn('Reflections: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._renderer = renderer;
      this._camera = camera;

      // Render target for the reflection (higher res for crisp reflections)
      this._renderTarget = new THREE.WebGLRenderTarget(
        this._size.width, this._size.height,
        { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat }
      );

      // Mirrored camera (reflection across Y=0 plane)
      this._reflectionCamera = new THREE.PerspectiveCamera(
        camera ? camera.fov : 60,
        this._size.width / this._size.height,
        0.1, 2000
      );

      // Clipping plane: y=0 — anything below the road surface is clipped
      // in the reflection pass so we don't see under-geometry.
      this._clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

      // Build wet-road decal strips on the city road grid
      this._buildRoadDecals(scene);

      return this;
    },

    /* ------------------------------------------------------------------ */
    /* Wet-road decal strips                                              */
    /* ------------------------------------------------------------------ */

    _buildRoadDecals: function (scene) {
      if (!scene) return;
      // Create decal strips along the main city road corridors so reflections
      // appear on the road surface, not everywhere.
      var strips = [
        // North-south corridor through city
        { x: -700, z: -800, w: 24, d: 1600, rx: 0 },
        { x: -300, z: -800, w: 24, d: 1600, rx: 0 },
        { x: 100, z: -800, w: 24, d: 1600, rx: 0 },
        // East-west corridor through city
        { x: -800, z: -700, w: 1600, d: 24, rx: 0 },
        { x: -800, z: -300, w: 1600, d: 24, rx: 0 },
        { x: -800, z: 100, w: 1600, d: 24, rx: 0 },
        // Highway loop segments
        { x: 0, z: -1980, w: 40, d: 600, rx: 0 },
        { x: 0, z: 1980, w: 40, d: 600, rx: 0 },
        { x: -1980, z: 0, w: 600, d: 40, rx: 0 },
        { x: 1980, z: 0, w: 600, d: 40, rx: 0 }
      ];

      var self = this;
      strips.forEach(function (s) {
        var geo = new THREE.PlaneGeometry(s.w, s.d);
        geo.rotateX(-Math.PI / 2);
        var mat = new THREE.MeshStandardMaterial({
          color: 0x0a0a0a,
          roughness: 0.15,
          metalness: 0.85,
          transparent: true,
          opacity: 0.9
        });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(s.x, 0.02, s.z);
        mesh.rotation.set(s.rx, 0, 0);
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.visible = self._enabled;
        mesh.userData.isWetRoadDecal = true;
        scene.add(mesh);
        self._decalMeshes.push(mesh);
      });
    },

    // Replace decal meshes with a custom set (e.g. matching procedural roads)
    setDecals: function (meshes) {
      this._decalMeshes.forEach(function (m) {
        if (m && this._scene) this._scene.remove(m);
      }, this);
      this._decalMeshes = meshes || [];
      this._decalMeshes.forEach(function (m) {
        if (m && this._scene) this._scene.add(m);
        if (m) m.visible = this._enabled;
      }, this);
    },

    toggle: function (enabled) {
      this._enabled = enabled !== false;
      this._decalMeshes.forEach(function (m) {
        if (m) m.visible = this._enabled;
      });
      return this;
    },

    isEnabled: function () {
      return this._enabled;
    },

    // Resize the reflection render target
    setSize: function (width, height) {
      this._size.width = width;
      this._size.height = height;
      if (this._renderTarget) {
        this._renderTarget.setSize(width, height);
      }
      if (this._reflectionCamera) {
        this._reflectionCamera.aspect = width / height;
        this._reflectionCamera.updateProjectionMatrix();
      }
      return this;
    },

    update: function (dt) {
      if (!this._renderer || !this._scene || !this._camera ||
          !this._reflectionCamera) return;

      // Mirror the main camera across Y=0
      var main = this._camera;
      var refl = this._reflectionCamera;
      refl.position.copy(main.position);
      refl.position.y = -refl.position.y;
      refl.quaternion.copy(main.quaternion);
      refl.quaternion.x = -refl.quaternion.x;
      refl.quaternion.z = -refl.quaternion.z;
      refl.updateMatrixWorld();

      // Render the scene into the reflection render target with clipping
      var oldRenderTarget = this._renderer.getRenderTarget();
      var oldClipPlanes = this._renderer.clippingPlanes;
      this._renderer.setRenderTarget(this._renderTarget);
      this._renderer.clippingPlanes = [this._clipPlane];
      this._renderer.clear();
      this._renderer.render(this._scene, refl);
      this._renderer.setRenderTarget(oldRenderTarget);
      this._renderer.clippingPlanes = oldClipPlanes;

      // Apply the reflection texture to all wet-road decal materials
      var tex = this._renderTarget.texture;
      this._decalMeshes.forEach(function (m) {
        if (m && m.material) {
          m.material.map = tex;
          m.material.needsUpdate = true;
        }
      });
    },

    dispose: function () {
      if (this._renderTarget) {
        this._renderTarget.dispose();
        this._renderTarget = null;
      }
      this._decalMeshes.forEach(function (m) {
        if (m && m.material) m.material.dispose();
      });
      this._decalMeshes = [];
      this._scene = null;
      this._renderer = null;
      this._camera = null;
    }
  };

  window.Game.Reflections = window.Game.Reflections || {};
  window.Game.Reflections.PlanarReflection = PlanarReflection;

  // Convenience alias
  window.Game.Reflections = PlanarReflection;

})();
