// Service worker for offline caching of the driving game
const CACHE_NAME = 'driving-sim-v1';
const ASSETS = [
  '/index.html',
  '/css/style.css',
  '/css/game-ui.css',
  '/css/mobile.css',
  '/manifest.json',
  '/js/core/config.js',
  '/js/core/math.js',
  '/js/core/engine.js',
  '/js/core/physics.js',
  '/js/core/camera.js',
  '/js/core/controls.js',
  '/js/core/collision.js',
  '/js/core/vehicle-base.js',
  '/js/world/terrain.js',
  '/js/world/roads.js',
  '/js/world/world.js',
  '/js/world/buildings.js',
  '/js/world/traffic.js',
  '/js/world/weather.js',
  '/js/world/collectibles.js',
  '/js/vehicles/vehicle-catalog.js',
  '/js/vehicles/customization.js',
  '/js/vehicles/detailed-car.js',
  '/js/game/gamemodes.js',
  '/js/game/racing.js',
  '/js/game/drift.js',
  '/js/game/police.js',
  '/js/game/progression.js',
  '/js/game/economy.js',
  '/js/ui/ui.js',
  '/js/ui/mainmenu.js',
  '/js/ui/hud.js',
  '/js/ui/minimap.js',
  '/js/ui/garage.js',
  '/js/firebase/auth.js',
  '/js/firebase/saves.js',
  '/js/firebase/leaderboards.js',
  '/js/audio/audio-manager.js',
  '/js/audio/engine-sound.js',
  '/js/audio/tire-sound.js',
  '/js/audio/crash-sound.js',
  '/js/audio/ambient.js',
  '/js/audio/music.js',
  '/js/visuals/pbr-materials.js',
  '/js/visuals/pbr-application.js',
  '/js/visuals/instancing.js',
  '/js/visuals/reflections.js',
  '/js/visuals/postprocessing.js',
  '/js/visuals/weather-fx.js',
  '/js/visuals/lod-optimization.js',
  '/js/optimization/fps-counter.js',
  '/js/optimization/quality-settings.js',
  '/js/optimization/culling.js',
  '/js/mobile/touch-controls.js',
  '/js/mobile/responsive-ui.js',
  '/js/mobile/mobile-integration.js',
  '/js/main.js',
  '/assets/models/supercar.glb'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((res) => res || fetch(e.request))
  );
});
