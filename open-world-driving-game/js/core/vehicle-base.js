/**
 * vehicle-base.js - Base vehicle class extending THREE.Object3D
 * Attached to window.Game.Vehicle
 *
 * Builds a fully procedural vehicle mesh (chassis + cabin + 4 wheels), owns a
 * VehiclePhysics instance, and syncs visuals to physics each frame.
 *
 * No external assets; all geometry is generated with BoxGeometry,
 * CylinderGeometry, etc.
 */
window.Game = window.Game || {};

window.Game.Vehicle = class BaseVehicle extends THREE.Object3D {
  /**
   * @param {string} id        unique vehicle id
   * @param {string} name      display name
   * @param {string} category  e.g. 'sport','offroad','classic'
   * @param {Object} stats     {accel,topSpeed,handling,braking,weight,traction}
   */
  constructor(id, name, category, stats) {
    super();

    this.id = id;
    this.name = name;
    this.category = category;
    this.health = 100;

    const C = window.Game.Config.VEHICLE;
    this.stats = Object.assign({
      accel: 1,
      topSpeed: 1,
      handling: 1,
      braking: 1,
      weight: 1,
      traction: 1,
    }, stats || {});

    // Physics instance (mass scaled by stats.weight)
    this.physics = new window.Game.Physics({
      id: this.id,
      mass: C.mass * this.stats.weight,
      engineForce: C.engineForce * (0.7 + 0.6 * this.stats.accel),
      brakeForce: C.brakeForce * (0.7 + 0.6 * this.stats.braking),
      maxSteer: C.maxSteer * (0.8 + 0.4 * this.stats.handling),
      topSpeed: C.topSpeed * (0.7 + 0.6 * this.stats.topSpeed),
    });

    this._color = window.Game.Config.COLORS[0];
    this._surface = 'asphalt';
    this._scriptedControls = {};

    // Wheel spin tracking (radians)
    this._wheelSpin = 0;

    this.buildMesh();
  }

  /* ---------- Mesh construction (procedural) ---------- */

  buildMesh() {
    const C = window.Game.Config.VEHICLE;
    const s = 1 + (this.stats.weight - 1) * 0.15; // size scale by weight

    const bodyMat = new THREE.MeshStandardMaterial({
      color: this._color,
      metalness: 0.25,
      roughness: 0.45,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      metalness: 0,
      roughness: 0.1,
      transparent: true,
      opacity: 0.75,
    });
    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      metalness: 0.1,
      roughness: 0.95,
    });

    // ---- Chassis ----
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(2.0 * s, 1.0 * s, 4.4 * s),
      bodyMat
    );
    chassis.position.set(0, 0.7 * s, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.add(chassis);
    this._chassis = chassis;

    // ---- Cabin ----
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.5 * s, 1.2 * s, 1.9 * s),
      glassMat
    );
    cabin.position.set(0, 1.6 * s, -0.2 * s);
    cabin.castShadow = true;
    cabin.receiveShadow = true;
    this.add(cabin);
    this._cabin = cabin;

    // ---- Wheels (procedural cylinders) ----
    const wheelGeo = new THREE.CylinderGeometry(
      C.wheelRadius * s, C.wheelRadius * s, C.wheelWidth * s, 16
    );
    const wheelPositions = [
      { x: -1.05 * s, y: 0.5 * s, z: 1.35 * s, steer: true },  // front left
      { x:  1.05 * s, y: 0.5 * s, z: 1.35 * s, steer: true },  // front right
      { x: -1.05 * s, y: 0.5 * s, z: -1.35 * s, steer: false }, // rear left
      { x:  1.05 * s, y: 0.5 * s, z: -1.35 * s, steer: false }, // rear right
    ];

    this.wheels = [];
    wheelPositions.forEach((p) => {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      // Stand wheel upright: cylinder axis (Y) -> lateral (X)
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(p.x, p.y, p.z);
      wheel.castShadow = true;
      wheel.receiveShadow = true;
      wheel.userData = { steer: p.steer, baseY: p.y };
      this.add(wheel);
      this.wheels.push(wheel);
    });
  }

  /* ---------- Control wrappers ---------- */

  applyEngine(throttle) { this._scriptedControls.throttle = window.Game.Math.clamp(throttle, 0, 1); }
  applyBrake(brake) { this._scriptedControls.brake = window.Game.Math.clamp(brake, 0, 1); }
  applySteer(steer) { this._scriptedControls.steer = window.Game.Math.clamp(steer, -1, 1); }
  applyHandbrake(hb) { this._scriptedControls.handbrake = !!hb; }

  /** Set transmission mode ('auto' | 'manual'). */
  setTransmission(mode) {
    this.physics.transmission = mode;
  }

  /** Shift up one gear (manual). */
  shiftUp() {
    if (this.physics.transmission !== window.Game.Config.TRANSMISSION.MANUAL) return;
    if (this.physics.gear < window.Game.Config.VEHICLE.gearRatios.length) {
      this.physics.gear++;
    }
  }

  /** Shift down one gear (manual). */
  shiftDown() {
    if (this.physics.transmission !== window.Game.Config.TRANSMISSION.MANUAL) return;
    if (this.physics.gear > 1) {
      this.physics.gear--;
    }
  }

  /* ---------- Queries ---------- */

  /** Speed in km/h. */
  getSpeedKmh() {
    return this.physics.speed * 3.6;
  }
  getRPM() { return this.physics.rpm; }
  getGear() { return this.physics.gear; }

  /* ---------- Damage / color / surface ---------- */

  /** Reduce health; returns true if destroyed. */
  takeDamage(amt) {
    this.health = window.Game.Math.clamp(this.health - amt, 0, 100);
    return this.health <= 0;
  }

  /** Repaint chassis + cabin. */
  setColor(hex) {
    this._color = hex;
    if (this._chassis) this._chassis.material.color.setHex(hex);
    if (this._cabin) this._cabin.material.color.setHex(hex);
  }

  /** Set the surface type the vehicle is on (affects grip). */
  setSurface(surfaceType) {
    this._surface = surfaceType;
  }

  /* ---------- Per-frame update ---------- */

  /**
   * Apply controls to physics, integrate, and sync the mesh.
   *
   * @param {Object|null} controls - InputSystem or object with
   *        throttle/brake/steer/handbrake (or getThrottle() etc.)
   * @param {string} surfaceType - key into Config.SURFACE_GRIP
   * @param {number} dt - seconds (use fixed timestep for deterministic physics)
   */
  update(dt, controls, surfaceType) {
    if (surfaceType) this._surface = surfaceType;
    const grip = this.physics.computeSurfaceGrip(this._surface);

    // Resolve controls: InputSystem (has getThrottle) or plain object
    let throttle = 0, brake = 0, steer = 0, handbrake = false;
    if (controls) {
      if (typeof controls.getThrottle === 'function') {
        throttle = controls.getThrottle();
        brake = controls.getBrake();
        steer = controls.getSteer();
        handbrake = controls.getHandbrake();
      } else {
        throttle = controls.throttle != null ? controls.throttle : 0;
        brake = controls.brake != null ? controls.brake : 0;
        steer = controls.steer != null ? controls.steer : 0;
        handbrake = !!controls.handbrake;
      }
    } else {
      throttle = this._scriptedControls.throttle != null ? this._scriptedControls.throttle : 0;
      brake = this._scriptedControls.brake != null ? this._scriptedControls.brake : 0;
      steer = this._scriptedControls.steer != null ? this._scriptedControls.steer : 0;
      handbrake = !!this._scriptedControls.handbrake;
    }

    // Apply controls -> compute forces/targets, then integrate (semi-implicit euler)
    this.physics.applyControls(throttle, brake, steer, handbrake, grip, dt);
    this.physics.step(dt);

    // ---- Sync mesh transform to physics ----
    this.position.copy(this.physics.position);
    this.rotation.y = this.physics.yaw;

    // ---- Wheel visuals: steering, suspension, spin ----
    const travel = 0.30; // max suspension droop (m)
    const spinDelta = (this.physics.speed / this.physics.wheelRadius) * dt;
    this._wheelSpin += spinDelta;

    this.wheels.forEach((wheel) => {
      const isSteer = wheel.userData.steer;

      // Steering angle applied to front wheels about vertical
      const steerAngle = isSteer ? this.physics.steer : 0;

      // Suspension compresses wheel upward (reduce baseY)
      const comp = this.physics.suspension * travel;
      // Front/rear slight pitch variation
      const pitchBias = wheel.userData.z > 0 ? this.physics.pitch * 0.1 : -this.physics.pitch * 0.1;

      wheel.position.y = wheel.userData.baseY - comp + pitchBias;

      // Euler: x = steer (about vertical Y after z-align... approximate), y = spin, z = upright
      wheel.rotation.set(steerAngle, this._wheelSpin, Math.PI / 2);
    });
  }

  /* ---------- Catalog stub ---------- */

  /** Static catalog of vehicle definitions (populated by game code). */
  static catalog = {};

  /**
   * Register a vehicle constructor in the catalog (stub).
   * @param {string} id
   * @param {Function} constructor
   */
  static registerCatalog(id, constructor) {
    BaseVehicle.catalog[id] = constructor;
  }

  /**
   * Create a vehicle from the catalog (stub).
   * @param {string} id
   * @param {...any} args passed to constructor
   * @return {BaseVehicle|null}
   */
  static create(id, ...args) {
    const Ctor = BaseVehicle.catalog[id];
    return Ctor ? new Ctor(...args) : null;
  }
};
