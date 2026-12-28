/**
 * main.js - Open World Driving Simulator: entry point & state machine.
 *
 * Wires every subsystem (core engine, world/vehicles, game modes/UI/Firebase,
 * audio, visuals, optimization, mobile) into a single playable game and owns
 * the main game loop plus the top-level state machine.
 *
 * Attached to window.Game. Singleton exposed as window.Game.instance.
 * Plain script file (no ES modules): every module listed in index.html is
 * loaded before this file, so all window.Game.* namespaces exist here.
 */
window.Game = window.Game || {};

(function () {
  'use strict';

  var Config = window.Game.Config;

  // DOM panel ids (must match css/game-ui.css and index.html)
  var PANEL_MAIN_MENU = 'main-menu';
  var PANEL_HUD = 'hud';
  var PANEL_GARAGE = 'garage-panel';
  var PANEL_RESULTS = 'results-panel';
  var PANEL_SETTINGS = 'settings-panel';

  /**
   * Game - top-level controller.
   *
   * Lifecycle:
   *   new Game()   -> construct state machine + empty subsystem refs
   *   .init()      -> initialise subsystems in dependency order
   *   .start()     -> start requestAnimationFrame loop
   *   .changeState(s) -> enter/exit callbacks + UI panel sync
   */
  window.Game.Game = class Game {
    constructor() {
      // -------- Subsystem references (populated by init()) --------
      this.engine = null;        // window.Game.Engine (Three.js renderer)
      this.world = null;         // window.Game.World
      this.camera = null;        // window.Game.Camera rig
      this.listener = null;      // THREE.AudioListener (on engine camera)
      this.input = null;         // window.Game.Input
      this.physics = null;       // window.Game.Physics static stepper
      this.audio = null;         // window.Game.AudioManager
      this.visuals = null;       // aggregate visual-module handle
      this.optimization = null;  // window.Game.Optimization
      this.mobile = null;        // window.Game.Mobile
      this.ui = null;            // window.Game.UI

      // -------- Gameplay subsystems --------
      this.vehicle = null;       // window.Game.Vehicle (player car)
      this.racing = null;        // window.Game.Racing
      this.drift = null;         // window.Game.Drift
      this.police = null;        // window.Game.Police / PolicePursuit
      this.progression = null;   // window.Game.Progression
      this.economy = null;       // window.Game.Economy

      // -------- Firebase --------
      this.auth = null;
      this.saves = null;
      this.leaderboards = null;

      // -------- State machine --------
      this.states = {
        MENU: 'MENU',
        FREE_ROAM: 'FREE_ROAM',
        RACING: 'RACING',
        DRIFT: 'DRIFT',
        POLICE_PURSUIT: 'POLICE_PURSUIT',
        GARAGE: 'GARAGE',
        RESULTS: 'RESULTS',
        SETTINGS: 'SETTINGS',
      };
      this._state = null;
      this._previousState = null;
      this._enterCallbacks = {};
      this._exitCallbacks = {};

      // -------- Game loop --------
      this._running = false;
      this._lastTime = null;
      this._dt = 0;
      this._accumulator = 0;
      this._boundLoop = this._loop.bind(this);

      // -------- HUD element refs (fallback when ui module is absent) --------
      this._hudEl = {
        speed: document.getElementById('hud-speed'),
        rpm: document.getElementById('hud-rpm'),
        rpmFill: document.getElementById('hud-rpm-fill'),
        gear: document.getElementById('hud-gear'),
        needle: document.getElementById('hud-needle'),
      };

      // -------- Quality toggle state --------
      this._lowQuality = false;
      this._lowQualityBtn = document.getElementById('low-quality-toggle');
    }

    /* =======================================================================
       Initialisation (dependency order per project contract:
       Engine -> World -> Audio -> Visuals -> Optimization -> Mobile)
       ======================================================================= */

    /**
     * Initialise every subsystem, spawn the player vehicle, wire input,
     * register state callbacks and enter the MENU state.
     */
    init() {
      var self = this;

      // ---- 1. Core input system ----
      this.input = new window.Game.Input();
      this.physics = window.Game.Physics;

      // ---- 2. Engine: Three.js renderer inside #game-container ----
      if (window.Game.Engine) {
        try {
          this.engine = new window.Game.Engine();
          this.engine.init('game-container');

          // Audio listener is parented to the engine camera so positional
          // audio follows the camera automatically.
          this.listener = new THREE.AudioListener();
          this.engine.getCamera().add(this.listener);
        } catch (e) {
          console.error('Engine init failed (is Three.js loaded?):', e);
        }
      }

      // ---- 3. World: terrain / roads / buildings / traffic / weather / collectibles ----
      this.world = window.Game.World;
      if (this.world && typeof this.world.init === 'function') {
        try {
          this.world.init(this.engine ? this.engine.getScene() : null);
        } catch (e) {
          console.error('World init failed:', e);
        }
      }

      // Collect ground meshes so the camera and collision system can raycast
      // against terrain/roads/buildings.
      var groundMeshes = this._collectGroundMeshes();
      if (window.Game.Collision) {
        window.Game.Collision.setGroundMeshes(groundMeshes);
      }
      if (this.camera) {
        this.camera.setGroundMeshes(groundMeshes);
      }

      // ---- 4. Player vehicle from the catalog ----
      this._spawnVehicle();

      // ---- 5. Audio ----
      if (window.Game.AudioManager) {
        try {
          this.audio = new window.Game.AudioManager(this.listener);
          if (typeof this.audio.init === 'function') {
            this.audio.init(this.vehicle);
          }
        } catch (e) {
          console.warn('Audio init failed:', e);
        }
      }

      // ---- 6. Visuals: PBR materials, instancing, reflections, postprocess,
      //      weather fx, LOD ----
      this._initVisuals();

      // ---- 7. Optimization: FPS counter + quality settings ----
      this._initOptimization();

      // ---- 8. Mobile: touch UI / virtual controls ----
      this._initMobile();

      // ---- UI facade ----
      this.ui = window.Game.UI;

      // ---- Game mode controllers ----
      this._initGameModes();

      // ---- Wire input + menu buttons ----
      this._wireInput();
      this._wireMenuButtons();

      // ---- Register state enter/exit callbacks ----
      this._registerStateCallbacks();

      // ---- Enter the initial state ----
      this.changeState(this.states.MENU);

      return this;
    }

    /**
     * Start the requestAnimationFrame game loop.
     */
    start() {
      if (this._running) return this;
      this._running = true;
      this._lastTime = performance.now();
      this._accumulator = 0;
      requestAnimationFrame(this._boundLoop);
      return this;
    }

    /* =======================================================================
       Subsystem initialisation helpers
       ======================================================================= */

    /** Gather ground meshes from terrain, roads and buildings subsystems. */
    _collectGroundMeshes() {
      var meshes = [];
      var add = function (item) {
        if (!item) return;
        if (Array.isArray(item)) {
          for (var i = 0; i < item.length; i++) meshes.push(item[i]);
        } else {
          meshes.push(item);
        }
      };
      if (!this.world) return meshes;
      var terrain = this.world.getTerrain ? this.world.getTerrain() : null;
      var roads = this.world.getRoads ? this.world.getRoads() : null;
      var buildings = this.world.getBuildings ? this.world.getBuildings() : null;
      if (terrain) {
        add(terrain.getGroundMeshes ? terrain.getGroundMeshes() : null);
        add(terrain.getMesh ? terrain.getMesh() : null);
        add(terrain.meshes);
      }
      add(roads && roads.getGroundMeshes ? roads.getGroundMeshes() : null);
      add(buildings && buildings.getMeshes ? buildings.getMeshes() : null);
      return meshes;
    }

    /** Spawn the player vehicle from the catalog (fall back to first entry). */
    _spawnVehicle() {
      var catalog = window.Game.Vehicle && window.Game.Vehicle.catalog;
      var id = null;
      var def = null;
      if (catalog) {
        if (catalog.sport) id = 'sport';
        else {
          var keys = Object.keys(catalog);
          if (keys.length) id = keys[0];
        }
        def = catalog[id] || null;
      }

      var name = def && def.name ? def.name : 'Player Car';
      var category = def && def.category ? def.category : 'custom';
      var stats = def && def.stats ? def.stats : {};

      try {
        this.vehicle = new window.Game.Vehicle(id || 'player', name, category, stats);
      } catch (e) {
        console.error('Vehicle creation failed:', e);
        return;
      }

      if (this.engine && this.engine.getScene()) {
        this.engine.getScene().add(this.vehicle);
      }

      // Start at the world origin, on the road surface.
      var startPos = new THREE.Vector3(0, 0.5, 0);
      if (this.vehicle.physics) {
        this.vehicle.physics.position.copy(startPos);
        this.vehicle.physics.velocity.set(0, 0, 0);
        this.vehicle.physics.speed = 0;
        this.vehicle.physics.yaw = 0;
        this.vehicle.physics.gear = 1;
        this.vehicle.physics.rpm = 800;
      }
      this.vehicle.position.copy(startPos);
      this.vehicle.rotation.set(0, 0, 0);

      this._currentSurface = 'asphalt';

      // ---- Load detailed car model (Step 2) ----
      var self = this;
      if (window.Game.DetailedCar && typeof window.Game.DetailedCar.loadModel === 'function') {
        try {
          window.Game.DetailedCar.loadModel(this.vehicle, 'assets/models/supercar.glb', function (ok) {
            if (ok) {
              self.detailedCar = window.Game.DetailedCar;
              self._showToast('Detailed car model loaded');
            }
          });
        } catch (e) {
          console.warn('DetailedCar load failed:', e);
        }
      }
    }

    _initVisuals() {
      var scene = this.engine ? this.engine.getScene() : null;
      var renderer = this.engine ? this.engine.getRenderer() : null;
      var camera = this.engine ? this.engine.getCamera() : null;

      if (window.Game.PBRMaterials && typeof window.Game.PBRMaterials.init === 'function') {
        try { window.Game.PBRMaterials.init(scene); } catch (e) { console.warn('PBRMaterials init failed', e); }
      }
      // ---- PBR material application to world (Step 2) ----
      if (window.Game.PBRApplication && typeof window.Game.PBRApplication.init === 'function') {
        try {
          window.Game.PBRApplication.init(scene);
          if (this.world) {
            window.Game.PBRApplication.applyToWorld(this.world);
          }
          this.pbrApplication = window.Game.PBRApplication;
        } catch (e) { console.warn('PBRApplication init failed', e); }
      }
      if (window.Game.Instancing && typeof window.Game.Instancing.init === 'function') {
        try { window.Game.Instancing.init(scene, renderer); } catch (e) { console.warn('Instancing init failed', e); }
      }
      if (window.Game.Reflections && typeof window.Game.Reflections.init === 'function') {
        try { window.Game.Reflections.init(scene, renderer, camera); } catch (e) { console.warn('Reflections init failed', e); }
      }
      if (window.Game.PostProcessing && typeof window.Game.PostProcessing.init === 'function') {
        try { window.Game.PostProcessing.init(renderer, scene, camera); } catch (e) { console.warn('PostProcessing init failed', e); }
      }
      if (window.Game.WeatherFX && typeof window.Game.WeatherFX.init === 'function') {
        try { window.Game.WeatherFX.init(scene, this.world); } catch (e) { console.warn('WeatherFX init failed', e); }
      }
      var lod = window.Game.LOD || window.Game.LodOptimization || window.Game.LODOptimization;
      if (lod && typeof lod.init === 'function') {
        try { lod.init(camera); } catch (e) { console.warn('LOD init failed', e); }
      }
      this.visuals = {
        pbr: window.Game.PBRMaterials,
        instancing: window.Game.Instancing,
        reflections: window.Game.Reflections,
        postprocess: window.Game.PostProcessing,
        weatherFX: window.Game.WeatherFX,
        lod: lod,
      };
    }

    _initOptimization() {
      var mod = window.Game.Optimization || window.Game.Performance || window.Game.Optimizer;
      if (mod) {
        if (typeof mod.init === 'function') {
          try {
            this.optimization = new mod();
            this.optimization.init(this.engine ? this.engine.getRenderer() : null,
                                   document.getElementById('fps-counter'));
          } catch (e) {
            console.warn('Optimization init failed', e);
            this.optimization = null;
          }
        } else {
          // Static module exposing functions instead of a class instance
          this.optimization = mod;
        }
      }

      // Wire the Low Quality toggle button in the settings panel
      var btn = this._lowQualityBtn;
      if (btn) {
        btn.addEventListener('click', this._toggleLowQuality.bind(this));
        this._refreshLowQualityButton();
      }

      this._fpsEl = document.getElementById('fps-counter');
    }

    _initMobile() {
      // Step 2 mobile support: wire MobileIntegration (ResponsiveUI + MobileControls)
      if (window.Game.MobileIntegration && typeof window.Game.MobileIntegration.init === 'function') {
        try {
          this.mobile = new window.Game.MobileIntegration();
          this.mobile.init(this);
        } catch (e) {
          console.warn('MobileIntegration init failed', e);
        }
        return;
      }
      // Fallback: original mobile init
      var mod = window.Game.Mobile || window.Game.TouchUI || window.Game.TouchControls;
      if (!mod) return;
      try {
        if (typeof mod.init === 'function') {
          this.mobile = new mod();
          this.mobile.init(this.input, document.getElementById('game-container'));
        } else if (typeof mod.attachInput === 'function') {
          this.mobile = mod;
          this.mobile.attachInput(this.input);
        }
      } catch (e) {
        console.warn('Mobile init failed', e);
      }
    }

    _initGameModes() {
      if (window.Game.Racing) {
        try {
          this.racing = new window.Game.Racing({
            vehicle: this.vehicle, world: this.world, input: this.input,
            audio: this.audio, ui: this.ui,
          });
        } catch (e) { console.warn('Racing init failed', e); }
      }
      if (window.Game.Drift) {
        try {
          this.drift = new window.Game.Drift({
            vehicle: this.vehicle, world: this.world, input: this.input,
            audio: this.audio, ui: this.ui,
          });
        } catch (e) { console.warn('Drift init failed', e); }
      }
      var PoliceCtor = window.Game.Police || window.Game.PolicePursuit;
      if (PoliceCtor) {
        try {
          this.police = new PoliceCtor({
            vehicle: this.vehicle, world: this.world, input: this.input,
            audio: this.audio, ui: this.ui,
          });
        } catch (e) { console.warn('Police init failed', e); }
      }
      if (window.Game.Progression) {
        try { this.progression = new window.Game.Progression(); } catch (e) { console.warn('Progression init failed', e); }
      }
      if (window.Game.Economy) {
        try { this.economy = new window.Game.Economy(); } catch (e) { console.warn('Economy init failed', e); }
      }

      // Firebase submodules (graceful if Firebase failed to load)
      this.auth = window.Game.FirebaseAuth || (window.Game.Firebase && window.Game.Firebase.auth) || null;
      this.saves = window.Game.Saves || null;
      this.leaderboards = window.Game.Leaderboards || null;
    }

    /* =======================================================================
       Input wiring
       ======================================================================= */

    _wireInput() {
      var self = this;

      // Escape: pause / return to menu
      window.addEventListener('keydown', function (e) {
        if (e.code !== 'Escape') return;
        e.preventDefault();
        if (self._state === self.states.MENU) {
          self.changeState(self.states.FREE_ROAM);
        } else if (self._state === self.states.SETTINGS) {
          self.changeState(self._previousState || self.states.MENU);
        } else {
          self.changeState(self.states.MENU);
        }
      });
    }

    _wireMenuButtons() {
      var self = this;
      var bind = function (id, state) {
        var el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('click', function () {
          self.changeState(state);
        });
      };

      bind('btn-free-roam', self.states.FREE_ROAM);
      bind('btn-race', self.states.RACING);
      bind('btn-drift', self.states.DRIFT);
      bind('btn-police', self.states.POLICE_PURSUIT);
      bind('btn-garage', self.states.GARAGE);
      bind('btn-settings', self.states.SETTINGS);

      bind('garage-back', self.states.MENU);
      bind('results-continue', self.states.FREE_ROAM);
      bind('results-menu', self.states.MENU);
      bind('settings-menu', self.states.MENU);

      // Settings "back" returns to the previous state (or menu)
      var settingsBack = document.getElementById('settings-back');
      if (settingsBack) {
        settingsBack.addEventListener('click', function () {
          self.changeState(self._previousState || self.states.MENU);
        });
      }
    }

    /* =======================================================================
       State machine
       ======================================================================= */

    /**
     * Change game state. Runs the old state's exit callback and the new
     * state's enter callback, then synchronises the UI overlay panels.
     */
    changeState(newState) {
      if (newState === this._state) return;

      var oldState = this._state;

      var exit = this._exitCallbacks[oldState];
      if (typeof exit === 'function') {
        try { exit.call(this, oldState, newState); } catch (e) { console.error('State exit callback failed:', oldState, e); }
      }

      this._previousState = oldState;
      this._state = newState;
      this._stateEnterTime = performance.now();

      var enter = this._enterCallbacks[newState];
      if (typeof enter === 'function') {
        try { enter.call(this, newState, oldState); } catch (e) { console.error('State enter callback failed:', newState, e); }
      }

      this._syncUI();
    }

    getState() { return this._state; }
    getPreviousState() { return this._previousState; }

    _registerStateCallbacks() {
      var self = this;
      var S = this.states;

      this._enterCallbacks[S.MENU] = function () { return self._enterMenu(); };
      this._exitCallbacks[S.MENU] = function () { return self._exitMenu(); };
      this._enterCallbacks[S.FREE_ROAM] = function () { return self._enterFreeRoam(); };
      this._exitCallbacks[S.FREE_ROAM] = function () { return self._exitFreeRoam(); };
      this._enterCallbacks[S.RACING] = function () { return self._enterRacing(); };
      this._exitCallbacks[S.RACING] = function () { return self._exitRacing(); };
      this._enterCallbacks[S.DRIFT] = function () { return self._enterDrift(); };
      this._exitCallbacks[S.DRIFT] = function () { return self._exitDrift(); };
      this._enterCallbacks[S.POLICE_PURSUIT] = function () { return self._enterPolicePursuit(); };
      this._exitCallbacks[S.POLICE_PURSUIT] = function () { return self._exitPolicePursuit(); };
      this._enterCallbacks[S.GARAGE] = function () { return self._enterGarage(); };
      this._exitCallbacks[S.GARAGE] = function () { return self._exitGarage(); };
      this._enterCallbacks[S.RESULTS] = function () { return self._enterResults(); };
      this._exitCallbacks[S.RESULTS] = function () { return self._exitResults(); };
      this._enterCallbacks[S.SETTINGS] = function () { return self._enterSettings(); };
      this._exitCallbacks[S.SETTINGS] = function () { return self._exitSettings(); };
    }

    /** Show/hide UI panels for the current state. Prefers window.Game.UI when
     *  available, otherwise toggles the .visible class directly on the DOM. */
    _syncUI() {
      var self = this;
      var S = this.states;
      var st = this._state;

      var show = function (id) {
        var el = document.getElementById(id);
        if (el) el.classList.add('visible');
        if (self.ui && typeof self.ui.showPanel === 'function') self.ui.showPanel(id);
      };
      var hide = function (id) {
        var el = document.getElementById(id);
        if (el) el.classList.remove('visible');
        if (self.ui && typeof self.ui.hidePanel === 'function') self.ui.hidePanel(id);
      };

      switch (st) {
        case S.MENU:
          show(PANEL_MAIN_MENU);
          hide(PANEL_HUD);
          hide(PANEL_GARAGE);
          hide(PANEL_RESULTS);
          hide(PANEL_SETTINGS);
          break;

        case S.FREE_ROAM:
          hide(PANEL_MAIN_MENU);
          show(PANEL_HUD);
          hide(PANEL_GARAGE);
          hide(PANEL_RESULTS);
          hide(PANEL_SETTINGS);
          break;

        case S.RACING:
          hide(PANEL_MAIN_MENU);
          show(PANEL_HUD);
          hide(PANEL_GARAGE);
          hide(PANEL_RESULTS);
          hide(PANEL_SETTINGS);
          break;

        case S.DRIFT:
          hide(PANEL_MAIN_MENU);
          show(PANEL_HUD);
          hide(PANEL_GARAGE);
          hide(PANEL_RESULTS);
          hide(PANEL_SETTINGS);
          break;

        case S.POLICE_PURSUIT:
          hide(PANEL_MAIN_MENU);
          show(PANEL_HUD);
          hide(PANEL_GARAGE);
          hide(PANEL_RESULTS);
          hide(PANEL_SETTINGS);
          break;

        case S.GARAGE:
          hide(PANEL_MAIN_MENU);
          hide(PANEL_HUD);
          show(PANEL_GARAGE);
          hide(PANEL_RESULTS);
          hide(PANEL_SETTINGS);
          break;

        case S.RESULTS:
          hide(PANEL_MAIN_MENU);
          hide(PANEL_HUD);
          hide(PANEL_GARAGE);
          show(PANEL_RESULTS);
          hide(PANEL_SETTINGS);
          break;

        case S.SETTINGS:
          hide(PANEL_MAIN_MENU);
          hide(PANEL_HUD);
          hide(PANEL_GARAGE);
          hide(PANEL_RESULTS);
          show(PANEL_SETTINGS);
          break;
      }
    }

    /* -------- State enter/exit implementations -------- */

    _enterMenu() {
      this._showToast('Open World Driving Simulator');
    }
    _exitMenu() {}

    _enterFreeRoam() {
      this._placeVehicleAtSpawn();
      if (this.camera) {
        if (this.camera.setMode) this.camera.setMode('chase');
        else this.camera.mode = 'chase';
      }
      this._showToast('Free Roam');
    }
    _exitFreeRoam() {}

    _enterRacing() {
      if (this.racing && typeof this.racing.start === 'function') {
        try { this.racing.start(); } catch (e) { console.warn('Racing start failed', e); }
      } else {
        this._showToast('Race mode (racing module not loaded)');
      }
    }
    _exitRacing() {
      if (this.racing && typeof this.racing.stop === 'function') {
        try { this.racing.stop(); } catch (e) { console.warn('Racing stop failed', e); }
      }
    }

    _enterDrift() {
      if (this.drift && typeof this.drift.start === 'function') {
        try { this.drift.start(); } catch (e) { console.warn('Drift start failed', e); }
      } else {
        this._showToast('Drift mode (drift module not loaded)');
      }
      this._showObjective('DRIFT: chain slides for score');
    }
    _exitDrift() {
      if (this.drift && typeof this.drift.stop === 'function') {
        try { this.drift.stop(); } catch (e) { console.warn('Drift stop failed', e); }
      }
      this._hideObjective();
    }

    _enterPolicePursuit() {
      if (this.police && typeof this.police.start === 'function') {
        try { this.police.start(); } catch (e) { console.warn('Police pursuit start failed', e); }
      } else {
        this._showToast('Police Pursuit (module not loaded)');
      }
      this._showObjective('EVADING: lose the police');
    }
    _exitPolicePursuit() {
      if (this.police && typeof this.police.stop === 'function') {
        try { this.police.stop(); } catch (e) { console.warn('Police pursuit stop failed', e); }
      }
      this._hideObjective();
    }

    _enterGarage() {
      if (window.Game.Garage && typeof window.Game.Garage.open === 'function') {
        try { window.Game.Garage.open(); } catch (e) { console.warn('Garage open failed', e); }
      } else if (this.ui && typeof this.ui.openGarage === 'function') {
        this.ui.openGarage();
      }
    }
    _exitGarage() {}

    _enterResults() {
      if (this.ui && typeof this.ui.showResults === 'function') {
        this.ui.showResults(this._sessionStats());
      }
    }
    _exitResults() {}

    _enterSettings() {
      this._refreshLowQualityButton();
    }
    _exitSettings() {}

    _placeVehicleAtSpawn() {
      if (!this.vehicle) return;
      var x = 0, z = 0;
      if (this.world && typeof this.world.getBounds === 'function') {
        var bounds = this.world.getBounds();
        x = (bounds.min + bounds.max) / 2;
      }
      this.vehicle.position.set(x, 0.5, z);
      this.vehicle.rotation.set(0, 0, 0);
      if (this.vehicle.physics) {
        this.vehicle.physics.position.set(x, 0.5, z);
        this.vehicle.physics.velocity.set(0, 0, 0);
        this.vehicle.physics.speed = 0;
        this.vehicle.physics.yaw = 0;
        this.vehicle.physics.gear = 1;
        this.vehicle.physics.rpm = 800;
      }
    }

    /* =======================================================================
       Game loop

       Order per project contract:
       Input.update -> Physics step -> Vehicle update ->
       World / Traffic / Weather update -> Audio update ->
       Camera update -> Visuals / Postprocess update ->
       Optimization / FPS -> Renderer render
       ======================================================================= */

    /**
     * Main game loop (requestAnimationFrame).
     */
    _loop(now) {
      if (!this._running) return;
      requestAnimationFrame(this._boundLoop);

      var dt = (now - this._lastTime) / 1000;
      this._lastTime = now;
      dt = Math.min(dt, 0.1); // spiral-of-death guard
      this._dt = dt;

      // --- 1. Input ---
      if (this.input && typeof this.input.update === 'function') {
        this.input.update(dt);
      }

      // --- 2. Physics step (fixed timestep; vehicles integrate themselves) ---
      this._accumulator += dt;
      var fixedDt = (Config && Config.PHYSICS) ? Config.PHYSICS.fixedTimestep : 1 / 60;
      var maxSubSteps = (Config && Config.PHYSICS) ? Config.PHYSICS.maxSubSteps : 4;
      var subSteps = 0;
      while (this._accumulator >= fixedDt && subSteps < maxSubSteps) {
        if (this.physics && typeof this.physics.step === 'function') {
          this.physics.step(fixedDt);
        }
        this._accumulator -= fixedDt;
        subSteps++;
      }

      // --- 3. Vehicle update ---
      var surface = this._currentSurface || 'asphalt';
      if (this.world && typeof this.world.getSurfaceTypeAt === 'function' && this.vehicle) {
        surface = this.world.getSurfaceTypeAt(this.vehicle.position.x, this.vehicle.position.z);
        this._currentSurface = surface;
      }
      if (this.vehicle && typeof this.vehicle.update === 'function') {
        this.vehicle.update(dt, this.input, surface);
      }

      // --- 3b. Collision resolution (vehicle vs traffic) ---
      this._resolveCollisions();

      // --- 4. World / Traffic / Weather / Collectibles update ---
      if (this.world && typeof this.world.update === 'function') {
        this.world.update(dt);
      }
      if (window.Game.Traffic && typeof window.Game.Traffic.update === 'function') {
        window.Game.Traffic.update(dt);
      }
      if (window.Game.Weather && typeof window.Game.Weather.update === 'function') {
        window.Game.Weather.update(dt);
      }
      // ---- Weather-driven wet/dry roads + rain FX (Step 2) ----
      var weatherMode = 'sunny';
      if (window.Game.Weather && typeof window.Game.Weather.getMode === 'function') {
        weatherMode = window.Game.Weather.getMode();
      }
      var isWet = (weatherMode === 'rain' || weatherMode === 'storm');
      if (this.pbrApplication && typeof this.pbrApplication.setWet === 'function') {
        try { this.pbrApplication.setWet(isWet); } catch (e) {}
      }
      if (this.reflections && typeof this.reflections.toggle === 'function') {
        try { this.reflections.toggle(isWet); } catch (e) {}
      }
      if (this.weatherFX && typeof this.weatherFX.setRain === 'function') {
        try { this.weatherFX.setRain(isWet, isWet ? 1.0 : 0.0); } catch (e) {}
      }
      if (window.Game.Collectibles && typeof window.Game.Collectibles.update === 'function') {
        window.Game.Collectibles.update(dt);
      }

      // Game-mode updates
      if (this.racing && typeof this.racing.update === 'function') this.racing.update(dt);
      if (this.drift && typeof this.drift.update === 'function') this.drift.update(dt);
      if (this.police && typeof this.police.update === 'function') this.police.update(dt);

      // --- 5. Audio update ---
      if (this.audio && typeof this.audio.update === 'function') {
        this.audio.update(dt, this.vehicle, this.listener);
      }

      // --- 6. Camera update ---
      if (this.camera && typeof this.camera.update === 'function') {
        this.camera.update(this.vehicle, dt);
      }

      // Camera preset cycling (C) and reset (R) are edge-triggered.
      if (this.camera && this.input) {
        if (this.input.getCycleCamera && this.input.getCycleCamera()) {
          var modes = this.camera.modes || ['cockpit', 'hood', 'bumper', 'chase', 'cinematic'];
          var idx = modes.indexOf(this.camera.getMode ? this.camera.getMode() : this.camera.mode);
          idx = (idx + 1) % modes.length;
          if (this.camera.setMode) this.camera.setMode(modes[idx]);
          else this.camera.mode = modes[idx];
        }
        if (this.input.getReset && this.input.getReset()) {
          this._placeVehicleAtSpawn();
        }
      }

      // --- 7. Visuals / Postprocess / LOD update ---
      this._updateVisuals(dt);

      // --- 8. Optimization / FPS ---
      if (this.optimization && typeof this.optimization.update === 'function') {
        this.optimization.update(dt);
      }
      this._updateFPS(now);

      // --- 9. Renderer render (via PostProcessing if available) ---
      var renderer = this.engine && this.engine.getRenderer();
      var scene = this.engine && this.engine.getScene();
      var camera = this.engine && this.engine.getCamera();
      if (renderer && scene && camera) {
        if (window.Game.PostProcessing && typeof window.Game.PostProcessing.render === 'function') {
          window.Game.PostProcessing.render(scene, camera);
        } else {
          renderer.render(scene, camera);
        }
      }

      // HUD (fallback when ui module is not present)
      this._updateHUD();
    }

    _resolveCollisions() {
      if (!this.vehicle || !window.Game.Collision) return;
      var traffic = window.Game.Traffic;
      var vehicles = traffic && typeof traffic.getVehicles === 'function' ? traffic.getVehicles() : [];
      for (var i = 0; i < vehicles.length; i++) {
        var other = vehicles[i];
        if (!other || other === this.vehicle) continue;
        try { window.Game.Collision.resolveVehicleVsVehicle(this.vehicle, other); } catch (e) { /* ignore */ }
      }
    }

    _updateVisuals(dt) {
      if (window.Game.Instancing && typeof window.Game.Instancing.update === 'function') {
        try { window.Game.Instancing.update(dt); } catch (e) { console.warn('Instancing update failed', e); }
      }
      if (window.Game.PostProcessing && typeof window.Game.PostProcessing.update === 'function') {
        try { window.Game.PostProcessing.update(dt); } catch (e) { console.warn('PostProcessing update failed', e); }
      }
      if (window.Game.Reflections && typeof window.Game.Reflections.update === 'function') {
        try { window.Game.Reflections.update(dt); } catch (e) { console.warn('Reflections update failed', e); }
      }
      if (window.Game.WeatherFX && typeof window.Game.WeatherFX.update === 'function') {
        try { window.Game.WeatherFX.update(dt); } catch (e) { console.warn('WeatherFX update failed', e); }
      }
      var lod = window.Game.LOD || window.Game.LodOptimization || window.Game.LODOptimization;
      if (lod && typeof lod.update === 'function') {
        try { lod.update(dt); } catch (e) { console.warn('LOD update failed', e); }
      }
    }

    _updateFPS(now) {
      this._frames = (this._frames || 0) + 1;
      if (!this._fpsTime) this._fpsTime = now;
      if (now - this._fpsTime >= 1000) {
        var fps = Math.round((this._frames * 1000) / (now - this._fpsTime));
        var el = document.getElementById('fps-counter');
        if (el) el.textContent = 'FPS: ' + fps;
        if (this.optimization && typeof this.optimization.setFPS === 'function') {
          this.optimization.setFPS(fps);
        }
        this._frames = 0;
        this._fpsTime = now;
      }
    }

    /* =======================================================================
       HUD (fallback) + toasts + objectives
       ======================================================================= */

    _updateHUD() {
      if (this.ui && typeof this.ui.updateHUD === 'function') {
        this.ui.updateHUD(this._hudPayload());
        return;
      }
      var v = this.vehicle;
      if (!v) return;

      var speed = v.getSpeedKmh ? Math.round(v.getSpeedKmh()) : 0;
      var rpm = v.getRPM ? Math.round(v.getRPM()) : 0;
      var gear = v.getGear ? v.getGear() : 1;

      var el = this._hudEl;
      if (el.speed) el.speed.textContent = speed;
      if (el.rpm) el.rpm.textContent = rpm;
      if (el.rpmFill) el.rpmFill.style.width = Math.min(100, Math.max(0, (rpm / 7000) * 100)) + '%';
      if (el.gear) el.gear.textContent = gear < 0 ? 'R' : (gear === 0 ? 'N' : String(gear));
      if (el.needle) {
        var rot = -135 + (rpm / 7000) * 270;
        el.needle.style.transform = 'translateX(-50%) rotate(' + rot + 'deg)';
      }
    }

    _hudPayload() {
      var v = this.vehicle;
      return {
        speed: v && v.getSpeedKmh ? v.getSpeedKmh() : 0,
        rpm: v && v.getRPM ? v.getRPM() : 0,
        gear: v && v.getGear ? v.getGear() : 1,
        surface: this._currentSurface || 'asphalt',
        state: this._state,
      };
    }

    _showToast(msg) {
      if (this.ui && typeof this.ui.showToast === 'function') {
        this.ui.showToast(msg);
        return;
      }
      var container = document.getElementById('toast-container');
      if (!container) return;
      var el = document.createElement('div');
      el.className = 'toast info visible';
      el.textContent = msg;
      container.appendChild(el);
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 3000);
    }

    _showObjective(text) {
      var el = document.getElementById('objective-text');
      var banner = document.getElementById('objective-banner');
      if (el) el.textContent = text;
      if (banner) banner.classList.add('visible');
    }

    _hideObjective() {
      var banner = document.getElementById('objective-banner');
      if (banner) banner.classList.remove('visible');
    }

    /* =======================================================================
       Quality toggle (settings panel)
       ======================================================================= */

    _toggleLowQuality() {
      this._lowQuality = !this._lowQuality;
      if (this.optimization) {
        if (typeof this.optimization.setLowQuality === 'function') {
          this.optimization.setLowQuality(this._lowQuality);
        } else if (typeof this.optimization.setQuality === 'function') {
          this.optimization.setQuality(this._lowQuality ? 'low' : 'high');
        } else if (typeof this.optimization.toggleLowQuality === 'function') {
          var result = this.optimization.toggleLowQuality();
          this._lowQuality = result === true || result === 'low';
        }
      }
      this._refreshLowQualityButton();
      this._showToast('Low Quality ' + (this._lowQuality ? 'ON' : 'OFF'));
    }

    _refreshLowQualityButton() {
      var btn = this._lowQualityBtn;
      if (!btn) return;
      btn.textContent = 'Low Quality: ' + (this._lowQuality ? 'On' : 'Off');
      btn.classList.toggle('active', this._lowQuality);
    }

    _sessionStats() {
      var v = this.vehicle;
      return {
        state: this._state,
        topSpeedKmh: v && v.getSpeedKmh ? Math.round(v.getSpeedKmh()) : 0,
        rpm: v && v.getRPM ? Math.round(v.getRPM()) : 0,
      };
    }
  };
})();

/* ---------------------------------------------------------------------------
   Singleton entry point
   --------------------------------------------------------------------------- */
window.Game.instance = new window.Game.Game();
window.Game.instance.init();
window.Game.instance.start();
