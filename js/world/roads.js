// js/world/roads.js -> window.Game.Roads
// Road network: asphalt ribbons (long thin boxes) forming a city grid,
// highway loop, mountain switchbacks and connectors between biomes.
// Lane divider markings, intersection boxes, roundabout and racing checkpoints.
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  window.Game.Roads = {
    _scene: null,
    _roads: [],      // {id, mesh, start, end, width, dir, length, type, lanes, intersections}
    _checkpoints: [],// {position:Vector3, id, dist, type}
    _intersections: [],// {position:Vector3, size}
    _roundabout: null,
    _cpId: 0,

    init: function (scene) {
      if (!THREE) {
        console.warn('Roads: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._roads = [];
      this._checkpoints = [];
      this._intersections = [];
      this._roundabout = null;
      this._cpId = 0;

      var W = Config.WORLD_SIZE / 2;
      var RW = Config.ROAD_WIDTH;
      var RH = Config.ROAD_HEIGHT;

      // ---- helper: add a road ribbon ----
      var addRoad = function (start, end, width, type) {
        width = width || RW;
        var s = new THREE.Vector2(start.x, start.y);
        var e = new THREE.Vector2(end.x, end.y);
        var dir = new THREE.Vector2().subVectors(e, s);
        var length = dir.length();
        dir.normalize();
        var mid = new THREE.Vector3((s.x + e.x) / 2, RH / 2, (s.y + e.y) / 2);
        var angle = Math.atan2(dir.x, dir.y); // rotation around Y to face along dir

        var geo = new THREE.BoxGeometry(length, RH, width);
        var mat = new THREE.MeshLambertMaterial({ color: Config.ROAD_COLOR });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(mid);
        mesh.rotation.y = angle;
        mesh.receiveShadow = true;
        scene.add(mesh);

        var road = {
          id: 'road_' + this._roads.length,
          mesh: mesh,
          start: s, end: e, dir: dir, length: length,
          width: width, type: type || 'street',
          lanes: Math.max(1, Math.floor(width / Config.LANE_WIDTH)),
          intersections: []
        };
        this._roads.push(road);
        this._addLaneMarkings(mesh, s, e, width, length, angle);
        return road;
      }.bind(this);

      // ---- City grid (around city zone) ----
      var gridOrigin = -900;
      var gridSize = 1000;
      var gridStep = 220;
      var lines = [];
      for (var i = 0; i <= 5; i++) {
        var x = gridOrigin + i * gridStep;
        lines.push({ s: { x: x, y: gridOrigin }, e: { x: x, y: gridOrigin + gridSize } });
        lines.push({ s: { x: gridOrigin, y: gridOrigin + i * gridStep }, e: { x: gridOrigin + gridSize, y: gridOrigin + i * gridStep } });
      }
      lines.forEach(function (l) { addRoad(l.s, l.e, RW, 'street'); });

      // ---- Highway loop (large loop around the world) ----
      var loop = [
        { x: -W + 200, y: -W + 200 }, { x: W - 200, y: -W + 200 },
        { x: W - 200, y: W - 200 }, { x: -W + 200, y: W - 200 }
      ];
      for (var i = 0; i < loop.length; i++) {
        var a = loop[i], b = loop[(i + 1) % loop.length];
        addRoad(a, b, RW * 1.6, 'highway');
      }

      // ---- Connectors from highway to biomes ----
      addRoad({ x: -600, y: -W + 200 }, { x: -800, y: -800 }, RW, 'street');      // highway->city
      addRoad({ x: 600, y: -W + 200 }, { x: 900, y: -800 }, RW, 'street');        // highway->suburbs
      addRoad({ x: 0, y: W - 200 }, { x: 0, y: 1100 }, RW, 'street');             // highway north connector
      addRoad({ x: W - 200, y: 0 }, { x: 1500, y: 100 }, RW, 'street');           // highway->mountain
      addRoad({ x: -W + 200, y: 0 }, { x: -1700, y: -1500 }, RW, 'street');       // highway->beach
      addRoad({ x: W - 200, y: -W + 200 }, { x: 1750, y: -1400 }, RW, 'street');  // highway->desert

      // ---- Mountain switchbacks (zigzag up the mountain) ----
      var mzx = 1500, mzz = 100;
      var switchbacks = [
        { x: 1200, y: -400 }, { x: 1500, y: -200 }, { x: 1200, y: 0 },
        { x: 1500, y: 200 }, { x: 1200, y: 400 }, { x: 1500, y: 600 }
      ];
      for (var i = 0; i < switchbacks.length - 1; i++) {
        addRoad(switchbacks[i], switchbacks[i + 1], RW * 0.9, 'mountain');
      }
      // connect switchbacks to mountain top / highway
      addRoad({ x: 1500, y: 600 }, { x: 1600, y: 900 }, RW * 0.9, 'mountain');

      // ---- Intersections: mark where roads cross (approx.) ----
      this._computeIntersections();

      // ---- Roundabout near suburbs/city ----
      this._addRoundabout({ x: 400, z: -700 }, 30);

      // ---- Racing checkpoints along roads ----
      this._buildCheckpoints();

      return this;
    },

    // Create dashed white centre-line markings for a road ribbon
    _addLaneMarkings: function (mesh, s, e, width, length, angle) {
      var scene = this._scene;
      var dashLen = Config.LINE_DASH_LEN;
      var gapLen = Config.LINE_GAP_LEN;
      var y = Config.ROAD_HEIGHT + 0.06; // sit just above road surface
      var count = Math.floor(length / (dashLen + gapLen));
      for (var i = 0; i < count; i++) {
        var t0 = (i * (dashLen + gapLen) + dashLen * 0.5) / length;
        var t1 = t0 + dashLen / length;
        if (t1 > 1) t1 = 1;
        var p0 = new THREE.Vector2().lerpVectors(s, e, Math.max(0, t0 - 0.01));
        var p1 = new THREE.Vector2().lerpVectors(s, e, Math.min(1, t1 + 0.01));
        var mp = new THREE.Vector3((p0.x + p1.x) / 2, y, (p0.y + p1.y) / 2);
        var dlen = p0.distanceTo(p1);
        if (dlen < 0.5) continue;
        var geo = new THREE.BoxGeometry(dlen, 0.1, 0.5);
        var mat = new THREE.MeshLambertMaterial({ color: Config.LINE_COLOR });
        var dash = new THREE.Mesh(geo, mat);
        dash.position.copy(mp);
        dash.rotation.y = angle;
        scene.add(dash);
        this._roads[this._roads.length - 1].mesh; // keep reference not needed
      }
    },

    // Approximate intersections by sampling road crossings
    _computeIntersections: function () {
      var scene = this._scene;
      var size = Config.INTERSECTION_SIZE;
      var roads = this._roads;
      var added = [];
      for (var i = 0; i < roads.length; i++) {
        for (var j = i + 1; j < roads.length; j++) {
          var inter = this._segmentIntersection(roads[i], roads[j]);
          if (inter) {
            var key = inter.x.toFixed(1) + ',' + inter.y.toFixed(1);
            if (added.indexOf(key) !== -1) continue;
            added.push(key);
            var geo = new THREE.BoxGeometry(size, Config.ROAD_HEIGHT * 0.5, size);
            var mat = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });
            var box = new THREE.Mesh(geo, mat);
            box.position.set(inter.x, Config.ROAD_HEIGHT / 2, inter.y);
            box.receiveShadow = true;
            scene.add(box);
            this._meshesPush(box);
            this._intersections.push({ position: new THREE.Vector3(inter.x, 0, inter.y), size: size });
            roads[i].intersections.push(inter);
            roads[j].intersections.push(inter);
          }
        }
      }
    },

    _meshesPush: function (m) {
      if (!this._allMeshes) this._allMeshes = [];
      this._allMeshes.push(m);
    },

    // 2D segment intersection
    _segmentIntersection: function (a, b) {
      var p = a.start, r = a.dir.clone().multiplyScalar(a.length);
      var q = b.start, s = b.dir.clone().multiplyScalar(b.length);
      var rxs = r.x * s.y - r.y * s.x;
      if (Math.abs(rxs) < 0.001) return null; // parallel
      var qp = new THREE.Vector2().subVectors(q, p);
      var t = (qp.x * s.y - qp.y * s.x) / rxs;
      var u = (qp.x * r.y - qp.y * r.x) / rxs;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
        return new THREE.Vector2(p.x + r.x * t, p.y + r.y * t);
      }
      return null;
    },

    _addRoundabout: function (centre, radius) {
      var scene = this._scene;
      var y = Config.ROAD_HEIGHT + 0.02;
      var geo = new THREE.CircleGeometry(radius, 32);
      var mat = new THREE.MeshLambertMaterial({ color: 0x333333 });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(centre.x, y, centre.z);
      mesh.receiveShadow = true;
      scene.add(mesh);
      if (this._allMeshes) this._allMeshes.push(mesh);
      // centre island (slightly raised, different colour)
      var geo2 = new THREE.CircleGeometry(radius * 0.35, 32);
      var mat2 = new THREE.MeshLambertMaterial({ color: 0x7a7a7a });
      var island = new THREE.Mesh(geo2, mat2);
      island.rotation.x = -Math.PI / 2;
      island.position.set(centre.x, y + 0.05, centre.z);
      scene.add(island);
      if (this._allMeshes) this._allMeshes.push(island);
      this._roundabout = { mesh: mesh, position: new THREE.Vector3(centre.x, y, centre.z), radius: radius };
      return this._roundabout;
    },

    _buildCheckpoints: function () {
      // Place racing checkpoints every ~120m along every road
      var spacing = 120;
      var self = this;
      this._roads.forEach(function (road) {
        var steps = Math.max(2, Math.floor(road.length / spacing));
        for (var i = 0; i <= steps; i++) {
          var t = i / steps;
          var p = new THREE.Vector2().lerpVectors(road.start, road.end, t);
          var pos = new THREE.Vector3(p.x, Config.ROAD_HEIGHT + 1, p.y);
          self._checkpoints.push({
            id: 'cp_' + (self._cpId++),
            position: pos,
            roadId: road.id,
            dist: t * road.length,
            type: road.type
          });
        }
      });
    },

    // Public API ---------------------------------------------------------

    getRoads: function () {
      return this._roads;
    },

    getCheckpoints: function () {
      return this._checkpoints;
    },

    getIntersections: function () {
      return this._intersections;
    },

    getRoundabout: function () {
      return this._roundabout;
    },

    // Find the nearest road to a world position (x,z). Returns {road, t, point, dist}.
    nearestRoad: function (x, z) {
      var best = null, bestDist = Infinity;
      var pt = new THREE.Vector2(x, z);
      this._roads.forEach(function (road) {
        // project pt onto segment start->end
        var seg = new THREE.Vector2().subVectors(road.end, road.start);
        var segLen = seg.length();
        var segDir = new THREE.Vector2().copy(seg).normalize();
        var toPt = new THREE.Vector2().subVectors(pt, road.start);
        var t = toPt.dot(segDir) / segLen;
        t = MathU.clamp(t, 0, 1);
        var closest = new THREE.Vector2().copy(road.start).add(segDir.multiplyScalar(t * segLen));
        var dist = pt.distanceTo(closest);
        if (dist < bestDist) {
          bestDist = dist;
          best = { road: road, t: t, point: closest, dist: dist };
        }
      });
      return best;
    },

    dispose: function () {
      if (!this._scene) return;
      var all = this._allMeshes || [];
      this._roads.forEach(function (r) { all.push(r.mesh); });
      this._intersections.forEach(function (i) { /* boxes already in all */ });
      if (this._roundabout && this._roundabout.mesh) all.push(this._roundabout.mesh);
      all.forEach(function (m) {
        try { this._scene.remove(m); } catch (e) {}
      }, this);
      this._roads = [];
      this._checkpoints = [];
      this._intersections = [];
      this._roundabout = null;
      this._allMeshes = [];
    }
  };

})();
