import type { Entry, Session, SetRow } from '../types';
import { addDays, startOfDay } from './dates';
import { isCompleted, slotByHevy } from './plan';

export const isWorking = (s: SetRow) => s.done && s.type !== 'warmup';
export const workingSets = (s: Session) => s.entries.reduce((n, e) => n + e.sets.filter(isWorking).length, 0);
export const e1rm = (w: number, reps: number) => w * (1 + reps / 30);
export const isAssisted = (e: Entry) => !!e.assisted || !!slotByHevy(e.hevy)?.assisted;

export const entryVolume = (e: Entry) =>
  isAssisted(e) ? 0 : e.sets.filter(isWorking).reduce((n, s) => n + (s.weight ?? 0) * (s.reps ?? 0), 0);
export const volume = (s: Session) => s.entries.reduce((n, e) => n + entryVolume(e), 0);

export interface Best {
  /** Heaviest weight, or least assistance. */
  weight: { weight: number; reps: number; at: number } | null;
  oneRm: { value: number; weight: number; reps: number; at: number } | null;
  /** Most reps without weight (floor push-ups left out). */
  reps: { reps: number; at: number } | null;
}

export function bestOf(hevy: string, sessions: Session[]): Best {
  const b: Best = { weight: null, oneRm: null, reps: null };
  for (const s of sessions) {
    if (!isCompleted(s)) continue;
    for (const e of s.entries) {
      if (e.hevy !== hevy) continue;
      const assisted = isAssisted(e);
      for (const x of e.sets) {
        if (!isWorking(x) || !x.reps) continue;
        if (x.weight === null) {
          if (x.variant !== 'floor' && (!b.reps || x.reps > b.reps.reps)) b.reps = { reps: x.reps, at: s.start };
          continue;
        }
        const w = b.weight;
        const better = !w || (assisted ? x.weight < w.weight : x.weight > w.weight) || (x.weight === w.weight && x.reps > w.reps);
        if (better) b.weight = { weight: x.weight, reps: x.reps, at: s.start };
        if (!assisted) {
          const value = e1rm(x.weight, x.reps);
          if (!b.oneRm || value > b.oneRm.value) b.oneRm = { value, weight: x.weight, reps: x.reps, at: s.start };
        }
      }
    }
  }
  return b;
}

export interface Pb {
  name: string;
  text: string;
}
const r1 = (n: number) => String(Math.round(n * 10) / 10);

/** Personal bests in this session against everything before it. A first-ever exercise is not a best. */
export function personalBests(session: Session, sessions: Session[]): Pb[] {
  const before = sessions.filter((s) => s.id !== session.id && s.start < session.start);
  const out: Pb[] = [];
  for (const hevy of new Set(session.entries.map((e) => e.hevy))) {
    const now = bestOf(hevy, [{ ...session, status: 'done' }]);
    const old = bestOf(hevy, before);
    const entry = session.entries.find((e) => e.hevy === hevy)!;
    const name = entry.name;
    if (now.weight && old.weight) {
      const a = now.weight;
      const o = old.weight;
      if (isAssisted(entry)) {
        if (a.weight < o.weight) out.push({ name, text: `Least assistance: ${r1(a.weight)} kg x ${a.reps}` });
        else if (a.weight === o.weight && a.reps > o.reps) out.push({ name, text: `Most reps at ${r1(a.weight)} kg assistance: ${a.reps}` });
      } else if (a.weight > o.weight) out.push({ name, text: `Heaviest set: ${r1(a.weight)} kg x ${a.reps}` });
    }
    if (now.oneRm && old.oneRm && now.oneRm.value > old.oneRm.value + 1e-9)
      out.push({ name, text: `Estimated 1RM: ${r1(now.oneRm.value)} kg` });
    if (now.reps && old.reps && now.reps.reps > old.reps.reps) out.push({ name, text: `Most reps: ${now.reps.reps}` });
  }
  return out;
}

export interface Point {
  at: number;
  value: number;
}

