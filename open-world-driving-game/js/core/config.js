/**
 * config.js - Central game configuration constants
 * Attached to window.Game.Config
 *
 * All values are plain constants. No ES modules; relies on window.THREE
 * being loaded globally via CDN in index.html.
 */
window.Game = window.Game || {};

window.Game.Config = {

  // Fixed-timestep physics settings
  PHYSICS: {
    fixedTimestep: 1 / 60,
    maxSubSteps: 4,
    gravity: 9.81,
  },

  // Default vehicle dynamics
  VEHICLE: {
    mass: 1400,                 // kg
    engineForce: 8000,          // N
    brakeForce: 18000,          // N
    steerSpeed: 2.5,            // rad/s steering input slew
    maxSteer: 0.5,              // radians (~28.6 deg)
    suspensionStiffness: 35,
    suspensionDamping: 5,
    topSpeed: 60,               // m/s (~216 km/h)
    wheelRadius: 0.35,          // m
    wheelWidth: 0.25,           // m
    gearRatios: [3.5, 2.5, 1.8, 1.3, 1.0, 0.8],
    reverseRatio: 3.2,
    finalDrive: 3.5,
    idleRPM: 800,
    maxRPM: 7000,
  },

  // Surface grip multipliers (0 = ice, 1 = asphalt)
  SURFACE_GRIP: {
    asphalt: 1.00,
    dirt: 0.72,
    gravel: 0.58,
    sand: 0.42,
    grass: 0.34,
    wet: 0.62,
    ice: 0.20,
  },

  // Transmission modes
  TRANSMISSION: {
    AUTO: 'auto',
    MANUAL: 'manual',
  },

  // Vehicle paint colors (hex)
  COLORS: [
    0xff2222, // red
    0x2244ff, // blue
    0x22aa22, // green
    0xffdd22, // yellow
    0xff8822, // orange
    0xaa22aa, // purple
    0x22aaaa, // cyan
    0x888888, // silver
    0x222222, // black
    0xffffff, // white
  ],

  // UI colors
  UI: {
    primary: 0xffffff,
    secondary: 0x88ccff,
    accent: 0xffcc00,
    danger: 0xff4444,
    success: 0x44ff44,
    background: 0x000000,
    backgroundAlpha: 0.6,
    text: 0xffffff,
  },

  // Camera defaults
  CAMERA: {
    chaseDistance: 6,
    chaseHeight: 2.5,
    chaseLateral: 0,
    fov: 60,
    sensitivity: 1.0,
    near: 0.1,
    far: 2000,
  },

  // World
  WORLD: {
    groundSize: 2000,
  },
};
