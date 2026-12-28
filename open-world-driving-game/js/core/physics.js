/**
 * physics.js - Vehicle physics model
 * Attached to window.Game.Physics (the VehiclePhysics class).
 *
 * window.Game.Physics is both:
 *   - a constructable class: new window.Game.Physics(options)
 *   - a static stepper:  window.Game.Physics.step(dt)  (steps registered bodies)
 *
 * Vehicles integrate themselves inside BaseVehicle.update (applyControls +
 * step), so they are NOT auto-registered here to avoid double integration.
 * Other rigid bodies can register via Physics.register(body).
 */
window.Game = window.Game || {};

window.Game.Physics = class VehiclePhysics {
  constructor(options = {}) {
    const C = window.Game.Config.VEHICLE;

    this.id = options.id != null ? options.id : 0;
    this.mass = options.mass != null ? options.mass : C.mass;
    this.engineForce = options.engineForce != null ? options.engineForce : C.engineForce;
    this.brakeForce = options.brakeForce != null ? options.brakeForce : C.brakeForce;
    this.maxSteer = options.maxSteer != null ? options.maxSteer : C.maxSteer;
    this.topSpeed = options.topSpeed != null ? options.topSpeed : C.topSpeed;
    this.wheelRadius = options.wheelRadius != null ? options.wheelRadius : C.wheelRadius;

    // ---- State ----
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;                 // radians (heading)
    this.speed = 0;               // local forward m/s
    this.angularVelocity = 0;     // rad/s yaw rate
    this.gear = 1;                // -1 reverse, 0 neutral, 1..6 forward
    this.rpm = C.idleRPM;
    this.suspension = 0;          // 0..1 suspension compression
    this.steer = 0;               // current steering angle (radians)
    this.pitch = 0;               // weight-transfer pitch (-1..1)
    this.roll = 0;                // weight-transfer roll (-1..1)

    // ---- Values computed by applyControls, integrated by step ----
    this._longAccel = 0;          // m/s^2 along forward
    this._latAccel = 0;           // m/s^2 along right
    this._targetAngularVelocity = 0;
    this._targetSuspension = 0;

    // ---- Slip / drift ----
    this.lateralSlip = 0;
    this.isDrifting = false;

    // ---- Transmission ----
    this.transmission = window.Game.Config.TRANSMISSION.AUTO;
    this.gearRatios = C.gearRatios.slice();
    this.reverseRatio = C.reverseRatio;
    this.finalDrive = C.finalDrive;
  }

  /* ---------- Public API ---------- */

  /**
   * Apply driver controls for one frame. Computes forces, steering, rpm,
   * weight transfer and suspension targets (no integration here).
   *
   * @param {number} throttle   0..1
   * @param {number} brake      0..1
   * @param {number} steer      -1..1
   * @param {boolean} handbrake
   * @param {number} surfaceGrip 0..1 multiplier
   * @param {number} dt         seconds
   */
  applyControls(throttle, brake, steer, handbrake, surfaceGrip, dt) {
    const M = window.Game.Math;
    const C = window.Game.Config.VEHICLE;

    throttle = M.clamp(throttle, 0, 1);
    brake = M.clamp(brake, 0, 1);
    steer = M.clamp(steer, -1, 1);
    surfaceGrip = M.clamp(surfaceGrip, 0, 1);

    const forwardSign = this.gear < 0 ? -1 : 1;
    const isReverse = this.gear < 0;

    // ---- Steering angle (slewed) ----
    const targetSteer = steer * this.maxSteer;
    this.steer = M.approach(this.steer, targetSteer, C.steerSpeed * dt);

    // ---- RPM / engine power band ----
    const gearRatio = isReverse ? this.reverseRatio : (this.gearRatios[this.gear - 1] || 1);
    const targetRPM = Math.abs(this.speed) * gearRatio * this.finalDrive *
      (60 / (2 * Math.PI * this.wheelRadius));
    const rpmTarget = Math.max(targetRPM, C.idleRPM);

    if (throttle > 0) {
      this.rpm = M.approach(this.rpm, Math.min(rpmTarget, C.maxRPM), 5000 * dt);
    } else {
      this.rpm = M.approach(this.rpm, Math.max(rpmTarget, C.idleRPM), 1500 * dt);
    }
    this.rpm = M.clamp(this.rpm, C.idleRPM, C.maxRPM);
    const powerBand = M.clamp((this.rpm - C.idleRPM) / (C.maxRPM - C.idleRPM), 0, 1);

    // ---- Longitudinal acceleration ----
    let longAccel = 0;

    if (throttle > 0 && this.gear !== 0) {
      longAccel += (this.engineForce * throttle * powerBand) / this.mass * forwardSign;
    }
    if (brake > 0) {
      const brakeDecel = (this.brakeForce * brake) / this.mass;
      longAccel -= brakeDecel * M.sign(this.speed !== 0 ? this.speed : forwardSign);
    }

    // Top-speed limiter per gear
    const maxFwd = this.topSpeed * forwardSign;
    const maxRev = -this.topSpeed * 0.5;
    if ((forwardSign > 0 && this.speed > maxFwd) || (forwardSign < 0 && this.speed < maxRev)) {
      longAccel = Math.min(longAccel, 0);
    }

    // Rolling resistance / aerodynamic drag (simple linear)
    longAccel -= 0.9 * this.speed;
    if (Math.abs(this.speed) < 0.05 && throttle === 0 && brake === 0) {
      longAccel = 0;
    }

    this._longAccel = longAccel;

    // ---- Weight transfer: pitch under accel/brake ----
    this.pitch = M.approach(this.pitch, M.clamp(longAccel * 0.35, -1, 1), 5 * dt);

    // ---- World basis vectors ----
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));

    // ---- Lateral dynamics ----
    const lateralSpeed = this.velocity.dot(right);
    this.lateralSlip = lateralSpeed;
    const slipThreshold = 5 * surfaceGrip;
    this.isDrifting = Math.abs(lateralSpeed) > slipThreshold;

    // Steering-induced lateral grip (reduced when drifting / rolling)
    const steerGrip = surfaceGrip *
      (this.isDrifting ? 0.45 : 1.0) *
      (1 - Math.abs(this.roll) * 0.25);
    const speedFactor = M.clamp(Math.abs(this.speed) / 20, 0, 1);
    const steerLatAccel = this.steer * 18 * steerGrip * speedFactor;

    // Tire restoring force (friction circle, capped alongside longitudinal use)
    const restoring = -lateralSpeed * 10 * steerGrip;
    let latAccel = steerLatAccel + restoring;
    const frictionCap = 22 * steerGrip * (1 - M.clamp(Math.abs(longAccel) / 25, 0, 0.7));
    latAccel = M.clamp(latAccel, -frictionCap, frictionCap);
    this._latAccel = latAccel;

    // Roll from lateral acceleration
    this.roll = M.approach(this.roll, M.clamp(latAccel / 22, -1, 1), 5 * dt);

    // Yaw rate from steering
    const yawRate = this.steer * 3.0 * speedFactor * (this.isDrifting ? 0.5 : 1.0);
    this._targetAngularVelocity = yawRate;

    // Suspension compression target from accel/brake/steer/handbrake
    const suspTarget = M.clamp(
      Math.abs(longAccel) * 0.5 +
      Math.abs(latAccel) * 0.4 +
      (handbrake ? 0.3 : 0),
      0, 1
    );
    this._targetSuspension = suspTarget;
  }

  /**
   * Apply an instantaneous collision impulse (world-space force vector).
   */
  applyCollision(impulse) {
    if (!(impulse instanceof THREE.Vector3)) return;
    this.velocity.addScaledVector(impulse, 1 / this.mass);
    // small angular kick from off-center impulse
    this.angularVelocity += (impulse.x + impulse.z) * 0.01;
  }

  /**
   * Return grip multiplier for a surface type.
   */
  computeSurfaceGrip(surfaceType) {
    const g = window.Game.Config.SURFACE_GRIP;
    return g[surfaceType] !== undefined ? g[surfaceType] : g.asphalt;
  }

  /**
   * Semi-implicit Euler integration of stored forces into position/velocity/yaw.
   * @param {number} dt seconds
   */
  step(dt) {
    const M = window.Game.Math;

    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));

    // Integrate acceleration into velocity
    const accelWorld = forward.clone().multiplyScalar(this._longAccel)
      .add(right.clone().multiplyScalar(this._latAccel));
    this.velocity.addScaledVector(accelWorld, dt);

    // Integrate angular velocity into yaw
    this.angularVelocity = M.approach(this.angularVelocity, this._targetAngularVelocity, 8 * dt);
    this.angularVelocity *= 0.92; // yaw damping
    this.yaw += this.angularVelocity * dt;
    this.yaw = M.wrapAngle(this.yaw);

    // Integrate velocity into position
    this.position.addScaledVector(this.velocity, dt);

    // Derived local forward speed
    this.speed = this.velocity.dot(forward);

    // Suspension approaches target compression
    this.suspension = M.approach(this.suspension, this._targetSuspension, 6 * dt);
  }

  /** Snapshot of current physics state. */
  getState() {
    return {
      position: this.position.clone(),
      velocity: this.velocity.clone(),
      yaw: this.yaw,
      speed: this.speed,
      angularVelocity: this.angularVelocity,
      gear: this.gear,
      rpm: this.rpm,
      suspension: this.suspension,
      steer: this.steer,
    };
  }

  /* ---------- Static registry (engine calls Physics.step) ---------- */
};

VehiclePhysics._registry = [];

/** Register a body with a step(dt) method to be stepped by Physics.step. */
VehiclePhysics.register = function (body) {
  if (body && typeof body.step === 'function') {
    VehiclePhysics._registry.push(body);
  }
};

/** Unregister a previously registered body. */
VehiclePhysics.unregister = function (body) {
  const i = VehiclePhysics._registry.indexOf(body);
  if (i >= 0) VehiclePhysics._registry.splice(i, 1);
};

/** Fixed-timestep step for all registered rigid bodies. */
VehiclePhysics.step = function (dt) {
  for (let i = 0; i < VehiclePhysics._registry.length; i++) {
    VehiclePhysics._registry[i].step(dt);
  }
};
