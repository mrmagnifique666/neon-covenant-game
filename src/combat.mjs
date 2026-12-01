import { AMMO_TYPES, ARMOURS, BALANCE, ITEMS, WEAPONS } from './data.mjs';
import { generateMissionMap } from './engine.mjs';

const clone = (value) => structuredClone(value);
const clamp = (min, max, value) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const keyOf = ({ x, y }) => `${x},${y}`;

function tracedCells(from, to) {
  const cells = [];
  let x = from.x; let y = from.y;
  const dx = Math.abs(to.x - from.x); const sx = from.x < to.x ? 1 : -1;
  const dy = -Math.abs(to.y - from.y); const sy = from.y < to.y ? 1 : -1;
  let error = dx + dy;
  while (x !== to.x || y !== to.y) {
    const doubled = 2 * error;
    if (doubled >= dy) { error += dy; x += sx; }
    if (doubled <= dx) { error += dx; y += sy; }
    if (x !== to.x || y !== to.y) cells.push({ x, y });
  }
  return cells;
}

export function getShotContext(combat, attacker, target) {
  const terrain = combat.map.terrain || [];
  let coverPenalty = 0;
  for (const cell of tracedCells(attacker, target)) {
    const object = terrain.find((entry) => entry.x === cell.x && entry.y === cell.y);
    if (!object) continue;
    if (object.blocksFire) return { blocked: true, coverPenalty: 1, blocker: object };
    coverPenalty = Math.max(coverPenalty, Number(object.cover || 0));
  }
  return { blocked: false, coverPenalty, blocker: null };
}

export function getTacticalContext(combat, attacker, target) {
  const shot = getShotContext(combat, attacker, target);
  const positions = combat.map.tacticalPositions || [];
  const attackerPosition = positions.find((entry) => entry.x === attacker.x && entry.y === attacker.y);
  const targetPosition = positions.find((entry) => entry.x === target.x && entry.y === target.y);
  return {
    ...shot,
    coverPenalty: Math.max(shot.coverPenalty, Number(targetPosition?.coverBonus || 0)),
    accuracyBonus: Number(attackerPosition?.accuracyBonus || 0) + Number(attacker.missionAccuracyBonus || 0),
    damageBonus: Number(attackerPosition?.damageBonus || 0),
    attackerPosition: attackerPosition || null,
    targetPosition: targetPosition || null,
  };
}

function reachableTiles(combat, unit, maxSteps = 2) {
  const blocked = new Set((combat.map.terrain || []).filter((entry) => entry.blocksMove).map(keyOf));
  for (const cell of combat.map.cells || []) if (cell.open === false) blocked.add(keyOf(cell));
  const occupied = new Set(combat.units.filter((entry) => entry.hp > 0 && entry.id !== unit.id).map(keyOf));
  const seen = new Map([[keyOf(unit), 0]]); const queue = [{ x: unit.x, y: unit.y, steps: 0 }]; const result = [];
  while (queue.length) {
    const current = queue.shift();
    if (current.steps >= maxSteps) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: current.x + dx, y: current.y + dy, steps: current.steps + 1 }; const key = keyOf(next);
      if (next.x < 0 || next.y < 0 || next.x >= combat.map.width || next.y >= combat.map.height || blocked.has(key) || occupied.has(key) || seen.has(key)) continue;
      seen.set(key, next.steps); queue.push(next); result.push({ x: next.x, y: next.y });
    }
  }
  return result;
}

