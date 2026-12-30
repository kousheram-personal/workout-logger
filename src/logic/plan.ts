import raw from '../plan.json';
import type { CardioType, Plan, Session, Slot, WorkoutKey } from '../types';
import { addDays, daysBetween, mondayOf, parseYmd, startOfDay } from './dates';

const slotsOf = (p: Plan) => p.rotation.flatMap((k) => p.workouts[k].slots);
const ORIGINAL = raw as unknown as Plan;
export const ORIGINAL_SLOTS: Slot[] = slotsOf(ORIGINAL);
/** The muscles on the body drawing. */
export const BODY_PARTS = [...new Set(ORIGINAL_SLOTS.map((s) => s.muscle))];

/* The plan in use. setPlan replaces all of these together, and every import sees the new values. */
export let PLAN: Plan;
export let ALL_SLOTS: Slot[];
export let SLOT: Record<string, Slot>;
export let MUSCLES: string[];
/** Working sets per muscle in all five workouts together. */
export let weekPlan: Record<string, number>;
/** Working sets per muscle in one planned workout. */
let PLANNED: Record<string, Record<string, number>>;

/** The user's own workouts, or null for the original plan. */
export function setPlan(workouts: Plan['workouts'] | null) {
  PLAN = workouts ? { ...ORIGINAL, workouts } : ORIGINAL;
  ALL_SLOTS = slotsOf(PLAN);
  SLOT = Object.fromEntries(ALL_SLOTS.map((s) => [s.id, s]));
  MUSCLES = BODY_PARTS.filter((m) => ALL_SLOTS.some((s) => s.muscle === m));
  PLANNED = {};
  weekPlan = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  for (const k of PLAN.rotation) {
    const m: Record<string, number> = (PLANNED[k] = {});
    for (const x of PLAN.workouts[k].slots) {
      m[x.muscle] = (m[x.muscle] ?? 0) + x.sets;
      if (x.muscle in weekPlan) weekPlan[x.muscle] += x.sets;
    }
  }
}
setPlan(null);

/** First plan slot with this exercise title, for muscle and display name. */
export const slotByHevy = (hevy: string) => ALL_SLOTS.find((s) => s.hevy === hevy) ?? ORIGINAL_SLOTS.find((s) => s.hevy === hevy);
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

/** Not shown in the app: only the exercise title used for cardio in the CSV file. */
export const cardioType = (workout: WorkoutKey, week: number): CardioType =>
  workout === 'legs' || workout === 'lower' || (workout === 'pull' && week <= 1) ? 'walking' : 'treadmill';
