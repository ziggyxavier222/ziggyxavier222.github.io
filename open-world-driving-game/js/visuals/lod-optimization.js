// js/visuals/lod-optimization.js -> window.Game.LOD.LODManager
// Wraps meshes in THREE.LOD for distant objects. Register a mesh with
// ascending LOD levels; update(cameraPosition) selects the coarsest in-range
// level and culls objects beyond the set view distance.
(function () {
  'use strict';

  window.Game = window.Game || {};
  var THREE = window.THREE;

  var LODManager = {
    _cameraPosition: null,
    _entries: [],
    _cullDistance: 800,

    init: function (camera) {
      if (camera) this._cameraPosition = camera.position;
      return this;
    },

    // Register a mesh with LOD levels: [{mesh, distance}, ...] ascending by distance.
    // The highest-detail mesh is shown closest; the coarsest furthest.
    register: function (mesh, levels) {
      if (!mesh || !levels || levels.length < 1) return null;
      var entry = {
        mesh: mesh,
        levels: levels.slice().sort(function (a, b) { return a.distance - b.distance; }),
        visible: true
      };
      this._entries.push(entry);
      this._applyLOD(entry);
      return entry;
    },

    _applyLOD: function (entry) {
      // Build a THREE.LOD wrapper around the entry's levels
      var lod = new THREE.LOD();
      entry.levels.forEach(function (l) {
        if (l.mesh) lod.addLevel(l.mesh, l.distance);
      });
      lod.position.copy(entry.mesh.position);
      lod.rotation.copy(entry.mesh.rotation);
      lod.scale.copy(entry.mesh.scale);
      var parent = entry.mesh.parent;
      if (parent) {
        parent.add(lod);
        parent.remove(entry.mesh);
      }
      entry.lod = lod;
      entry.originalMesh = entry.mesh;
      entry.mesh = lod;
    },

    // Remove a registered entry and restore original mesh
    unregister: function (entry) {
      var idx = this._entries.indexOf(entry);
      if (idx === -1) return;
      if (entry.lod && entry.lod.parent) {
        entry.lod.parent.remove(entry.lod);
        if (entry.originalMesh && entry.originalMesh.parent) {
          entry.originalMesh.parent.add(entry.originalMesh);
        }
      }
      this._entries.splice(idx, 1);
    },

    update: function (cameraPosition) {
      this._cameraPosition = cameraPosition;
      if (!cameraPosition) return;

      this._entries.forEach(function (entry) {
        if (!entry.mesh || !entry.mesh.position) return;
        var dist = cameraPosition.distanceTo(entry.mesh.position);
        if (dist > this._cullDistance) {
          if (entry.mesh.visible) entry.mesh.visible = false;
          entry.visible = false;
          return;
        }
        if (!entry.visible) {
          entry.mesh.visible = true;
          entry.visible = true;
        }
        // THREE.LOD.updateFromCamera handles level switching automatically
        if (entry.lod && typeof entry.lod.updateFromCamera === 'function') {
          entry.lod.updateFromCamera(cameraPosition);
        }
      }, this);
    },

    setCullDistance: function (d) {
      this._cullDistance = d;
      return this;
    },

    getEntries: function () {
      return this._entries;
    },

    dispose: function () {
      this._entries.forEach(function (e) {
        if (e.lod && e.lod.parent) e.lod.parent.remove(e.lod);
      });
      this._entries = [];
    }
  };

  window.Game.LOD = window.Game.LOD || {};
  window.Game.LOD.LODManager = LODManager;

  // Back-compat alias
  window.Game.LOD = LODManager;

})();
