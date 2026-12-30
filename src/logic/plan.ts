import raw from '../plan.json';
import type { CardioType, Plan, Session, Slot, WorkoutKey } from '../types';
import { addDays, daysBetween, mondayOf, parseYmd, startOfDay } from './dates';

export const PLAN = raw as unknown as Plan;
export const ALL_SLOTS: Slot[] = PLAN.rotation.flatMap((k) => PLAN.workouts[k].slots);
export const SLOT: Record<string, Slot> = Object.fromEntries(ALL_SLOTS.map((s) => [s.id, s]));
/** First plan slot with this exercise title, for muscle and display name. */
export const slotByHevy = (hevy: string) => ALL_SLOTS.find((s) => s.hevy === hevy);
export const MUSCLES = [...new Set(ALL_SLOTS.map((s) => s.muscle))];
/** Working sets per muscle in one planned workout. */
const PLANNED = Object.fromEntries(PLAN.rotation.map((k) => {
  const m: Record<string, number> = {};
  for (const x of PLAN.workouts[k].slots) m[x.muscle] = (m[x.muscle] ?? 0) + x.sets;
  return [k, m];
}));
export const plannedSets = (k: WorkoutKey) => PLANNED[k];
export const weightKey = (s: Slot) => s.group ?? s.id;

/** Finished, with something actually logged in it. */
export function isCompleted(s: Session): boolean {
  return s.status === 'done' && (!!s.cardio?.done || s.entries.some((e) => e.sets.some((x) => x.done)));
}

const isPlanSession = (s: Session) => isCompleted(s) && !s.imported && !!s.workoutId;

export function nextWorkout(sessions: Session[]): WorkoutKey {
  let last: Session | null = null;
  for (const s of sessions) if (isPlanSession(s) && (!last || s.start > last.start)) last = s;
  if (!last) return PLAN.firstWorkout;
  const i = PLAN.rotation.indexOf(last.workoutId!);
  return PLAN.rotation[(i + 1) % PLAN.rotation.length];
}

/** Plan workouts finished in the Monday-Sunday week around `now`. */
export function doneThisWeek(sessions: Session[], now: number): Session[] {
  const from = +mondayOf(now);
  const to = +addDays(from, 7);
  return sessions.filter((s) => isPlanSession(s) && s.start >= from && s.start < to);
}

export type DayKind = 'train' | 'optional' | 'rest';

export function dayKind(sessions: Session[], now: number): DayKind {
  if (new Date(now).getDay() === 0) return 'rest';
  return doneThisWeek(sessions, now).length >= 5 ? 'optional' : 'train';
}

export interface PlanWeek {
  /** 1 for the starter days as well. */
  week: number;
  phase: 'before' | 'starter' | 'week' | 'after';
  label: string;
}

export function week1Of(planStart: string): Date {
  const start = parseYmd(planStart);
  const monday = mondayOf(start);
  return +monday < +start ? addDays(monday, 7) : monday;
}

export function planWeek(now: number, planStart: string = PLAN.startDate): PlanWeek {
  const today = startOfDay(now);
  const w1 = week1Of(planStart);
  if (+today < +parseYmd(planStart)) return { week: 1, phase: 'before', label: 'Not started' };
  if (+today < +w1) return { week: 1, phase: 'starter', label: 'Starter' };
  const week = Math.floor(daysBetween(w1, today) / 7) + 1;
  return week > 12 ? { week, phase: 'after', label: `Week ${week}` } : { week, phase: 'week', label: `Week ${week} of 12` };
}

export const targetLeft = (week: number) => (week <= 1 ? '2-3' : week === 2 ? '1-2' : week === 3 ? '1' : '1-2');

/** Review reminder from the Saturday that ends weeks 3, 8 and 12 until the end of the following week. */
export function reviewDue(now: number, planStart: string, dismissed: number[]): number | null {
  const day = daysBetween(week1Of(planStart), now);
  for (const w of [12, 8, 3]) {
    const saturday = w * 7 - 2;
    if (day >= saturday && day < saturday + 9 && !dismissed.includes(w)) return w;
  }
  return null;
}

export interface CardioPlan {
  kind: 'jog' | 'walk' | 'intervals';
  title: string;
  detail: string;
  type: CardioType;
  note?: string;
  rounds?: number;
}

export const SLOW_JOG_NOTE = 'Slow jog until your home blood pressure average is known and below 135/85.';

export function cardioFor(workout: WorkoutKey, week: number, intervalsAllowed: boolean): CardioPlan {
  const jog: CardioPlan = { kind: 'jog', title: 'Slow jog', detail: '30 min, heart rate up to 135', type: 'treadmill' };
  const walk = (title: string): CardioPlan => ({ kind: 'walk', title, detail: '30 min', type: 'walking' });
  switch (workout) {
    case 'push':
      return jog;
    case 'pull':
      return week <= 1 ? walk('Flat walk') : jog;
    case 'legs':
    case 'lower':
      return walk('Flat brisk walk');
    case 'upper': {
      if (!intervalsAllowed) return { ...jog, note: SLOW_JOG_NOTE };
      const rounds = week <= 1 ? 3 : 4;
      return {
        kind: 'intervals',
        title: 'Intervals on bike or cross-trainer',
        detail: `30 min, ${rounds} rounds. Hard parts at heart rate 155-165`,
        type: 'cycling',
        rounds,
      };
    }
  }
}

export interface Phase {
  name: 'Easy' | 'Hard';
  round: number | null;
  start: number;
  end: number;
}

export function intervalPhases(rounds: number): Phase[] {
  const out: Phase[] = [{ name: 'Easy', round: null, start: 0, end: 300 }];
  let t = 300;
  for (let r = 1; r <= rounds; r++) {
    out.push({ name: 'Hard', round: r, start: t, end: t + 180 }, { name: 'Easy', round: r, start: t + 180, end: t + 360 });
    t += 360;
  }
  if (t < 1800) out.push({ name: 'Easy', round: null, start: t, end: 1800 });
  return out;
}