export function getCombatRanges(combat, unitId) {
  const unit = combat.units.find((entry) => entry.id === unitId && entry.hp > 0);
  if (!unit || unit.team !== 'player' || combat.phase !== 'player') return { moveTiles: [], attackTiles: [], attackUnitIds: [] };
  const moveTiles = unit.ap >= BALANCE.moveAp ? reachableTiles(combat, unit, 2) : [];
  const weapon = WEAPONS[unit.equipment?.weapon] || { range: 1, ap: 1 };
  const targets = combat.units.filter((entry) => entry.team === 'enemy' && entry.hp > 0 && distance(unit, entry) <= weapon.range && unit.ap >= weapon.ap && !getTacticalContext(combat, unit, entry).blocked);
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

export function resolveAttack(attacker, target, weapon, ammoId = 'standard', roll = Math.random(), context = {}) {
  const ammo = AMMO_TYPES[ammoId] || AMMO_TYPES.standard;
  const primary = weapon.category === 'Blade' || weapon.category === 'Blunt' ? attacker.stats.strength : (weapon.damageType === 'wyr' ? attacker.stats.will : Math.max(attacker.stats.agility || 1, attacker.stats.tech || 1));
  const hitChance = clamp(.15, .95, .62 + (weapon.accuracy || 0) * .02 + (primary - (target.evasion || 8)) * .025 + Number(context.accuracyBonus || 0) - Number(context.coverPenalty || 0));
  if (roll > hitChance) return { hit: false, critical: false, damage: 0, hp: target.hp, status: [...(target.status || [])], hitChance };
  const critical = roll < Math.min(.42, .05 + (attacker.stats.agility || 0) * .008 + (weapon.crit || 0));
  const base = Math.round((weapon.power + primary * .8) * (critical ? 1.6 : 1)) + ammo.damageMod;
  const armour = Math.max(0, (target.armour || 0) - ammo.armourIgnore - (weapon.damageType === 'wyr' ? Math.floor((target.armour || 0) / 2) : 0));
  const damage = Math.max(1, base - armour + Number(context.damageBonus || 0));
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
      armour: armour.dr + Number(mission.preparation?.armourBonus || 0), evasion: 8 + character.stats.agility + armour.evasion, ap: BALANCE.baseAp,
      missionAccuracyBonus: Number(mission.preparation?.accuracyBonus || 0),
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
  if ((next.map.terrain || []).some((entry) => entry.blocksMove && entry.x === destination.x && entry.y === destination.y)) throw new Error('Destination blocked by terrain');
  if ((next.map.cells || []).some((entry) => entry.open === false && entry.x === destination.x && entry.y === destination.y)) throw new Error('Destination outside the playable floor');
  if (next.units.some((entry) => entry.hp > 0 && entry.x === destination.x && entry.y === destination.y)) throw new Error('Tile occupied');
  if (!reachableTiles(next, unit, 2).some((entry) => entry.x === destination.x && entry.y === destination.y)) throw new Error('Destination blocked by terrain');
  unit.x = destination.x; unit.y = destination.y; unit.ap -= 1;
  next.lastAction = { type: 'move', actorId: unit.id, destination: { ...destination } };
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
  const shot = getTacticalContext(next, attacker, target);
  if (shot.blocked) throw new Error('Line of sight blocked');
  const result = resolveAttack(attacker, target, weapon, ammoId, roll, shot);
  attacker.ap -= weapon.ap;
  target.hp = result.hp; target.status = result.status;
  const coverNote = shot.coverPenalty ? ' through partial cover' : '';
  const positionNote = shot.attackerPosition ? ` from ${shot.attackerPosition.label.toLowerCase()}` : '';
  next.lastAction = { type: 'attack', actorId: attacker.id, targetId: target.id, hit: result.hit, damage: result.damage, critical: result.critical };
  next.log.push(result.hit ? `${attacker.name} hit ${target.name}${coverNote}${positionNote} for ${result.damage}${result.critical ? ' CRITICAL' : ''}.` : `${attacker.name} missed ${target.name}${coverNote}${positionNote}.`);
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
    let shot = getTacticalContext(next, enemy, target);
    if (distance(enemy, target) > weapon.range || shot.blocked) {
      const candidates = reachableTiles(next, enemy, 1).sort((a, b) => {
        const aShot = getTacticalContext(next, a, target); const bShot = getTacticalContext(next, b, target);
        return Number(aShot.blocked) - Number(bShot.blocked) || distance(a, target) - distance(b, target);
      });
      const candidate = candidates[0];
      if (candidate) { enemy.x = candidate.x; enemy.y = candidate.y; }
      shot = getTacticalContext(next, enemy, target);
    }
    if (distance(enemy, target) <= weapon.range && !shot.blocked) {
      const result = resolveAttack(enemy, target, weapon, 'standard', .25, shot);
      target.hp = result.hp; target.status = result.status;
      const coverNote = shot.coverPenalty ? ' through partial cover' : '';
      next.log.push(result.hit ? `${enemy.name} hit ${target.name}${coverNote} for ${result.damage}.` : `${enemy.name} missed ${target.name}${coverNote}.`);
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

export function takeAutoCombatStep(combat) {
  if (!combat || combat.result || combat.phase === 'complete') return { combat: clone(combat), action: { type: 'complete' } };
  if (combat.phase !== 'player') return { combat: clone(combat), action: { type: 'wait' } };
  const players = combat.units.filter((unit) => unit.team === 'player' && unit.hp > 0 && unit.ap >= BALANCE.moveAp);
  const enemies = combat.units.filter((unit) => unit.team === 'enemy' && unit.hp > 0);
  for (const player of players) {
    const ranges = getCombatRanges(combat, player.id);
    if (!ranges.attackUnitIds.length) continue;
    const target = [...enemies].filter((enemy) => ranges.attackUnitIds.includes(enemy.id)).sort((a, b) => a.hp - b.hp || distance(player, a) - distance(player, b))[0];
    const next = attackInCombat(combat, player.id, target.id, player.equipment?.ammo || 'standard', .28);
    return { combat: next, action: { ...next.lastAction } };
  }
  for (const player of players) {
    const ranges = getCombatRanges(combat, player.id);
    if (!ranges.moveTiles.length) continue;
    const tactical = combat.map.tacticalPositions || [];
    const destination = [...ranges.moveTiles].sort((a, b) => {
      const nearest = (tile) => Math.min(...enemies.map((enemy) => distance(tile, enemy)));
      const bonus = (tile) => tactical.find((position) => position.x === tile.x && position.y === tile.y)?.accuracyBonus || 0;
      return nearest(a) - nearest(b) || bonus(b) - bonus(a);
    })[0];
    const next = moveUnit(combat, player.id, destination);
    return { combat: next, action: { ...next.lastAction } };
  }
  const next = endPlayerTurn(combat);
  next.lastAction = { type: 'round', round: next.round };
  return { combat: next, action: { ...next.lastAction } };
}
