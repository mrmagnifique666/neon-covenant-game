export const BALANCE = Object.freeze({
  startingWallet: 2400,
  healCostPerHp: 3,
  activeSquadMax: 6,
  pawnRotationMs: 4 * 60 * 60 * 1000,
  maxGlyphDebt: 6,
  moveAp: 1,
  baseAp: 2,
});

export const BASE_STATS = Object.freeze({ strength: 4, agility: 4, vitality: 4, intellect: 4, tech: 4, will: 4, presence: 4 });
export const PRONOUNS = Object.freeze({
  woman: { subject: 'she', object: 'her', possessive: 'her', label: 'Woman' },
  man: { subject: 'he', object: 'him', possessive: 'his', label: 'Man' },
  nonbinary: { subject: 'they', object: 'them', possessive: 'their', label: 'Non-binary' },
});

export const LINEAGES = Object.freeze({
  human: { id: 'human', name: 'Human', description: 'Adaptable, connected and difficult to predict.', statMods: { presence: 1, intellect: 1 }, perk: 'Versatile' },
  elf: { id: 'elf', name: 'Elf', description: 'Fast, perceptive and socially precise.', statMods: { agility: 2, presence: 1, vitality: -1 }, perk: 'Low-Light Grace' },
  dwarf: { id: 'dwarf', name: 'Dwarf', description: 'Dense-boned, focused and technically gifted.', statMods: { vitality: 2, will: 1, agility: -1 }, perk: 'Toxin Filter' },
  orc: { id: 'orc', name: 'Orc', description: 'Powerful, durable and hard to intimidate.', statMods: { strength: 2, vitality: 1, presence: -1 }, perk: 'Last Stand' },
  troll: { id: 'troll', name: 'Troll', description: 'Massive frame with natural ballistic resistance.', statMods: { strength: 3, vitality: 2, tech: -1, agility: -1 }, perk: 'Dermal Plating' },
});

export const ARCHETYPES = Object.freeze({
  'street-samurai': { id: 'street-samurai', name: 'Street Samurai', role: 'Assault / Tank', icon: '刀', description: 'Chrome-enhanced combat specialist who owns the firing line.', statMods: { agility: 2, strength: 2, vitality: 1, tech: -1 }, startingGear: ['chorus-9', 'patchweave-jacket', 'stitchfoam'], abilities: ['burst-fire', 'kinetic-guard'] },
  shaman: { id: 'shaman', name: 'Shaman', role: 'Control / Support', icon: '✦', description: 'Urban mystic bargaining with spirits born in concrete and signal noise.', statMods: { will: 3, presence: 1, intellect: 1, tech: -1 }, startingGear: ['ember-sigil-rod', 'veilcloth-mantle', 'stitchfoam'], abilities: ['ember-wisp', 'spirit-mend'] },
  hacker: { id: 'hacker', name: 'Hacker', role: 'Disruption / Tech', icon: '⌘', description: 'Intrusion expert weaponizing networks, drones and hostile implants.', statMods: { tech: 3, intellect: 2, strength: -1 }, startingGear: ['tinwhistle', 'coilrig-carapace', 'stitchfoam'], abilities: ['system-spike', 'ghost-protocol'] },
});

