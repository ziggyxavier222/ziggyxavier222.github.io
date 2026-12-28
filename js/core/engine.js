/**
 * engine.js - Three.js bootstrap + main game loop
 * Attached to window.Game.Engine
 *
 * Creates the scene, camera, renderer and sun light. The loop runs a fixed
 * timestep physics accumulator (calling window.Game.Physics.step) and then
 * renders the scene each frame.
 */
window.Game = window.Game || {};

window.Game.Engine = class GameEngine {
  constructor() {
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.sunLight = null;
    this._container = null;
    this._running = false;
    this._lastTime = null;
    this._accumulator = 0;
  }

  /**
   * Initialize Three.js inside the given container element id.
   */
  init(containerId) {
    const container = document.getElementById(containerId);
    if (!container) {
      console.error('GameEngine.init: container not found:', containerId);
      return;
    }
    this._container = container;

    // ---- Scene ----
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb); // sky blue
    this.scene.fog = new THREE.Fog(0x87ceeb, 50, 1000);

    // ---- Camera ----
    const aspect = container.clientWidth / container.clientHeight || 16 / 9;
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 2000);
    this.camera.position.set(0, 3, 8);
    this.camera.lookAt(0, 0, 0);

    // ---- Renderer ----
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // ---- Lights ----
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambient);

    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.0);
    this.sunLight.position.set(50, 80, 30);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 500;
    this.sunLight.shadow.camera.left = -120;
    this.sunLight.shadow.camera.right = 120;
    this.sunLight.shadow.camera.top = 120;
    this.sunLight.shadow.camera.bottom = -120;
    this.scene.add(this.sunLight);

    // ---- Resize handling ----
    window.addEventListener('resize', () => {
      this.onResize(container.clientWidth, container.clientHeight);
    });
  }

  /**
   * Start the requestAnimationFrame game loop.
   */
  start() {
    if (this._running) return;
    this._running = true;
    this._lastTime = performance.now();

    const loop = (now) => {
      if (!this._running) return;

      const dt = (now - this._lastTime) / 1000;
      this._lastTime = now;

      // Fixed-timestep physics accumulator with max sub-steps (spiral-of-death guard)
      this._accumulator += dt;
      const fixedDt = window.Game.Config.PHYSICS.fixedTimestep;
      const maxSubSteps = window.Game.Config.PHYSICS.maxSubSteps;
      let subSteps = 0;

      while (this._accumulator >= fixedDt && subSteps < maxSubSteps) {
        if (window.Game.Physics && typeof window.Game.Physics.step === 'function') {
          window.Game.Physics.step(fixedDt);
        }
        this._accumulator -= fixedDt;
        subSteps++;
      }

      // Render
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }

      requestAnimationFrame(loop);
    };

    requestAnimationFrame(loop);
  }

  /** Stop the game loop. */
  stop() {
    this._running = false;
    this._accumulator = 0;
  }

  /** Handle window / container resize. */
  onResize(w, h) {
    if (!this.camera || !this.renderer) return;
    const width = w || (this._container && this._container.clientWidth) || 800;
    const height = h || (this._container && this._container.clientHeight) || 600;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  getScene() { return this.scene; }
  getCamera() { return this.camera; }
  getRenderer() { return this.renderer; }
  getSunLight() { return this.sunLight; }
};
