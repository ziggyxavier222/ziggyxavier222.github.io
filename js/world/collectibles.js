// js/world/collectibles.js -> window.Game.Collectibles
// Hidden locations: barns, jumps, viewpoints, crash sites. Floating rotating
// ring marker per collectible. getNearby(playerPos) / collect(id).
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  window.Game.Collectibles = {
    _scene: null,
    _items: [],
    _markers: [],      // {id, mesh}
    _collected: new Set(),

    // Default hidden locations
    _defaultItems: function () {
      return [
        { id: 'barn_01', name: 'Abandoned Barn', type: 'barn', icon: '🏚️',
          position: new THREE.Vector3(-1600, 2, -1400) },
        { id: 'jump_01', name: 'Devil\'s Leap', type: 'jump', icon: '🏁',
          position: new THREE.Vector3(1600, 30, 100) },
        { id: 'viewpoint_01', name: 'Eagle Peak View', type: 'viewpoint', icon: '👁️',
          position: new THREE.Vector3(1700, 90, 200) },
        { id: 'crash_01', name: 'Old Crash Site', type: 'crash_site', icon: '💥',
          position: new THREE.Vector3(1200, 2, -1450) },
        { id: 'barn_02', name: 'Redwood Barn', type: 'barn', icon: '🏚️',
          position: new THREE.Vector3(-1400, 2, 900) },
        { id: 'jump_02', name: 'Canyon Gap', type: 'jump', icon: '🏁',
          position: new THREE.Vector3(-100, 12, 1500) },
        { id: 'viewpoint_02', name: 'Desert Overlook', type: 'viewpoint', icon: '👁️',
          position: new THREE.Vector3(1800, 2, -1600) },
        { id: 'crash_02', name: 'Industrial Wreck', type: 'crash_site', icon: '💥',
          position: new THREE.Vector3(200, 2, -1650) },
        { id: 'barn_03', name: 'Hillside Barn', type: 'barn', icon: '🏚️',
          position: new THREE.Vector3(1300, 15, 400) },
        { id: 'viewpoint_03', name: 'City Skyline View', type: 'viewpoint', icon: '👁️',
          position: new THREE.Vector3(-600, 40, -600) }
      ];
    },

    init: function (scene) {
      if (!THREE) {
        console.warn('Collectibles: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._items = this._defaultItems();
      this._markers = [];
      this._collected = new Set();

      var self = this;
      this._items.forEach(function (item) {
        var mesh = self._makeMarker(item.position, item.icon);
        self._scene.add(mesh);
        self._markers.push({ id: item.id, mesh: mesh, item: item });
      });

      return this;
    },

    _makeMarker: function (position, icon) {
      // floating rotating ring (torus)
      var geo = new THREE.TorusGeometry(1.4, 0.12, 12, 36);
      var mat = new THREE.MeshLambertMaterial({ color: 0xffdd00, emissive: 0xffaa00 });
      var ring = new THREE.Mesh(geo, mat);
      ring.position.copy(position);
      ring.position.y += 2;
      ring.castShadow = true;
      ring.userData = {
        baseY: position.y + 2,
        bobSpeed: Config.COLLECTIBLE_BOB_SPEED + Math.random() * 1.5,
        bobOffset: Math.random() * Math.PI * 2,
        rotateSpeed: 1.5 + Math.random()
      };
      // inner glow ring
      var geo2 = new THREE.TorusGeometry(1.05, 0.06, 8, 24);
      var mat2 = new THREE.MeshBasicMaterial({ color: 0xffffff });
      var inner = new THREE.Mesh(geo2, mat2);
      inner.position.copy(position);
      inner.position.y += 2;
      ring.add(inner);

      // a small billboard text placeholder is not possible procedurally without
      // a texture; we use a coloured cube as the "icon" anchor
      var iconGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
      var iconMat = new THREE.MeshLambertMaterial({ color: 0x00ff88 });
      var iconMesh = new THREE.Mesh(iconGeo, iconMat);
      iconMesh.position.set(position.x, position.y + 3.4, position.z);
      iconMesh.userData.bob = ring.userData;
      this._scene.add(iconMesh);
      ring.userData.iconMesh = iconMesh;

      return ring;
    },

    // per-frame bob + rotate animation
    update: function (dt) {
      dt = dt || 0;
      var time = performance.now ? performance.now() / 1000 : Date.now() / 1000;
      this._markers.forEach(function (m) {
        if (this._collected.has(m.id)) {
          m.mesh.visible = false;
          return;
        }
        var ud = m.mesh.userData;
        var y = ud.baseY + Math.sin(time * ud.bobSpeed + ud.bobOffset) * Config.COLLECTIBLE_BOB_HEIGHT;
        m.mesh.position.y = y;
        m.mesh.rotation.y += dt * ud.rotateSpeed;
        m.mesh.rotation.z += dt * (ud.rotateSpeed * 0.5);
        if (ud.iconMesh) {
          ud.iconMesh.position.y = y + 1.4;
          ud.iconMesh.rotation.y += dt * ud.rotateSpeed;
        }
      }, this);
    },

    // Collectibles within range of playerPos that are not yet collected
    getNearby: function (playerPos) {
      if (!playerPos) return [];
      var range = Config.COLLECTIBLE_NEARBY;
      var nearby = [];
      this._items.forEach(function (item) {
        if (this._collected.has(item.id)) return;
        var d = MathU.distance2D({ x: playerPos.x, z: playerPos.z },
                                   { x: item.position.x, z: item.position.z });
        if (d <= range) nearby.push(item);
      }, this);
      return nearby;
    },

    // Collect a collectible by id. Returns the item or null.
    collect: function (id) {
      var item = this._items.find(function (it) { return it.id === id; });
      if (!item) return null;
      if (this._collected.has(id)) return item;
      this._collected.add(id);
      var marker = this._markers.find(function (m) { return m.id === id; });
      if (marker) {
        try { this._scene.remove(marker.mesh); } catch (e) {}
        if (marker.mesh.userData.iconMesh) {
          try { this._scene.remove(marker.mesh.userData.iconMesh); } catch (e) {}
        }
      }
      return item;
    },

    isCollected: function (id) {
      return this._collected.has(id);
    },

    getAll: function () {
      return this._items;
    },

    dispose: function () {
      if (!this._scene) return;
      this._markers.forEach(function (m) {
        try { this._scene.remove(m.mesh); } catch (e) {}
        if (m.mesh.userData.iconMesh) {
          try { this._scene.remove(m.mesh.userData.iconMesh); } catch (e) {}
        }
      }, this);
      this._markers = [];
      this._collected = new Set();
    }
  };

  // fallback in case THREE was referenced before definition in default items
  function Vector3Fallback(x, y, z) { this.x = x; this.y = y; this.z = z; }

})();
