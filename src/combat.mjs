import { AMMO_TYPES, ARMOURS, BALANCE, ITEMS, WEAPONS } from './data.mjs';
import { generateMissionMap } from './engine.mjs';

const clone = (value) => structuredClone(value);
const clamp = (min, max, value) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function getCombatRanges(combat, unitId) {
  const unit = combat.units.find((entry) => entry.id === unitId && entry.hp > 0);
  if (!unit || unit.team !== 'player' || combat.phase !== 'player') return { moveTiles: [], attackTiles: [], attackUnitIds: [] };
  const occupied = new Set(combat.units.filter((entry) => entry.hp > 0).map((entry) => `${entry.x},${entry.y}`));
  const moveTiles = [];
  if (unit.ap >= BALANCE.moveAp) {
    for (let y = 0; y < combat.map.height; y++) for (let x = 0; x < combat.map.width; x++) {
      if (distance(unit, { x, y }) <= 2 && !occupied.has(`${x},${y}`)) moveTiles.push({ x, y });
    }
  }
  const weapon = WEAPONS[unit.equipment?.weapon] || { range: 1, ap: 1 };
  const targets = combat.units.filter((entry) => entry.team === 'enemy' && entry.hp > 0 && distance(unit, entry) <= weapon.range && unit.ap >= weapon.ap);
  return { attackUnitIds: targets.map((entry) => entry.id), attackTiles: targets.map(({ x, y }) => ({ x, y })), moveTiles };
}

export function getNextPlayableUnitId(combat, currentUnitId) {
  if (!combat || combat.phase !== 'player') return null;
  const players = combat.units.filter((unit) => unit.team === 'player' && unit.hp > 0);
  if (!players.length) return null;
  const start = Math.max(0, players.findIndex((unit) => unit.id === currentUnitId));
  for (let offset = 1; offset <= players.length; offset++) {
    const candidate = players[(start + offset) % players.length];
    if (candidate.id !== currentUnitId && candidate.ap >= BALANCE.moveAp) return candidate.id;
  }
  return null;
}

export function resolveAttack(attacker, target, weapon, ammoId = 'standard', roll = Math.random()) {
  const ammo = AMMO_TYPES[ammoId] || AMMO_TYPES.standard;
  const primary = weapon.category === 'Blade' || weapon.category === 'Blunt' ? attacker.stats.strength : (weapon.damageType === 'wyr' ? attacker.stats.will : Math.max(attacker.stats.agility || 1, attacker.stats.tech || 1));
  const hitChance = clamp(.35, .95, .62 + (weapon.accuracy || 0) * .02 + (primary - (target.evasion || 8)) * .025);
  if (roll > hitChance) return { hit: false, critical: false, damage: 0, hp: target.hp, status: [...(target.status || [])], hitChance };
  const critical = roll < Math.min(.42, .05 + (attacker.stats.agility || 0) * .008 + (weapon.crit || 0));
  const base = Math.round((weapon.power + primary * .8) * (critical ? 1.6 : 1)) + ammo.damageMod;
  const armour = Math.max(0, (target.armour || 0) - ammo.armourIgnore - (weapon.damageType === 'wyr' ? Math.floor((target.armour || 0) / 2) : 0));
  const damage = Math.max(1, base - armour);
  const status = [...(target.status || [])];
  if (ammo.status && !target.stunImmune) status.push({ ...ammo.status });
  return { hit: true, critical, damage, hp: Math.max(0, target.hp - damage), status, hitChance };
}

export function createCombat(game, mission) {
  const map = generateMissionMap(mission, game.squad.active.length);
  const units = [];
  game.squad.active.forEach((id, index) => {
    const character = game.characters[id];
    const armour = ARMOURS[character.equipment.armour] || { dr: 0, evasion: 0 };
    units.push({
      ...clone(character), team: 'player', x: map.playerSpawns[index].x, y: map.playerSpawns[index].y,
      armour: armour.dr, evasion: 8 + character.stats.agility + armour.evasion, ap: BALANCE.baseAp,
    });
  });
  map.enemies.forEach((enemy) => units.push({ ...enemy, team: 'enemy', ap: BALANCE.baseAp, status: [] }));
  return {
    missionId: mission.id, map, round: 1, phase: 'player', units,
    selectedUnitId: game.squad.active[0], result: null, rewardsClaimed: false,
    log: [`Mission ${mission.title} engaged. Player turn.`],
  };
}

