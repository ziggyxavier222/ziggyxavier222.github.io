// js/vehicles/detailed-car.js -> window.Game.DetailedCar
// Loads a detailed CC0 car GLB model (assets/models/supercar.glb) and replaces
// the blocky procedural Vehicle mesh with it.
//
// - Uses window.Game.GLTFLoader to load the GLB asynchronously (onLoad callback).
// - Replaces the vehicle's procedural mesh children with the loaded model.
// - Centers the model at the origin, scales it to the vehicle physics dimensions
//   (~4.5 m long x ~1.8 m wide x ~1.5 m tall) and orients it to face +Z (forward).
// - Applies window.Game.PBRMaterials.carPaint() to body parts and
//   rustAndScratches() to weathered parts.
// - Plain script file (no ES modules). IIFE + 'use strict'. Attached to
//   window.Game.DetailedCar.
//
//   DetailedCar.loadModel(vehicle, url, onLoad)  - static; load + install model
//   DetailedCar.applyPBR(vehicle)               - static; (re-)apply PBR materials
//   detailedCar.loadModel(url, onLoad)          - instance wrapper
//   detailedCar.applyPBR()                      - instance wrapper
//   detailedCar.dispose()                       - instance; remove model & free materials
//
// Defensive: checks window.Game.GLTFLoader and window.Game.PBRMaterials exist.
// Falls back to the procedural mesh if loading fails.
(function () {
  'use strict';

  window.Game = window.Game || {};

  var THREE = window.THREE;
  var MathU = window.Game.Math;
  var Vehicle = window.Game.Vehicle;
  var PBR = window.Game.PBRMaterials;
  var Config = window.Game.Config;

  var DEFAULT_URL = 'assets/models/supercar.glb';

  // Target dimensions (metres) matched to the vehicle physics collider.
  // Local +Z is forward, +X is right, +Y is up.
  var TARGET_LENGTH = 4.5;
  var TARGET_WIDTH = 1.8;
  var TARGET_HEIGHT = 1.5;

  // When the GLB's front cannot be detected from mesh names, assume it already
  // faces +Z. Set to true to flip models authored facing -Z.
  var ASSUME_MODEL_FACES_MINUS_Z = false;

  var FRONT_KEYWORDS = ['headlight', 'grille', 'front', 'bumper', 'bonnet',
                        'hood', 'nose'];
  var REAR_KEYWORDS = ['taillight', 'rear', 'tail', 'exhaust', 'spoiler',
                       'trunk', 'boot', 'diffuser'];
  var WHEEL_KEYWORDS = ['wheel', 'tire', 'rim'];
  var WEATHERED_KEYWORDS = ['rust', 'weathered', 'weather', 'scratch', 'dirt',
                            'old', 'worn', 'exhaust', 'muffler', 'pipe',
                            'caliper', 'brake', 'undercarriage'];
  // Glass / light meshes are left untouched (kept as authored).
  var GLASS_KEYWORDS = ['glass', 'window', 'windshield', 'headlight', 'taillight',
                        'lens', 'lamp', 'indicator', 'signal'];

  var clamp = function (v, min, max) {
    if (MathU && typeof MathU.clamp === 'function') return MathU.clamp(v, min, max);
    return Math.max(min, Math.min(max, v));
  };

  var _matches = function (name, keywords) {
    if (!name) return false;
    var n = name.toLowerCase();
    for (var i = 0; i < keywords.length; i++) {
      if (n.indexOf(keywords[i]) !== -1) return true;
    }
    return false;
  };

  // Resolve the GLTF loader lazily (it is exposed on window.Game by the host page).
  var _getLoader = function () {
    if (window.Game && window.Game.GLTFLoader) return window.Game.GLTFLoader;
    console.warn('DetailedCar: window.Game.GLTFLoader is not exposed; the GLB cannot be loaded.');
    return null;
  };

  var _traverseMeshes = function (object, callback) {
    if (!object || typeof callback !== 'function') return;
    object.traverse(function (node) {
      if (node && node.isMesh) callback(node);
    });
  };

  // Axis-aligned bounding box of `object` in `object`'s local space.
  var _localBoundingBox = function (object) {
    var box = null;
    _traverseMeshes(object, function (mesh) {
      var geo = mesh && mesh.geometry;
      var mb;
      if (geo && geo.attributes && geo.attributes.position) {
        mb = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
      } else if (geo && geo.boundingBox) {
        mb = geo.boundingBox.clone();
      } else {
        return;
      }
      // transform from mesh-local space into `object`-local space
      mb.applyMatrix4(mesh.matrix);
      if (box) box.union(mb); else box = mb;
    });
    if (!box) box = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0));
    return box;
  };

  // ------------------------------------------------------------------
  // DetailedCar class (extends window.Game.Vehicle)
  // ------------------------------------------------------------------
  var DetailedCar = function (id, name, category, stats) {
    Vehicle.call(this, id, name, category, stats);

    // Runtime state populated by loadModel().
    this._detailedModel = null;   // THREE.Group: the loaded GLB scene
    this._bodyMeshes = null;
    this._weatheredMeshes = null;
    this._wheelMeshes = null;
    this._bodyMaterial = null;    // MeshStandardMaterial from PBR.carPaint
    this._weatheredMaterial = null;
    this._wheelMaterial = null;
    this._loaded = false;
  };

  DetailedCar.prototype = Object.create(Vehicle.prototype);
  DetailedCar.prototype.constructor = DetailedCar;

  // ---- Static API --------------------------------------------------

  /**
   * Load a GLB and install it as the vehicle's visual mesh.
   *
   * @param {Object|string} vehicle - Vehicle instance, or a url string when
   *        called on an instance (detailedCar.loadModel(url, onLoad)).
   * @param {string} url - GLB url (defaults to assets/models/supercar.glb).
   * @param {Function} onLoad - called as onLoad(model, vehicle) when ready,
   *        or onLoad(null, vehicle) on failure / missing loader.
   * @return {Object} the vehicle
   */
  DetailedCar.loadModel = function (vehicle, url, onLoad) {
    // Allow instance-style call: detailedCar.loadModel(url, onLoad)
    if (typeof vehicle === 'string') {
      onLoad = url;
      url = vehicle;
      vehicle = this;
    }

    if (!vehicle) {
      console.warn('DetailedCar.loadModel: no vehicle provided');
      if (typeof onLoad === 'function') onLoad(null, null);
      return null;
    }

    // Duck-type: must behave like an Object3D (Vehicle is an Object3D).
    if (typeof vehicle.add !== 'function' || typeof vehicle.remove !== 'function') {
      console.warn('DetailedCar.loadModel: vehicle is not a Vehicle/Object3D');
      if (typeof onLoad === 'function') onLoad(null, vehicle);
      return vehicle;
    }

    var Loader = _getLoader();
    if (!Loader) {
      if (typeof onLoad === 'function') onLoad(null, vehicle);
      return vehicle;
    }

    url = url || DEFAULT_URL;

    var loader = typeof Loader === 'function' ? new Loader() : Loader;
    if (!loader || typeof loader.load !== 'function') {
      console.warn('DetailedCar.loadModel: invalid GLTFLoader');
      if (typeof onLoad === 'function') onLoad(null, vehicle);
      return vehicle;
    }

    loader.load(
      url,
      function (gltf) {
        try {
          _installModel(vehicle, gltf);
          if (PBR) DetailedCar.applyPBR(vehicle);
          vehicle._loaded = true;
          if (typeof onLoad === 'function') onLoad(vehicle._detailedModel, vehicle);
        } catch (err) {
          console.error('DetailedCar: failed to install loaded model', err);
          if (typeof onLoad === 'function') onLoad(null, vehicle);
        }
      },
      function (/* progress */) {
        // loading progress (no-op by default)
      },
      function (err) {
        console.error('DetailedCar: failed to load GLB', url, err);
        if (typeof onLoad === 'function') onLoad(null, vehicle);
      }
    );

    return vehicle;
  };

  /**
   * Apply PBR materials to the installed model: carPaint() on body parts and
   * rustAndScratches() on weathered parts.
   * @param {Object} vehicle
   */
  DetailedCar.applyPBR = function (vehicle) {
    if (!vehicle) return;
    if (!PBR) {
      console.warn('DetailedCar.applyPBR: window.Game.PBRMaterials is not available');
      return;
    }
    if (!vehicle._detailedModel) return;

    var color = (vehicle._color != null ? vehicle._color :
                 (Config && Config.COLORS && Config.COLORS[0] !== undefined)
                   ? Config.COLORS[0] : 0xdddddd);

    var bodyMat = PBR.carPaint(color);
    var weatheredMat = PBR.rustAndScratches(color, 0.4, 0.5);
    var wheelMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.95,
      metalness: 0.05
    });

    (vehicle._bodyMeshes || []).forEach(function (m) {
      if (m) PBR.apply(m, bodyMat);
    });
    (vehicle._weatheredMeshes || []).forEach(function (m) {
      if (m) PBR.apply(m, weatheredMat);
    });
    (vehicle._wheelMeshes || []).forEach(function (m) {
      if (m) m.material = wheelMat;
    });

    vehicle._bodyMaterial = bodyMat;
    vehicle._weatheredMaterial = weatheredMat;
    vehicle._wheelMaterial = wheelMat;
  };

  // ------------------------------------------------------------------
  // Instance API
  // ------------------------------------------------------------------

  /** Load the detailed model on this vehicle (instance wrapper around loadModel). */
  DetailedCar.prototype.loadModel = function (url, onLoad) {
    return DetailedCar.loadModel(this, url, onLoad);
  };

  /** Re-apply PBR materials to this vehicle's installed model. */
  DetailedCar.prototype.applyPBR = function () {
    DetailedCar.applyPBR(this);
  };

  /** Remove the detailed model and release owned materials. */
  DetailedCar.prototype.dispose = function () {
    var model = this._detailedModel;
    if (model && model.parent) {
      model.parent.remove(model);
    }

    // Free materials created by applyPBR. Geometries are shared with the
    // GLTFLoader cache and are intentionally not disposed here.
    [this._bodyMaterial, this._weatheredMaterial, this._wheelMaterial].forEach(function (m) {
      if (m && typeof m.dispose === 'function') m.dispose();
    });

    this._detailedModel = null;
    this._bodyMeshes = null;
    this._weatheredMeshes = null;
    this._wheelMeshes = null;
    this._bodyMaterial = null;
    this._weatheredMaterial = null;
    this._wheelMaterial = null;
    this._loaded = false;
    this.wheels = [];
  };

  /** Repaint the detailed body (overrides BaseVehicle.setColor, which targets
   *  the now-removed procedural chassis/cabin). */
  DetailedCar.prototype.setColor = function (hex) {
    this._color = hex;
    if (PBR && this._bodyMaterial) {
      this._bodyMaterial.color.setHex(hex);
    }
    (this._bodyMeshes || []).forEach(function (m) {
      if (m && m.material) m.material.color.setHex(hex);
    });
  };

  // ------------------------------------------------------------------
  // Internal installation helpers
  // ------------------------------------------------------------------

  var _installModel = function (vehicle, gltf) {
    if (!gltf || !gltf.scene) {
      console.warn('DetailedCar: GLTF has no scene');
      return;
    }

    var source = gltf.scene;
    var model;
    if (source && source.isScene) {
      // gltf.scene is a Scene; re-parent its children into a Group.
      model = new THREE.Group();
      source.children.forEach(function (child) {
        model.add(child.clone());
      });
    } else {
      model = (typeof source.clone === 'function') ? source.clone() : source;
    }

    // Remove the blocky procedural mesh children built by BaseVehicle.buildMesh().
    while (vehicle.children.length > 0) {
      vehicle.remove(vehicle.children[0]);
    }

    vehicle.add(model);
    vehicle._detailedModel = model;

    // Centre at origin and scale to physics dimensions.
    _centerAndScale(model);

    // Make the car face +Z (forward).
    _orientForward(model);

    // Categorize parts for PBR + wheel bookkeeping.
    var cats = _categorizeParts(model);
    vehicle._bodyMeshes = cats.body;
    vehicle._weatheredMeshes = cats.weathered;
    vehicle._wheelMeshes = cats.wheel;

    // The procedural wheels were removed; stop BaseVehicle from animating them.
    vehicle.wheels = [];
  };

  /**
   * Translate every mesh geometry so the model's bounding-box centre is the
   * origin, then apply a uniform scale so the model fits the target dimensions
   * (length prioritised; width/height capped so nothing exceeds the target).
   */
  var _centerAndScale = function (model) {
    if (!THREE) return;

    var box = _localBoundingBox(model);
    var center = box.getCenter(new THREE.Vector3());

    // Shift geometry so the centre of the model sits at the origin.
    _traverseMeshes(model, function (mesh) {
      if (mesh.geometry && typeof mesh.geometry.translate === 'function') {
        mesh.geometry.translate(-center.x, -center.y, -center.z);
      }
    });

    var size = _localBoundingBox(model).getSize(new THREE.Vector3());
    var sx = size.x > 0 ? TARGET_WIDTH / size.x : 1;
    var sy = size.y > 0 ? TARGET_HEIGHT / size.y : 1;
    var sz = size.z > 0 ? TARGET_LENGTH / size.z : 1;

    // Match length first, then shrink if width/height would exceed targets.
    var scale = clamp(sz, 0.001, Math.min(sx, sy));
    model.scale.set(scale, scale, scale);
    model.updateMatrixWorld();
  };

  /**
   * Rotate the model so its front faces local +Z. The front end is detected
   * from mesh names (headlights/grille vs taillights/exhaust). Falls back to
   * ASSUME_MODEL_FACES_MINUS_Z when detection is inconclusive.
   */
  var _orientForward = function (model) {
    if (!THREE) return;

    model.updateMatrixWorld();
    var invModel = new THREE.Matrix4().getInverse(model.matrixWorld);
    var v = new THREE.Vector3();

    var frontZ = 0, rearZ = 0, fCount = 0, rCount = 0;

    _traverseMeshes(model, function (mesh) {
      mesh.getWorldPosition(v);
      v.applyMatrix4(invModel); // model-local Z
      var name = (mesh.name || '').toLowerCase();
      var z = v.z;
      if (_matches(name, FRONT_KEYWORDS)) { frontZ += z; fCount++; }
      else if (_matches(name, REAR_KEYWORDS)) { rearZ += z; rCount++; }
    });

    var flip = false;
    if (fCount > 0 && rCount > 0) {
      flip = (frontZ / fCount) < (rearZ / rCount) - 0.05;
    } else {
      flip = ASSUME_MODEL_FACES_MINUS_Z;
    }

    if (flip) {
      model.rotation.y += Math.PI;
      model.updateMatrixWorld();
    }
  };

  /**
   * Sort the model's meshes into body / weathered / wheel buckets.
   * Glass/light meshes are left untouched (kept as authored).
   */
  var _categorizeParts = function (model) {
    var body = [], weathered = [], wheels = [];

    _traverseMeshes(model, function (mesh) {
      var name = (mesh.name || '').toLowerCase();
      var bucket = 'body';
      if (_matches(name, WHEEL_KEYWORDS)) bucket = 'wheel';
      else if (_matches(name, WEATHERED_KEYWORDS)) bucket = 'weathered';
      else if (_matches(name, GLASS_KEYWORDS)) bucket = 'glass';

      if (bucket === 'wheel') wheels.push(mesh);
      else if (bucket === 'weathered') weathered.push(mesh);
      else if (bucket === 'glass') { /* keep authored material */ }
      else body.push(mesh);
    });

    return { body: body, weathered: weathered, wheel: wheels };
  };

  window.Game.DetailedCar = DetailedCar;

})();
