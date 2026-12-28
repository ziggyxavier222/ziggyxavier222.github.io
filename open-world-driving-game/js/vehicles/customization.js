// js/vehicles/customization.js -> window.Game.Customization
// Customization data + application:
//   paint colours (solid / metallic / matte), wraps, rims, spoilers, bumpers,
//   bodykits, window tint, suspension height, headlights, underglow colours,
//   licence plate text.
// Performance upgrades: engine, turbo, brakes, transmission, suspension, tires
//   (levels 1-3, cost, stat multiplier).
// applyToVehicle(vehicle, parts) modifies mesh colours/parts procedurally and
//   applies stat multipliers.
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  // ------------------------------------------------------------------
  // Paint colours: {name, hex, finish: 'solid'|'metallic'|'matte'}
  // ------------------------------------------------------------------
  var paintColors = [
    { name: 'Gloss Black', hex: 0x111111, finish: 'solid' },
    { name: 'Arctic White', hex: 0xffffff, finish: 'solid' },
    { name: 'Race Red', hex: 0xff2222, finish: 'solid' },
    { name: 'Lime Green', hex: 0xccff00, finish: 'solid' },
    { name: 'Ocean Blue', hex: 0x0066cc, finish: 'solid' },
    { name: 'Sunset Orange', hex: 0xff8800, finish: 'solid' },
    { name: 'Violet', hex: 0xbb00ff, finish: 'solid' },
    { name: 'Metallic Silver', hex: 0xa8a8a8, finish: 'metallic' },
    { name: 'Metallic Deep Blue', hex: 0x2a4a8f, finish: 'metallic' },
    { name: 'Metallic Gunmetal', hex: 0x4a4a4a, finish: 'metallic' },
    { name: 'Metallic Pearl', hex: 0xeaeaea, finish: 'metallic' },
    { name: 'Matte Black', hex: 0x2a2a2a, finish: 'matte' },
    { name: 'Matte Olive', hex: 0x5b6b3a, finish: 'matte' },
    { name: 'Matte Grey', hex: 0x6e6e6e, finish: 'matte' },
    { name: 'Matte Navy', hex: 0x1f2a44, finish: 'matte' }
  ];

  var wraps = [
    { name: 'None', hex: null },
    { name: 'Carbon Fibre', hex: 0x222222 },
    { name: 'Racing Stripes', hex: 0xff0000 },
    { name: 'Camouflage', hex: 0x5b6b3a },
    { name: 'Chrome', hex: 0xcccccc }
  ];

  var rims = [
    { name: 'Stock', style: 'stock', radius: 0.55, width: 0.7, hex: 0x888888 },
    { name: 'Alloy 5-spoke', style: 'alloy', radius: 0.6, width: 0.75, hex: 0xaaaaaa },
    { name: 'Forged BBS-style', style: 'forged', radius: 0.65, width: 0.8, hex: 0x666666 },
    { name: 'Deep Dish', style: 'deepdish', radius: 0.7, width: 0.9, hex: 0x222222 },
    { name: 'Gold Mesh', style: 'mesh', radius: 0.65, width: 0.8, hex: 0xd4af37 },
    { name: 'Off-road Knobby', style: 'offroad', radius: 0.75, width: 1.0, hex: 0x444444 }
  ];

  var spoilers = [
    { name: 'None', size: 0 },
    { name: 'Lip Spoiler', size: 1, height: 0.6, width: 1.6, hex: null },
    { name: 'GT Wing', size: 2, height: 1.4, width: 2.2, hex: null },
    { name: 'Swan Neck', size: 2, height: 1.6, width: 2.0, hex: null }
  ];

  var bumpers = [
    { name: 'Stock', type: 'stock' },
    { name: 'Sport', type: 'sport' },
    { name: 'Widebody', type: 'widebody' },
    { name: 'Off-road Bullbar', type: 'bullbar' }
  ];

  var bodykits = [
    { name: 'None', scale: 1.0 },
    { name: 'Sport', scale: 1.05 },
    { name: 'Wide', scale: 1.15 },
    { name: 'Race', scale: 1.1 }
  ];

  var windowTint = [
    { name: 'None', hex: 0xffffff, opacity: 0 },
    { name: 'Light', hex: 0x000000, opacity: 0.15 },
    { name: 'Dark', hex: 0x000000, opacity: 0.4 },
    { name: 'Limo', hex: 0x000000, opacity: 0.75 }
  ];

  var suspensionHeights = [
    { name: 'Low', offset: -0.35 },
    { name: 'Stock', offset: 0 },
    { name: 'Raised', offset: 0.35 },
    { name: 'Off-road', offset: 0.7 }
  ];

  var headlights = [
    { name: 'Halogen', color: 0xffffee },
    { name: 'Xenon', color: 0xddffff },
    { name: 'LED', color: 0xffffff },
    { name: 'Yellow Fog', color: 0xffd566 }
  ];

  var underglowColors = [
    { name: 'None', hex: null },
    { name: 'Blue', hex: 0x0066ff },
    { name: 'Red', hex: 0xff0000 },
    { name: 'Green', hex: 0x00ff66 },
    { name: 'Purple', hex: 0xcc00ff },
    { name: 'Orange', hex: 0xff8800 },
    { name: 'White', hex: 0xffffff }
  ];

  var licensePlates = [
    { text: 'OPENWLD' }, { text: 'DRIVE' }, { text: 'AUTO' },
    { text: 'SPEED' }, { text: 'RACE' }, { text: 'NONE' }
  ];

  // Performance upgrades: level -> {cost, multiplier} applied to a specific stat
  var upgradeLevels = [1, 2, 3];
  var performanceUpgrades = {
    engine: {
      stat: 'accel',
      levels: {
        1: { cost: 500,  multiplier: 1.10 },
        2: { cost: 1500, multiplier: 1.25 },
        3: { cost: 3500, multiplier: 1.45 }
      }
    },
    turbo: {
      stat: 'topSpeed',
      levels: {
        1: { cost: 800,  multiplier: 1.10 },
        2: { cost: 2200, multiplier: 1.25 },
        3: { cost: 5000, multiplier: 1.45 }
      }
    },
    brakes: {
      stat: 'braking',
      levels: {
        1: { cost: 400,  multiplier: 1.15 },
        2: { cost: 1100, multiplier: 1.30 },
        3: { cost: 2600, multiplier: 1.50 }
      }
    },
    transmission: {
      stat: 'accel',
      levels: {
        1: { cost: 600,  multiplier: 1.08 },
        2: { cost: 1600, multiplier: 1.20 },
        3: { cost: 3400, multiplier: 1.38 }
      }
    },
    suspension: {
      stat: 'handling',
      levels: {
        1: { cost: 500,  multiplier: 1.10 },
        2: { cost: 1400, multiplier: 1.24 },
        3: { cost: 3000, multiplier: 1.42 }
      }
    },
    tires: {
      stat: 'traction',
      levels: {
        1: { cost: 450,  multiplier: 1.12 },
        2: { cost: 1200, multiplier: 1.26 },
        3: { cost: 2800, multiplier: 1.44 }
      }
    }
  };

  // ------------------------------------------------------------------
  // Customization API
  // ------------------------------------------------------------------
  window.Game.Customization = {
    getPaintColors: function () { return paintColors.slice(); },
    getWraps: function () { return wraps.slice(); },
    getRims: function () { return rims.slice(); },
    getSpoilers: function () { return spoilers.slice(); },
    getBumpers: function () { return bumpers.slice(); },
    getBodykits: function () { return bodykits.slice(); },
    getWindowTint: function () { return windowTint.slice(); },
    getSuspensionHeights: function () { return suspensionHeights.slice(); },
    getHeadlights: function () { return headlights.slice(); },
    getUnderglowColors: function () { return underglowColors.slice(); },
    getLicensePlates: function () { return licensePlates.slice(); },
    getPerformanceUpgrades: function () { return performanceUpgrades; },
    getUpgradeCost: function (upgrade, level) {
      var u = performanceUpgrades[upgrade];
      if (!u || !u.levels[level]) return 0;
      return u.levels[level].cost;
    },

    // Apply customization parts to a vehicle object.
    // vehicle: {mesh:THREE.Mesh, wheels:[THREE.Mesh], stats:{...}, color, parts:{}}
    // parts: subset of {paint, wrap, rims, spoiler, bumper, bodykit, tint,
    //   suspension, headlights, underglow, licensePlate,
    //   upgrades:{engine,n, turbo:n,...}}
    // Returns the vehicle object (chained).
    applyToVehicle: function (vehicle, parts) {
      if (!vehicle) return vehicle;
      parts = parts || {};
      vehicle.parts = vehicle.parts || {};
      Object.assign(vehicle.parts, parts);

      var mesh = vehicle.mesh;
      var wheels = vehicle.wheels || [];

      // ---- Paint colour (recolor chassis) ----
      if (parts.paint) {
        var paint = paintColors.find(function (p) { return p.name === parts.paint; }) ||
                    paintColors.find(function (p) { return p.hex === parts.paint; });
        if (paint) {
          vehicle.color = paint.hex;
          if (mesh && mesh.material) {
            mesh.material.color.setHex(paint.hex);
            // metallic finish tweak: bump metalness-ish via emissive
            if (paint.finish === 'metallic') {
              if (mesh.material.emissive) mesh.material.emissive.setHex(0x111111);
            } else if (paint.finish === 'matte') {
              if (mesh.material.emissive) mesh.material.emissive.setHex(0x000000);
            }
          }
        }
      }

      // ---- Wrap: add a coloured decal box on the side of the chassis ----
      if (parts.wrap && parts.wrap !== 'None') {
        self_applyWrap(mesh, parts.wrap);
      }

      // ---- Rims: scale wheel meshes & recolour ----
      if (parts.rims) {
        var rim = rims.find(function (r) { return r.name === parts.rims; }) ||
                  rims.find(function (r) { return r.style === parts.rims; });
        if (rim) {
          wheels.forEach(function (wheel) {
            if (!wheel) return;
            wheel.scale.set(rim.radius / 0.55, 1, rim.width / 0.7);
            if (wheel.material) wheel.material.color.setHex(rim.hex);
          });
        }
      }

      // ---- Spoiler: add/remove a spoiler box mesh ----
      self_removeSpoiler(mesh);
      if (parts.spoiler && parts.spoiler !== 'None') {
        var spoiler = spoilers.find(function (s) { return s.name === parts.spoiler; });
        if (spoiler && spoiler.size > 0 && mesh) {
          var sp = new THREE.Mesh(
            new THREE.BoxGeometry(spoiler.width, spoiler.height, 0.6),
            new THREE.MeshLambertMaterial({ color: parts.paint ? vehicle.color : 0x222222 }));
          sp.position.set(0, 1.8, 2.2);
          sp.castShadow = true;
          sp.receiveShadow = true;
          mesh.add(sp);
          mesh.userData.spoiler = sp;
        }
      }

      // ---- Bodykit: scale chassis width slightly ----
      if (parts.bodykit && parts.bodykit !== 'None') {
        var kit = bodykits.find(function (b) { return b.name === parts.bodykit; });
        if (kit && mesh) {
          mesh.scale.set(kit.scale, 1, kit.scale);
        }
      }

      // ---- Suspension height: raise/lower chassis ----
      if (parts.suspension && parts.suspension !== 'Stock') {
        var sus = suspensionHeights.find(function (s) { return s.name === parts.suspension; });
        if (sus && mesh) {
          mesh.position.y = sus.offset;
        }
      }

      // ---- Window tint: stored on vehicle for rendering hook ----
      if (parts.tint) {
        var tint = windowTint.find(function (t) { return t.name === parts.tint; }) ||
                   windowTint[0];
        vehicle.tint = tint;
      }

      // ---- Headlights colour ----
      if (parts.headlights) {
        var hl = headlights.find(function (h) { return h.name === parts.headlights; });
        if (hl) vehicle.headlightColor = hl.color;
      }

      // ---- Underglow colour ----
      if (parts.underglow) {
        var ug = underglowColors.find(function (u) { return u.name === parts.underglow; });
        vehicle.underglow = ug ? ug.hex : null;
      }

      // ---- Licence plate text ----
      if (parts.licensePlate !== undefined) {
        vehicle.licensePlate = parts.licensePlate;
      }

      // ---- Performance upgrades -> stat multipliers ----
      if (parts.upgrades) {
        vehicle.performanceMultipliers = vehicle.performanceMultipliers ||
          { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 };
        Object.keys(parts.upgrades).forEach(function (key) {
          var level = parts.upgrades[key];
          var u = performanceUpgrades[key];
          if (u && u.levels[level]) {
            vehicle.performanceMultipliers[key] = u.levels[level].multiplier;
          }
        });
        self_applyMultipliers(vehicle);
      }

      return vehicle;
    },

    // Recompute effective stats from base stats + multipliers
    getEffectiveStats: function (vehicle) {
      if (!vehicle) return null;
      var base = vehicle.stats || { accel:5, topSpeed:5, handling:5, braking:5, weight:5, traction:5 };
      var m = vehicle.performanceMultipliers || { engine:1, turbo:1, brakes:1, transmission:1, suspension:1, tires:1 };
      var out = {};
      var statMap = {
        accel: ['engine', 'transmission'],
        topSpeed: ['turbo'],
        handling: ['suspension'],
        braking: ['brakes'],
        traction: ['tires'],
        weight: []
      };
      Object.keys(base).forEach(function (stat) {
        var mult = 1;
        (statMap[stat] || []).forEach(function (u) {
          mult *= (m[u] || 1);
        });
        out[stat] = MathU.clamp(base[stat] * mult, 0, 10);
      });
      return out;
    },

    getUpgradeSummary: function (vehicle) {
      if (!vehicle || !vehicle.parts) return {};
      return vehicle.parts;
    }

  };

  // ---- internal helpers ----

  function self_applyWrap(mesh, wrapName) {
    if (!mesh) return;
    // remove existing wrap decal
    if (mesh.userData.wrapDecal) {
      mesh.remove(mesh.userData.wrapDecal);
    }
    var wrap = wraps.find(function (w) { return w.name === wrapName; });
    if (!wrap || wrap.hex === null) return;
    var decal = new THREE.Mesh(
      new THREE.BoxGeometry(3, 1.2, 0.1),
      new THREE.MeshLambertMaterial({ color: wrap.hex }));
    decal.position.set(0, 1.9, 2.6);
    mesh.add(decal);
    mesh.userData.wrapDecal = decal;
  }

  function self_removeSpoiler(mesh) {
    if (!mesh || !mesh.userData.spoiler) return;
    mesh.remove(mesh.userData.spoiler);
    mesh.userData.spoiler = null;
  }

  function self_applyMultipliers(vehicle) {
    // Multipliers are stored; effective stats computed lazily via getEffectiveStats.
    // Nothing to mutate on the mesh here.
  }

})();
