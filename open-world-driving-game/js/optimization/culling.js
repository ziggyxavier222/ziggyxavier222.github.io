/**
 * culling.js - Frustum culling + distance-based LOD
 * Attached to window.Game.Culling
 *
 * update(camera, objects) hides distant objects:
 *   - traffic cars beyond trafficCullDistance (default 400m)
 *   - buildings beyond buildingDrawDistance
 *   - anything outside the camera frustum
 *
 * Objects are plain THREE.Object3Ds or wrapper entries:
 *   { mesh: THREE.Object3D, type: 'traffic'|'building'|..., lodLevels: [...] }
 *
 * distanceBasedLOD(mesh, levels[, distance]) picks the matching detail level
 * by camera distance and toggles visibility of the level objects.
 * Plain script file (no ES modules). Relies on window.THREE globally.
 */
window.Game = window.Game || {};

window.Game.Culling = class Culling {
  /**
   * @param {Object} [opts]
   * @param {number} [opts.trafficCullDistance=400] metres
   * @param {number} [opts.buildingDrawDistance=1000] metres
   * @param {number} [opts.defaultDrawDistance=1200] metres
   * @param {boolean} [opts.enabled=true]
   */
  constructor(opts) {
    opts = opts || {};
    this._camera = null;
    this._objects = [];
    this._trafficCullDistance = Number(opts.trafficCullDistance) || 400;
    this._buildingDrawDistance = Number(opts.buildingDrawDistance) || 1000;
    this._defaultDrawDistance = Number(opts.defaultDrawDistance) || 1200;
    this._lodLevel = null; // 'low'|'medium'|'high' hint from QualitySettings
    this._enabled = opts.enabled !== false;
    this._frustum = new THREE.Frustum();
    this._stats = { total: 0, visible: 0, culled: 0 };
  }

  /* ---------- configuration ---------- */

  setCamera(camera) { this._camera = camera; return this; }
  getCamera() { return this._camera; }

  /**
   * Replace the tracked object list. Each entry is either a THREE.Object3D
   * or { mesh, type, lodLevels }.
   */
  setObjects(objects) {
    this._objects = objects || [];
    return this;
  }

  add(object) {
    this._objects.push(object);
    return this;
  }

  remove(object) {
    const mesh = object.mesh || object;
    const idx = this._objects.indexOf(object);
    if (idx !== -1) {
      this._objects.splice(idx, 1);
    } else {
      for (let i = 0; i < this._objects.length; i++) {
        const entry = this._objects[i];
        if ((entry && (entry.mesh || entry)) === mesh) {
          this._objects.splice(i, 1);
          break;
        }
      }
    }
    return this;
  }

  setTrafficCullDistance(d) { this._trafficCullDistance = Number(d) || 0; return this; }
  setBuildingDrawDistance(d) { this._buildingDrawDistance = Number(d) || 0; return this; }
  setDefaultDrawDistance(d) { this._defaultDrawDistance = Number(d) || 0; return this; }
  setDrawDistance(d) { return this.setDefaultDrawDistance(d); }
  setLodLevel(level) { this._lodLevel = level; return this; }

  enable() { this._enabled = true; return this; }
  disable() { this._enabled = false; return this; }
  isEnabled() { return this._enabled; }

  /* ---------- core update ---------- */

  /**
   * Cull objects: set visible=false for objects outside the camera frustum or
   * beyond their distance limit; visible=true otherwise. Also applies
   * distance-based LOD when an entry carries lodLevels.
   * @param {THREE.Camera} [camera]
   * @param {Array} [objects]
   */
  update(camera, objects) {
    if (camera) this._camera = camera;
    if (objects !== undefined) this._objects = objects || [];
    if (!this._enabled || !this._camera) return this;

    const camPos = this._camera.position;
    this._frustum.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(
        this._camera.projectionMatrix,
        this._camera.matrixWorldInverse
      )
    );

    const list = this._objects;
    let visible = 0;
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      const mesh = entry && entry.mesh ? entry.mesh : entry;
      if (!mesh || !mesh.position) continue;

      let isVisible = true;

      // Frustum cull (meshes with geometry only; groups such as traffic cars skip this)
      if (isVisible && mesh.type === 'Mesh' && mesh.geometry) {
        isVisible = this._inFrustum(mesh);
      }

      // Distance cull + optional LOD
      if (isVisible) {
        const dist = camPos.distanceTo(mesh.position);
        const type = (entry.type || (mesh.userData && mesh.userData.cullType) || '').toLowerCase();
        let limit;
        if (type === 'traffic') limit = this._trafficCullDistance;
        else if (type === 'building') limit = this._buildingDrawDistance;
        else limit = this._defaultDrawDistance;
        if (limit > 0 && dist > limit) isVisible = false;

        if (isVisible && entry.lodLevels && entry.lodLevels.length) {
          this.distanceBasedLOD(mesh, entry.lodLevels, dist);
        }
      }

      if (mesh.visible !== isVisible) mesh.visible = isVisible;
      if (isVisible) visible++;
    }

    this._stats = { total: list.length, visible, culled: list.length - visible };
    return this;
  }

  _inFrustum(mesh) {
    const sphere = mesh.geometry.boundingSphere;
    if (!sphere) return true;
    const center = sphere.center.clone().applyMatrix4(mesh.matrixWorld);
    const radius = sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis();
    const planes = this._frustum.planes;
    for (let i = 0; i < 6; i++) {
      if (planes[i].distanceToPoint(center) < -radius) return false;
    }
    return true;
  }

  /* ---------- LOD ---------- */

  /**
   * distanceBasedLOD(mesh, levels[, distance])
   * levels: [{distance: number, object: THREE.Object3D}, ...] sorted by
   *   ascending distance (high-detail first). The first level whose
   *   threshold covers the camera distance is shown; others are hidden.
   * Falls back to the last (lowest-detail) level.
   * Returns the selected level object, or null.
   */
  distanceBasedLOD(mesh, levels, distance) {
    if (!levels || !levels.length) return null;
    if (!mesh || !mesh.position) return null;
    if (distance === undefined) {
      distance = this._camera ? this._camera.position.distanceTo(mesh.position) : 0;
    }

    let selected = levels[levels.length - 1].object || null;
    for (let i = 0; i < levels.length; i++) {
      if (distance <= levels[i].distance) {
        selected = levels[i].object || null;
        break;
      }
    }

    levels.forEach((entry) => {
      const obj = entry.object;
      if (!obj) return;
      const isSelected = obj === selected;
      if (obj.visible !== isSelected) obj.visible = isSelected;
    });
    return selected;
  }

  /* ---------- stats ---------- */

  getStats() { return Object.assign({}, this._stats); }
};
