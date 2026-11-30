const SLOT_COUNT = 12;
const PREFIX = 'neon-covenant-save-';

export function createSaveSlots() { return Array.from({ length: SLOT_COUNT }, () => null); }
export function encodeSave(game) { return JSON.stringify({ schemaVersion: 1, game }); }
export function decodeSave(raw) {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.schemaVersion !== 1 || !parsed.game) return { ok: false, error: 'Unsupported save' };
    return { ok: true, game: parsed.game };
  } catch (error) { return { ok: false, error: 'Save unreadable' }; }
}

export function loadSlots(storage = localStorage) {
  return Array.from({ length: SLOT_COUNT }, (_, index) => {
    const raw = storage.getItem(`${PREFIX}${index + 1}`);
    if (!raw) return null;
    const decoded = decodeSave(raw);
    return decoded.ok ? decoded.game : { unreadable: true, slot: index + 1 };
  });
}

export function findFirstEmptySlot(storage = localStorage) {
  for (let slot = 1; slot <= SLOT_COUNT; slot += 1) {
    if (!storage.getItem(`${PREFIX}${slot}`)) return slot;
  }
  return null;
}

export function saveSlot(slot, game, storage = localStorage) {
  if (slot < 1 || slot > SLOT_COUNT) throw new Error('Invalid save slot');
  const key = `${PREFIX}${slot}`; const temp = `${key}-temp`; const payload = encodeSave(game);
  storage.setItem(temp, payload);
  storage.setItem(key, storage.getItem(temp));
  storage.removeItem(temp);
  return true;
}

export function deleteSlot(slot, storage = localStorage) { storage.removeItem(`${PREFIX}${slot}`); }
