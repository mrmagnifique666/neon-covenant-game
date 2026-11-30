const CACHE = 'neon-covenant-v9';
const PORTRAITS = ['street-samurai','shaman','hacker','bladebound','choir-acolyte','ghostwire','sumprunner','ledger-enforcer','cartographer','tidewarden','duelist'].map((name) => `./assets/portraits/${name}.png`);
const COMBAT_UNITS = ['player-street-samurai','player-shaman','player-hacker','player-orc','enemy-guard','enemy-hound','enemy-raider','enemy-captain'].map((name) => `./assets/combat-units/${name}.png`);
const MAP_THEMES = ['alley','clinic','datavault','depot','rooftop','rift'];
const MISSION_MAPS = MAP_THEMES.flatMap((name) => [`./assets/mission-maps/${name}.webp`,`./assets/mission-briefings/${name}.webp`]);
const ASSETS = ['./','./index.html','./styles.css','./src/app.mjs','./src/data.mjs','./src/engine.mjs','./src/combat.mjs','./src/save.mjs','./assets/hero-four.webp','./assets/title/v7-authored-campaign.webp','./assets/city-atlas.png','./assets/battlefield-neon-block.png','./assets/audio/neon-covenant-title.mp3','./assets/audio/neon-covenant-combat.mp3',...PORTRAITS,...COMBAT_UNITS,...MISSION_MAPS];
self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request).then((response) => { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); return response; }).catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html'))));
});
