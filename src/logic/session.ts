import type { Entry, Session, SetRow, Slot, Variant, WorkoutKey } from '../types';
import { PLAN, cardioFor, isCompleted, planWeek, slotByHevy, weightKey } from './plan';
import type { WeightState } from './progression';

export const uid = () => crypto.randomUUID();

export const newSet = (p: Partial<SetRow> = {}): SetRow => ({
  id: uid(), type: 'normal', weight: null, reps: null, left: null, done: false, ...p,
});

function entryFor(slot: Slot, st: WeightState): Entry {
  const w = st[weightKey(slot)];
  const isPushup = slot.hevy === 'Push Up';
  const sets = slot.warmup.map(([weight, reps]) => newSet({ type: 'warmup', weight, reps }));
  for (let i = 1; i <= slot.sets; i++) {
    const floor = slot.floorSet === i;
    const variant: Variant | undefined = isPushup ? (floor ? 'floor' : 'band') : undefined;
    sets.push(newSet({ weight: w.weight, ...(variant && { variant }), ...(floor && { floor }) }));
  }
  return {
    id: uid(), slotId: slot.id, name: slot.name, hevy: slot.hevy, muscle: slot.muscle,
    ...(slot.assisted && { assisted: true }), ...(slot.pair && { pair: slot.pair }),
    target: { sets: slot.sets, repMin: slot.repMin, repMax: slot.repMax, weight: w.weight, step: w.step, rest: slot.rest },
    sets, note: '',
  };
}

export function createSession(
  workoutId: WorkoutKey,
  start: number,
  st: WeightState,
  opts: { planStart?: string; intervalsAllowed?: boolean; end?: number } = {},
): Session {
  const w = PLAN.workouts[workoutId];
  const plan = cardioFor(workoutId, planWeek(start, opts.planStart).week, !!opts.intervalsAllowed);
  return {
    id: uid(), workoutId, title: w.title, start,
    status: opts.end === undefined ? 'active' : 'done',
    end: opts.end ?? null,
    savedAt: Date.now(), description: '', separate: [],
    entries: w.slots.map((s) => entryFor(s, st)),
    cardio: { type: plan.type, minutes: 30, km: null, avgHr: null, maxHr: null, notes: '', done: false },
  };
}

/** Exercises as shown: a pair done together is one unit. */
export type Unit = { pair: string | null; entries: Entry[] };

export function units(s: Pick<Session, 'entries' | 'separate'>): Unit[] {
  const out: Unit[] = [];
  for (const e of s.entries) {
    if (e.pair && !s.separate.includes(e.pair)) {
      const u = out.find((x) => x.pair === e.pair);
      if (u) u.entries.push(e);
      else out.push({ pair: e.pair, entries: [e] });
    } else out.push({ pair: null, entries: [e] });
  }
  return out;
}

export function moveUnit(s: Session, index: number, by: number) {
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

/** Last time in two short parts for the small box: "45 kg" and "10, 9, 8 reps". */
export function lastTime(p: Previous | null): { weight: string; reps: string } | null {
  if (!p?.work.length) return null;
  const weights = [...new Set(p.work.flatMap((s) => (s.weight === null ? [] : [num(s.weight)])))];
  const reps = p.work.map((s) => s.reps ?? '-').join(', ');
  return { weight: weights.length ? `${weights.join(' / ')} kg` : 'No weight', reps: `${reps} reps` };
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
  e.sets = e.sets.filter((s) => s.type !== 'warmup').map((s) => newSet({ id: s.id, weight, ...(hevy === 'Push Up' && { variant: 'band' as const }) }));
}
