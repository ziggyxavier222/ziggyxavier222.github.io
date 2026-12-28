// js/visuals/pbr-materials.js -> window.Game.PBRMaterials
// Physically-Based Rendering material factories.
// Builds MeshStandardMaterial instances tuned for buildings, roads, cars and
// weathered metal. No external textures: the PBR look comes from
// color / roughness / metalness / clearcoat parameters.
// Plain script file (no ES modules). Attached to window.Game.PBRMaterials.
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  var _clamp = function (v, min, max) {
    if (MathU && typeof MathU.clamp === 'function') return MathU.clamp(v, min, max);
    return Math.max(min, Math.min(max, v));
  };

  // Linearly interpolate between two hex colors by t (0..1).
  var _mixColor = function (a, b, t) {
    if (!THREE) return a;
    t = _clamp(t, 0, 1);
    var ca = new THREE.Color(a);
    var cb = new THREE.Color(b);
    return ca.lerp(cb, t).getHex();
  };

  // Build a MeshStandardMaterial with sensible defaults, merged with extra PBR
  // parameters such as clearcoat / clearcoatRoughness.
  var _standard = function (color, roughness, metalness, extra) {
    if (!THREE) return null;
    var params = {
      color: color !== undefined ? color : 0xffffff,
      roughness: roughness !== undefined ? roughness : 0.6,
      metalness: metalness !== undefined ? metalness : 0.0
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        params[k] = extra[k];
      });
    }
    return new THREE.MeshStandardMaterial(params);
  };

  var PBRMaterials = {

    // ---- defaults ---------------------------------------------------------
    DEFAULT_COLOR: 0xbbbbbb,
    DEFAULT_ROUGHNESS: 0.6,
    DEFAULT_METALNESS: 0.0,

    // ---- internal ---------------------------------------------------------
    _standard: _standard,

    // ---- factories --------------------------------------------------------

    /**
     * buildingBrick(color, roughness, metalness) -> MeshStandardMaterial
     * Brickwork: rough, barely metallic, warm earth tone.
     */
    buildingBrick: function (color, roughness, metalness) {
      return _standard(
        color !== undefined ? color : 0xa9856b,
        roughness !== undefined ? roughness : 0.85,
        metalness !== undefined ? metalness : 0.02);
    },

    /**
     * buildingConcrete(roughness) -> MeshStandardMaterial
     * Concrete: light grey, low metalness, medium roughness.
     */
    buildingConcrete: function (roughness) {
      return _standard(0xdcdcdc, roughness !== undefined ? roughness : 0.7, 0.05);
    },

    /**
     * asphaltRoad(roughness) -> MeshStandardMaterial
     * Dry asphalt: dark grey, low metalness, medium roughness.
     */
    asphaltRoad: function (roughness) {
      return _standard(0x333333, roughness !== undefined ? roughness : 0.75, 0.05);
    },

    /**
     * wetAsphaltRoad(roughness) -> MeshStandardMaterial
     * Wet asphalt: darker, rougher and more metallic (specular wet look).
     * Roughness and metalness are raised above the dry-road baseline.
     */
    wetAsphaltRoad: function (roughness) {
      var r = _clamp(roughness !== undefined ? roughness : 0.75, 0, 1);
      return _standard(
        0x1a1a1a,
        _clamp(r + 0.15, 0, 1),
        _clamp(0.20 + r * 0.25, 0, 1)
      );
    },

    /**
     * carPaint(baseColor) -> MeshStandardMaterial
     * Automotive paint with a clear-coat layer to simulate metallic flake /
     * gloss. The clearcoat gives the shiny top coat.
     */
    carPaint: function (baseColor) {
      return _standard(
        baseColor !== undefined ? baseColor : 0xdddddd,
        0.25,
        0.15,
        {
          clearcoat: 0.85,
          clearcoatRoughness: 0.18
        }
      );
    },

    /**
     * rustAndScratches(paintColor, rustLevel, scratchLevel) -> MeshStandardMaterial
     * Weathered metal: paintColor tinted toward rust by rustLevel (0..1),
     * roughness increased and metalness reduced by scratchLevel (0..1).
     */
    rustAndScratches: function (paintColor, rustLevel, scratchLevel) {
      rustLevel = _clamp(rustLevel !== undefined ? rustLevel : 0, 0, 1);
      scratchLevel = _clamp(scratchLevel !== undefined ? scratchLevel : 0, 0, 1);
      var color = _mixColor(
        paintColor !== undefined ? paintColor : 0xdddddd,
        0x8b4513, // rust orange
        rustLevel * 0.6
      );
      var roughness = _clamp(0.50 + rustLevel * 0.30 + scratchLevel * 0.40, 0, 1);
      var metalness = _clamp(0.20 * (1 - rustLevel), 0, 1);
      return _standard(color, roughness, metalness);
    },

    // ---- utility ----------------------------------------------------------

    /**
     * apply(mesh, material) - assign the material to a mesh (or array of meshes).
     */
    apply: function (mesh, material) {
      if (!mesh || !material) return mesh;
      if (Array.isArray(mesh)) {
        mesh.forEach(function (m) {
          if (m) m.material = material;
        });
      } else {
        mesh.material = material;
      }
      return mesh;
    },

    dispose: function () {
      // Materials are owned by the meshes that use them; nothing global to free.
    }
  };

  window.Game.PBRMaterials = PBRMaterials;
})();