const weapon = (id, name, category, tier, power, accuracy, crit, ap, range, price, tags = [], damageType = 'kinetic') => ({ id, name, kind: 'weapon', category, tier, power, accuracy, crit, ap, range, price, tags, damageType });
export const WEAPONS = Object.freeze({
  'scalpel-fang': weapon('scalpel-fang', 'Scalpel-Fang', 'Blade', 1, 6, 6, .15, 1, 1, 90, ['bleed'], 'edge'),
  'rustvein-kukri': weapon('rustvein-kukri', 'Rustvein Kukri', 'Blade', 2, 10, 5, .15, 1, 1, 380, ['bleed'], 'edge'),
  'vesper-sabre': weapon('vesper-sabre', 'Vesper Sabre', 'Blade', 3, 16, 7, .2, 1, 1, 1250, ['riposte'], 'edge'),
  hymnblade: weapon('hymnblade', 'Hymnblade', 'Blade', 4, 21, 6, .25, 1, 1, 3400, ['wyr-drain'], 'wyr'),
  'rebar-cudgel': weapon('rebar-cudgel', 'Rebar Cudgel', 'Blunt', 1, 7, 4, .1, 1, 1, 95, ['stagger']),
  'piston-maul': weapon('piston-maul', 'Piston Maul', 'Blunt', 2, 12, 2, .15, 1, 1, 400, ['stagger']),
  'seismic-drum': weapon('seismic-drum', 'Seismic Drum', 'Blunt', 3, 18, 0, .1, 2, 1, 1400, ['area', 'stagger']),
  tinwhistle: weapon('tinwhistle', 'Tinwhistle', 'Sidearm', 1, 6, 8, .1, 1, 4, 80, ['concealable']),
  'chorus-9': weapon('chorus-9', 'Chorus-9', 'Sidearm', 2, 9, 9, .15, 1, 5, 360, ['burst']),
  'deacons-verdict': weapon('deacons-verdict', "Deacon's Verdict", 'Sidearm', 3, 15, 8, .25, 1, 5, 1200, ['pierce']),
  'ashfall-revolver': weapon('ashfall-revolver', 'Ashfall Revolver', 'Sidearm', 3, 17, 4, .35, 1, 6, 1350, ['high-calibre']),
  'longspine-rifle': weapon('longspine-rifle', 'Longspine Rifle', 'Longarm', 2, 13, 10, .2, 1, 9, 520, ['pierce']),
  'sump-shotgun': weapon('sump-shotgun', 'Sump Shotgun', 'Longarm', 2, 14, 3, .1, 1, 3, 460, ['spread']),
  'widow-lattice': weapon('widow-lattice', 'Widow Lattice', 'Longarm', 3, 19, 12, .3, 1, 12, 1700, ['marksman']),
  'kettle-autocannon': weapon('kettle-autocannon', 'Kettle Autocannon', 'Heavy', 3, 23, 2, .1, 2, 7, 1900, ['suppress']),
  cinderlash: weapon('cinderlash', 'Cinderlash', 'Heavy', 3, 18, 1, 0, 2, 4, 1500, ['cone', 'burn']),
  'ember-sigil-rod': weapon('ember-sigil-rod', 'Ember Sigil Rod', 'Wyr Focus', 1, 7, 7, .15, 1, 4, 140, ['focus'], 'wyr'),
  'choir-bell': weapon('choir-bell', 'Choir Bell', 'Wyr Focus', 2, 10, 6, .1, 1, 5, 480, ['healing'], 'wyr'),
  'glass-hymn': weapon('glass-hymn', 'Glass Hymn', 'Wyr Focus', 3, 16, 8, .2, 1, 6, 1600, ['pierce'], 'wyr'),
  'static-discus': weapon('static-discus', 'Static Discus', 'Thrown', 2, 9, 4, .1, 1, 4, 340, ['chain'], 'shock'),
  'tendon-lash': weapon('tendon-lash', 'Tendon Lash', 'Exotic', 3, 14, 6, .2, 1, 2, 1100, ['bleed', 'pull'], 'edge'),
  'wasp-cradle': weapon('wasp-cradle', 'Wasp Cradle', 'Exotic', 4, 24, 8, .15, 1, 6, 2600, ['drone']),
});

const armour = (id, name, tier, dr, evasion, initiative, price, special = '') => ({ id, name, kind: 'armour', tier, dr, evasion, initiative, price, special });
export const ARMOURS = Object.freeze({
  'patchweave-jacket': armour('patchweave-jacket', 'Patchweave Jacket', 1, 2, 0, 0, 100),
  'ragplate-vest': armour('ragplate-vest', 'Ragplate Vest', 1, 3, -1, 0, 130, 'Wyr vulnerability'),
  'sump-shell': armour('sump-shell', 'Sump Shell', 2, 5, -1, 0, 420, 'Toxin resistance'),
  'coilrig-carapace': armour('coilrig-carapace', 'Coilrig Carapace', 2, 4, 1, 2, 500),
  'veilcloth-mantle': armour('veilcloth-mantle', 'Veilcloth Mantle', 2, 3, 1, 0, 560, 'Wyr resistance'),
  'bastion-frame': armour('bastion-frame', 'Bastion Frame', 3, 8, -3, -1, 1500, 'Knockback immune'),
  'ghostmesh-suit': armour('ghostmesh-suit', 'Ghostmesh Suit', 3, 4, 3, 2, 1700, 'Silent movement'),
  'haloform-ward': armour('haloform-ward', 'Haloform Ward', 4, 6, 1, 0, 3300, 'Absorbs Wyr damage'),
});

