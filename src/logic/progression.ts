import type { Entry, Session, SetRow, Slot, WeightEvent } from '../types';
import { ALL_SLOTS, SLOT, isCompleted, weightKey } from './plan';

export interface Working {
  weight: number | null;
  step: number;
}
export type WeightState = Record<string, Working>;

export interface Change {
  key: string;
  name: string;
  from: number;
  to: number;
  assisted: boolean;
}
export interface Outcome {
  changes: Change[];
  messages: { name: string; text: string }[];
}

export function startingWeights(): WeightState {
  const st: WeightState = {};
  for (const s of ALL_SLOTS) st[weightKey(s)] ??= { weight: s.start, step: s.step };
  return st;
}

/** Working sets that count for progression: no warm-ups, dropsets or floor push-ups. */
const countable = (e: Entry) => e.sets.filter((s) => !s.floor && (s.type === 'normal' || s.type === 'failure'));

export function reachedTop(slot: Slot, entry: Entry, working: number | null): boolean {
  const need = slot.sets - (slot.floorSet ? 1 : 0);
  // The first sets of the slot are the planned ones: an extra set cannot stand in for one left unticked.
  const sets = countable(entry).slice(0, need);
  if (sets.length < need) return false;
  const weightOk = (s: SetRow) =>
    working === null || (s.weight !== null && (slot.assisted ? s.weight <= working : s.weight >= working));
  return sets.every((s) => s.done && (s.reps ?? 0) >= slot.repMax && weightOk(s));
}

/** What a finished session does to the working weights in `st` (which it updates). */
export function applySession(session: Session, st: WeightState): Outcome {
  const out: Outcome = { changes: [], messages: [] };
  if (session.imported) return out;
  for (const e of session.entries) {
    const slot = e.slotId && !e.swapped ? SLOT[e.slotId] : undefined;
    if (!slot) continue;
    const key = weightKey(slot);
    const cur = st[key];
    if (!reachedTop(slot, e, cur.weight)) continue;
    if (cur.weight === null || cur.step === 0) {
      if (slot.nextText) out.messages.push({ name: slot.name, text: slot.nextText });
      continue;
    }
    const to = Math.max(0, cur.weight + cur.step);
    if (to === cur.weight) continue;
    out.changes.push({ key, name: slot.name, from: cur.weight, to, assisted: !!slot.assisted });
    st[key] = { ...cur, weight: to };
  }
  return out;
}

/**
 * Working weights are never stored: they are replayed from the plan's starting
 * weights, the user's manual edits and the finished sessions, in time order.
 * Editing, deleting or restoring a session therefore always gives a correct weight.
 */
export function workingWeights(events: WeightEvent[], sessions: Session[], before = Infinity): WeightState {
  const st = startingWeights();
  const items: { at: number; run: () => void }[] = [];
  for (const s of sessions) if (isCompleted(s) && !s.imported) items.push({ at: s.end ?? s.start, run: () => applySession(s, st) });
  for (const ev of events) if (st[ev.key]) items.push({ at: ev.at, run: () => (st[ev.key] = { weight: ev.weight, step: ev.step }) });
  items
    .filter((i) => i.at < before)
    .sort((a, b) => a.at - b.at)
    .forEach((i) => i.run());
  return st;
}

/** 5-10% less, on a 2.5 kg grid. Light weights where no such step exists drop one 2.5 kg step. */
export function lighter(w: number): number {
  const target = Math.round((w * 0.925) / 2.5) * 2.5;
  return Math.max(0, target < w ? target : w - 2.5);
}

export interface Suggestion {
  kind: 'less' | 'more';
  weight: number;
}

/** Suggestion for the sets still to do, from the last working set ticked. */
export function suggest(e: Entry): Suggestion | null {
  if (!e.target || e.skipped) return null;
  const work = countable(e);
  const i = work.findIndex((s) => !s.done);
  if (i < 1) return null;
  const last = work[i - 1];
  const next = work[i];
  if (last.weight === null || last.reps === null) return null;
  const nextW = next.weight ?? last.weight;
  if (last.reps < e.target.repMin) {
    const weight = e.assisted ? last.weight + 5 : lighter(last.weight);
    const already = e.assisted ? nextW >= weight : nextW <= weight;
    return already || weight <= 0 ? null : { kind: 'less', weight };
  }
  if ((last.left ?? 0) >= 4 && e.target.step !== 0) {
    const weight = Math.max(0, last.weight + e.target.step);
    const already = e.assisted ? nextW <= weight : nextW >= weight;
    return already ? null : { kind: 'more', weight };
  }
  return null;
}
