import type { Slot } from '../types';
import { moveUnit, units } from './session';

const alone = (slots: Slot[], ...ids: (string | undefined)[]) => slots.forEach((x) => { if (ids.includes(x.id)) delete x.pair; });
export const partnerOf = (slots: Slot[], id: string) => {
  const pair = slots.find((x) => x.id === id)?.pair;
  return pair ? slots.find((x) => x.pair === pair && x.id !== id) : undefined;
};

/** Adds or replaces one exercise of a workout, done on its own or alternating with `partner`. */
export function saveSlot(slots: Slot[], slot: Slot, partner: string | null) {
  const i = slots.findIndex((x) => x.id === slot.id);
  const old = partnerOf(slots, slot.id)?.id ?? null;
  const next = { ...slot };
  if (old) next.pair = slots[i].pair;
  else delete next.pair;
  if (i < 0) slots.push(next);
  else slots[i] = next;
  if (old === partner) return;
  alone(slots, slot.id, old ?? undefined);
  const other = slots.find((x) => x.id === partner);
  if (!other) return;
  alone(slots, partnerOf(slots, other.id)?.id, other.id);
  const letter = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((l) => !slots.some((x) => x.pair === l))!;
  next.pair = other.pair = letter;
  // The two stand next to each other, where the first of them was.
  slots.splice(0, slots.length, ...units({ entries: slots, separate: [] }).flatMap((u) => u.entries));
}

export function removeSlot(slots: Slot[], id: string) {
  alone(slots, partnerOf(slots, id)?.id);
  slots.splice(slots.findIndex((x) => x.id === id), 1);
}

/** One place up or down; a pair moves together. */
export function moveSlot(slots: Slot[], id: string, by: number) {
  const s = { entries: [...slots], separate: [] };
  moveUnit(s, units(s).findIndex((u) => u.entries.some((x) => x.id === id)), by);
  slots.splice(0, slots.length, ...s.entries);
}
