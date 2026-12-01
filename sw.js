const CACHE = 'neon-covenant-v10-1';
const PORTRAITS = ['street-samurai','shaman','hacker','bladebound','choir-acolyte','ghostwire','sumprunner','ledger-enforcer','cartographer','tidewarden','duelist'].map((name) => `./assets/portraits/${name}.png`);
const PLAYER_PORTRAITS = ['w-ss1','w-ss2','w-ss3','m-ss1','m-ss2','m-ss3','w-sh1','w-sh2','w-sh3','m-sh1','m-sh2','m-sh3','w-hk1','w-hk2','w-hk3','m-hk1','m-hk2','m-hk3'].map((name) => `./assets/player-portraits/${name}.webp`);
const COMBAT_UNITS = ['player-street-samurai','player-shaman','player-hacker','player-orc','enemy-guard','enemy-hound','enemy-raider','enemy-captain'].map((name) => `./assets/combat-units/${name}.png`);
const MAP_THEMES = ['alley','clinic','datavault','depot','rooftop','rift'];
const MISSION_MAPS = MAP_THEMES.flatMap((name) => [`./assets/mission-maps/${name}.webp`,`./assets/mission-briefings/${name}.webp`]);
const LOCATION_MAPS = Array.from({ length: 12 }, (_, mission) => Array.from({ length: 5 }, (_, location) => `./assets/mission-locations/M${String(mission + 1).padStart(2, '0')}-L${location + 1}.webp`)).flat();
const ASSETS = ['./','./index.html','./styles.css','./src/app.mjs','./src/data.mjs','./src/engine.mjs','./src/combat.mjs','./src/save.mjs','./src/player-portraits.mjs','./src/location-manifests.mjs','./assets/hero-four.webp','./assets/title/v7-authored-campaign.webp','./assets/city-atlas.png','./assets/battlefield-neon-block.png','./assets/audio/neon-covenant-title.mp3','./assets/audio/neon-covenant-combat.mp3',...PORTRAITS,...PLAYER_PORTRAITS,...COMBAT_UNITS,...MISSION_MAPS,...LOCATION_MAPS];
self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request).then((response) => { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); return response; }).catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html'))));
});
