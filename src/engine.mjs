import {
  ARCHETYPES, ARMOURS, BALANCE, CAMPAIGN_MISSIONS, CYBERWARE, DISTRICTS, ITEMS, LINEAGES, MISSION_TEMPLATES,
  PREPARATION_OPTIONS, PRONOUNS, RECRUITS, REPUTATION_TIERS, WEAPONS,
} from './data.mjs';
import { PLAYER_PORTRAITS, PORTRAITS_BY_ID } from './player-portraits.mjs';
import { getLocationManifest, getMissionLocationOptions } from './location-manifests.mjs';

const clone = (value) => structuredClone(value);
const clamp = (min, max, value) => Math.max(min, Math.min(max, value));

function addStats(...sources) {
  const result = { strength: 4, agility: 4, vitality: 4, intellect: 4, tech: 4, will: 4, presence: 4 };
  for (const source of sources) for (const [key, value] of Object.entries(source || {})) result[key] = Math.max(1, (result[key] || 0) + value);
  return result;
}

function hashSeed(...parts) {
  let hash = 2166136261;
  for (const part of parts.join('|')) { hash ^= part.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}

function rng(seed) {
  let value = seed >>> 0;
  return () => { value += 0x6D2B79F5; let result = value; result = Math.imul(result ^ (result >>> 15), result | 1); result ^= result + Math.imul(result ^ (result >>> 7), result | 61); return ((result ^ (result >>> 14)) >>> 0) / 4294967296; };
}

function makeId(prefix, context = {}) {
  if (context.idFactory) return context.idFactory(prefix);
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function uniqueId(game, prefix, context = {}) {
  let id = makeId(prefix, context); let guard = 0;
  while (game.characters?.[id] && guard++ < 100) id = makeId(prefix, context);
  return id;
}

export function getReputationTier(rep) {
  return [...REPUTATION_TIERS].reverse().find((tier) => rep >= tier.rep) || REPUTATION_TIERS[0];
}

const DISTRICT_IDS = Object.keys(DISTRICTS);
const CLIENTS = ['Fixer Calyx', 'Mara Quill', 'Zero Kade', 'Dock Compact', 'Civic Containment', 'Odd Mercy'];
const COMPLICATIONS = [
  'A second crew arrives with a legitimate claim on the objective.',
  'The client concealed a civilian witness inside the target site.',
  'Corporate security begins deleting the evidence during the operation.',
  'The extraction route closes and exposes an undocumented lower level.',
];
const CONSEQUENCES = [
  'Failure raises district security and creates a recovery operation.',
  'The opposing faction gains leverage and local prices increase.',
  'A surviving witness changes which faction controls the narrative.',
  'The district remembers the method, not merely whether the job succeeded.',
];

function districtState() {
  return Object.fromEntries(Object.values(DISTRICTS).map((district, index) => [district.id, {
    id: district.id, name: district.name, faction: district.faction, reputation: 0,
    heat: 10 + index * 4, security: 1, completedJobs: 0, failedJobs: 0,
  }]));
}

function normalizeMission(mission, game, index = 0) {
  const next = { ...mission };
  next.kind ||= 'contract';
  next.repeatable ??= !['story', 'companion', 'investigation', 'recovery'].includes(next.kind);
  next.districtId ||= DISTRICT_IDS[hashSeed(game.seed, next.id, index) % DISTRICT_IDS.length];
  next.client ||= CLIENTS[hashSeed(next.id, 'client') % CLIENTS.length];
  next.approaches ||= ['Infiltrate', 'Negotiate', 'Assault'];
  next.complication ||= COMPLICATIONS[hashSeed(next.id, 'complication') % COMPLICATIONS.length];
  next.consequence ||= CONSEQUENCES[hashSeed(next.id, 'consequence') % CONSEQUENCES.length];
  next.intel ??= 35;
  next.preparation ??= null;
  return next;
}

function campaignRun(game, storyId) {
  const campaignIndex = CAMPAIGN_MISSIONS.findIndex((entry) => entry.id === storyId);
  const source = CAMPAIGN_MISSIONS[campaignIndex];
  if (!source) return null;
  const mapSeed = hashSeed(game.seed, 'campaign', source.id);
  return {
    ...clone(source), id: `story-${source.id}`, storyId: source.id, campaignIndex,
    missionCatalogId: `M${String(campaignIndex + 1).padStart(2, '0')}`, locationId: null,
    siteId: `story-${source.id}`, mapSeed, status: 'active', claimed: false,
    preparation: null, intel: 50, repeatCount: 0,
  };
}

export function migrateGameState(game) {
  const next = clone(game);
  next.version = 10;
  next.missions ||= { offered: [], active: [], completed: [], discoveredSites: [] };
  for (const key of ['offered', 'active', 'completed', 'discoveredSites']) if (!Array.isArray(next.missions[key])) next.missions[key] = [];
  next.missions.offered = next.missions.offered.map((mission, index) => normalizeMission(mission, next, index));
  next.missions.active = next.missions.active.map((mission, index) => normalizeMission(mission, next, index));
  next.missions.completed = next.missions.completed.map((mission, index) => normalizeMission(mission, next, index));
  next.city ||= { day: 1, districts: districtState(), expiredContracts: 0 };
  next.city.day ||= 1; next.city.districts ||= districtState(); next.city.expiredContracts ||= 0;
  for (const district of Object.values(DISTRICTS)) next.city.districts[district.id] ||= districtState()[district.id];
  next.campaign ||= {
    act: 1, currentStoryId: CAMPAIGN_MISSIONS[0].id, completed: [], decisions: [], pressure: 0,
    evidence: { clues: [], contradictions: [], theory: 'The Saint broadcast is connected to Morrow Biodyne.' },
    loyalty: { mara: 0, zero: 0, crew: 0 },
  };
  next.campaign.completed ||= []; next.campaign.decisions ||= []; next.campaign.pressure ||= 0;
  next.campaign.evidence ||= { clues: [], contradictions: [], theory: 'The Saint broadcast is connected to Morrow Biodyne.' };
  next.campaign.evidence.clues ||= []; next.campaign.evidence.contradictions ||= [];
  next.campaign.loyalty ||= { mara: 0, zero: 0, crew: 0 };
  if (next.campaign.currentStoryId === undefined) next.campaign.currentStoryId = CAMPAIGN_MISSIONS[0].id;
  for (const group of ['offered', 'active', 'completed']) {
    next.missions[group] = next.missions[group].map((mission) => {
      if (!mission.storyId) return mission;
      const index = CAMPAIGN_MISSIONS.findIndex((entry) => entry.id === mission.storyId);
      return { ...mission, campaignIndex: index, missionCatalogId: `M${String(index + 1).padStart(2, '0')}`, locationId: mission.locationId || null };
    });
  }
  const protagonist = next.characters?.[next.protagonistId];
  if (protagonist && !protagonist.portraitId) {
    protagonist.portraitId = PLAYER_PORTRAITS.find((portrait) => portrait.sex === protagonist.gender && portrait.archetype === protagonist.archetype)?.id
      || PLAYER_PORTRAITS.find((portrait) => portrait.archetype === protagonist.archetype)?.id;
  }
  return next;
}

export function getCurrentStoryMission(game) {
  const current = migrateGameState(game);
  const source = CAMPAIGN_MISSIONS.find((entry) => entry.id === current.campaign.currentStoryId);
  return source ? clone(source) : null;
}

export function beginStoryMission(game) {
  const next = migrateGameState(game);
  const storyId = next.campaign.currentStoryId;
  if (!storyId) throw new Error('The campaign is complete');
  if (next.missions.active.some((mission) => mission.storyId === storyId)) throw new Error('Story operation is already active');
  const run = campaignRun(next, storyId);
  if (!run) throw new Error('Story operation unavailable');
  next.missions.active.push(run);
  if (!next.missions.discoveredSites.includes(run.siteId)) next.missions.discoveredSites.push(run.siteId);
  return next;
}

export function selectMissionLocation(game, missionId, locationId) {
  const next = migrateGameState(game);
  const mission = next.missions.active.find((entry) => entry.id === missionId);
  if (!mission) throw new Error('Mission not active');
  if (!mission.missionCatalogId) throw new Error('Location variants are available for campaign operations');
  const option = getLocationManifest(locationId);
  if (!option || option.missionId !== mission.missionCatalogId) throw new Error('Location does not belong to this mission');
  mission.locationId = option.id;
  mission.locationName = option.name;
  mission.locationHook = option.hook;
  mission.mapSeed = hashSeed(mission.mapSeed, option.id);
  return next;
}

export function createNewGame(options, context = {}) {
  const archetype = ARCHETYPES[options.archetype]; const lineage = LINEAGES[options.lineage]; const pronouns = PRONOUNS[options.gender];
  if (!archetype) throw new Error(`Unknown archetype: ${options.archetype}`);
  if (!lineage) throw new Error(`Unknown lineage: ${options.lineage}`);
  if (!pronouns) throw new Error(`Unknown gender: ${options.gender}`);
  const seed = Number(context.seed ?? Date.now()) >>> 0; const now = Number(context.now ?? Date.now());
  const protagonistId = makeId('runner', context); const stats = addStats(lineage.statMods, archetype.statMods);
  const maxHp = 28 + stats.vitality * 6 + stats.strength * 2;
  const selectedPortrait = PORTRAITS_BY_ID[options.portraitId];
  const portrait = selectedPortrait?.sex === options.gender && selectedPortrait?.archetype === options.archetype
    ? selectedPortrait
    : PLAYER_PORTRAITS.find((entry) => entry.sex === options.gender && entry.archetype === options.archetype);
  const character = {
    id: protagonistId, name: String(options.name || 'Unknown Runner').trim().slice(0, 24) || 'Unknown Runner', gender: options.gender,
    pronouns: { ...pronouns }, lineage: lineage.id, archetype: archetype.id, portraitId: options.portraitId || portrait?.id || null, level: 1, xp: 0, stats,
    hp: maxHp, maxHp, armour: ARMOURS[archetype.startingGear[1]]?.dr || 0, abilities: [...archetype.abilities],
    cyberware: [], glyphDebt: 0, status: [], equipment: { weapon: archetype.startingGear[0], armour: archetype.startingGear[1], ammo: 'standard' },
  };
  const game = {
    schemaVersion: 1, version: 7, id: makeId('game', context), seed, rngCalls: 0, createdAt: now, updatedAt: now, playMs: 0,
    level: 1, streetRep: 0, wallet: BALANCE.startingWallet, resources: { alloy: 2, circuits: 2, essence: 1 }, location: 'city',
    protagonistId, characters: { [protagonistId]: character }, squad: { active: [protagonistId], reserve: [] },
    inventory: [archetype.startingGear[2]], ammo: { standard: 999, 'armour-piercing': 8, shock: 5, 'wyr-round': 4 },
    missions: { offered: [], active: [], completed: [], discoveredSites: [] }, upgrades: {}, combat: null, flags: {}, turn: 0,
  };
  return migrateGameState(game);
}

export function getPawnDeals(gameSeed, now, catalog = Object.values(ITEMS), count = 5) {
  const rotation = Math.floor(Number(now) / BALANCE.pawnRotationMs); const random = rng(hashSeed(gameSeed, rotation));
  const pool = [...catalog]; const deals = [];
  while (pool.length && deals.length < count) {
    const item = pool.splice(Math.floor(random() * pool.length), 1)[0];
    deals.push({ ...item, discount: Math.round((.18 + random() * .24) * 100) / 100, rotation });
  }
  return deals;
}

export function recruitCharacter(game, templateId, context = {}) {
  const template = RECRUITS[templateId]; if (!template) throw new Error('Unknown recruit');
  if (!context.free && game.wallet < template.hire) throw new Error('Insufficient Neon Yen');
  const next = clone(game); const id = uniqueId(next, 'recruit', context);
  const maxHp = 28 + template.stats.vitality * 6 + template.stats.strength * 2;
  next.characters[id] = {
    id, name: template.name, gender: 'nonbinary', pronouns: { ...PRONOUNS.nonbinary }, lineage: template.lineage, archetype: template.archetype,
    templateId, role: template.role, level: 1, xp: 0, stats: { ...template.stats }, hp: maxHp, maxHp,
    armour: ARMOURS[template.armour]?.dr || 0, abilities: [template.ability], cyberware: [], glyphDebt: 0, status: [],
    equipment: { weapon: template.weapon, armour: template.armour, ammo: 'standard' },
  };
  next.squad.reserve.push(id); if (!context.free) next.wallet -= template.hire; next.updatedAt = Date.now();
  return next;
}

export function setActiveSquad(game, ids) {
  if (ids.length > BALANCE.activeSquadMax) throw new Error('Active squad has a maximum of 6');
  if (!ids.includes(game.protagonistId)) throw new Error('The protagonist must remain active');
  if (new Set(ids).size !== ids.length || ids.some((id) => !game.characters[id])) throw new Error('Invalid squad selection');
  const next = clone(game); next.squad.active = [...ids]; next.squad.reserve = Object.keys(next.characters).filter((id) => !ids.includes(id)); return next;
}

export function generateMissionOffers(game, count = 3) {
  const current = migrateGameState(game);
  const tier = getReputationTier(current.streetRep); const random = rng(hashSeed(current.seed, current.turn, current.streetRep, current.city.day, 'offers'));
  const templates = Object.values(MISSION_TEMPLATES).filter((entry) => entry.minTier <= tier.maxThreat);
  const offers = []; const pool = [...templates];
  while (offers.length < count && pool.length) {
    const template = pool.splice(Math.floor(random() * pool.length), 1)[0];
    const threat = clamp(template.minTier, Math.min(template.maxTier, tier.maxThreat + 1), template.minTier + Math.floor(random() * 2));
    const districtId = DISTRICT_IDS[Math.floor(random() * DISTRICT_IDS.length)];
    const district = current.city.districts[districtId];
    const mapSeed = hashSeed(current.seed, current.turn, current.city.day, template.id, offers.length);
    const pay = Math.round(template.basePay * (1 + .25 * (threat - 1)) * (.9 + current.streetRep / 1000) * (1 + district.heat / 250));
    offers.push({
      id: `mission-${mapSeed.toString(36)}`, templateId: template.id,
      title: `${template.name}: ${DISTRICTS[districtId].name}`, objective: template.objective,
      kind: 'contract', repeatable: true, districtId, client: CLIENTS[Math.floor(random() * CLIENTS.length)],
      threat, pay, rep: template.rep, xp: Math.round(40 * threat ** 1.6), mapSeed, status: 'offered', repeatCount: 0,
      deadlineDay: current.city.day + 2 + Math.floor(random() * 3), approaches: ['Infiltrate', 'Negotiate', 'Assault'],
      complication: COMPLICATIONS[Math.floor(random() * COMPLICATIONS.length)], consequence: CONSEQUENCES[Math.floor(random() * CONSEQUENCES.length)],
      intel: 35, preparation: null,
    });
  }
  return offers;
}

export function acceptMission(game, missionId) {
  const next = migrateGameState(game); const index = next.missions.offered.findIndex((mission) => mission.id === missionId);
  if (index < 0) throw new Error('Mission not offered');
  const mission = next.missions.offered.splice(index, 1)[0]; mission.status = 'active'; mission.siteId ||= mission.id; next.missions.active.push(mission);
  if (!next.missions.discoveredSites.includes(mission.siteId)) next.missions.discoveredSites.push(mission.siteId);
  return next;
}

export function repeatMission(game, siteId) {
  if (game.missions.active.some((mission) => (mission.siteId || mission.id) === siteId)) throw new Error('Mission site is already active');
  const history = game.missions.completed.filter((mission) => (mission.siteId || mission.id) === siteId);
  if (!history.length) throw new Error('Mission site has not been completed');
  const source = history.at(-1); const repeatCount = Math.max(...history.map((mission) => mission.repeatCount || 0)) + 1;
  if (source.repeatable === false) throw new Error('Mission site cannot be repeated');
  const next = migrateGameState(game);
  const run = {
    ...clone(source), id: `${siteId}-repeat-${repeatCount}`, siteId, repeatCount,
    title: source.title.replace(/ · Revisit \d+$/, '') + ` · Revisit ${repeatCount}`,
    pay: Math.max(40, Math.round(source.pay * .65)), xp: Math.max(20, Math.round(source.xp * .75)),
    rep: Math.max(1, Math.round(source.rep * .25)), mapSeed: hashSeed(source.mapSeed, 'repeat', repeatCount),
    status: 'active', claimed: false,
  };
  next.missions.active.push(run); next.updatedAt = Date.now();
  return next;
}

export function prepareMission(game, missionId, preparationId) {
  const option = PREPARATION_OPTIONS[preparationId];
  if (!option) throw new Error('Unknown preparation');
  const next = migrateGameState(game);
  const mission = next.missions.active.find((entry) => entry.id === missionId);
  if (!mission) throw new Error('Mission not active');
  if (mission.preparation) throw new Error('Mission already prepared');
  if (option.cost && next.wallet < option.cost) throw new Error('Insufficient Neon Yen');
  if (option.essenceCost && (next.resources.essence || 0) < option.essenceCost) throw new Error('Insufficient essence');
  next.wallet -= option.cost || 0;
  if (option.essenceCost) next.resources.essence -= option.essenceCost;
  mission.preparation = { ...clone(option), selectedAtDay: next.city.day };
  mission.intel = Math.min(100, Number(mission.intel || 0) + Number(option.intelBonus || 0));
  return next;
}

const MISSION_MAP_THEMES = Object.freeze({
  alley: {
    name: 'Neon Service Alley',
    environment: 'Rain-slick service lanes, vending shrines and corporate utility walls.',
    templates: ['shakedown', 'courier', 'ledger'],
    terrain: [
      [2, 1, 'desk'], [2, 4, 'desk'], [4, 0, 'crate'], [4, 5, 'crate'], [5, 2, 'wall'], [6, 4, 'desk'],
    ],
    positions: [[3, 2, 'high-ground'], [6, 0, 'high-ground'], [3, 5, 'fortified']],
    enemyTypes: ['guard', 'raider', 'hound'],
  },
  clinic: {
    name: 'Morrow Clinic Annex',
    environment: 'A surgical annex of glass partitions, med stations and sterile neon.',
    templates: ['extraction', 'rescue'],
    terrain: [
      [2, 0, 'wall'], [2, 5, 'wall'], [3, 2, 'desk'], [3, 4, 'desk'], [5, 1, 'wall'], [6, 3, 'crate'],
    ],
    positions: [[3, 0, 'high-ground'], [5, 5, 'high-ground'], [4, 3, 'fortified']],
    enemyTypes: ['guard', 'guard', 'raider'],
  },
  datavault: {
    name: 'Obsidian Data Vault',
    environment: 'Black server monoliths, coolant fog and hostile intrusion relays.',
    templates: ['data-heist', 'sabotage'],
    terrain: [
      [2, 2, 'wall'], [2, 3, 'wall'], [4, 0, 'desk'], [4, 5, 'desk'], [5, 2, 'crate'], [6, 4, 'wall'],
    ],
    positions: [[3, 1, 'high-ground'], [5, 4, 'high-ground'], [4, 3, 'relay']],
    enemyTypes: ['hound', 'guard', 'raider'],
  },
  depot: {
    name: 'Floodline Cargo Depot',
    environment: 'Stacked contraband, mag-rail loaders and narrow industrial fire lanes.',
    templates: ['cache-raid'],
    terrain: [
      [2, 1, 'crate'], [2, 4, 'crate'], [3, 3, 'crate'], [4, 0, 'wall'], [5, 5, 'wall'], [6, 2, 'crate'],
    ],
    positions: [[3, 0, 'high-ground'], [5, 3, 'high-ground'], [4, 4, 'fortified']],
    enemyTypes: ['raider', 'hound', 'raider'],
  },
  rooftop: {
    name: 'Morrow Stack Rooftop',
    environment: 'A wind-cut rooftop of holo-billboards, antenna gantries and fatal edges.',
    templates: ['bounty'],
    terrain: [
      [2, 0, 'wall'], [2, 5, 'wall'], [4, 2, 'crate'], [4, 3, 'crate'], [6, 0, 'desk'], [6, 5, 'desk'],
    ],
    positions: [[3, 1, 'high-ground'], [5, 4, 'high-ground'], [5, 1, 'fortified']],
    enemyTypes: ['raider', 'guard', 'hound'],
  },
  rift: {
    name: 'Veil Rift Containment',
    environment: 'Fractured concrete circles a violet breach where circuitry grows like roots.',
    templates: ['breach'],
    terrain: [
      [2, 2, 'crate'], [2, 3, 'crate'], [4, 0, 'wall'], [4, 5, 'wall'], [6, 2, 'desk'], [6, 3, 'desk'],
    ],
    positions: [[3, 0, 'high-ground'], [5, 5, 'high-ground'], [4, 3, 'relay']],
    enemyTypes: ['hound', 'raider', 'hound'],
  },
});

const TERRAIN_RULES = Object.freeze({
  desk: { label: 'Tactical console', cover: .22, blocksMove: true, blocksFire: false },
  crate: { label: 'Cargo stack', cover: .3, blocksMove: true, blocksFire: false },
  wall: { label: 'Structural barrier', cover: 1, blocksMove: true, blocksFire: true },
});

const POSITION_RULES = Object.freeze({
  'high-ground': { label: 'High ground', accuracyBonus: .14, damageBonus: 2, coverBonus: 0 },
  fortified: { label: 'Fortified hardpoint', accuracyBonus: .04, damageBonus: 0, coverBonus: .12 },
  relay: { label: 'Signal relay', accuracyBonus: .08, damageBonus: 1, coverBonus: .06 },
});

function getMapTheme(templateId) {
  return Object.entries(MISSION_MAP_THEMES).find(([, config]) => config.templates.includes(templateId)) || ['alley', MISSION_MAP_THEMES.alley];
}

export function generateMissionMap(mission, squadSize = 1) {
  const location = mission.locationId ? getLocationManifest(mission.locationId) : null;
  if (mission.locationId && !location) throw new Error(`Unknown mission location: ${mission.locationId}`);
  if (location) {
    const random = rng(hashSeed(mission.mapSeed, location.id));
    const [, config] = getMapTheme(mission.templateId);
    const requestedSquad = Math.max(1, Math.min(6, squadSize));
    const playerSpawns = location.playerSpawns.slice(0, requestedSquad).map((entry) => ({ ...entry }));
    if (playerSpawns.length < requestedSquad) throw new Error(`${location.id} does not support this squad size`);
    const count = Math.max(1, 2 + mission.threat * 2 - Number(mission.preparation?.enemyReduction || 0));
    if (count > location.enemySpawns.length) throw new Error(`${location.id} has insufficient enemy spawn candidates`);
    const enemies = [];
    for (let i = 0; i < count; i++) {
      const spawn = location.enemySpawns[i];
      const hp = 18 + 14 * mission.threat;
      const enemyType = i === count - 1 ? 'captain' : config.enemyTypes[i % config.enemyTypes.length];
      const enemyNames = { guard: 'Razor Guard', hound: 'Signal Hound', raider: 'Veil Raider', captain: 'Contract Captain' };
      enemies.push({ id: `enemy-${mission.mapSeed}-${location.id}-${i}`, name: enemyNames[enemyType], enemyType, x: spawn.x, y: spawn.y, hp, maxHp: hp, armour: 1 + 2 * mission.threat, evasion: 8 + 2 * mission.threat, stats: { strength: 3 + mission.threat, agility: 3 + mission.threat, vitality: 3 + mission.threat, intellect: 2, tech: 2 + mission.threat, will: 3, presence: 2 }, equipment: { weapon: mission.threat >= 3 ? 'longspine-rifle' : 'tinwhistle', armour: null, ammo: 'standard' }, abilities: [], level: mission.threat, stunImmune: i === count - 1 && mission.threat >= 3 });
    }
    return {
      ...clone(location), seed: mission.mapSeed, levels: 2, locationId: location.id,
      name: location.name, environment: location.visibleLayout, image: location.asset, briefingImage: location.asset,
      playerSpawns, enemies,
      cover: location.terrain.filter((entry) => entry.cover > 0).map(({ x, y, type }) => ({ x, y, type })),
      hazards: location.hazards.map((entry) => ({ ...entry })),
    };
  }
  const random = rng(mission.mapSeed); const width = 9; const height = 6;
  const [theme, config] = getMapTheme(mission.templateId);
  const playerSpawns = Array.from({ length: Math.max(1, squadSize) }, (_, i) => ({ x: i % 2, y: Math.min(height - 1, 1 + Math.floor(i / 2) * 2) }));
  const terrain = config.terrain.map(([x, y, type]) => ({ x, y, type, ...TERRAIN_RULES[type], label: `${config.name} ${TERRAIN_RULES[type].label.toLowerCase()}` }));
  const tacticalPositions = config.positions.map(([x, y, type]) => ({ x, y, type, ...POSITION_RULES[type] }));
  const occupied = new Set([...playerSpawns, ...terrain].map((position) => `${position.x},${position.y}`));
  const enemies = []; const count = Math.max(1, 2 + mission.threat * 2 - Number(mission.preparation?.enemyReduction || 0));
  for (let i = 0; i < count; i++) {
    let pos; let attempts = 0;
    do {
      pos = { x: width - 1 - (i % 2), y: Math.floor(random() * height) };
      if (attempts++ > 30) pos = { x: Math.max(6, width - 1 - (i % 3)), y: i % height };
    } while (occupied.has(`${pos.x},${pos.y}`));
    occupied.add(`${pos.x},${pos.y}`);
    const hp = 18 + 14 * mission.threat;
    const enemyType = i === count - 1 ? 'captain' : config.enemyTypes[i % config.enemyTypes.length];
    const enemyNames = { guard: 'Razor Guard', hound: 'Signal Hound', raider: 'Veil Raider', captain: 'Contract Captain' };
    enemies.push({ id: `enemy-${mission.mapSeed}-${i}`, name: enemyNames[enemyType], enemyType, x: pos.x, y: pos.y, hp, maxHp: hp, armour: 1 + 2 * mission.threat, evasion: 8 + 2 * mission.threat, stats: { strength: 3 + mission.threat, agility: 3 + mission.threat, vitality: 3 + mission.threat, intellect: 2, tech: 2 + mission.threat, will: 3, presence: 2 }, equipment: { weapon: mission.threat >= 3 ? 'longspine-rifle' : 'tinwhistle', armour: null, ammo: 'standard' }, abilities: [], level: mission.threat, stunImmune: i === count - 1 && mission.threat >= 3 });
  }
  const cover = terrain.filter((entry) => entry.cover > 0).map(({ x, y, type }) => ({ x, y, type }));
  const hazardCount = theme === 'rift' ? 3 : 1;
  const hazards = Array.from({ length: hazardCount }, (_, index) => ({ x: 3 + index, y: Math.floor(random() * height), type: theme === 'rift' ? 'veil' : 'spark' }));
  return {
    seed: mission.mapSeed, width, height, levels: 1, theme, name: config.name, environment: config.environment,
    image: `assets/mission-maps/${theme}.webp`, briefingImage: `assets/mission-briefings/${theme}.webp`,
    terrain, tacticalPositions, cover, hazards, playerSpawns, enemies,
  };
}

export function getMissionIntel(mission, squadSize = 1) {
  const map = generateMissionMap(mission, squadSize);
  return {
    theme: map.theme, name: map.name, environment: map.environment, image: map.briefingImage,
    enemyCount: map.enemies.length,
    enemies: map.enemies.map(({ id, name, enemyType, level, equipment }) => ({ id, name, enemyType, level, weapon: equipment.weapon })),
    tacticalPositions: map.tacticalPositions.map((position) => ({ ...position })),
  };
}

export function purchaseItem(game, itemId, priceOverride = null) {
  const item = ITEMS[itemId]; if (!item) throw new Error('Unknown item'); const price = priceOverride ?? item.price;
  if (game.wallet < price) throw new Error('Insufficient Neon Yen');
  const next = clone(game); next.wallet -= price; next.inventory.push(itemId); return next;
}

export function equipItem(game, characterId, inventoryIndex) {
  const character = game.characters[characterId]; const itemId = game.inventory[inventoryIndex]; const entry = ITEMS[itemId];
  if (!character || !entry || !['weapon', 'armour'].includes(entry.kind)) throw new Error('Item cannot be equipped');
  const next = clone(game); const target = next.characters[characterId]; const previous = target.equipment[entry.kind];
  next.inventory.splice(inventoryIndex, 1); if (previous) next.inventory.push(previous);
  target.equipment[entry.kind] = itemId; if (entry.kind === 'armour') target.armour = ARMOURS[itemId]?.dr || 0;
  next.updatedAt = Date.now(); return next;
}

export function unequipItem(game, characterId, slot) {
  if (!['weapon', 'armour'].includes(slot)) throw new Error('Invalid equipment slot');
  const character = game.characters[characterId]; if (!character) throw new Error('Unknown character');
  const next = clone(game); const target = next.characters[characterId]; const previous = target.equipment[slot];
  if (!previous) return next;
  next.inventory.push(previous); target.equipment[slot] = null; if (slot === 'armour') target.armour = 0;
  next.updatedAt = Date.now(); return next;
}

export function healAtDoc(game, characterId) {
  const character = game.characters[characterId]; if (!character) throw new Error('Unknown character');
  const missing = Math.max(0, character.maxHp - character.hp); const cost = missing * BALANCE.healCostPerHp;
  if (game.wallet < cost) throw new Error('Insufficient Neon Yen');
  const next = clone(game); next.wallet -= cost; next.characters[characterId].hp = character.maxHp; next.characters[characterId].status = []; return next;
}

export function installCyberware(game, characterId, cyberId) {
  const augment = CYBERWARE[cyberId]; const character = game.characters[characterId];
  if (!augment || !character) throw new Error('Invalid augmentation');
  if (character.cyberware.includes(cyberId)) throw new Error('Already installed');
  if (character.glyphDebt + augment.debt > BALANCE.maxGlyphDebt) throw new Error('Glyph debt limit exceeded');
  if (game.wallet < augment.price) throw new Error('Insufficient Neon Yen');
  const next = clone(game); const target = next.characters[characterId]; next.wallet -= augment.price; target.cyberware.push(cyberId); target.glyphDebt += augment.debt;
  for (const [key, value] of Object.entries(augment.effect)) if (key in target.stats && typeof value === 'number') target.stats[key] += value;
  if (augment.effect.armour) { target.armour += augment.effect.armour; }
  return next;
}

export function applyArmouryMod(game, itemId, modId) {
  const next = clone(game); const cost = modId === 'shock' ? 220 : 160;
  if (next.wallet < cost) throw new Error('Insufficient Neon Yen'); next.wallet -= cost;
  next.upgrades[itemId] = Array.from(new Set([...(next.upgrades[itemId] || []), modId])); return next;
}

function advanceCity(next) {
  next.city.day += 1;
  const before = next.missions.offered.length;
  next.missions.offered = next.missions.offered.filter((mission) => !mission.deadlineDay || mission.deadlineDay >= next.city.day);
  next.city.expiredContracts += before - next.missions.offered.length;
  for (const district of Object.values(next.city.districts)) district.heat = Math.max(0, district.heat - 1);
}

export function resolveMissionOutcome(game, missionId, outcome = 'victory', combatUnits = []) {
  const next = migrateGameState(game); const index = next.missions.active.findIndex((mission) => mission.id === missionId);
  if (index < 0) return next;
  if (!['victory', 'failure'].includes(outcome)) throw new Error('Invalid mission outcome');
  const mission = next.missions.active.splice(index, 1)[0];
  if (next.missions.completed.some((entry) => entry.id === mission.id && entry.claimed)) return next;
  mission.siteId ||= mission.id;
  if (!next.missions.discoveredSites.includes(mission.siteId)) next.missions.discoveredSites.push(mission.siteId);
  mission.status = outcome === 'victory' ? 'completed' : 'failed'; mission.claimed = outcome === 'victory';
  mission.resolvedDay = next.city.day; next.missions.completed.push(mission);
  const district = next.city.districts[mission.districtId] || next.city.districts.morrow;
  if (outcome === 'victory') {
    next.wallet += mission.pay; next.streetRep += mission.rep; next.level = Math.max(1, Math.floor(next.streetRep / 120) + 1);
    district.reputation += Math.max(2, Math.round(mission.rep / 2)); district.heat = Math.min(100, district.heat + 4); district.completedJobs += 1;
    for (const id of next.squad.active) {
      const unit = combatUnits.find((entry) => entry.id === id);
      if (unit) next.characters[id].hp = Math.max(1, unit.hp);
      next.characters[id].xp += mission.xp;
    }
    const lootPool = Object.values(ITEMS).filter((entry) => entry.tier <= mission.threat + 1);
    const loot = lootPool[hashSeed(mission.mapSeed, 'loot') % lootPool.length]; if (loot) next.inventory.push(loot.id);
  } else {
    district.heat = Math.min(100, district.heat + 16); district.security = Math.min(4, district.security + 1); district.failedJobs += 1;
    next.streetRep = Math.max(0, next.streetRep - Math.max(4, Math.round(mission.rep / 2)));
    for (const id of next.squad.active) next.characters[id].hp = Math.max(1, next.characters[id].hp);
  }
  if (mission.storyId) {
    next.campaign.completed.push({ id: mission.storyId, outcome, day: next.city.day, consequence: mission.consequence });
    next.campaign.decisions.push({ missionId: mission.storyId, outcome, consequence: mission.consequence, day: next.city.day });
    next.campaign.pressure = Math.min(100, next.campaign.pressure + (outcome === 'victory' ? 3 : 12));
    const found = outcome === 'victory' ? mission.clues || [] : (mission.clues?.length ? [`Damaged: ${mission.clues[0]}`] : []);
    next.campaign.evidence.clues = [...new Set([...next.campaign.evidence.clues, ...found])];
    if (mission.kind === 'companion') {
      const loyaltyKey = mission.storyId === 'chrome-mercy' ? 'mara' : mission.storyId === 'zero-hour' ? 'zero' : 'crew';
      next.campaign.loyalty[loyaltyKey] = (next.campaign.loyalty[loyaltyKey] || 0) + (outcome === 'victory' ? 2 : -1);
    }
    const following = CAMPAIGN_MISSIONS[mission.campaignIndex + 1] || null;
    next.campaign.currentStoryId = following?.id || null;
    next.campaign.act = following?.act || 3;
  } else if (outcome === 'failure' && mission.kind === 'contract') {
    const recovery = {
      ...clone(mission), id: `${mission.id}-recovery`, sourceMissionId: mission.id, kind: 'recovery', repeatable: false,
      title: `Recovery: ${mission.title}`, objective: `Recover what was lost after the failed operation: ${mission.objective}`,
      threat: Math.min(4, mission.threat + 1), pay: Math.max(60, Math.round(mission.pay * .6)), rep: Math.max(2, Math.round(mission.rep * .7)),
      xp: Math.max(20, Math.round(mission.xp * .75)), mapSeed: hashSeed(mission.mapSeed, 'recovery'), status: 'active', claimed: false,
      deadlineDay: next.city.day + 2, preparation: null, intel: 20,
    };
    next.missions.active.push(recovery);
  }
  next.turn += 1; advanceCity(next); return next;
}

export function resolveMissionVictory(game, missionId, combatUnits = []) {
  return resolveMissionOutcome(game, missionId, 'victory', combatUnits);
}

export { hashSeed };
