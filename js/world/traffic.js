// js/world/traffic.js -> window.Game.Traffic
// AI traffic: ~24 cars follow road lanes at speed limits, slow at
// intersections / traffic lights, avoid the player, despawn when far from
// the player and respawn elsewhere. Traffic lights cycle at intersections.
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};
  var Config = window.Game.Config;
  var MathU = window.Game.Math;
  var THREE = window.THREE;

  window.Game.Traffic = {
    _scene: null,
    _roads: [],
    _lights: [],
    _cars: [],
    _playerPos: null,
    _spawned: 0,
    _enabled: true,

    // car colours
    _carColors: [0xef4444, 0x4477ef, 0x44ef77, 0xeef044, 0xff9900, 0xcc44ff,
                 0x999999, 0x222222, 0xffffff, 0x77aaaa],

    init: function (scene) {
      if (!THREE) {
        console.warn('Traffic: THREE not loaded');
        return this;
      }
      this._scene = scene;
      this._roads = [];
      this._lights = [];
      this._cars = [];
      this._spawned = 0;

      var Roads = window.Game.Roads;
      if (Roads) {
        this._roads = Roads.getRoads ? Roads.getRoads() : [];
        this._lights = this._makeTrafficLights(Roads.getIntersections ? Roads.getIntersections() : []);
      }

      // spawn initial traffic
      var count = Config.TRAFFIC_COUNT || 24;
      for (var i = 0; i < count; i++) {
        this._spawnCar();
      }

      return this;
    },

    // ---- traffic lights ----

    _makeTrafficLights: function (intersections) {
      var lights = [];
      intersections.forEach(function (inter, i) {
        lights.push({
          id: 'light_' + i,
          position: inter.position.clone ? inter.position.clone() : new THREE.Vector3(inter.position.x, 0, inter.position.z),
          state: 'green',      // red | yellow | green
          timer: 0,
          cycle: MathU.randomRange(4, 8),
          stopDist: 10
        });
      });
      return lights;
    },

    // spawn a single car on a random road
    _spawnCar: function () {
      if (!this._roads.length) return null;
      var scene = this._scene;
      var road = MathU.pick(this._roads);
      var t = Math.random();
      var p = new THREE.Vector2().lerpVectors(road.start, road.end, t);
      var dir = road.dir.clone();
      var lane = MathU.randomRange(-road.width / 2 + 1.2, road.width / 2 - 1.2);
      var lateral = new THREE.Vector2(-dir.y, dir.x).multiplyScalar(lane);

      var color = MathU.pick(this._carColors);
      var group = new THREE.Group();
      // chassis
      var chassis = new THREE.Mesh(
        new THREE.BoxGeometry(Config.TRAFFIC_CAR_LENGTH, 1.4, Config.TRAFFIC_CAR_WIDTH),
        new THREE.MeshLambertMaterial({ color: color }));
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      group.add(chassis);
      // cabin
      var cabin = new THREE.Mesh(
        new THREE.BoxGeometry(Config.TRAFFIC_CAR_LENGTH * 0.6, 1.1, Config.TRAFFIC_CAR_WIDTH * 0.7),
        new THREE.MeshLambertMaterial({ color: 0x333333 }));
      cabin.position.set(0, 1.6, 0);
      cabin.castShadow = true;
      cabin.receiveShadow = true;
      group.add(cabin);
      // wheels (simple boxes)
      var wheelGeo = new THREE.BoxGeometry(0.4, 0.7, 0.9);
      var wheelMat = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
      var wx = Config.TRAFFIC_CAR_LENGTH / 2 - 0.7;
      var wz = Config.TRAFFIC_CAR_WIDTH / 2 - 0.5;
      [
        { x: -wx, z: -wz }, { x: wx, z: -wz },
        { x: -wx, z: wz }, { x: wx, z: wz }
      ].forEach(function (w) {
        var wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.position.set(w.x, -0.25, w.z);
        wheel.castShadow = true;
        wheel.receiveShadow = true;
        group.add(wheel);
      });

      group.position.set(p.x, 1.2, p.y);
      // face along dir
      var yaw = Math.atan2(dir.x, dir.y);
      group.rotation.y = yaw;
      scene.add(group);

      var car = {
        id: 'car_' + this._spawned++,
        mesh: group,
        chassis: chassis,
        road: road,
        t: t,
        dir: dir.x >= 0 ? 1 : -1,
        speed: MathU.randomRange(Config.TRAFFIC_CITY_SPEED, Config.TRAFFIC_SPEED_LIMIT),
        state: 'driving',   // driving | stopped | avoiding
        lane: lane,
        color: color,
        avoidTimer: 0,
        stopUntil: 0
      };
      this._cars.push(car);
      return car;
    },

    update: function (playerPos, dt) {
      if (!this._enabled) return this;
      dt = dt || 0;
      this._playerPos = playerPos;

      // update traffic lights
      this._updateLights(dt);

      var self = this;
      this._cars.forEach(function (car) {
        self._updateCar(car, dt);
      });

      // despawn far cars and respawn
      this._manageDespawn(playerPos);

      return this;
    },

    _updateLights: function (dt) {
      this._lights.forEach(function (light) {
        light.timer += dt;
        if (light.timer >= light.cycle) {
          light.timer = 0;
          if (light.state === 'green') light.state = 'yellow';
          else if (light.state === 'yellow') light.state = 'red';
          else light.state = 'green';
          light.cycle = light.state === 'red' ? MathU.randomRange(5, 9)
                     : light.state === 'yellow' ? MathU.randomRange(1.5, 2.5)
                     : MathU.randomRange(5, 10);
        }
      });
    },

    _lightAt: function (x, z) {
      var nearest = null, best = Infinity;
      this._lights.forEach(function (light) {
        var d = MathU.distance2D({ x: x, z: z }, light.position);
        if (d < best) { best = d; nearest = light; }
      });
      return best < 14 ? nearest : null;
    },

    _updateCar: function (car, dt) {
      var road = car.road;
      if (!road) return;

      // move along segment
      var seg = new THREE.Vector2().subVectors(road.end, road.start);
      var segLen = seg.length();
      var segDir = new THREE.Vector2().copy(seg).normalize();

      // current position along road
      var cur = new THREE.Vector2().copy(road.start).add(segDir.multiplyScalar(car.t * segLen));

      // speed: slow at intersections / lights / avoid
      var speed = car.speed;

      // intersection slow-down near segment ends
      var nearEnd = (car.t < 0.08 || car.t > 0.92);
      if (nearEnd) speed = Math.min(speed, Config.TRAFFIC_INTERSECTION_SLOW);

      // traffic light
      var light = this._lightAt(cur.x, cur.y);
      if (light && light.state === 'red' && car.t > 0.1 && car.t < 0.9) {
        speed = 0;
        car.state = 'stopped';
      } else if (light && light.state === 'yellow' && car.t > 0.1 && car.t < 0.9) {
        speed = Math.min(speed, Config.TRAFFIC_INTERSECTION_SLOW);
      } else {
        if (car.state === 'stopped') car.state = 'driving';
      }

      // avoid player
      var avoid = this._computeAvoid(car);
      if (avoid) {
        speed = Math.min(speed, 6);
        car.state = 'avoiding';
        car.avoidTimer = 1.0;
      }

      if (car.avoidTimer > 0) {
        car.avoidTimer -= dt;
        speed = Math.min(speed, 5);
      }

      // advance t
      var move = speed * dt;
      car.t += (car.dir * move) / segLen;

      // bounds: bounce at segment ends
      if (car.t <= 0) {
        car.t = 0;
        car.dir = 1;
        car.speed = MathU.randomRange(Config.TRAFFIC_CITY_SPEED, Config.TRAFFIC_SPEED_LIMIT);
      } else if (car.t >= 1) {
        car.t = 1;
        car.dir = -1;
        car.speed = MathU.randomRange(Config.TRAFFIC_CITY_SPEED, Config.TRAFFIC_SPEED_LIMIT);
      }

      // recompute position
      cur = new THREE.Vector2().copy(road.start).add(segDir.multiplyScalar(car.t * segLen));
      var lateral = new THREE.Vector2(-segDir.y, segDir.x).multiplyScalar(car.lane);
      var pos = new THREE.Vector3(cur.x + lateral.x, 1.2, cur.y + lateral.y);

      // smooth rotation toward movement direction
      var targetYaw = Math.atan2(segDir.x * car.dir, segDir.y * car.dir);
      var curYaw = car.mesh.rotation.y;
      var diff = MathU.angleDiff(curYaw, targetYaw);
      car.mesh.rotation.y = curYaw + diff * Math.min(dt * 4, 1);

      car.mesh.position.copy(pos);

      // slight wheel spin visual
      car.chassis.rotation.z += move * 0.5;
    },

    _computeAvoid: function (car) {
      var player = this._playerPos;
      if (!player) return null;
      var cp = car.mesh.position;
      var d = MathU.distance2D({ x: cp.x, z: cp.z }, player);
      if (d > Config.TRAFFIC_AVOID_DIST) return null;
      // steer slightly away from player (lateral adjustment)
      var away = new THREE.Vector2(cp.x - player.x, cp.z - player.z);
      var len = Math.sqrt(away.x * away.x + away.y * away.y) || 1;
      away.normalize ? away.normalize() : away.divideScalar(len);
      var lateral = new THREE.Vector2(-car.road.dir.y, car.road.dir.x);
      var dot = away.x * lateral.x + away.y * lateral.y;
      // shift lane away
      car.lane = MathU.clamp(car.lane + dot * 0.5 * (1 - d / Config.TRAFFIC_AVOID_DIST),
        -car.road.width / 2 + 1.2, car.road.width / 2 - 1.2);
      return away;
    },

    _manageDespawn: function (playerPos) {
      if (!playerPos) return;
      var self = this;
      this._cars.forEach(function (car) {
        var d = MathU.distance2D(car.mesh.position, playerPos);
        if (d > Config.TRAFFIC_DESPAWN_DIST) {
          // respawn elsewhere
          try { self._scene.remove(car.mesh); } catch (e) {}
          var idx = self._cars.indexOf(car);
          if (idx !== -1) self._cars.splice(idx, 1);
          self._spawnCar();
        }
      });
    },

    // Public API ---------------------------------------------------------

    getCars: function () {
      return this._cars;
    },

    getLights: function () {
      return this._lights;
    },

    setEnabled: function (enabled) {
      this._enabled = enabled;
      return this;
    },

    dispose: function () {
      if (!this._scene) return;
      this._cars.forEach(function (c) {
        try { this._scene.remove(c.mesh); } catch (e) {}
      }, this);
      this._cars = [];
      this._lights = [];
    }

  };

})();
