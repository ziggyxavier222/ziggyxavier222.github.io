/**
 * camera.js - Camera system with multiple modes + collision avoidance
 * Attached to window.Game.Camera
 */
window.Game = window.Game || {};

window.Game.Camera = class CameraSystem {
  /**
   * @param {THREE.Camera|null} engineCamera - Optional existing Three.js camera
   *                                            to drive. If omitted an internal
   *                                             Object3D rig is created.
   */
  constructor(engineCamera) {
    this.modes = ['cockpit', 'hood', 'bumper', 'chase', 'cinematic'];
    this.mode = 'chase';

    // The actual Three.js camera / rig we position
    this.camera = engineCamera || new THREE.Object3D();

    this._target = null;
    this._currentPos = new THREE.Vector3();
    this._currentLook = new THREE.Vector3();

    // User-configurable offsets
    this.distance = window.Game.Config.CAMERA.chaseDistance;
    this.height = window.Game.Config.CAMERA.chaseHeight;
    this.lateral = window.Game.Config.CAMERA.chaseLateral;
    this.fov = window.Game.Config.CAMERA.fov;
    this.sensitivity = window.Game.Config.CAMERA.sensitivity;

    // Ground meshes for camera-vs-world collision
    this._groundMeshes = [];

    // Cinematic orbit state
    this._cinematicT = 0;
  }

  /** Switch camera mode. */
  setMode(mode) {
    if (this.modes.indexOf(mode) !== -1) this.mode = mode;
  }
  getMode() { return this.mode; }

  /** Chase camera distance behind the vehicle. */
  setDistance(d) { this.distance = d; }
  /** Chase camera height above the vehicle. */
  setHeight(h) { this.height = h; }
  /** Perspective FOV. */
  setFov(f) {
    this.fov = f;
    if (this.camera && this.camera.isPerspectiveCamera) {
      this.camera.fov = f;
      this.camera.updateProjectionMatrix();
    }
  }
  /** Input smoothing sensitivity. */
  setSensitivity(s) { this.sensitivity = s; }

  /** Provide ground meshes so the camera can collide with the world. */
  setGroundMeshes(meshes) {
    this._groundMeshes = Array.isArray(meshes) ? meshes.slice() : [];
  }

  /**
   * Update camera position/look-at based on the target vehicle.
   * @param {Object} targetVehicle - object with .position (THREE.Vector3),
   *                                 .yaw (radians) and optional .speed
   * @param {number} dt seconds
   */
  update(targetVehicle, dt) {
    if (!targetVehicle) return;
    const M = window.Game.Math;

    const pos = targetVehicle.position
      ? targetVehicle.position.clone()
      : new THREE.Vector3().copy(targetVehicle);

    let yaw = 0;
    if (targetVehicle.yaw !== undefined) yaw = targetVehicle.yaw;
    else if (targetVehicle.rotation && targetVehicle.rotation.y !== undefined) {
      yaw = targetVehicle.rotation.y;
    }

    const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const up = new THREE.Vector3(0, 1, 0);
    const speed = targetVehicle.speed !== undefined ? targetVehicle.speed : 0;

    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();

    if (this.mode === 'cockpit') {
      // Inside the chassis, slightly forward
      desired.copy(pos).add(up.clone().multiplyScalar(1.05))
        .add(forward.clone().multiplyScalar(-0.35));
      look.copy(pos).add(forward.clone().multiplyScalar(60));
    } else if (this.mode === 'hood') {
      // Just above the hood, looking forward
      desired.copy(pos).add(up.clone().multiplyScalar(1.3))
        .add(forward.clone().multiplyScalar(1.8));
      look.copy(pos).add(forward.clone().multiplyScalar(50));
    } else if (this.mode === 'bumper') {
      // Low behind the rear bumper
      desired.copy(pos).add(up.clone().multiplyScalar(0.85))
        .add(forward.clone().multiplyScalar(-1.0));
      look.copy(pos).add(forward.clone().multiplyScalar(40));
    } else if (this.mode === 'chase') {
      // Classic third-person chase; distance grows slightly with speed
      const dynamicDist = this.distance + Math.min(speed * 0.05, 3.5);
      desired.copy(pos)
        .add(forward.clone().multiplyScalar(-dynamicDist))
        .add(up.clone().multiplyScalar(this.height));
      if (this.lateral) {
        desired.add(right.clone().multiplyScalar(this.lateral));
      }
      look.copy(pos).add(forward.clone().multiplyScalar(18));
    } else if (this.mode === 'cinematic') {
      // Slow orbit around the vehicle
      this._cinematicT += dt * 0.25 * this.sensitivity;
      const angle = this._cinematicT;
      const orbitRadius = this.distance;
      desired.copy(pos)
        .add(forward.clone().multiplyScalar(-Math.cos(angle) * orbitRadius * 0.6))
        .add(right.clone().multiplyScalar(Math.sin(angle) * orbitRadius))
        .add(up.clone().multiplyScalar(this.height + Math.sin(angle * 0.5) * 1.5));
      look.copy(pos).add(up.clone().multiplyScalar(1.5));
    }

    // Frame-invariant smoothing (exponential approach)
    const alpha = 1 - Math.exp(-8 * dt * Math.max(this.sensitivity, 0.1));
    this._currentPos.lerp(desired, alpha);
    this._currentLook.lerp(look, alpha);

    if (this.camera) {
      this.camera.position.copy(this._currentPos);
      this.camera.lookAt(this._currentLook);
    }

    // ---- Collision: raycast from vehicle toward desired camera pos ----
    this._resolveCollision(pos, desired);
  }

  /**
   * Pull the camera back to the first surface hit between the vehicle and
   * the desired camera position so it never clips through geometry.
   */
  _resolveCollision(vehiclePos, desired) {
    if (!this.camera || this._groundMeshes.length === 0) return;

    const raycaster = new THREE.Raycaster();
    const origin = vehiclePos.clone().add(new THREE.Vector3(0, 0.9, 0));
    const direction = desired.clone().sub(origin).normalize();
    const maxDist = origin.distanceTo(desired);

    raycaster.set(origin, direction);
    const hits = raycaster.intersectObjects(this._groundMeshes, false);

    if (hits.length > 0 && hits[0].distance < maxDist) {
      const hitPoint = hits[0].point;
      // Keep a small gap from the surface
      const adjusted = hitPoint.clone().add(direction.clone().multiplyScalar(0.25));
      this._currentPos.copy(adjusted);
      this.camera.position.copy(this._currentPos);
    }
  }

  /** Return the underlying Three.js camera / rig. */
  getCamera() { return this.camera; }
};