export function exerciseSeries(hevy: string, sessions: Session[]): { top: Point[]; oneRm: Point[]; volume: Point[]; reps: Point[] } {
  const out = { top: [] as Point[], oneRm: [] as Point[], volume: [] as Point[], reps: [] as Point[] };
  for (const s of [...sessions].filter(isCompleted).sort((a, b) => a.start - b.start)) {
    const b = bestOf(hevy, [s]);
    if (b.weight) out.top.push({ at: s.start, value: b.weight.weight });
    if (b.oneRm) out.oneRm.push({ at: s.start, value: b.oneRm.value });
    if (b.reps) out.reps.push({ at: s.start, value: b.reps.reps });
    const v = s.entries.filter((e) => e.hevy === hevy).reduce((n, e) => n + entryVolume(e), 0);
    if (v > 0) out.volume.push({ at: s.start, value: v });
  }
  return out;
}

/** Working sets per muscle, each exercise counted for its main muscle only. */
export function musclesOf(sessions: Session[]): Record<string, number> {
  const m: Record<string, number> = {};
  for (const s of sessions) {
    if (!isCompleted(s)) continue;
    for (const e of s.entries) {
      const n = e.sets.filter((x) => isWorking(x) && x.reps !== null).length;
      if (n) m[e.muscle] = (m[e.muscle] ?? 0) + n;
    }
  }
  return m;
}

export function weeklySets(sessions: Session[], monday: number): { muscle: string; sets: number }[] {
  const to = +addDays(monday, 7);
  return Object.entries(musclesOf(sessions.filter((s) => s.start >= monday && s.start < to)))
    .map(([muscle, sets]) => ({ muscle, sets }))
    .sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
}

/** Sets logged per calendar day, for the last weeks up to this one. Cardio on its own counts as one. */
export function heat(sessions: Session[], monday: number, weeks: number): { at: number; level: number }[][] {
  const day: Record<number, number> = {};
  for (const s of sessions) if (isCompleted(s)) {
    const k = +startOfDay(s.start);
    day[k] = (day[k] ?? 0) + Math.max(1, workingSets(s));
  }
  const max = Math.max(1, ...Object.values(day));
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const at = +addDays(monday, (w - weeks + 1) * 7 + d);
    return { at, level: day[at] ? 1 + Math.round((day[at] / max) * 3) : 0 };
  }));
}

/** Weeks of one month, Monday first; null pads the edges. */
export function monthDays(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const pad = (first.getDay() + 6) % 7;
  return [...Array<null>(pad).fill(null), ...Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => new Date(year, month, i + 1))];
}

export const MEDALS = [
  ['firstWorkout', 'First workout'], ['firstRecord', 'First record'], ['workouts10', '10 workouts'], ['tonne1', '1 tonne lifted'],
  ['sets100', '100 sets'], ['hours10', '10 hours'], ['tonnes10', '10 tonnes lifted'], ['workouts50', '50 workouts'],
  ['hours50', '50 hours'], ['workouts100', '100 workouts'], ['tonnes100', '100 tonnes lifted'], ['sets1000', '1,000 sets'],
] as const;

export function medalsOf(sessions: Session[]): Set<string> {
  const all = sessions.filter(isCompleted);
  const n = all.length;
  const sets = all.reduce((x, s) => x + workingSets(s), 0);
  const kg = all.reduce((x, s) => x + volume(s), 0);
  const h = all.reduce((x, s) => x + Math.max(0, (s.end ?? s.start) - s.start), 0) / 3600000;
  const won: Record<(typeof MEDALS)[number][0], boolean> = {
    firstWorkout: n >= 1, workouts10: n >= 10, workouts50: n >= 50, workouts100: n >= 100,
    tonne1: kg >= 1000, tonnes10: kg >= 10000, tonnes100: kg >= 100000,
    sets100: sets >= 100, sets1000: sets >= 1000, hours10: h >= 10, hours50: h >= 50,
    firstRecord: all.some((s) => personalBests(s, all).length > 0),
  };
  return new Set(MEDALS.map((m) => m[0]).filter((m) => won[m]));
}
