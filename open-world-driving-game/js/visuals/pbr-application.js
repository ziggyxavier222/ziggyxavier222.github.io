// js/visuals/pbr-application.js -> window.Game.PBRApplication
// Upgrades existing world meshes (buildings, roads) from MeshLambertMaterial
// to PBR MeshStandardMaterial materials built by window.Game.PBRMaterials:
//   * city buildings        -> buildingBrick()
//   * non-city buildings    -> buildingConcrete()  (suburbs, industrial, ...)
//   * roads                 -> asphaltRoad(), switchable to wetAsphaltRoad()
// Meshes are discovered by traversing the scene. userData.type / mesh name
// hints are honoured when present; otherwise a small geometric / positional
// heuristic classifies untagged world meshes.
// Plain script file (no ES modules). Attached to window.Game.PBRApplication.
(function () {
  'use strict';

  window.Game = window.Game || {};

  // City zone centre / half-extent (matches the world city building zone).
  // Buildings inside this rect are "city" (brick); everything else is
  // "non-city" (concrete).
  var CITY_CX = -800;
  var CITY_CZ = -800;
  var CITY_HALF = 560;

  // Heuristic thresholds for untagged meshes.
  var ROAD_MAX_Y = 12;   // road surfaces sit close to the ground
  var THIN_DIM = 2;      // a dimension <= this counts as "thin"
  var MIN_DIM = 4;       // meshes smaller than this are detail meshes

  var PBRApplication = {
    _scene: null,
    _wet: false,
    // mesh.id -> { mesh, originalMaterial, type, subtype }
    _appliedByMesh: {},
    // Cached road materials (created lazily, reused across wet/dry toggles).
    _matDry: null,
    _matWet: null,

    // ---- public API -------------------------------------------------------

    init: function (scene) {
      this._scene = scene || null;
      this._wet = false;
      this._appliedByMesh = {};
      this._matDry = null;
      this._matWet = null;
      return this;
    },

    // Apply PBR materials to the world's building and road meshes.
    // `world` is the window.Game.World coordinator (accepted for API
    // compatibility); meshes are discovered by traversing this._scene.
    applyToWorld: function (world) {
      var PBR = this._getPBR();
      if (!PBR) {
        console.warn('PBRApplication: window.Game.PBRMaterials is not available');
        return this;
      }
      if (!this._scene) {
        console.warn('PBRApplication: no scene to apply materials to');
        return this;
      }
      var self = this;
      this._scene.traverse(function (node) {
        if (node.type !== 'Mesh') return;
        var type = self._classify(node);
        if (!type) return;
        self._applyToMesh(node, type);
      });
      // roads start dry
      if (!this._wet) {
        this._refreshRoadMaterials(false);
      }
      return this;
    },

    // Switch road materials between wet and dry asphalt.
    setWet: function (wet) {
      wet = !!wet;
      if (this._wet === wet) return this;
      this._wet = wet;
      var PBR = this._getPBR();
      if (!PBR) return this;
      var mat = wet ? this._getWetMat() : this._getDryMat();
      var self = this;
      this._scene.traverse(function (node) {
        if (node.type !== 'Mesh') return;
        if (self._classify(node) !== 'road') return;
        self._touchOriginal(node);
        if (!Array.isArray(node.material)) {
          node.material = mat;
        }
        var ud = node.userData;
        if (ud) {
          ud.__pbrType = 'road';
          ud.__pbrSubtype = 'road';
        }
      });
      return this;
    },

    // Restore the original materials and drop all tracking.
    dispose: function () {
      var self = this;
      Object.keys(this._appliedByMesh).forEach(function (key) {
        var rec = self._appliedByMesh[key];
        try {
          if (rec.mesh && rec.originalMaterial !== undefined) {
            rec.mesh.material = rec.originalMaterial;
          }
        } catch (e) {}
        var ud = rec.mesh && rec.mesh.userData;
        if (ud) {
          delete ud.__pbrType;
          delete ud.__pbrSubtype;
        }
      });
      this._appliedByMesh = {};
      this._wet = false;
      this._matDry = null;
      this._matWet = null;
      return this;
    },

    // ---- internals --------------------------------------------------------

    // Return window.Game.PBRMaterials only when it really exists (defensive).
    _getPBR: function () {
      return window.Game && window.Game.PBRMaterials ? window.Game.PBRMaterials : null;
    },

    // Classify a mesh as 'road' | 'building' | null.
    _classify: function (mesh) {
      var ud = mesh.userData;
      // remember a previous classification (applied by this module or tagged
      // by the world) so we do not re-heuristic every frame.
      if (ud && ud.__pbrType) return ud.__pbrType;

      var name = (mesh.name || '').toLowerCase();
      // explicit hints from userData / mesh name
      if (ud) {
        if (ud.type === 'road' || name.indexOf('road') !== -1) return 'road';
        if (ud.type === 'building' || ud.type === 'house' ||
            name.indexOf('building') !== -1 || name.indexOf('house') !== -1) {
          return 'building';
        }
      }

      // geometric / positional heuristic for untagged world meshes
      if (this._isRoadLike(mesh)) return 'road';
      if (this._isBuildingLike(mesh)) return 'building';
      return null;
    },

    // Flat thin slab near the ground (asphalt ribbon / intersection) or the
    // roundabout disk. Excludes tiny detail meshes (lane markings, chimneys).
    _isRoadLike: function (mesh) {
      if (mesh.type !== 'Mesh') return false;
      var geo = mesh.geometry;
      if (!geo) return false;
      var p = geo.parameters || {};
      if (geo.type === 'CircleGeometry') {
        return (p.radius || 0) >= MIN_DIM; // roundabout
      }
      if (geo.type !== 'BoxGeometry') return false;
      var w = p.width || 0;
      var h = p.height || 0;
      var d = p.depth || 0;
      var maxDim = Math.max(w, h, d);
      if (maxDim < MIN_DIM) return false; // tiny detail mesh
      var thin = 0;
      if (w <= THIN_DIM) thin++;
      if (h <= THIN_DIM) thin++;
      if (d <= THIN_DIM) thin++;
      // road slab: exactly one thin dimension (the vertical thickness)
      if (thin !== 1) return false;
      // close to the ground (excludes raised bridge decks, etc.)
      if (Math.abs(mesh.position.y) > ROAD_MAX_Y) return false;
      return true;
    },

    // Substantial box / cylinder that is not a road slab -> building part.
    _isBuildingLike: function (mesh) {
      if (mesh.type !== 'Mesh') return false;
      var geo = mesh.geometry;
      if (!geo) return false;
      if (geo.type !== 'BoxGeometry' && geo.type !== 'CylinderGeometry') return false;
      var p = geo.parameters || {};
      var maxDim;
      if (geo.type === 'BoxGeometry') {
        maxDim = Math.max(p.width || 0, p.height || 0, p.depth || 0);
      } else {
        maxDim = Math.max((p.radiusTop || 0), (p.radiusBottom || 0), (p.height || 0));
      }
      return maxDim >= MIN_DIM;
    },

    // 'city' when inside the city zone, else 'noncity'.
    _buildingSubtype: function (mesh) {
      var x = mesh.position.x;
      var z = mesh.position.z;
      if (Math.abs(x - CITY_CX) <= CITY_HALF && Math.abs(z - CITY_CZ) <= CITY_HALF) {
        return 'city';
      }
      return 'noncity';
    },

    // Assign the PBR material to a single mesh and remember its original.
    _applyToMesh: function (mesh, type) {
      var PBR = this._getPBR();
      if (!PBR) return;
      var rec = this._appliedByMesh[mesh.id];
      if (!rec) {
        rec = { mesh: mesh, originalMaterial: mesh.material, type: type };
        this._appliedByMesh[mesh.id] = rec;
      }
      var mat;
      if (type === 'building') {
        var subtype = this._buildingSubtype(mesh);
        rec.subtype = subtype;
        mat = subtype === 'city' ? PBR.buildingBrick() : PBR.buildingConcrete();
      } else if (type === 'road') {
        rec.subtype = 'road';
        mat = this._wet ? this._getWetMat() : this._getDryMat();
      } else {
        return;
      }
      if (mat && !Array.isArray(mesh.material)) {
        mesh.material = mat;
        var ud = mesh.userData;
        if (ud) {
          ud.__pbrType = type;
          if (rec.subtype) ud.__pbrSubtype = rec.subtype;
        }
      }
    },

    // Remember a mesh's original material the first time we touch it.
    _touchOriginal: function (mesh) {
      if (!this._appliedByMesh[mesh.id]) {
        this._appliedByMesh[mesh.id] = {
          mesh: mesh,
          originalMaterial: mesh.material,
          type: null
        };
      }
    },

    // Re-apply the current road material (wet or dry) to tracked roads.
    _refreshRoadMaterials: function (wet) {
      var PBR = this._getPBR();
      if (!PBR) return;
      var mat = wet ? this._getWetMat() : this._getDryMat();
      var self = this;
      Object.keys(this._appliedByMesh).forEach(function (key) {
        var rec = self._appliedByMesh[key];
        if (rec.type === 'road' && rec.mesh && !Array.isArray(rec.mesh.material)) {
          rec.mesh.material = mat;
        }
      });
    },

    // Lazily create (and reuse) the dry / wet road materials.
    _getDryMat: function () {
      if (!this._matDry) {
        var PBR = this._getPBR();
        this._matDry = PBR ? PBR.asphaltRoad() : null;
      }
      return this._matDry;
    },
    _getWetMat: function () {
      if (!this._matWet) {
        var PBR = this._getPBR();
        this._matWet = PBR ? PBR.wetAsphaltRoad() : null;
      }
      return this._matWet;
    }
  };

  window.Game.PBRApplication = PBRApplication;
})();
