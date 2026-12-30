import type { Entry, Session, SetRow, Slot, Variant, WorkoutKey } from '../types';
import { PLAN, cardioType, isCompleted, planWeek, slotByHevy, weightKey } from './plan';
import type { WeightState } from './progression';

export const uid = () => crypto.randomUUID();

export const newSet = (p: Partial<SetRow> = {}): SetRow => ({
  id: uid(), type: 'normal', weight: null, reps: null, left: null, done: false, ...p,
});

/** Reps filled in before you start: the lowest of the range, or 10 without a range. Floor push-ups are 3-4. */
export const defaultReps = (e: Pick<Entry, 'target'>, r?: Pick<SetRow, 'floor'>) => (r?.floor ? 3 : (e.target?.repMin ?? 10));

function entryFor(slot: Slot, st: WeightState): Entry {
  const w = st[weightKey(slot)];
  const isPushup = slot.hevy === 'Push Up';
  const target = { sets: slot.sets, repMin: slot.repMin, repMax: slot.repMax, weight: w.weight, step: w.step, rest: slot.rest };
  const sets: SetRow[] = [];
  for (let i = 1; i <= slot.sets; i++) {
    const floor = slot.floorSet === i;
    const variant: Variant | undefined = isPushup ? (floor ? 'floor' : 'band') : undefined;
    sets.push(newSet({ weight: w.weight, reps: defaultReps({ target }, { floor }), ...(variant && { variant }), ...(floor && { floor }) }));
  }
  return {
    id: uid(), slotId: slot.id, name: slot.name, hevy: slot.hevy, muscle: slot.muscle,
    ...(slot.assisted && { assisted: true }), ...(slot.pair && { pair: slot.pair }),
    target,
    sets, note: '',
  };
}

export function createSession(
  workoutId: WorkoutKey,
  start: number,
  st: WeightState,
  opts: { planStart?: string; end?: number } = {},
): Session {
  const w = PLAN.workouts[workoutId];
  return {
    id: uid(), workoutId, title: w.title, start,
    status: opts.end === undefined ? 'active' : 'done',
    end: opts.end ?? null,
    savedAt: Date.now(), description: '', separate: [],
    entries: w.slots.map((s) => entryFor(s, st)),
    cardio: { type: cardioType(workoutId, planWeek(start, opts.planStart).week), minutes: 30, km: null, avgHr: null, maxHr: null, notes: '', done: false },
  };
}

/** Exercises as shown: a pair done together is one unit. */
type UnitOf<T> = { pair: string | null; entries: T[] };
export type Unit = UnitOf<Entry>;
type Paired = { pair?: string };

export function units<T extends Paired>(s: { entries: T[]; separate: string[] }): UnitOf<T>[] {
  const out: UnitOf<T>[] = [];
  for (const e of s.entries) {
    if (e.pair && !s.separate.includes(e.pair)) {
      const u = out.find((x) => x.pair === e.pair);
      if (u) u.entries.push(e);
      else out.push({ pair: e.pair, entries: [e] });
    } else out.push({ pair: null, entries: [e] });
  }
  return out;
}

export function moveUnit<T extends Paired>(s: { entries: T[]; separate: string[] }, index: number, by: number) {
  const u = units(s);
  const to = index + by;
  if (to < 0 || to >= u.length) return;
  [u[index], u[to]] = [u[to], u[index]];
  s.entries = u.flatMap((x) => x.entries);
}

/** Warm-ups of both, then one set of the first, one of the second, and so on. */
export function setOrder(u: Unit): { entry: Entry; set: SetRow }[] {
  const lists = u.entries.filter((e) => !e.skipped).map((e) => ({
    warm: e.sets.filter((s) => s.type === 'warmup').map((set) => ({ entry: e, set })),
    work: e.sets.filter((s) => s.type !== 'warmup').map((set) => ({ entry: e, set })),
  }));
  const out = lists.flatMap((l) => l.warm);
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.work.length)); i++) for (const l of lists) if (l.work[i]) out.push(l.work[i]);
  return out;
}

export interface Previous {
  warm: SetRow[];
  work: SetRow[];
  imported: boolean;
}

/** Last time in this slot; else the newest imported session with the same exercise. */
export function previousFor(e: Pick<Entry, 'slotId' | 'hevy' | 'swapped'>, sessions: Session[], before: number, exceptId?: string): Previous | null {
  const slotId = e.swapped ? null : e.slotId;
  let best: { s: Session; e: Entry; rank: number } | null = null;
  for (const s of sessions) {
    if (s.id === exceptId || s.start >= before || !isCompleted(s)) continue;
    for (const x of s.entries) {
      if (!x.sets.some((r) => r.done && r.type !== 'warmup')) continue;
      const sameSlot = !!slotId && !s.imported && x.slotId === slotId && !x.swapped;
      // Without a slot of its own (swapped or imported exercise) any session with that exercise will do.
      const sameName = x.hevy === e.hevy && (s.imported || !slotId);
      const rank = sameSlot ? 2 : sameName ? 1 : 0;
      if (rank && (!best || rank > best.rank || (rank === best.rank && s.start > best.s.start))) best = { s, e: x, rank };
    }
  }
  if (!best) return null;
  const done = best.e.sets.filter((r) => r.done);
  return { warm: done.filter((r) => r.type === 'warmup'), work: done.filter((r) => r.type !== 'warmup'), imported: !!best.s.imported };
}

export const num = (n: number) => String(Math.round(n * 100) / 100);

/** "45 x 9, 8, 7", or "45 x 9, 42.5 x 8" when the weight changed. */
export function describeSets(sets: SetRow[]): string {
  let out = '';
  let w: number | null | undefined;
  for (const s of sets) {
    const reps = s.reps ?? (s.secs ? `${Math.round(s.secs / 60)} min` : '-');
    out += (out ? ', ' : '') + (s.weight !== null && s.weight !== w ? `${num(s.weight)} x ${reps}` : `${reps}`);
    w = s.weight;
  }
  return out;
}

export function swapEntry(e: Entry, hevy: string, prev: Previous | null) {
  const slot = slotByHevy(hevy);
  const weight = hevy === 'Push Up' ? null : (prev?.work[0]?.weight ?? null);
  e.swapped = true;
  e.hevy = hevy;
  e.name = slot?.name ?? hevy;
  e.muscle = slot?.muscle ?? 'Other';
  if (slot?.assisted) e.assisted = true;
  else delete e.assisted;
  if (e.target) e.target = { ...e.target, weight, step: 0 };
  e.sets = e.sets.filter((s) => s.type !== 'warmup').map((s) => newSet({ id: s.id, weight, reps: defaultReps(e), ...(hevy === 'Push Up' && { variant: 'band' as const }) }));
}