export function moveUnit(combat, unitId, destination) {
  const next = clone(combat);
  const unit = next.units.find((entry) => entry.id === unitId);
  if (!unit || unit.team !== 'player' || unit.ap < 1 || next.phase !== 'player') throw new Error('Unit cannot move');
  if (distance(unit, destination) > 2 || destination.x < 0 || destination.y < 0 || destination.x >= next.map.width || destination.y >= next.map.height) throw new Error('Destination out of range');
  if (next.units.some((entry) => entry.hp > 0 && entry.x === destination.x && entry.y === destination.y)) throw new Error('Tile occupied');
  unit.x = destination.x; unit.y = destination.y; unit.ap -= 1;
  next.log.push(`${unit.name} moved.`);
  return next;
}

export function attackInCombat(combat, attackerId, targetId, ammoId = 'standard', roll = Math.random()) {
  const next = clone(combat);
  const attacker = next.units.find((entry) => entry.id === attackerId);
  const target = next.units.find((entry) => entry.id === targetId);
  if (!attacker || !target || attacker.team === target.team || attacker.hp <= 0 || target.hp <= 0) throw new Error('Invalid attack');
  const weapon = WEAPONS[attacker.equipment?.weapon] || WEAPONS.tinwhistle;
  if (attacker.ap < weapon.ap) throw new Error('Not enough AP');
  if (distance(attacker, target) > weapon.range) throw new Error('Target out of range');
  const result = resolveAttack(attacker, target, weapon, ammoId, roll);
  attacker.ap -= weapon.ap;
  target.hp = result.hp; target.status = result.status;
  next.log.push(result.hit ? `${attacker.name} hit ${target.name} for ${result.damage}${result.critical ? ' CRITICAL' : ''}.` : `${attacker.name} missed ${target.name}.`);
  if (target.hp === 0) next.log.push(`${target.name} is down.`);
  checkResult(next);
  return next;
}

export function useCombatItem(combat, unitId, itemId) {
  const next = clone(combat);
  const unit = next.units.find((entry) => entry.id === unitId);
  const item = ITEMS[itemId];
  if (!unit || !item || item.kind !== 'consumable' || unit.ap < 1) throw new Error('Item cannot be used');
  if (item.effect.heal) unit.hp = Math.min(unit.maxHp, unit.hp + item.effect.heal);
  unit.ap -= 1;
  next.log.push(`${unit.name} used ${item.name}.`);
  return next;
}

function checkResult(combat) {
  if (!combat.units.some((unit) => unit.team === 'enemy' && unit.hp > 0)) { combat.phase = 'complete'; combat.result = 'victory'; }
  if (!combat.units.some((unit) => unit.team === 'player' && unit.hp > 0)) { combat.phase = 'complete'; combat.result = 'defeat'; }
}

export function endPlayerTurn(combat) {
  const next = clone(combat);
  if (next.phase !== 'player') throw new Error('Not the player turn');
  next.phase = 'enemy';
  const players = () => next.units.filter((unit) => unit.team === 'player' && unit.hp > 0);
  for (const enemy of next.units.filter((unit) => unit.team === 'enemy' && unit.hp > 0)) {
    enemy.ap = BALANCE.baseAp;
    const targets = players().sort((a, b) => distance(enemy, a) - distance(enemy, b));
    const target = targets[0];
    if (!target) break;
    const weapon = WEAPONS[enemy.equipment?.weapon] || WEAPONS.tinwhistle;
    if (distance(enemy, target) > weapon.range) {
      const dx = Math.sign(target.x - enemy.x); const dy = Math.sign(target.y - enemy.y);
      const candidate = { x: enemy.x + (Math.abs(target.x - enemy.x) >= Math.abs(target.y - enemy.y) ? dx : 0), y: enemy.y + (Math.abs(target.y - enemy.y) > Math.abs(target.x - enemy.x) ? dy : 0) };
      if (!next.units.some((unit) => unit.hp > 0 && unit.x === candidate.x && unit.y === candidate.y)) { enemy.x = candidate.x; enemy.y = candidate.y; }
    }
    if (distance(enemy, target) <= weapon.range) {
      const result = resolveAttack(enemy, target, weapon, 'standard', .25);
      target.hp = result.hp; target.status = result.status;
      next.log.push(result.hit ? `${enemy.name} hit ${target.name} for ${result.damage}.` : `${enemy.name} missed ${target.name}.`);
    }
  }
  checkResult(next);
  if (!next.result) {
    next.round += 1; next.phase = 'player';
    next.units.filter((unit) => unit.team === 'player' && unit.hp > 0).forEach((unit) => { unit.ap = BALANCE.baseAp; unit.status = unit.status.map((s) => ({ ...s, turnsLeft: s.turnsLeft - 1 })).filter((s) => s.turnsLeft > 0); });
    next.log.push(`Round ${next.round}. Player turn.`);
  }
  return next;
}