const consumable = (id, name, price, effect, risk = 0) => ({ id, name, kind: 'consumable', tier: 1, price, effect, risk });
export const CONSUMABLES = Object.freeze({
  stitchfoam: consumable('stitchfoam', 'Stitchfoam', 60, { heal: 12, clear: 'bleed' }),
  'bruise-chew': consumable('bruise-chew', 'Bruise Chew', 45, { tempHp: 10, turns: 3 }),
  glimmer: consumable('glimmer', 'Glimmer', 120, { agility: 3, crit: .1, turns: 4 }, .15),
  hollowlight: consumable('hollowlight', 'Hollowlight', 140, { will: 3, wyrPower: .2, turns: 3 }, .2),
  rail: consumable('rail', 'Rail', 180, { ap: 1, turns: 1 }, .35),
  'static-salt': consumable('static-salt', 'Static Salt', 75, { clearAny: true }),
  'ember-tea': consumable('ember-tea', 'Ember Tea', 90, { regen: 4, turns: 5 }),
  'corpse-lily': consumable('corpse-lily', 'Corpse-Lily Draught', 110, { clear: 'toxin', will: 2 }),
});

const cyber = (id, name, price, debt, effect) => ({ id, name, kind: 'cyberware', price, debt, effect });
export const CYBERWARE = Object.freeze({
  'osteo-lattice': cyber('osteo-lattice', 'Osteo Lattice', 450, 0, { strength: 1, armour: 1 }),
  'reflex-spindle': cyber('reflex-spindle', 'Reflex Spindle', 500, 1, { agility: 1, initiative: 2 }),
  'optic-rosary': cyber('optic-rosary', 'Optic Rosary', 600, 1, { accuracy: .08, crit: .05 }),
  'dermal-quilt': cyber('dermal-quilt', 'Dermal Quilt', 550, 0, { armour: 2, evasion: -1 }),
  'vein-tap': cyber('vein-tap', 'Vein Tap', 700, 2, { will: 2, wyrRegen: 3 }),
  'subvocal-lace': cyber('subvocal-lace', 'Subvocal Lace', 650, 1, { tech: 1, hack: 2 }),
  'second-heart': cyber('second-heart', 'Second Heart', 1400, 2, { lethalSave: true }),
  'tendon-coil': cyber('tendon-coil', 'Tendon Coil', 900, 1, { meleeDamage: 3, reach: 1 }),
});

export const AMMO_TYPES = Object.freeze({
  standard: { id: 'standard', name: 'Standard', armourIgnore: 0, damageMod: 0 },
  'armour-piercing': { id: 'armour-piercing', name: 'Armour-Piercing', armourIgnore: 5, damageMod: -1 },
  shock: { id: 'shock', name: 'Shock Capsule', armourIgnore: 1, damageMod: -2, status: { id: 'stunned', stacks: 1, turnsLeft: 1, tickOn: 'owner' } },
  'wyr-round': { id: 'wyr-round', name: 'Wyr-Touched', armourIgnore: 3, damageMod: 1 },
});

export const RECRUITS = Object.freeze({
  bladebound: { id: 'bladebound', name: 'Rook Vance', template: 'Bladebound Aspirant', archetype: 'street-samurai', lineage: 'human', role: 'Melee DPS', stats: { strength: 6, agility: 6, vitality: 5, intellect: 3, tech: 3, will: 4, presence: 3 }, ability: 'Riposte Chain', weapon: 'rustvein-kukri', armour: 'patchweave-jacket', hire: 300 },
  'choir-acolyte': { id: 'choir-acolyte', name: 'Mara Quill', template: 'Choir Acolyte', archetype: 'shaman', lineage: 'elf', role: 'Healer', stats: { strength: 3, agility: 4, vitality: 4, intellect: 4, tech: 3, will: 7, presence: 6 }, ability: 'Hymn of Mending', weapon: 'choir-bell', armour: 'veilcloth-mantle', hire: 380 },
  ghostwire: { id: 'ghostwire', name: 'Zero Kade', template: 'Ghostwire Sprite', archetype: 'hacker', lineage: 'dwarf', role: 'Debuffer', stats: { strength: 2, agility: 5, vitality: 4, intellect: 6, tech: 7, will: 4, presence: 3 }, ability: 'Spoof', weapon: 'tinwhistle', armour: 'coilrig-carapace', hire: 420 },
  sumprunner: { id: 'sumprunner', name: 'Iris Flint', template: 'Sumprunner Scout', archetype: 'street-samurai', lineage: 'elf', role: 'Ranged Scout', stats: { strength: 3, agility: 7, vitality: 4, intellect: 5, tech: 5, will: 4, presence: 3 }, ability: 'Mark Target', weapon: 'longspine-rifle', armour: 'patchweave-jacket', hire: 340 },
  'ledger-enforcer': { id: 'ledger-enforcer', name: 'Brakka Stone', template: 'Ledger Enforcer', archetype: 'street-samurai', lineage: 'orc', role: 'Tank', stats: { strength: 7, agility: 3, vitality: 7, intellect: 3, tech: 4, will: 6, presence: 2 }, ability: 'Bulwark', weapon: 'piston-maul', armour: 'sump-shell', hire: 400 },
  cartographer: { id: 'cartographer', name: 'Sable Orr', template: 'Ash Cartographer', archetype: 'hacker', lineage: 'human', role: 'Utility', stats: { strength: 3, agility: 4, vitality: 4, intellect: 6, tech: 6, will: 5, presence: 4 }, ability: 'Survey', weapon: 'chorus-9', armour: 'patchweave-jacket', hire: 360 },
  tidewarden: { id: 'tidewarden', name: 'Dr. Vale Moss', template: 'Tidewarden Medic', archetype: 'shaman', lineage: 'dwarf', role: 'Medic', stats: { strength: 4, agility: 4, vitality: 6, intellect: 5, tech: 5, will: 6, presence: 4 }, ability: 'Field Suture', weapon: 'ember-sigil-rod', armour: 'sump-shell', hire: 450 },
  duelist: { id: 'duelist', name: 'Kite Mercer', template: 'Drift Duelist', archetype: 'street-samurai', lineage: 'human', role: 'Glass Cannon', stats: { strength: 4, agility: 8, vitality: 3, intellect: 3, tech: 3, will: 3, presence: 5 }, ability: 'Deathwaltz', weapon: 'vesper-sabre', armour: 'ghostmesh-suit', hire: 520 },
});

