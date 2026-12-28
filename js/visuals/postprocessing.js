// js/visuals/postprocessing.js -> window.Game.PostProcess
// Post-processing pipeline: EffectComposer + UnrealBloomPass (emissive glow)
// + color-grading ShaderPass (contrast, saturation, vignette, film grain) +
// FogPass. Step 4 (bloom) and Step 6 (color grading) of the pipeline.
(function () {
  'use strict';

  window.Game = window.Game || {};
  var THREE = window.THREE;

  // Pull EffectComposer/RenderPass/ShaderPass from Three.js examples if present.
  // These are loaded via CDN examples in index.html (see below).
  var EffectComposer = window.THREE && window.THREE.EffectComposer;
  var RenderPass = window.THREE && window.THREE.RenderPass;
  var ShaderPass = window.THREE && window.THREE.ShaderPass;
  var UnrealBloomPass = window.THREE && window.THREE.UnrealBloomPass;

  // Color-grading fragment shader (applies contrast/saturation/vignette/grain)
  var ColorGradeShader = {
    uniforms: {
      tDiffuse: { value: null },
      contrast: { value: 1.0 },
      saturation: { value: 1.0 },
      vignette:  { value: 0.3 },
      filmGrain:{ value: 0.02 },
      time:     { value: 0.0 }
    },
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D tDiffuse;',
      'uniform float contrast;',
      'uniform float saturation;',
      'uniform float vignette;',
      'uniform float filmGrain;',
      'uniform float time;',
      'varying vec2 vUv;',
      'vec3 rgb2hsv(vec3 c) {',
      '  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);',
      '  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));',
      '  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.y, p.wyz), step(p.x, c.r));',
      '  float d = q.x - min(q.w, q.y);',
      '  float e = 1.0e-10;',
      '  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);',
      '}',
      'vec3 hsv2rgb(vec3 c) {',
      '  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);',
      '  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);',
      '  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);',
      '}',
      'void main() {',
      '  vec4 texel = texture2D(tDiffuse, vUv);',
      '  vec3 color = texel.rgb;',
      '',
      '  // Contrast',
      '  color = (color - 0.5) * contrast + 0.5;',
      '',
      '  // Saturation via HSV',
      '  vec3 hsv = rgb2hsv(color);',
      '  hsv.y *= saturation;',
      '  color = hsv2rgb(hsv);',
      '',
      '  // Vignette (darken corners)',
      '  vec2 center = vUv - 0.5;',
      '  float dist = dot(center, center);',
      '  float vig = 1.0 - (dist * vignette * 4.0);',
      '  color *= vig;',
      '',
      '  // Film grain',
      '  float grain = fract(sin(dot(vUv.xy, vec2(12.9898, 78.233))) * 43758.5453);',
      '  color += (grain - 0.5) * filmGrain * 0.5;',
      '',
      '  gl_FragColor = vec4(color, texel.a);',
      '}'
    ].join('\n')
  };

  var PostProcess = {
    _composer: null,
    _renderPass: null,
    _bloomPass: null,
    _gradePass: null,
    _enabled: true,
    _bloomEnabled: false,
    _size: { width: 800, height: 600 },

    init: function (renderer, scene, camera) {
      if (!EffectComposer || !RenderPass || !ShaderPass) {
        console.warn('PostProcess: EffectComposer/RenderPass/ShaderPass not available (Three.js examples not loaded). Falling back to direct render.');
        return this;
      }
      this._renderer = renderer;
      this._scene = scene;
      this._camera = camera;

      this._composer = new EffectComposer(renderer, this._getRenderTarget());
      this._composer.addPass(this._renderPass = new RenderPass(scene, camera));

      // Bloom pass (disabled by default; enable via enableBloom)
      if (UnrealBloomPass) {
        this._bloomPass = new UnrealBloomPass(
          new THREE.Vector2(this._size.width, this._size.height),
          1.5, 0.4, 0.85
        );
        this._bloomPass.enabled = false;
        this._composer.addPass(this._bloomPass);
      }

      // Color-grading pass (always on, subtle defaults)
      this._gradePass = new ShaderPass(ColorGradeShader);
      this._gradePass.enabled = true;
      this._composer.addPass(this._gradePass);

      return this;
    },

    _getRenderTarget: function () {
      var params = {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat
      };
      return new THREE.WebGLRenderTarget(
        this._size.width, this._size.height, params
      );
    },

    render: function (scene, camera, dt) {
      if (this._composer) {
        this._composer.render(dt || 0);
        if (this._gradePass) {
          this._gradePass.uniforms.time.value = (dt || 0) * 0.001;
        }
      } else {
        // Fallback: direct render
        if (this._renderer && scene && camera) {
          this._renderer.render(scene, camera);
        }
      }
    },

    enableBloom: function (on) {
      this._bloomEnabled = on !== false;
      if (this._bloomPass) this._bloomPass.enabled = this._bloomEnabled;
      return this;
    },

    isBloomEnabled: function () {
      return this._bloomEnabled;
    },

    setBloomStrength: function (v) {
      if (this._bloomPass) this._bloomPass.strength = v;
      return this;
    },

    setBloomRadius: function (v) {
      if (this._bloomPass) this._bloomPass.radius = v;
      return this;
    },

    setBloomThreshold: function (v) {
      if (this._bloomPass) this._bloomPass.threshold = v;
      return this;
    },

    setColorGrading: function (params) {
      if (!this._gradePass) return this;
      var u = this._gradePass.uniforms;
      if (params.contrast !== undefined) u.contrast.value = params.contrast;
      if (params.saturation !== undefined) u.saturation.value = params.saturation;
      if (params.vignette !== undefined) u.vignette.value = params.vignette;
      if (params.filmGrain !== undefined) u.filmGrain.value = params.filmGrain;
      return this;
    },

    setFog: function (color, density) {
      if (this._scene) {
        if (color !== undefined) this._scene.fog = new THREE.FogExp2(color, density !== undefined ? density : 0.0001);
      }
      return this;
    },

    setSize: function (width, height) {
      this._size.width = width;
      this._size.height = height;
      if (this._composer) this._composer.setSize(width, height);
      return this;
    },

    toggle: function (on) {
      this._enabled = on !== false;
      if (this._composer) this._composer.enabled = this._enabled;
      return this;
    },

    dispose: function () {
      if (this._composer) {
        if (this._composer.renderTarget1) this._composer.renderTarget1.dispose();
        if (this._composer.renderTarget2) this._composer.renderTarget2.dispose();
      }
    }
  };

  window.Game.PostProcess = PostProcess;

  // Back-compat alias used by main.js
  window.Game.PostProcessing = PostProcess;

})();
