import {
  AMMO_TYPES, ARCHETYPES, ARMOURS, CITY_LOCATIONS, CONSUMABLES, CYBERWARE,
  ITEMS, LINEAGES, PRONOUNS, RECRUITS, WEAPONS,
} from './data.mjs';
import {
  acceptMission, createNewGame, generateMissionOffers, getPawnDeals,
  getReputationTier, healAtDoc, installCyberware, purchaseItem, recruitCharacter,
  resolveMissionVictory, setActiveSquad,
} from './engine.mjs';
import { attackInCombat, createCombat, endPlayerTurn, moveUnit, useCombatItem } from './combat.mjs';
import { decodeSave, deleteSlot, loadSlots, saveSlot } from './save.mjs';

const app = document.querySelector('#app');
const state = {
  screen: 'title', game: null, activeSlot: null, location: null, missionId: null,
  selectedUnitId: null, selectedCharacterId: null, ammo: 'standard', toast: '',
  draft: { name: 'Nyx Vale', gender: 'woman', lineage: 'human', archetype: 'street-samurai' },
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
const pretty = (value) => String(value).replaceAll('-', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const hero = () => state.game?.characters?.[state.game.protagonistId];
const item = (id) => ITEMS[id] || CYBERWARE[id];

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

function shell(content, back = null) {
  return `<div class="screen"><header class="topbar"><div class="brand">NEON COVENANT</div>${hud()}</header><div class="content">${back ? `<button class="btn" data-action="${back}">← Back</button>` : ''}${content}</div></div>${state.toast}`;
}

function renderTitle() {
  app.innerHTML = `<section class="hero"><div class="hero-content"><div class="eyebrow">Sable Reach // 2097</div><h1 class="title">Neon<span>Covenant</span></h1><p class="tagline">Magic leaks through broken infrastructure. Corporations own the daylight. Build a crew, take impossible contracts and decide who controls the drowned city after dark.</p><div class="menu"><button class="btn primary" data-action="new-game">New Game</button><button class="btn" data-action="continue">Continue</button></div><p class="footer-note">Original single-player tactical cyberpunk-fantasy RPG · Saves remain on this device</p></div></section>${state.toast}`;
}

function renderSaves(mode = 'load') {
  const slots = getSlots();
  app.innerHTML = shell(`<div class="eyebrow">Local archive</div><h1 class="screen-title">${mode === 'load' ? 'Continue' : 'Choose a save slot'}</h1><p class="subtitle">Twelve independent local saves. Nothing leaves this browser.</p><div class="save-grid">${slots.map((game, index) => {
    const n = index + 1;
    if (!game) return `<article class="card save-slot empty"><h3>Slot ${n}</h3><p>Empty</p>${mode === 'new' ? `<button class="btn primary" data-action="creator" data-slot="${n}">Create here</button>` : ''}</article>`;
    if (game.unreadable) return `<article class="card save-slot bad"><h3>Slot ${n}</h3><p>Save unreadable</p><button class="btn" data-action="delete-save" data-slot="${n}">Delete</button></article>`;
    const p = game.characters[game.protagonistId];
    return `<article class="card save-slot"><h3>${escapeHtml(p.name)}</h3><p>${pretty(p.lineage)} ${ARCHETYPES[p.archetype]?.name || p.archetype}</p><div class="meta"><span class="chip">LVL ${game.level}</span><span class="chip">REP ${game.streetRep}</span><span class="chip">N¥ ${game.wallet}</span></div><button class="btn primary" data-action="load-save" data-slot="${n}">Load slot ${n}</button><button class="btn" data-action="delete-save" data-slot="${n}">Delete</button></article>`;
  }).join('')}</div>`, 'title');
}

function previewStats() {
  const lineage = LINEAGES[state.draft.lineage]; const archetype = ARCHETYPES[state.draft.archetype];
  const base = { strength: 4, agility: 4, vitality: 4, intellect: 4, tech: 4, will: 4, presence: 4 };
  for (const mods of [lineage.statMods, archetype.statMods]) for (const [key, value] of Object.entries(mods)) base[key] = Math.max(1, base[key] + value);
  return base;
}

function renderCreator() {
  const stats = previewStats();
  app.innerHTML = shell(`<div class="eyebrow">Runner genesis</div><h1 class="screen-title">Create your character</h1><div class="creator-layout"><div><div class="creator-section"><label for="runner-name" class="eyebrow">Callsign</label><input id="runner-name" class="field" maxlength="24" value="${escapeHtml(state.draft.name)}"></div><div class="creator-section"><div class="eyebrow">Gender / pronouns</div><div class="choice-grid">${Object.entries(PRONOUNS).map(([id, p]) => `<button class="choice ${state.draft.gender === id ? 'selected' : ''}" data-action="choose" data-field="gender" data-value="${id}"><strong>${p.label}</strong><span>${p.subject}/${p.object}</span></button>`).join('')}</div></div><div class="creator-section"><div class="eyebrow">Lineage</div><div class="choice-grid">${Object.values(LINEAGES).map((x) => `<button class="choice ${state.draft.lineage === x.id ? 'selected' : ''}" data-action="choose" data-field="lineage" data-value="${x.id}"><strong>${x.name}</strong><span>${x.description}</span></button>`).join('')}</div></div><div class="creator-section"><div class="eyebrow">Archetype</div><div class="choice-grid">${Object.values(ARCHETYPES).map((x) => `<button class="choice ${state.draft.archetype === x.id ? 'selected' : ''}" data-action="choose" data-field="archetype" data-value="${x.id}"><strong>${x.icon} ${x.name}</strong><span>${x.role} · ${x.description}</span></button>`).join('')}</div></div><button class="btn primary" data-action="start-game">Enter Sable Reach</button></div><aside class="card"><div class="eyebrow">Live profile</div><h2>${ARCHETYPES[state.draft.archetype].name}</h2><p>${LINEAGES[state.draft.lineage].perk} · ${ARCHETYPES[state.draft.archetype].role}</p>${Object.entries(stats).map(([k, v]) => `<div class="statline"><span>${pretty(k)}</span><strong>${v}</strong></div>`).join('')}<h3>Starting kit</h3>${ARCHETYPES[state.draft.archetype].startingGear.map((id) => `<span class="chip">${item(id)?.name || pretty(id)}</span>`).join(' ')}</aside></div>`, 'saves-new');
}

function renderCity() {
  const active = state.game.missions.active;
  app.innerHTML = shell(`<div class="eyebrow">Sable Reach // City network</div><h1 class="screen-title">Night belongs to the prepared</h1><p class="subtitle">Choose a district service, prepare your squad or deploy to an active contract.</p><div class="city-grid">${CITY_LOCATIONS.map((loc) => `<article class="card location"><div class="location-icon">${loc.icon}</div><h2>${loc.name}</h2><p>${loc.description}</p><button class="btn primary" data-action="open-location" data-location="${loc.id}">Enter</button></article>`).join('')}${active.map((mission) => `<article class="card location"><div class="location-icon">⚠</div><h2>${escapeHtml(mission.title)}</h2><p>${escapeHtml(mission.objective)}</p><div class="meta"><span class="chip">THREAT ${mission.threat}</span><span class="chip">N¥ ${mission.pay}</span></div><button class="btn primary" data-action="open-mission" data-mission="${mission.id}">Deploy</button></article>`).join('')}</div><div class="menu"><button class="btn" data-action="save">Save game</button><button class="btn" data-action="title">Main menu</button></div>`, null);
}

function itemCard(entry, action = 'buy-item', price = entry.price) {
  const details = entry.kind === 'weapon' ? `${entry.category} · POW ${entry.power} · RNG ${entry.range}` : entry.kind === 'armour' ? `DR ${entry.dr} · EVA ${entry.evasion >= 0 ? '+' : ''}${entry.evasion}` : entry.kind === 'cyberware' ? `Glyph debt ${entry.debt}` : Object.entries(entry.effect || {}).map(([k, v]) => `${pretty(k)} ${v}`).join(' · ');
  return `<article class="card"><h3>${entry.name}</h3><p>${details}</p><div class="meta"><span class="chip">Tier ${entry.tier || 1}</span><span class="price">N¥ ${price}</span></div><button class="btn" data-action="${action}" data-item="${entry.id}" data-price="${price}">Acquire</button></article>`;
}

function characterPicker(selectedId = state.selectedCharacterId || state.game.protagonistId) {
  return `<div class="choice-grid">${Object.values(state.game.characters).map((c) => `<button class="choice ${selectedId === c.id ? 'selected' : ''}" data-action="select-character" data-character="${c.id}"><strong>${escapeHtml(c.name)}</strong><span>${ARCHETYPES[c.archetype]?.name || c.role} · HP ${c.hp}/${c.maxHp}</span></button>`).join('')}</div>`;
}

function renderLocation(id) {
  state.location = id; const selectedId = state.selectedCharacterId || state.game.protagonistId; state.selectedCharacterId = selectedId;
  let content = '';
  if (id === 'club') {
    if (!state.game.missions.offered.length) { state.game.missions.offered = generateMissionOffers(state.game, 3); persist(); }
    const hired = new Set(Object.values(state.game.characters).map((c) => c.templateId).filter(Boolean));
    content = `<div class="eyebrow">Contracts & talent</div><h1 class="screen-title">The Glass Choir</h1><p class="subtitle">Everyone here needs something stolen, protected or erased.</p><h2>Available contracts</h2><div class="grid cols-3">${state.game.missions.offered.map((m) => `<article class="card"><h3>${m.title}</h3><p>${m.objective}</p><div class="meta"><span class="chip">Threat ${m.threat}</span><span class="price">N¥ ${m.pay}</span><span class="chip">+${m.rep} REP</span></div><button class="btn primary" data-action="accept-mission" data-mission="${m.id}">Accept</button></article>`).join('') || '<p>No contracts tonight.</p>'}</div><h2>Recruitable runners</h2><div class="grid cols-4">${Object.values(RECRUITS).map((r) => `<article class="card ${hired.has(r.id) ? 'empty' : ''}"><h3>${r.name}</h3><p>${r.template} · ${r.role}</p><div class="meta"><span class="chip">${r.ability}</span><span class="price">N¥ ${r.hire}</span></div><button class="btn" data-action="recruit" data-recruit="${r.id}" ${hired.has(r.id) ? 'disabled' : ''}>${hired.has(r.id) ? 'Already hired' : 'Recruit'}</button></article>`).join('')}</div>`;
  } else if (id === 'street-doc') {
    const c = state.game.characters[selectedId];
    content = `<div class="eyebrow">Trauma medicine & chrome</div><h1 class="screen-title">Morrow Clinic</h1>${characterPicker()}<h2>Selected: ${escapeHtml(c.name)}</h2><article class="card"><h3>Instant reconstruction</h3><p>Restore ${c.maxHp - c.hp} HP and clear temporary conditions.</p><button class="btn primary" data-action="heal" data-character="${c.id}">Heal · N¥ ${(c.maxHp - c.hp) * 3}</button></article><h2>Cyber augmentation</h2><div class="grid cols-4">${Object.values(CYBERWARE).map((x) => `<article class="card ${c.cyberware.includes(x.id) ? 'empty' : ''}"><h3>${x.name}</h3><p>${Object.entries(x.effect).map(([k, v]) => `${pretty(k)} ${v}`).join(' · ')}</p><div class="meta"><span class="chip">Debt ${x.debt}</span><span class="price">N¥ ${x.price}</span></div><button class="btn" data-action="install-cyber" data-cyber="${x.id}" data-character="${c.id}" ${c.cyberware.includes(x.id) ? 'disabled' : ''}>${c.cyberware.includes(x.id) ? 'Installed' : 'Install'}</button></article>`).join('')}</div>`;
  } else if (id === 'pawnshop') {
    const deals = getPawnDeals(state.game.seed, Date.now(), Object.values(ITEMS), 6);
    content = `<div class="eyebrow">Rotates every four hours</div><h1 class="screen-title">Odd Mercy</h1><p class="subtitle">No provenance. No returns. Some pieces never appear anywhere else.</p><div class="grid cols-3">${deals.map((x) => itemCard(x, 'buy-item', Math.max(1, Math.round(x.price * (1 - x.discount))))).join('')}</div>`;
  } else if (id === 'black-market') {
    const maxTier = getReputationTier(state.game.streetRep).maxThreat + 1;
    content = `<div class="eyebrow">Weapons · armour · chemistry</div><h1 class="screen-title">Night Exchange</h1><div class="grid cols-4">${Object.values(ITEMS).filter((x) => (x.tier || 1) <= maxTier).map((x) => itemCard(x)).join('')}</div>`;
  } else if (id === 'hq') {
    const active = new Set(state.game.squad.active);
    content = `<div class="eyebrow">Squad & loadout</div><h1 class="screen-title">Covenant HQ</h1><p class="subtitle">Maximum six active runners. Reserves retain health, experience and equipment.</p><div class="grid cols-3">${Object.values(state.game.characters).map((c) => `<article class="card ${active.has(c.id) ? 'selected' : ''}"><h3>${escapeHtml(c.name)}</h3><p>${ARCHETYPES[c.archetype]?.name || c.role} · HP ${c.hp}/${c.maxHp}</p><div class="meta"><span class="chip">${active.has(c.id) ? 'ACTIVE' : 'RESERVE'}</span><span class="chip">${item(c.equipment.weapon)?.name}</span></div>${c.id === state.game.protagonistId ? '<span class="good">Protagonist · always active</span>' : `<button class="btn" data-action="toggle-squad" data-character="${c.id}">${active.has(c.id) ? 'Move to reserve' : 'Activate'}</button>`}</article>`).join('')}</div><h2>Shared inventory</h2><div class="grid cols-4">${state.game.inventory.map((id, index) => { const x = item(id); return x ? `<article class="card"><h3>${x.name}</h3><p>${pretty(x.kind)}</p>${x.kind === 'weapon' || x.kind === 'armour' ? `<button class="btn" data-action="equip" data-index="${index}" data-character="${selectedId}">Equip to selected runner</button>` : ''}</article>` : ''; }).join('') || '<p>Inventory empty.</p>'}</div><h2>Loadout target</h2>${characterPicker(selectedId)}`;
  } else if (id === 'armoury') {
    const c = state.game.characters[selectedId]; const w = WEAPONS[c.equipment.weapon]; const a = ARMOURS[c.equipment.armour];
    content = `<div class="eyebrow">Modification & ammunition</div><h1 class="screen-title">The Crucible</h1>${characterPicker(selectedId)}<div class="grid cols-2"><article class="card"><h3>${w.name}</h3><p>Weapon upgrades: ${(state.game.upgrades[w.id] || []).map(pretty).join(', ') || 'None'}</p><button class="btn" data-action="upgrade" data-item="${w.id}" data-mod="smartlink">Smartlink · N¥ 250</button><button class="btn" data-action="upgrade" data-item="${w.id}" data-mod="overpressure">Overpressure · N¥ 250</button></article><article class="card"><h3>${a.name}</h3><p>Armour upgrades: ${(state.game.upgrades[a.id] || []).map(pretty).join(', ') || 'None'}</p><button class="btn" data-action="upgrade" data-item="${a.id}" data-mod="reactive-weave">Reactive Weave · N¥ 250</button></article></div><h2>Special ammunition</h2><div class="grid cols-3">${Object.values(AMMO_TYPES).filter((x) => x.id !== 'standard').map((x) => `<article class="card"><h3>${x.name}</h3><p>Armour ignore ${x.armourIgnore} · Damage ${x.damageMod >= 0 ? '+' : ''}${x.damageMod}${x.status ? ' · Stuns 1 round' : ''}</p><div class="price">Stock: ${state.game.ammo[x.id] || 0}</div><button class="btn" data-action="buy-ammo" data-ammo="${x.id}">Buy 6 · N¥ 90</button></article>`).join('')}</div>`;
  }
  app.innerHTML = shell(content, 'city');
}

function renderMission() {
  const mission = state.game.missions.active.find((m) => m.id === state.missionId);
  if (!mission) { state.screen = 'city'; return render(); }
  app.innerHTML = shell(`<div class="eyebrow">Active contract</div><h1 class="screen-title">${escapeHtml(mission.title)}</h1><p class="subtitle">${escapeHtml(mission.objective)}</p><div class="grid cols-3"><article class="card"><h3>Threat</h3><div class="reward">${mission.threat}</div></article><article class="card"><h3>Payment</h3><div class="reward">N¥ ${mission.pay}</div></article><article class="card"><h3>Reputation</h3><div class="reward">+${mission.rep}</div></article></div><h2>Deployment team</h2><div class="grid cols-3">${state.game.squad.active.map((id) => { const c = state.game.characters[id]; return `<article class="card"><h3>${escapeHtml(c.name)}</h3><p>${ARCHETYPES[c.archetype].name} · HP ${c.hp}/${c.maxHp}</p></article>`; }).join('')}</div><button class="btn primary" data-action="start-mission" data-mission="${mission.id}">Begin tactical deployment</button>`, 'city');
}

function renderCombat() {
  const combat = state.game.combat; if (!combat) { state.screen = 'city'; return render(); }
  if (combat.result) return renderCombatResult(combat);
  if (!state.selectedUnitId || !combat.units.some((u) => u.id === state.selectedUnitId && u.team === 'player' && u.hp > 0)) state.selectedUnitId = combat.units.find((u) => u.team === 'player' && u.hp > 0)?.id;
  const selected = combat.units.find((u) => u.id === state.selectedUnitId);
  const tiles = [];
  for (let y = 0; y < combat.map.height; y++) for (let x = 0; x < combat.map.width; x++) {
    const unit = combat.units.find((u) => u.hp > 0 && u.x === x && u.y === y); const cover = combat.map.cover.some((p) => p.x === x && p.y === y); const hazard = combat.map.hazards.some((p) => p.x === x && p.y === y);
    tiles.push(`<button class="tile ${cover ? 'cover' : ''} ${hazard ? 'hazard' : ''}" data-action="combat-tile" data-x="${x}" data-y="${y}" ${unit ? `data-unit="${unit.id}"` : ''} aria-label="Tile ${x + 1},${y + 1}${unit ? ` ${escapeHtml(unit.name)}` : ''}">${unit ? `<span class="unit ${unit.team === 'enemy' ? 'enemy' : ''} ${unit.id === selected?.id ? 'selected' : ''}">${unit.team === 'enemy' ? '☠' : escapeHtml(unit.name.slice(0, 2).toUpperCase())}<span class="hpbar"><i style="width:${Math.round(unit.hp / unit.maxHp * 100)}%"></i></span></span>` : ''}</button>`);
  }
  app.innerHTML = shell(`<div class="eyebrow">Round ${combat.round} // ${combat.phase} phase</div><h1 class="screen-title">Tactical grid</h1><div class="combat-layout"><div class="battlefield">${tiles.join('')}</div><aside class="combat-side"><article class="card"><h3>${selected ? escapeHtml(selected.name) : 'No unit'}</h3><p>${selected ? `HP ${selected.hp}/${selected.maxHp} · AP ${selected.ap} · ${item(selected.equipment.weapon)?.name}` : ''}</p><div class="combat-actions"><button class="btn" data-action="ability">Use ability</button><button class="btn" data-action="use-stim">Use Stitchfoam</button><button class="btn primary" data-action="end-turn">End turn</button></div></article><div><div class="eyebrow">Ammunition</div>${Object.values(AMMO_TYPES).map((x) => `<button class="btn ${state.ammo === x.id ? 'primary' : ''}" data-action="select-ammo" data-ammo="${x.id}">${x.name} (${state.game.ammo[x.id] ?? 0})</button>`).join(' ')}</div><ol class="combat-log" aria-live="polite">${combat.log.slice(-30).reverse().map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ol><p class="subtitle">Tap your runner, then an adjacent tile to move or an enemy in range to attack.</p></aside></div>`, null);
}

function renderCombatResult(combat) {
  const mission = state.game.missions.active.find((m) => m.id === combat.missionId);
  app.innerHTML = shell(`<div class="eyebrow">Contract resolved</div><h1 class="screen-title">${combat.result === 'victory' ? 'Victory' : 'Squad down'}</h1><p class="subtitle">${combat.result === 'victory' ? 'The district remembers what happened here.' : 'Your reserve team recovered the wounded. Reputation takes the bruise.'}</p>${mission && combat.result === 'victory' ? `<div class="grid cols-3"><article class="card"><h3>Payment</h3><div class="reward">N¥ ${mission.pay}</div></article><article class="card"><h3>Experience</h3><div class="reward">${mission.xp} XP</div></article><article class="card"><h3>Street reputation</h3><div class="reward">+${mission.rep}</div></article></div>` : ''}<button class="btn primary" data-action="resolve-combat">Return to Sable Reach</button>`, null);
}

function render() {
  if (state.screen === 'title') renderTitle();
  else if (state.screen === 'saves-load') renderSaves('load');
  else if (state.screen === 'saves-new') renderSaves('new');
  else if (state.screen === 'creator') renderCreator();
  else if (state.screen === 'city') renderCity();
  else if (state.screen === 'location') renderLocation(state.location);
  else if (state.screen === 'mission') renderMission();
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
    else if (action === 'start-game') { keepDraftName(); state.game = createNewGame(state.draft); state.screen = 'city'; persist(); render(); }
    else if (action === 'load-save') { const decoded = decodeSave(localStorage.getItem(`neon-covenant-save-${button.dataset.slot}`)); if (!decoded.ok) throw new Error(decoded.error); state.game = decoded.game; state.activeSlot = Number(button.dataset.slot); state.screen = state.game.combat ? 'combat' : 'city'; render(); }
    else if (action === 'delete-save') { if (confirm(`Delete save slot ${button.dataset.slot}?`)) { deleteSlot(Number(button.dataset.slot)); render(); } }
    else if (action === 'save') persist(true);
    else if (action === 'city') { state.screen = 'city'; render(); }
    else if (action === 'open-location') { state.location = button.dataset.location; state.screen = 'location'; render(); }
    else if (action === 'select-character') { state.selectedCharacterId = button.dataset.character; render(); }
    else if (action === 'accept-mission') { state.game = acceptMission(state.game, button.dataset.mission); persist(); notify('Contract added to the city map.'); }
    else if (action === 'recruit') { state.game = recruitCharacter(state.game, button.dataset.recruit); persist(); notify('Recruit joined the HQ reserve.'); }
    else if (action === 'heal') { state.game = healAtDoc(state.game, button.dataset.character); persist(); notify('Reconstruction complete.'); }
    else if (action === 'install-cyber') { state.game = installCyberware(state.game, button.dataset.character, button.dataset.cyber); persist(); notify('Augmentation installed.'); }
    else if (action === 'buy-item') { state.game = purchaseItem(state.game, button.dataset.item, Number(button.dataset.price)); persist(); notify(`${item(button.dataset.item).name} acquired.`); }
    else if (action === 'toggle-squad') { const id = button.dataset.character; const active = [...state.game.squad.active]; const next = active.includes(id) ? active.filter((x) => x !== id) : [...active, id]; state.game = setActiveSquad(state.game, next); persist(); render(); }
    else if (action === 'equip') { const index = Number(button.dataset.index); const target = state.game.characters[button.dataset.character]; const newId = state.game.inventory[index]; const x = item(newId); const slot = x.kind === 'weapon' ? 'weapon' : 'armour'; const old = target.equipment[slot]; target.equipment[slot] = newId; state.game.inventory.splice(index, 1); if (old) state.game.inventory.push(old); if (slot === 'armour') target.armour = ARMOURS[newId].dr; persist(); render(); }
    else if (action === 'upgrade') { if (state.game.wallet < 250) throw new Error('Insufficient Neon Yen'); state.game.wallet -= 250; state.game.upgrades[button.dataset.item] = Array.from(new Set([...(state.game.upgrades[button.dataset.item] || []), button.dataset.mod])); persist(); notify('Modification installed.'); }
    else if (action === 'buy-ammo') { if (state.game.wallet < 90) throw new Error('Insufficient Neon Yen'); state.game.wallet -= 90; state.game.ammo[button.dataset.ammo] = (state.game.ammo[button.dataset.ammo] || 0) + 6; persist(); render(); }
    else if (action === 'open-mission') { state.missionId = button.dataset.mission; state.screen = 'mission'; render(); }
    else if (action === 'start-mission') { const mission = state.game.missions.active.find((m) => m.id === button.dataset.mission); state.game.combat = createCombat(state.game, mission); state.selectedUnitId = state.game.protagonistId; state.screen = 'combat'; persist(); render(); }
    else if (action === 'select-ammo') { if ((state.game.ammo[button.dataset.ammo] || 0) <= 0) throw new Error('No ammunition remaining'); state.ammo = button.dataset.ammo; render(); }
    else if (action === 'combat-tile') {
      const unitId = button.dataset.unit; const combat = state.game.combat; const unit = combat.units.find((u) => u.id === unitId);
      if (unit?.team === 'player') state.selectedUnitId = unit.id;
      else if (unit?.team === 'enemy') { state.game.combat = attackInCombat(combat, state.selectedUnitId, unit.id, state.ammo); if (state.ammo !== 'standard') state.game.ammo[state.ammo] = Math.max(0, (state.game.ammo[state.ammo] || 0) - 1); }
      else state.game.combat = moveUnit(combat, state.selectedUnitId, { x: Number(button.dataset.x), y: Number(button.dataset.y) });
      persist(); render();
    }
    else if (action === 'end-turn') { state.game.combat = endPlayerTurn(state.game.combat); persist(); render(); }
    else if (action === 'use-stim') { const index = state.game.inventory.indexOf('stitchfoam'); if (index < 0) throw new Error('No Stitchfoam in inventory'); state.game.combat = useCombatItem(state.game.combat, state.selectedUnitId, 'stitchfoam'); state.game.inventory.splice(index, 1); persist(); render(); }
    else if (action === 'ability') { const combat = state.game.combat; const u = combat.units.find((x) => x.id === state.selectedUnitId); if (!u || u.ap < 1) throw new Error('Not enough AP'); if (u.archetype === 'shaman') { u.hp = Math.min(u.maxHp, u.hp + 12); combat.log.push(`${u.name} invoked Spirit Mend.`); } else if (u.archetype === 'hacker') { u.ap += 1; combat.log.push(`${u.name} triggered Ghost Protocol: +1 AP.`); } else { u.armour += 3; combat.log.push(`${u.name} raised Kinetic Guard.`); } u.ap -= 1; persist(); render(); }
    else if (action === 'resolve-combat') { const combat = state.game.combat; if (combat.result === 'victory') state.game = resolveMissionVictory(state.game, combat.missionId, combat.units); else { state.game.streetRep = Math.max(0, state.game.streetRep - 8); for (const id of state.game.squad.active) state.game.characters[id].hp = Math.max(1, state.game.characters[id].hp); } state.game.combat = null; state.screen = 'city'; persist(); render(); }
  } catch (error) { notify(error.message, true); }
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
if (new URLSearchParams(location.search).has('test')) window.__NC__ = { state, render, persist };
render();
