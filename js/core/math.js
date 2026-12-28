/**
 * math.js - Small math utility helpers
 * Attached to window.Game.Math
 */
window.Game = window.Game || {};

window.Game.Math = {

  /** Clamp value into [min, max] */
  clamp: function (value, min, max) {
    return Math.max(min, Math.min(max, value));
  },

  /** Linear interpolation between a and b by factor t (0..1) */
  lerp: function (a, b, t) {
    return a + (b - a) * t;
  },

  /** Convert degrees to radians */
  degToRad: function (deg) {
    return deg * (Math.PI / 180);
  },

  /** Convert radians to degrees */
  radToDeg: function (rad) {
    return rad * (180 / Math.PI);
  },

  /** Wrap an angle (radians) to the range [-PI, PI] */
  wrapAngle: function (angle) {
    return ((angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  },

  /** Random float in [min, max] */
  randomRange: function (min, max) {
    return min + Math.random() * (max - min);
  },

  /** Sign of x: 1 for >= 0, -1 otherwise */
  sign: function (x) {
    return x >= 0 ? 1 : -1;
  },

  /** Move current toward target by at most step. Frame-rate independent if step is per-second. */
  approach: function (current, target, step) {
    if (current < target) {
      return Math.min(current + step, target);
    }
    if (current > target) {
      return Math.max(current - step, target);
    }
    return target;
  },
};