export const MISSION_TEMPLATES = Object.freeze({
  shakedown: { id: 'shakedown', name: 'Shakedown', objective: 'Collect from three protected sites', minTier: 1, maxTier: 2, basePay: 160, rep: 8 },
  extraction: { id: 'extraction', name: 'Extraction', objective: 'Reach and extract a compromised asset', minTier: 2, maxTier: 3, basePay: 260, rep: 12 },
  'data-heist': { id: 'data-heist', name: 'Data Heist', objective: 'Crack three nodes before the alarm blooms', minTier: 1, maxTier: 3, basePay: 220, rep: 10 },
  'cache-raid': { id: 'cache-raid', name: 'Cache Raid', objective: 'Clear the depot and recover hidden cargo', minTier: 1, maxTier: 3, basePay: 240, rep: 10 },
  bounty: { id: 'bounty', name: 'Bounty Hunt', objective: 'Neutralize a named district predator', minTier: 2, maxTier: 4, basePay: 340, rep: 18 },
  sabotage: { id: 'sabotage', name: 'Sabotage', objective: 'Destroy two guarded anchor nodes', minTier: 2, maxTier: 3, basePay: 300, rep: 14 },
  rescue: { id: 'rescue', name: 'Choir Rescue', objective: 'Free a captive and escort them through the veil', minTier: 2, maxTier: 4, basePay: 380, rep: 20 },
  courier: { id: 'courier', name: 'Courier Run', objective: 'Deliver the shard and survive the ambush', minTier: 1, maxTier: 2, basePay: 190, rep: 8 },
  breach: { id: 'breach', name: 'Rift Breach', objective: 'Survive the incursion and seal its anchor', minTier: 3, maxTier: 4, basePay: 520, rep: 25 },
  ledger: { id: 'ledger', name: 'Debt Ledger', objective: 'Negotiate, infiltrate or settle the account', minTier: 1, maxTier: 4, basePay: 280, rep: 15 },
});

export const REPUTATION_TIERS = Object.freeze([
  { rep: 0, name: 'Unblooded', maxThreat: 1 }, { rep: 40, name: 'Known', maxThreat: 2 },
  { rep: 120, name: 'Trusted', maxThreat: 2 }, { rep: 260, name: 'Named', maxThreat: 3 },
  { rep: 450, name: 'Feared', maxThreat: 3 }, { rep: 700, name: 'Sworn', maxThreat: 4 },
  { rep: 920, name: 'Covenant', maxThreat: 4 },
]);

export const CITY_LOCATIONS = Object.freeze([
  { id: 'club', name: 'The Glass Choir', icon: '♬', description: 'Contracts, rumours and recruitable talent.' },
  { id: 'street-doc', name: 'Morrow Clinic', icon: '✚', description: 'Instant healing and precision cyberware.' },
  { id: 'pawnshop', name: 'Odd Mercy', icon: '◇', description: 'Rotating relics and impossible bargains.' },
  { id: 'black-market', name: 'Night Exchange', icon: '◈', description: 'Weapons, armour, ammunition and chemistry.' },
  { id: 'hq', name: 'Covenant HQ', icon: '⌂', description: 'Squad, equipment, saves and mission archive.' },
  { id: 'armoury', name: 'The Crucible', icon: '⚙', description: 'Weapon, armour and ammunition modifications.' },
]);

export const ITEMS = Object.freeze({ ...WEAPONS, ...ARMOURS, ...CONSUMABLES });
