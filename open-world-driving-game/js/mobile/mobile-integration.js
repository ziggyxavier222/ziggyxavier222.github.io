/**
 * mobile-integration.js - Wires MobileControls + ResponsiveUI into the game
 * Attached to window.Game.MobileIntegration
 *
 * Instantiates ResponsiveUI (breakpoint 768) and MobileControls (container
 * #game-container), maps touch-control edge actions onto the game's input,
 * vehicle and camera, shows/hides the touch controls by device class, and
 * refreshes the responsive breakpoint on window resize.
 *
 * Lifecycle: init(game) -> update(dt) -> destroy()
 *
 * Plain script file (no ES modules). Depends on window.Game.Input,
 * window.Game.MobileControls and window.Game.ResponsiveUI being loaded first.
 */
window.Game = window.Game || {};

(function () {
  'use strict';

  var CAMERA_MODES = ['cockpit', 'hood', 'bumper', 'chase', 'cinematic'];

  /**
   * MobileIntegration - bridge between on-screen mobile controls and the
   * game input / vehicle / camera systems.
   */
  window.Game.MobileIntegration = class MobileIntegration {
    constructor() {
      this._game = null;
      this._responsiveUI = null;
      this._controls = null;
      this._boundResize = null;
      this._initialized = false;
    }

    /**
     * Wire mobile controls + responsive UI into the game instance.
     * @param {Object} game - window.Game.instance (.input, .vehicle, .camera,
     *        .engine, .world, .changeState)
     * @return {window.Game.MobileIntegration}
     */
    init(game) {
      if (this._initialized) return this;

      // Defensive: bail out gracefully when the mobile modules are absent.
      if (!window.Game.MobileControls || typeof window.Game.MobileControls !== 'function') {
        console.warn('MobileIntegration: window.Game.MobileControls is not loaded');
        return this;
      }
      if (!window.Game.ResponsiveUI || typeof window.Game.ResponsiveUI !== 'function') {
        console.warn('MobileIntegration: window.Game.ResponsiveUI is not loaded');
        return this;
      }

      this._game = game || null;

      // ---- 1. Responsive UI: .is-mobile / .is-desktop at the 768px breakpoint ----
      this._responsiveUI = new window.Game.ResponsiveUI({ breakpoint: 768 });

      // ---- 2. On-screen touch controls inside #game-container ----
      // MobileControls already feeds window.Game.Input.setTouchSteer/Accel/Brake;
      // the edge actions below map onto game input / vehicle / camera.
      var self = this;
      var container = document.getElementById('game-container');
      this._controls = new window.Game.MobileControls({
        container: container,
        onGearUp: function () { self._onGearUp(); },
        onGearDown: function () { self._onGearDown(); },
        onCycleCamera: function () { self._onCycleCamera(); },
        onReset: function () { self._onReset(); },
        onHandbrake: function (active) { self._onHandbrake(active); },
      });

      // ---- 3. Show on touch/mobile devices, hide on desktop ----
      if (this._responsiveUI.isMobile()) this._controls.show();
      else this._controls.hide();

      // ---- 4. Refresh responsive breakpoint (and control layout) on resize ----
      this._boundResize = function () {
        if (self._responsiveUI) self._responsiveUI.refresh();
        if (self._controls) self._controls.resize();
      };
      window.addEventListener('resize', this._boundResize);

      this._initialized = true;
      return this;
    }

    /* ---------- Touch-control edge actions ---------- */

    _onGearUp() {
      var game = this._game;
      var input = game && game.input;
      var vehicle = game && game.vehicle;
      if (input && typeof input.getGearUp === 'function') input.getGearUp();
      if (vehicle && typeof vehicle.shiftUp === 'function') vehicle.shiftUp();
    }

    _onGearDown() {
      var game = this._game;
      var input = game && game.input;
      var vehicle = game && game.vehicle;
      if (input && typeof input.getGearDown === 'function') input.getGearDown();
      if (vehicle && typeof vehicle.shiftDown === 'function') vehicle.shiftDown();
    }

    _onCycleCamera() {
      var game = this._game;
      var camera = game && game.camera;
      var input = game && game.input;
      var current = -1;
      if (camera) {
        current = CAMERA_MODES.indexOf(
          typeof camera.getMode === 'function' ? camera.getMode() : camera.mode
        );
      }
      var next = (current + 1) % CAMERA_MODES.length;
      if (camera) {
        if (typeof camera.setMode === 'function') camera.setMode(CAMERA_MODES[next]);
        else camera.mode = CAMERA_MODES[next];
      } else if (input && typeof input.getCycleCamera === 'function') {
        input.getCycleCamera();
      }
    }

    _onReset() {
      var game = this._game;
      if (game && typeof game._placeVehicleAtSpawn === 'function') {
        game._placeVehicleAtSpawn();
        return;
      }
      var vehicle = game && game.vehicle;
      if (vehicle && vehicle.physics) {
        vehicle.physics.position.set(0, 0.5, 0);
        vehicle.physics.velocity.set(0, 0, 0);
        vehicle.physics.speed = 0;
        vehicle.physics.yaw = 0;
        vehicle.position.set(0, 0.5, 0);
        vehicle.rotation.set(0, 0, 0);
      }
    }

    _onHandbrake(active) {
      var vehicle = this._game && this._game.vehicle;
      if (vehicle && typeof vehicle.applyHandbrake === 'function') {
        vehicle.applyHandbrake(!!active);
      }
    }

    /* ---------- Lifecycle ---------- */

    /**
     * Per-frame hook. Touch controls are event-driven (joystick/buttons push
     * steer/accel/brake into window.Game.Input directly), so nothing is
     * required here each frame. Kept for the lifecycle contract.
     * @param {number} dt seconds
     * @return {window.Game.MobileIntegration}
     */
    update(dt) {
      // dt reserved for future per-frame sync.
      return this;
    }

    /**
     * Remove listeners, destroy child modules and clear references.
     * @return {window.Game.MobileIntegration}
     */
    destroy() {
      if (this._boundResize) {
        window.removeEventListener('resize', this._boundResize);
        this._boundResize = null;
      }
      if (this._controls) {
        try { this._controls.destroy(); } catch (e) {
          console.warn('MobileIntegration: MobileControls.destroy failed:', e);
        }
        this._controls = null;
      }
      if (this._responsiveUI) {
        try { this._responsiveUI.destroy(); } catch (e) {
          console.warn('MobileIntegration: ResponsiveUI.destroy failed:', e);
        }
        this._responsiveUI = null;
      }
      this._game = null;
      this._initialized = false;
      return this;
    }
  };
})();
