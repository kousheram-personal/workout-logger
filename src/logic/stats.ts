import type { BodyEntry, Entry, Session, SetRow } from '../types';
import { addDays, parseYmd, ymd } from './dates';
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

export function weeklySets(sessions: Session[], monday: number): { muscle: string; sets: number }[] {
  const to = +addDays(monday, 7);
  const m = new Map<string, number>();
  for (const s of sessions) {
    if (!isCompleted(s) || s.start < monday || s.start >= to) continue;
    for (const e of s.entries) {
      const n = e.sets.filter((x) => isWorking(x) && x.reps !== null).length;
      if (n) m.set(e.muscle, (m.get(e.muscle) ?? 0) + n);
    }
  }
  return [...m].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
}

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

/** Averages over the 7 days ending on `day`. Blood pressure needs readings on at least 3 days. */
export function bodyAverages(entries: BodyEntry[], day: string) {
  const from = ymd(addDays(parseYmd(day), -6));
  const last7 = entries.filter((e) => e.date >= from && e.date <= day);
  const w = last7.flatMap((e) => (e.weight === null ? [] : [e.weight]));
  const bp = last7.filter((e) => e.sys !== null && e.dia !== null);
  const bpDays = new Set(bp.map((e) => e.date)).size;
  return {
    weight: w.length ? mean(w) : null,
    bpDays,
    bp: bpDays >= 3 ? { sys: mean(bp.map((e) => e.sys!)), dia: mean(bp.map((e) => e.dia!)) } : null,
  };
}
