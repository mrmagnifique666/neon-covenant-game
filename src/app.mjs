import {
  AMMO_TYPES, ARCHETYPES, ARMOURS, CITY_LOCATIONS, CYBERWARE, ITEMS, LINEAGES,
  PRONOUNS, RECRUITS, WEAPONS,
} from './data.mjs';
import {
  acceptMission, createNewGame, equipItem, generateMissionOffers, getPawnDeals,
  getReputationTier, healAtDoc, installCyberware, purchaseItem, recruitCharacter,
  getMissionIntel, repeatMission, resolveMissionVictory, setActiveSquad, unequipItem,
} from './engine.mjs';
import { attackInCombat, createCombat, endPlayerTurn, getCombatRanges, getNextPlayableUnitId, moveUnit, takeAutoCombatStep, useCombatItem } from './combat.mjs';
import { decodeSave, deleteSlot, saveSlot } from './save.mjs';

const app = document.querySelector('#app');
const state = {
  screen: 'title', game: null, activeSlot: null, location: null, missionId: null,
  selectedUnitId: null, selectedCharacterId: null, ammo: 'standard', toast: '',
  autoMode: 'stopped', autoTimer: null, actionFx: null, actionFxTimer: null, musicMuted: false,
  draft: { name: 'Nyx Vale', gender: 'woman', lineage: 'human', archetype: 'street-samurai' },
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const pretty = (value) => String(value ?? '').replaceAll('-', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const hero = () => state.game?.characters?.[state.game.protagonistId];
const item = (id) => ITEMS[id] || CYBERWARE[id];
const portraitId = (character) => character?.templateId || character?.archetype || 'street-samurai';
const portraitUrl = (character) => `assets/portraits/${portraitId(character)}.png`;
const combatMusic = new Audio('assets/audio/neon-covenant-combat.mp3');
combatMusic.loop = true; combatMusic.volume = .36;

function playCombatMusic() {
  combatMusic.muted = state.musicMuted;
  combatMusic.play().catch(() => {});
}

function stopCombatMusic() {
  combatMusic.pause(); combatMusic.currentTime = 0;
}

function autoSpeed() { return state.autoMode === 'x2' ? 2 : state.autoMode === 'x4' ? 4 : 1; }

function stopAutoCombat() {
  clearTimeout(state.autoTimer); state.autoTimer = null; state.autoMode = 'stopped';
}

function setActionFx(action, previousCombat = null, nextCombat = state.game?.combat) {
  clearTimeout(state.actionFxTimer);
  if (action?.type === 'round' && previousCombat && nextCombat) {
    action = {
      type: 'enemy-turn',
      actorIds: nextCombat.units.filter((unit) => unit.team === 'enemy' && unit.hp > 0).map((unit) => unit.id),
      targetIds: nextCombat.units.filter((unit) => unit.team === 'player' && unit.hp < (previousCombat.units.find((before) => before.id === unit.id)?.hp ?? unit.hp)).map((unit) => unit.id),
    };
  }
  state.actionFx = action || null;
  const duration = Math.max(90, Math.round(520 / autoSpeed()));
  state.actionFxTimer = setTimeout(() => { state.actionFx = null; if (state.screen === 'combat') render(); }, duration);
}

function scheduleAutoCombat(immediate = false) {
  clearTimeout(state.autoTimer);
  if (state.autoMode === 'stopped' || state.screen !== 'combat' || !state.game?.combat || state.game.combat.result) return;
  const delay = immediate ? 20 : Math.round(720 / autoSpeed());
  state.autoTimer = setTimeout(runAutoCombatStep, delay);
}

function runAutoCombatStep() {
  if (state.autoMode === 'stopped' || state.screen !== 'combat' || !state.game?.combat) return;
  const before = structuredClone(state.game.combat);
  const result = takeAutoCombatStep(state.game.combat);
  state.game.combat = result.combat;
  if (result.action.actorId) state.selectedUnitId = result.action.actorId;
  setActionFx(result.action, before, result.combat);
  persist(); render();
  if (result.combat.result) stopAutoCombat(); else scheduleAutoCombat();
}

function getSlots() {
  return Array.from({ length: 12 }, (_, index) => {
    const raw = localStorage.getItem(`neon-covenant-save-${index + 1}`);
    if (!raw) return null;
    const decoded = decodeSave(raw);
    return decoded.ok ? decoded.game : { unreadable: true };
  });
}

function persist(showToast = false) {
  if (!state.game || !state.activeSlot) return;
  try {
    state.game.updatedAt = Date.now();
    saveSlot(state.activeSlot, state.game);
    if (showToast) notify(`Saved to slot ${state.activeSlot}.`);
  } catch (error) { notify(`Save failed: ${error.message}`, true); }
}

function notify(message, bad = false) {
  state.toast = `<div class="toast ${bad ? 'bad' : ''}">${escapeHtml(message)}</div>`;
  render();
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => { state.toast = ''; render(); }, 2200);
}

function hud() {
  if (!state.game) return '';
  const tier = getReputationTier(state.game.streetRep);
  return `<div class="hud"><span class="chip">N¥ ${state.game.wallet.toLocaleString()}</span><span class="chip">REP ${state.game.streetRep} · ${tier.name}</span><span class="chip">LVL ${state.game.level}</span><span class="chip">SQUAD ${state.game.squad.active.length}/6</span></div>`;
}

function shell(content) {
  return `<div class="screen"><header class="topbar"><button class="brand brand-button" data-action="city">NEON COVENANT</button>${hud()}</header><main class="content">${content}</main></div>${state.toast}`;
}

function renderTitle() {
  app.innerHTML = `<section class="hero"><div class="hero-vignette"></div><div class="hero-content centered"><div class="eyebrow">Sable Reach // 2097</div><h1 class="title">Neon<span>Covenant</span></h1><p class="tagline">Build a crew. Own the night. Become the name every district fears to whisper.</p><div class="menu centered-menu"><button class="btn primary hero-button" data-action="new-game">New Game</button><button class="btn hero-button" data-action="continue">Continue</button></div><p class="footer-note">Original single-player tactical cyberpunk-fantasy RPG · 12 local saves</p></div></section>${state.toast}`;
}

function renderSaves(mode = 'load') {
  const slots = getSlots();
  app.innerHTML = shell(`<button class="btn" data-action="title">← Main menu</button><div class="eyebrow">Local archive</div><h1 class="screen-title">${mode === 'load' ? 'Continue' : 'Choose a save slot'}</h1><p class="subtitle">Twelve independent local saves. Nothing leaves this browser.</p><div class="save-grid">${slots.map((game, index) => {
    const n = index + 1;
    if (!game) return `<article class="card save-slot empty"><h3>Slot ${n}</h3><p>Empty</p>${mode === 'new' ? `<button class="btn primary" data-action="creator" data-slot="${n}">Create here</button>` : ''}</article>`;
    if (game.unreadable) return `<article class="card save-slot bad"><h3>Slot ${n}</h3><p>Save unreadable</p><button class="btn" data-action="delete-save" data-slot="${n}">Delete</button></article>`;
    const p = game.characters[game.protagonistId];
    return `<article class="card save-slot portrait-save"><img src="${portraitUrl(p)}" alt="${escapeHtml(p.name)}"><div><h3>${escapeHtml(p.name)}</h3><p>${pretty(p.lineage)} ${ARCHETYPES[p.archetype]?.name || p.archetype}</p><div class="meta"><span class="chip">LVL ${game.level}</span><span class="chip">REP ${game.streetRep}</span></div><button class="btn primary" data-action="load-save" data-slot="${n}">Load slot ${n}</button><button class="btn" data-action="delete-save" data-slot="${n}">Delete</button></div></article>`;
  }).join('')}</div>`);
}

function previewStats() {
  const lineage = LINEAGES[state.draft.lineage]; const archetype = ARCHETYPES[state.draft.archetype];
  const base = { strength: 4, agility: 4, vitality: 4, intellect: 4, tech: 4, will: 4, presence: 4 };
  for (const mods of [lineage.statMods, archetype.statMods]) for (const [key, value] of Object.entries(mods)) base[key] = Math.max(1, base[key] + value);
  return base;
}

function renderCreator() {
  const stats = previewStats(); const archetype = ARCHETYPES[state.draft.archetype]; const lineage = LINEAGES[state.draft.lineage];
  app.innerHTML = shell(`<button class="btn" data-action="saves-new">← Save slots</button><div class="eyebrow">Runner genesis</div><h1 class="screen-title">Create your character</h1><div class="creator-layout v2"><section><div class="creator-section"><label for="runner-name" class="eyebrow">Callsign</label><input id="runner-name" class="field" maxlength="24" value="${escapeHtml(state.draft.name)}"></div><div class="creator-section"><div class="eyebrow">Gender / pronouns</div><div class="choice-grid">${Object.entries(PRONOUNS).map(([id, p]) => `<button class="choice ${state.draft.gender === id ? 'selected' : ''}" data-action="choose" data-field="gender" data-value="${id}"><strong>${p.label}</strong><span>${p.subject}/${p.object}</span></button>`).join('')}</div></div><div class="creator-section"><div class="eyebrow">Lineage</div><div class="choice-grid">${Object.values(LINEAGES).map((x) => `<button class="choice ${state.draft.lineage === x.id ? 'selected' : ''}" data-action="choose" data-field="lineage" data-value="${x.id}"><strong>${x.name}</strong><span>${x.description}</span></button>`).join('')}</div></div><div class="creator-section"><div class="eyebrow">Archetype</div><div class="archetype-grid">${Object.values(ARCHETYPES).map((x) => `<button class="archetype-card ${state.draft.archetype === x.id ? 'selected' : ''}" data-action="choose" data-field="archetype" data-value="${x.id}"><img src="assets/portraits/${x.id}.png" alt="${x.name}"><span><strong>${x.name}</strong><small>${x.role}</small></span></button>`).join('')}</div></div><button class="btn primary" data-action="start-game">Enter Sable Reach</button></section><aside class="character-sheet creator-sheet"><img class="sheet-portrait" src="assets/portraits/${archetype.id}.png" alt="${archetype.name}"><div class="sheet-body"><div class="eyebrow">Live profile</div><h2>${escapeHtml(state.draft.name || 'Unknown Runner')}</h2><p>${lineage.name} · ${archetype.name}</p><p class="subtitle">${lineage.perk} · ${archetype.role}</p><div class="stats-grid">${Object.entries(stats).map(([k, v]) => `<div class="statbox"><span>${pretty(k)}</span><strong>${v}</strong></div>`).join('')}</div><h3>Starting kit</h3><div class="meta">${archetype.startingGear.map((id) => `<span class="chip">${item(id)?.name || pretty(id)}</span>`).join('')}</div></div></aside></div>`);
}

function uniqueSites() {
  const bySite = new Map();
  for (const mission of state.game.missions.completed) bySite.set(mission.siteId || mission.id, mission);
  return [...bySite.entries()].map(([siteId, mission]) => ({ siteId, mission }));
}

function cityNode(loc, index) {
  return `<button class="map-node service node-${index + 1} ${state.location === loc.id ? 'selected' : ''}" data-action="open-location" data-location="${loc.id}"><span class="node-icon">${loc.icon}</span><span><strong>${loc.name}</strong><small>${loc.description}</small></span></button>`;
}

const SITE_POSITIONS = [
  [29, 22], [48, 24], [65, 34], [50, 49], [27, 53], [63, 62], [39, 68], [16, 38],
];
function missionSiteStyle(siteId, index = 0) {
  const hash = [...String(siteId)].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const [left, top] = SITE_POSITIONS[(hash + index) % SITE_POSITIONS.length];
  return `style="left:${left}%;top:${top}%"`;
}

function missionNode(mission, index) {
  return `<button class="map-node mission active-site" ${missionSiteStyle(mission.siteId || mission.id, index)} data-action="open-mission" data-mission="${mission.id}"><span class="node-icon">⚠</span><span><strong>${escapeHtml(mission.title)}</strong><small>Active contract · Threat ${mission.threat}</small></span></button>`;
}

function completedNode(siteId, mission, index, activeSites) {
  const active = activeSites.has(siteId);
  return `<button class="map-node mission cleared-site ${active ? 'active-site' : 'replay-site'}" ${missionSiteStyle(siteId, index)} data-action="${active ? 'open-active-site' : 'repeat-mission'}" data-site="${siteId}" ${active ? `data-mission="${[...state.game.missions.active].reverse().find((m) => (m.siteId || m.id) === siteId)?.id}"` : ''}><span class="node-icon">${active ? '⚠' : '↻'}</span><span><strong>${escapeHtml(mission.title.replace(/ · Revisit \d+$/, ''))}</strong><small>${active ? 'Revisit active' : `Replay site · Run ${Number(mission.repeatCount || 0) + 1}`}</small></span></button>`;
}

function renderCity() {
  const activeSites = new Set(state.game.missions.active.map((m) => m.siteId || m.id));
  const completed = uniqueSites();
  const panel = state.location ? renderLocationPanel(state.location) : state.missionId ? renderMissionPanel() : '';
  app.innerHTML = shell(`<section class="city-stage"><div class="city-heading"><div><div class="eyebrow">Sable Reach // live city network</div><h1 class="screen-title">Choose your next move</h1></div><div class="menu"><button class="btn" data-action="save">Save</button><button class="btn" data-action="title">Main menu</button></div></div><div class="city-map"><div class="city-map-glow"></div><div class="district-label north">NORTH STACK</div><div class="district-label south">FLOODLINE</div><div class="district-label east">ASH MARKET</div>${CITY_LOCATIONS.map(cityNode).join('')}${state.game.missions.active.filter((m) => !state.game.missions.completed.some((c) => (c.siteId || c.id) === (m.siteId || m.id))).map(missionNode).join('')}${completed.map((x, i) => completedNode(x.siteId, x.mission, i, activeSites)).join('')}<div class="map-legend"><span><i class="dot service-dot"></i> City service</span><span><i class="dot active-dot"></i> Active encounter</span><span><i class="dot repeat-dot"></i> Repeatable site</span></div></div>${panel}</section>`);
}

function itemCard(entry, action = 'buy-item', price = entry.price) {
  const details = entry.kind === 'weapon' ? `${entry.category} · POW ${entry.power} · RNG ${entry.range}` : entry.kind === 'armour' ? `DR ${entry.dr} · EVA ${entry.evasion >= 0 ? '+' : ''}${entry.evasion}` : entry.kind === 'cyberware' ? `Glyph debt ${entry.debt}` : Object.entries(entry.effect || {}).map(([k, v]) => `${pretty(k)} ${v}`).join(' · ');
  return `<article class="card item-card"><h3>${entry.name}</h3><p>${details}</p><div class="meta"><span class="chip">Tier ${entry.tier || 1}</span><span class="price">N¥ ${price}</span></div><button class="btn" data-action="${action}" data-item="${entry.id}" data-price="${price}">Acquire</button></article>`;
}

function characterPicker(selectedId = state.selectedCharacterId || state.game.protagonistId) {
  return `<div class="portrait-picker">${Object.values(state.game.characters).map((c) => `<button class="portrait-choice ${selectedId === c.id ? 'selected' : ''}" data-action="select-character" data-character="${c.id}"><img src="${portraitUrl(c)}" alt="${escapeHtml(c.name)}"><span><strong>${escapeHtml(c.name)}</strong><small>HP ${c.hp}/${c.maxHp}</small></span></button>`).join('')}</div>`;
}

function characterSheet(character, includeInventory = false) {
  const weapon = item(character.equipment.weapon); const armour = item(character.equipment.armour);
  const inventory = state.game.inventory.map((id, index) => ({ entry: item(id), index })).filter((x) => x.entry && ['weapon', 'armour'].includes(x.entry.kind));
  return `<article class="character-sheet"><img class="sheet-portrait" src="${portraitUrl(character)}" alt="Portrait of ${escapeHtml(character.name)}"><div class="sheet-body"><div class="eyebrow">Character sheet</div><h2>${escapeHtml(character.name)}</h2><p>${pretty(character.lineage)} · ${ARCHETYPES[character.archetype]?.name || character.role} · Level ${character.level}</p><div class="vitals"><span>HP ${character.hp}/${character.maxHp}</span><i><b style="width:${Math.round(character.hp / character.maxHp * 100)}%"></b></i></div><div class="equipment-slots"><div class="equip-slot"><span>Weapon</span><strong>${weapon?.name || 'Unarmed'}</strong>${weapon ? `<small>POW ${weapon.power} · RNG ${weapon.range}</small><button class="mini-btn" data-action="unequip" data-character="${character.id}" data-slot="weapon">Unequip</button>` : ''}</div><div class="equip-slot"><span>Armour</span><strong>${armour?.name || 'No armour'}</strong>${armour ? `<small>DR ${armour.dr} · EVA ${armour.evasion >= 0 ? '+' : ''}${armour.evasion}</small><button class="mini-btn" data-action="unequip" data-character="${character.id}" data-slot="armour">Unequip</button>` : ''}</div></div><div class="stats-grid compact">${Object.entries(character.stats).map(([k, v]) => `<div class="statbox"><span>${pretty(k)}</span><strong>${v}</strong></div>`).join('')}</div>${includeInventory ? `<h3>Shared equipment — click once to equip</h3><div class="loadout-list">${inventory.map(({ entry, index }) => `<button class="loadout-item" data-action="equip" data-index="${index}" data-character="${character.id}"><span><strong>${entry.name}</strong><small>${entry.kind === 'weapon' ? `POW ${entry.power} · RNG ${entry.range}` : `DR ${entry.dr} · EVA ${entry.evasion}`}</small></span><b>Equip</b></button>`).join('') || '<p class="subtitle">No spare weapons or armour.</p>'}</div>` : ''}</div></article>`;
}

function panelFrame(title, eyebrow, body) {
  return `<section class="city-panel"><button class="panel-close" data-action="close-panel" aria-label="Close">×</button><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${body}</section>`;
}

function renderLocationPanel(id) {
  state.location = id; const selectedId = state.selectedCharacterId || state.game.protagonistId; state.selectedCharacterId = selectedId;
  let body = '';
  if (id === 'club') {
    if (!state.game.missions.offered.length) { state.game.missions.offered = generateMissionOffers(state.game, 3); persist(); }
    const hired = new Set(Object.values(state.game.characters).map((c) => c.templateId).filter(Boolean));
    body = `<p class="subtitle">Accept contracts to place new encounter sites directly on the city map.</p><h2>Contracts</h2><div class="grid cols-3">${state.game.missions.offered.map((m) => `<article class="card"><h3>${m.title}</h3><p>${m.objective}</p><div class="meta"><span class="chip">Threat ${m.threat}</span><span class="price">N¥ ${m.pay}</span></div><button class="btn primary" data-action="accept-mission" data-mission="${m.id}">Add site to map</button></article>`).join('') || '<p>No contracts tonight.</p>'}</div><h2>Recruitable runners</h2><div class="grid cols-4">${Object.values(RECRUITS).map((r) => `<article class="card recruit-card ${hired.has(r.id) ? 'empty' : ''}"><img src="assets/portraits/${r.id}.png" alt="${r.name}"><h3>${r.name}</h3><p>${r.template} · ${r.role}</p><button class="btn" data-action="recruit" data-recruit="${r.id}" ${hired.has(r.id) ? 'disabled' : ''}>${hired.has(r.id) ? 'Already hired' : `Recruit · N¥ ${r.hire}`}</button></article>`).join('')}</div>`;
  } else if (id === 'street-doc') {
    const c = state.game.characters[selectedId];
    body = `${characterPicker()}${characterSheet(c)}<h2>Medical services</h2><button class="btn primary" data-action="heal" data-character="${c.id}">Restore ${c.maxHp - c.hp} HP · N¥ ${(c.maxHp - c.hp) * 3}</button><h2>Cyber augmentation</h2><div class="grid cols-4">${Object.values(CYBERWARE).map((x) => `<article class="card"><h3>${x.name}</h3><p>${Object.entries(x.effect).map(([k, v]) => `${pretty(k)} ${v}`).join(' · ')}</p><button class="btn" data-action="install-cyber" data-cyber="${x.id}" data-character="${c.id}" ${c.cyberware.includes(x.id) ? 'disabled' : ''}>${c.cyberware.includes(x.id) ? 'Installed' : `Install · N¥ ${x.price}`}</button></article>`).join('')}</div>`;
  } else if (id === 'pawnshop') {
    const deals = getPawnDeals(state.game.seed, Date.now(), Object.values(ITEMS), 6);
    body = `<p class="subtitle">Rotating relics. New stock every four hours.</p><div class="grid cols-3">${deals.map((x) => itemCard(x, 'buy-item', Math.max(1, Math.round(x.price * (1 - x.discount))))).join('')}</div>`;
  } else if (id === 'black-market') {
    const maxTier = getReputationTier(state.game.streetRep).maxThreat + 1;
    body = `<div class="grid cols-4">${Object.values(ITEMS).filter((x) => (x.tier || 1) <= maxTier).map((x) => itemCard(x)).join('')}</div>`;
  } else if (id === 'hq') {
    const active = new Set(state.game.squad.active); const c = state.game.characters[selectedId];
    body = `<p class="subtitle">Select a portrait. Equipment changes take one click and preserve the old item.</p>${characterPicker(selectedId)}${characterSheet(c, true)}<h2>Squad deployment</h2><div class="squad-strip">${Object.values(state.game.characters).map((x) => `<article class="squad-card ${active.has(x.id) ? 'active' : ''}"><img src="${portraitUrl(x)}" alt="${escapeHtml(x.name)}"><div><strong>${escapeHtml(x.name)}</strong><small>${active.has(x.id) ? 'ACTIVE' : 'RESERVE'}</small></div>${x.id === state.game.protagonistId ? '<span class="good">Leader</span>' : `<button class="mini-btn" data-action="toggle-squad" data-character="${x.id}">${active.has(x.id) ? 'Reserve' : 'Activate'}</button>`}</article>`).join('')}</div>`;
  } else if (id === 'armoury') {
    const c = state.game.characters[selectedId]; const w = WEAPONS[c.equipment.weapon]; const a = ARMOURS[c.equipment.armour];
    body = `${characterPicker(selectedId)}${characterSheet(c)}<div class="grid cols-2">${w ? `<article class="card"><h3>${w.name}</h3><p>Mods: ${(state.game.upgrades[w.id] || []).map(pretty).join(', ') || 'None'}</p><button class="btn" data-action="upgrade" data-item="${w.id}" data-mod="smartlink">Smartlink · N¥ 250</button></article>` : ''}${a ? `<article class="card"><h3>${a.name}</h3><p>Mods: ${(state.game.upgrades[a.id] || []).map(pretty).join(', ') || 'None'}</p><button class="btn" data-action="upgrade" data-item="${a.id}" data-mod="reactive-weave">Reactive Weave · N¥ 250</button></article>` : ''}</div><h2>Special ammunition</h2><div class="grid cols-3">${Object.values(AMMO_TYPES).filter((x) => x.id !== 'standard').map((x) => `<article class="card"><h3>${x.name}</h3><p>Armour ignore ${x.armourIgnore} · Damage ${x.damageMod >= 0 ? '+' : ''}${x.damageMod}</p><button class="btn" data-action="buy-ammo" data-ammo="${x.id}">Buy 6 · N¥ 90</button></article>`).join('')}</div>`;
  }
  const names = { club: 'The Glass Choir', 'street-doc': 'Morrow Clinic', pawnshop: 'Odd Mercy', 'black-market': 'Night Exchange', hq: 'Covenant HQ', armoury: 'The Crucible' };
  return panelFrame(names[id], CITY_LOCATIONS.find((x) => x.id === id)?.description || 'City service', body);
}

function renderMissionPanel() {
  const mission = state.game.missions.active.find((m) => m.id === state.missionId);
  if (!mission) return '';
  const body = `<p class="subtitle">${escapeHtml(mission.objective)}</p><div class="grid cols-3"><article class="card"><h3>Threat</h3><div class="reward">${mission.threat}</div></article><article class="card"><h3>Payment</h3><div class="reward">N¥ ${mission.pay}</div></article><article class="card"><h3>Reputation</h3><div class="reward">+${mission.rep}</div></article></div><h2>Deployment team</h2><div class="squad-strip">${state.game.squad.active.map((id) => { const c = state.game.characters[id]; return `<article class="squad-card active"><img src="${portraitUrl(c)}" alt="${escapeHtml(c.name)}"><div><strong>${escapeHtml(c.name)}</strong><small>HP ${c.hp}/${c.maxHp}</small></div></article>`; }).join('')}</div><button class="btn primary deploy-btn" data-action="mission-briefing" data-mission="${mission.id}">Review enemy intel</button>`;
  return panelFrame(escapeHtml(mission.title), mission.repeatCount ? `Repeatable site // run ${mission.repeatCount}` : 'Active encounter', body);
}

function renderMissionBriefing() {
  const mission = state.game.missions.active.find((entry) => entry.id === state.missionId);
  if (!mission) { state.screen = 'city'; return render(); }
  const intel = getMissionIntel(mission, state.game.squad.active.length);
  const roster = new Map();
  for (const enemy of intel.enemies) roster.set(enemy.enemyType, (roster.get(enemy.enemyType) || 0) + 1);
  const bonusLabels = [...new Set(intel.tacticalPositions.map((position) => position.type === 'high-ground' ? 'High ground: +14% hit / +2 damage' : position.type === 'fortified' ? 'Hardpoint: +12% cover' : 'Signal relay: accuracy + damage'))];
  app.innerHTML = shell(`<section class="mission-briefing" data-theme="${intel.theme}"><div class="briefing-copy"><div class="eyebrow">Hostile intelligence // ${intel.name}</div><h1 class="screen-title">${escapeHtml(mission.title)}</h1><p class="subtitle">${escapeHtml(intel.environment)}</p><div class="briefing-stats"><span class="chip">Threat ${mission.threat}</span><span class="chip">${intel.enemyCount} hostiles</span><span class="chip">Single-level map</span></div></div><div class="briefing-scene" style="--briefing-image:url('${intel.image}')"><div class="briefing-scan"></div><div class="enemy-lineup">${intel.enemies.map((enemy, index) => `<img style="--enemy-index:${index}" src="assets/combat-units/enemy-${enemy.enemyType}.png" alt="${escapeHtml(enemy.name)}">`).join('')}</div><div class="briefing-caption"><strong>CONFIRMED HOSTILES</strong><span>${[...roster].map(([type, count]) => `${count}× ${pretty(type)}`).join(' · ')}</span></div></div><div class="briefing-grid"><article class="card"><div class="eyebrow">Objective</div><p>${escapeHtml(mission.objective)}</p></article><article class="card"><div class="eyebrow">Strategic positions</div>${bonusLabels.map((label) => `<p class="position-rule">${label}</p>`).join('')}</article><article class="card"><div class="eyebrow">Rewards</div><p>N¥ ${mission.pay} · ${mission.xp} XP · +${mission.rep} REP</p></article></div><div class="briefing-actions"><button class="btn" data-action="briefing-back">Go back</button><button class="btn primary go-btn" data-action="deploy-mission" data-mission="${mission.id}">Go</button></div></section>`);
}

function combatSpriteUrl(unit) {
  if (unit.team === 'enemy') return `assets/combat-units/enemy-${unit.enemyType || 'guard'}.png`;
  if (unit.lineage === 'orc') return 'assets/combat-units/player-orc.png';
  return `assets/combat-units/player-${unit.archetype || 'street-samurai'}.png`;
}

function actorSprite(unit) {
  const player = unit.team === 'player';
  const facing = player ? 'facing-east' : 'facing-west';
  const fx = state.actionFx || {};
  const isActor = fx.actorId === unit.id || fx.actorIds?.includes(unit.id);
  const isTarget = fx.targetId === unit.id || fx.targetIds?.includes(unit.id);
  const actionClass = isActor ? `acting acting-${fx.type}` : isTarget ? (fx.hit === false ? 'evading' : 'taking-hit') : '';
  const damage = isTarget && Number(fx.damage) > 0 ? `<span class="damage-pop">−${fx.damage}</span>` : '';
  return `<span class="actor ${player ? `player ${unit.archetype || ''}` : `enemy ${unit.enemyType || 'guard'}`} ${facing} ${actionClass} ${unit.hp <= 0 ? 'actor-down' : ''}" data-facing="${player ? 'east' : 'west'}" title="${escapeHtml(unit.name)}"><span class="actor-shadow"></span><img class="combat-sprite" src="${combatSpriteUrl(unit)}" alt="${escapeHtml(unit.name)}">${damage}<span class="actor-name">${escapeHtml(unit.name)}</span><span class="hpbar"><i style="width:${Math.round(unit.hp / unit.maxHp * 100)}%"></i></span></span>`;
}

function syncCombatFocus(combat) {
  const current = combat.units.find((unit) => unit.id === state.selectedUnitId && unit.team === 'player' && unit.hp > 0);
  if (!current) state.selectedUnitId = combat.units.find((unit) => unit.team === 'player' && unit.hp > 0)?.id;
  const selected = combat.units.find((unit) => unit.id === state.selectedUnitId);
  if (selected && selected.ap < 1 && combat.phase === 'player') {
    const nextId = getNextPlayableUnitId(combat, selected.id);
    if (nextId) {
      state.selectedUnitId = nextId;
      combat.selectedUnitId = nextId;
      const next = combat.units.find((unit) => unit.id === nextId);
      combat.log.push(`Focus shifted to ${next.name}.`);
    }
  }
}

function renderCombat() {
  const combat = state.game.combat; if (!combat) { state.screen = 'city'; return render(); }
  if (combat.result) { stopCombatMusic(); return renderCombatResult(combat); }
  syncCombatFocus(combat);
  const selected = combat.units.find((u) => u.id === state.selectedUnitId); const ranges = getCombatRanges(combat, state.selectedUnitId);
  const moves = new Set(ranges.moveTiles.map((p) => `${p.x},${p.y}`)); const attacks = new Set(ranges.attackTiles.map((p) => `${p.x},${p.y}`));
  const autoLabel = state.autoMode === 'stopped' ? 'AUTO — START' : state.autoMode === 'x1' ? 'AUTO ×1' : state.autoMode === 'x2' ? 'AUTO ×2' : 'AUTO ×4';
  const manualDisabled = state.autoMode !== 'stopped' ? 'disabled' : '';
  const tiles = [];
  for (let y = 0; y < combat.map.height; y++) for (let x = 0; x < combat.map.width; x++) {
    const unit = combat.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
    const terrain = (combat.map.terrain || []).find((entry) => entry.x === x && entry.y === y);
    const position = (combat.map.tacticalPositions || []).find((entry) => entry.x === x && entry.y === y);
    const hazard = (combat.map.hazards || []).some((p) => p.x === x && p.y === y); const key = `${x},${y}`;
    const terrainLabel = terrain ? `${terrain.label}: ${terrain.blocksFire ? 'blocks movement and fire' : `${Math.round(terrain.cover * 100)}% partial cover`}` : '';
    const positionLabel = position ? `${position.label}: ${position.accuracyBonus ? `+${Math.round(position.accuracyBonus * 100)}% hit` : ''}${position.damageBonus ? ` +${position.damageBonus} damage` : ''}${position.coverBonus ? ` +${Math.round(position.coverBonus * 100)}% cover` : ''}` : '';
    const isoLeft = 50 + (x - y) * 5.05; const isoTop = 17 + (x + y) * 5;
    tiles.push(`<button class="tile ${terrain ? `terrain terrain-${terrain.type}` : ''} ${position ? `tactical-position position-${position.type}` : ''} ${terrain?.blocksFire ? 'blocks-fire' : ''} ${hazard ? 'hazard' : ''} ${moves.has(key) ? 'move-range' : ''} ${attacks.has(key) ? 'attack-range' : ''} ${unit?.id === selected?.id ? 'selected-unit' : ''}" style="--iso-left:${isoLeft}%;--iso-top:${isoTop}%;--depth:${x + y}" data-action="combat-tile" data-x="${x}" data-y="${y}" ${unit ? `data-unit="${unit.id}"` : ''} ${terrain || state.autoMode !== 'stopped' ? 'disabled' : ''} aria-label="Tile ${x + 1},${y + 1}${terrainLabel ? ` ${terrainLabel}` : ''}${positionLabel ? ` ${positionLabel}` : ''}${unit ? ` ${escapeHtml(unit.name)}` : ''}">${position ? `<span class="tactical-marker" title="${positionLabel}"><i>${position.type === 'high-ground' ? '▲' : position.type === 'fortified' ? '◆' : '⌁'}</i><b>${escapeHtml(position.label)}</b></span>` : ''}${terrain ? `<span class="terrain-object" title="${terrainLabel}"><i></i><b>${terrain.blocksFire ? 'BLOCKS FIRE' : `COVER ${Math.round(terrain.cover * 100)}%`}</b></span>` : ''}${hazard ? '<span class="hazard-object">ϟ</span>' : ''}${unit ? actorSprite(unit) : ''}</button>`);
  }
  app.innerHTML = shell(`<div class="combat-screen auto-${state.autoMode}" style="--combat-speed:${autoSpeed()}"><div class="combat-header"><div><div class="eyebrow">Round ${combat.round} // ${combat.phase} phase // ${escapeHtml(combat.map.name)}</div><h1 class="screen-title">${escapeHtml(state.game.missions.active.find((m) => m.id === combat.missionId)?.title || 'Encounter')}</h1></div><div class="combat-header-tools"><div class="range-legend"><span class="move-key">Move</span><span class="attack-key">Attack</span><span class="position-key">▲ High ground</span><span class="terrain-key">Cover / fire blockers</span></div><button class="btn music-toggle" data-action="toggle-music" aria-pressed="${state.musicMuted}">${state.musicMuted ? 'Music off' : 'Music on'}</button><button class="btn auto-toggle ${state.autoMode !== 'stopped' ? 'running' : ''}" data-action="cycle-auto">${autoLabel}</button><button class="btn primary end-turn-top" data-action="end-turn" ${manualDisabled}>End turn</button></div></div><div class="combat-layout isometric"><div class="battlefield isometric-board theme-${combat.map.theme}" data-theme="${combat.map.theme}" style="--battlefield-image:url('${combat.map.image}')">${tiles.join('')}</div><aside class="combat-side">${selected ? `<article class="combat-character"><img src="${portraitUrl(selected)}" alt="${escapeHtml(selected.name)}"><div><h3>${escapeHtml(selected.name)}</h3><p>HP ${selected.hp}/${selected.maxHp} · AP ${selected.ap}</p><strong>${item(selected.equipment.weapon)?.name || 'Unarmed'}</strong></div></article>` : ''}<div class="combat-actions"><button class="btn" data-action="ability" ${manualDisabled}>Ability</button><button class="btn" data-action="use-stim" ${manualDisabled}>Stitchfoam</button></div><div><div class="eyebrow">Ammunition</div><div class="ammo-row">${Object.values(AMMO_TYPES).map((x) => `<button class="mini-btn ${state.ammo === x.id ? 'selected' : ''}" data-action="select-ammo" data-ammo="${x.id}" ${manualDisabled}>${x.name} · ${state.game.ammo[x.id] ?? 0}</button>`).join('')}</div></div><div class="map-intel"><strong>${escapeHtml(combat.map.name)}</strong><small>${escapeHtml(combat.map.environment)}</small></div><ol class="combat-log" aria-live="polite">${combat.log.slice(-20).reverse().map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ol><p class="subtitle">Manual: select a runner, move on cyan and attack red targets. Auto handles actions and turn changes.</p></aside></div></div>`);
}

function renderCombatResult(combat) {
  const mission = state.game.missions.active.find((m) => m.id === combat.missionId);
  app.innerHTML = shell(`<section class="result-screen"><div class="eyebrow">Encounter resolved</div><h1 class="screen-title">${combat.result === 'victory' ? 'Victory' : 'Squad down'}</h1><p class="subtitle">${combat.result === 'victory' ? 'This location remains on the city map and can be revisited for reduced rewards.' : 'Your reserve team recovered the wounded.'}</p>${mission && combat.result === 'victory' ? `<div class="grid cols-3"><article class="card"><h3>Payment</h3><div class="reward">N¥ ${mission.pay}</div></article><article class="card"><h3>Experience</h3><div class="reward">${mission.xp} XP</div></article><article class="card"><h3>Street reputation</h3><div class="reward">+${mission.rep}</div></article></div>` : ''}<button class="btn primary" data-action="resolve-combat">Return to city map</button></section>`);
}

function render() {
  if (state.screen === 'title') renderTitle();
  else if (state.screen === 'saves-load') renderSaves('load');
  else if (state.screen === 'saves-new') renderSaves('new');
  else if (state.screen === 'creator') renderCreator();
  else if (state.screen === 'city') renderCity();
  else if (state.screen === 'briefing') renderMissionBriefing();
  else if (state.screen === 'combat') renderCombat();
}

function keepDraftName() { const field = document.querySelector('#runner-name'); if (field) state.draft.name = field.value; }

app.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]'); if (!button || button.disabled) return;
  const action = button.dataset.action;
  try {
    if (action === 'new-game') { state.screen = 'saves-new'; render(); }
    else if (action === 'continue') { state.screen = 'saves-load'; render(); }
    else if (action === 'title') { state.screen = 'title'; render(); }
    else if (action === 'saves-new') { state.screen = 'saves-new'; render(); }
    else if (action === 'creator') { state.activeSlot = Number(button.dataset.slot); state.screen = 'creator'; render(); }
    else if (action === 'choose') { keepDraftName(); state.draft[button.dataset.field] = button.dataset.value; render(); }
    else if (action === 'start-game') { keepDraftName(); state.game = createNewGame(state.draft); state.screen = 'city'; state.location = null; persist(); render(); }
    else if (action === 'load-save') { const decoded = decodeSave(localStorage.getItem(`neon-covenant-save-${button.dataset.slot}`)); if (!decoded.ok) throw new Error(decoded.error); state.game = decoded.game; state.activeSlot = Number(button.dataset.slot); state.screen = state.game.combat ? 'combat' : 'city'; render(); if (state.screen === 'combat') playCombatMusic(); }
    else if (action === 'delete-save') { if (confirm(`Delete save slot ${button.dataset.slot}?`)) { deleteSlot(Number(button.dataset.slot)); render(); } }
    else if (action === 'save') persist(true);
    else if (action === 'city' || action === 'close-panel') { stopAutoCombat(); stopCombatMusic(); state.location = null; state.missionId = null; state.screen = state.game ? 'city' : 'title'; render(); }
    else if (action === 'open-location') { state.location = button.dataset.location; state.missionId = null; state.screen = 'city'; render(); }
    else if (action === 'select-character') { state.selectedCharacterId = button.dataset.character; render(); }
    else if (action === 'accept-mission') { state.game = acceptMission(state.game, button.dataset.mission); state.location = null; persist(); notify('Encounter site added to the city map.'); }
    else if (action === 'recruit') { state.game = recruitCharacter(state.game, button.dataset.recruit); persist(); notify('Recruit joined the HQ reserve.'); }
    else if (action === 'heal') { state.game = healAtDoc(state.game, button.dataset.character); persist(); notify('Reconstruction complete.'); }
    else if (action === 'install-cyber') { state.game = installCyberware(state.game, button.dataset.character, button.dataset.cyber); persist(); notify('Augmentation installed.'); }
    else if (action === 'buy-item') { state.game = purchaseItem(state.game, button.dataset.item, Number(button.dataset.price)); persist(); notify(`${item(button.dataset.item).name} acquired.`); }
    else if (action === 'toggle-squad') { const id = button.dataset.character; const active = [...state.game.squad.active]; state.game = setActiveSquad(state.game, active.includes(id) ? active.filter((x) => x !== id) : [...active, id]); persist(); render(); }
    else if (action === 'equip') { state.game = equipItem(state.game, button.dataset.character, Number(button.dataset.index)); persist(); render(); }
    else if (action === 'unequip') { state.game = unequipItem(state.game, button.dataset.character, button.dataset.slot); persist(); render(); }
    else if (action === 'upgrade') { if (state.game.wallet < 250) throw new Error('Insufficient Neon Yen'); state.game.wallet -= 250; state.game.upgrades[button.dataset.item] = Array.from(new Set([...(state.game.upgrades[button.dataset.item] || []), button.dataset.mod])); persist(); notify('Modification installed.'); }
    else if (action === 'buy-ammo') { if (state.game.wallet < 90) throw new Error('Insufficient Neon Yen'); state.game.wallet -= 90; state.game.ammo[button.dataset.ammo] = (state.game.ammo[button.dataset.ammo] || 0) + 6; persist(); render(); }
    else if (action === 'open-mission' || action === 'open-active-site') { state.missionId = button.dataset.mission; state.location = null; state.screen = 'city'; render(); }
    else if (action === 'repeat-mission') { state.game = repeatMission(state.game, button.dataset.site); const run = state.game.missions.active.find((m) => (m.siteId || m.id) === button.dataset.site); state.missionId = run.id; state.location = null; persist(); render(); }
    else if (action === 'mission-briefing') { state.missionId = button.dataset.mission; state.screen = 'briefing'; render(); }
    else if (action === 'briefing-back') { state.screen = 'city'; state.location = null; render(); }
    else if (action === 'deploy-mission') { const mission = state.game.missions.active.find((m) => m.id === button.dataset.mission); state.game.combat = createCombat(state.game, mission); state.selectedUnitId = state.game.protagonistId; state.autoMode = 'stopped'; state.actionFx = null; state.screen = 'combat'; persist(); render(); playCombatMusic(); }
    else if (action === 'toggle-music') { state.musicMuted = !state.musicMuted; combatMusic.muted = state.musicMuted; if (!state.musicMuted) playCombatMusic(); render(); }
    else if (action === 'cycle-auto') { state.autoMode = state.autoMode === 'stopped' ? 'x1' : state.autoMode === 'x1' ? 'x2' : state.autoMode === 'x2' ? 'x4' : 'stopped'; if (state.autoMode === 'stopped') { clearTimeout(state.autoTimer); state.autoTimer = null; render(); } else { render(); scheduleAutoCombat(true); } }
    else if (action === 'select-ammo') { if ((state.game.ammo[button.dataset.ammo] || 0) <= 0) throw new Error('No ammunition remaining'); state.ammo = button.dataset.ammo; render(); }
    else if (action === 'combat-tile') {
      const unitId = button.dataset.unit; const combat = state.game.combat; const unit = combat.units.find((u) => u.id === unitId);
      if (unit?.team === 'player') state.selectedUnitId = unit.id;
      else if (unit?.team === 'enemy') { state.game.combat = attackInCombat(combat, state.selectedUnitId, unit.id, state.ammo); setActionFx(state.game.combat.lastAction, combat, state.game.combat); if (state.ammo !== 'standard') state.game.ammo[state.ammo] = Math.max(0, (state.game.ammo[state.ammo] || 0) - 1); }
      else { state.game.combat = moveUnit(combat, state.selectedUnitId, { x: Number(button.dataset.x), y: Number(button.dataset.y) }); setActionFx(state.game.combat.lastAction, combat, state.game.combat); }
      persist(); render();
    }
    else if (action === 'end-turn') { const before = state.game.combat; state.game.combat = endPlayerTurn(before); setActionFx({ type: 'round' }, before, state.game.combat); persist(); render(); }
    else if (action === 'use-stim') { const index = state.game.inventory.indexOf('stitchfoam'); if (index < 0) throw new Error('No Stitchfoam in inventory'); state.game.combat = useCombatItem(state.game.combat, state.selectedUnitId, 'stitchfoam'); state.game.inventory.splice(index, 1); setActionFx({ type: 'item', actorId: state.selectedUnitId }); persist(); render(); }
    else if (action === 'ability') { const combat = state.game.combat; const u = combat.units.find((x) => x.id === state.selectedUnitId); if (!u || u.ap < 1) throw new Error('Not enough AP'); if (u.archetype === 'shaman') { u.hp = Math.min(u.maxHp, u.hp + 12); combat.log.push(`${u.name} invoked Spirit Mend.`); } else if (u.archetype === 'hacker') { u.ap += 1; combat.log.push(`${u.name} triggered Ghost Protocol: +1 AP.`); } else { u.armour += 3; combat.log.push(`${u.name} raised Kinetic Guard.`); } u.ap -= 1; setActionFx({ type: 'ability', actorId: u.id }); persist(); render(); }
    else if (action === 'resolve-combat') { stopAutoCombat(); stopCombatMusic(); const combat = state.game.combat; if (combat.result === 'victory') state.game = resolveMissionVictory(state.game, combat.missionId, combat.units); else { state.game.streetRep = Math.max(0, state.game.streetRep - 8); for (const id of state.game.squad.active) state.game.characters[id].hp = Math.max(1, state.game.characters[id].hp); } state.game.combat = null; state.screen = 'city'; state.location = null; state.missionId = null; persist(); render(); }
  } catch (error) { notify(error.message, true); }
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
if (new URLSearchParams(location.search).has('test')) window.__NC__ = { state, render, persist, combatMusic, runAutoCombatStep };
render();
