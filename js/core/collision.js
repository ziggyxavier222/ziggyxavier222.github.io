/**
 * collision.js - OBB vs OBB (SAT) + ground raycasting + impulse resolution
 * Attached to window.Game.Collision
 *
 * All plain functions (no class instance required).
 */
window.Game = window.Game || {};

window.Game.Collision = {

  /** Ground meshes used by raycastGround. Populate via setGroundMeshes. */
  _groundMeshes: [],

  /** Register meshes that count as ground for raycasting. */
  setGroundMeshes(meshes) {
    this._groundMeshes = Array.isArray(meshes) ? meshes.slice() : [];
  },

  /* ---------- OBB helpers ---------- */

  /**
   * Build an oriented bounding box from a Three.js Object3D using its
   * world bounding box and world rotation.
   * Returns { center, half, axes: [x,y,z] } in world space.
   */
  buildOBB(object) {
    const box = new THREE.Box3().setFromObject(object);
    const center = new THREE.Vector3();
    box.getCenter(center);
    const size = new THREE.Vector3();
    box.getSize(size);
    const half = new THREE.Vector3(size.x * 0.5, size.y * 0.5, size.z * 0.5);

    const rot = new THREE.Matrix4().extractRotation(object.matrixWorld);
    const axes = [
      new THREE.Vector3(1, 0, 0).applyMatrix4(rot),
      new THREE.Vector3(0, 1, 0).applyMatrix4(rot),
      new THREE.Vector3(0, 0, 1).applyMatrix4(rot),
    ];

    return { center, half, axes, rotation: rot };
  },

  /** Project an OBB onto an axis, returning { min, max } interval. */
  _project(obb, axis) {
    const r = obb.half.x * Math.abs(axis.dot(obb.axes[0])) +
              obb.half.y * Math.abs(axis.dot(obb.axes[1])) +
              obb.half.z * Math.abs(axis.dot(obb.axes[2]));
    const c = axis.dot(obb.center);
    return { min: c - r, max: c + r };
  },

  /** Separating Axis Theorem test between two OBBs (15 axes). */
  testOBB(obbA, obbB) {
    const axes = [];

    // 3 face axes of A + 3 face axes of B
    for (let i = 0; i < 3; i++) {
      axes.push(obbA.axes[i].clone());
      axes.push(obbB.axes[i].clone());
    }

    // 9 cross products of edge pairs
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        axes.push(new THREE.Vector3().crossVectors(obbA.axes[i], obbB.axes[j]));
      }
    }

    let minDepth = Infinity;
    let normal = null;

    for (const axis of axes) {
      const len = axis.length();
      if (len < 1e-6) continue;
      axis.normalize();

      const pa = this._project(obbA, axis);
      const pb = this._project(obbB, axis);

      // Separation found on this axis -> no collision
      if (pa.min > pb.max || pb.min > pa.max) {
        return { collide: false };
      }

      const depth = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (depth < minDepth) {
        minDepth = depth;
        normal = axis.clone();
      }
    }

    // Orient normal from A toward B (separation direction for A)
    const dir = new THREE.Vector3().subVectors(obbB.center, obbA.center);
    if (normal.dot(dir) < 0) normal.negate();

    return { collide: true, normal, depth: minDepth };
  },

  /* ---------- Convenience tests ---------- */

  /** OBB vs OBB test for two Three.js objects (e.g. car vs car). */
  testVehicleVsVehicle(objA, objB) {
    const obbA = this.buildOBB(objA);
    const obbB = this.buildOBB(objB);
    return this.testOBB(obbA, obbB);
  },

  /**
   * Raycast from origin along direction (default straight down) against the
   * registered ground meshes. Returns the first hit or null.
   * @param {THREE.Vector3} origin
   * @param {THREE.Vector3|null} direction
   * @param {Array|null} grounds - optional override of ground meshes
   * @return {Object|null} raycast hit { point, distance, face, object, ... }
   */
  raycastGround(origin, direction, grounds) {
    const raycaster = new THREE.Raycaster();
    const start = origin.clone();
    if (!direction) direction = new THREE.Vector3(0, -1, 0);
    raycaster.set(start, direction);

    const list = grounds || this._groundMeshes;
    const hits = raycaster.intersectObjects(list, false);
    return hits.length > 0 ? hits[0] : null;
  },

  /* ---------- Impulse resolution ---------- */

  /**
   * Resolve a collision between two vehicles using an impulse separating
   * along the contact normal, scaled by inverse mass. Also applies a small
   * positional correction to resolve overlap.
   *
   * @param {Object} p1 - vehicle with .physics (VehiclePhysics) and .position
   * @param {Object} p2 - vehicle with .physics (VehiclePhysics) and .position
   * @return {Object|null} the collision result or null if no collision
   */
  resolveVehicleVsVehicle(p1, p2) {
    const res = this.testVehicleVsVehicle(p1, p2);
    if (!res || !res.collide) return null;

    const normal = res.normal;
    const m1 = p1.physics ? p1.physics.mass : 1;
    const m2 = p2.physics ? p2.physics.mass : 1;
    const invM1 = 1 / m1;
    const invM2 = 1 / m2;
    const totalInvM = invM1 + invM2;

    // Relative velocity along the normal
    const v1 = p1.physics ? p1.physics.velocity.clone() : new THREE.Vector3();
    const v2 = p2.physics ? p2.physics.velocity.clone() : new THREE.Vector3();
    const relVel = new THREE.Vector3().subVectors(v1, v2);
    const velAlongNormal = relVel.dot(normal);

    // Already separating -> no impulse needed
    if (velAlongNormal > 0) return res;

    const restitution = 0.3;
    const j = -(1 + restitution) * velAlongNormal;
    const jTotal = j / totalInvM;
    const impulse = normal.clone().multiplyScalar(jTotal);

    // Apply velocity impulse
    if (p1.physics) {
      p1.physics.velocity.addScaledVector(impulse, invM1);
      p1.physics.applyCollision(impulse);
    }
    if (p2.physics) {
      const negImp = impulse.clone().negate();
      p2.physics.velocity.addScaledVector(negImp, invM2);
      p2.physics.applyCollision(negImp);
    }

    // Positional correction to resolve overlap (prevent sinking)
    const percent = 0.4;
    const slop = 0.01;
    const correction = normal.clone().multiplyScalar(
      Math.max(res.depth - slop, 0) * percent
    );

    if (p1.physics) {
      p1.physics.position.addScaledVector(correction, -invM2 / (invM1 + invM2) * 0 + 0);
      // push p1 away from p2 proportionally to p2's mass share
      p1.physics.position.addScaledVector(normal, -correction.length() * (m2 / (m1 + m2)));
    }
    if (p2.physics) {
      p2.physics.position.addScaledVector(normal, correction.length() * (m1 / (m1 + m2)));
    }

    return res;
  },

};
