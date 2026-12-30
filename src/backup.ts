import { PLAN } from './logic/plan';
import { DEFAULTS, db, getSettings } from './db';
import type { BodyEntry, MobilityDay, Session, Settings, WeightEvent } from './types';

export interface Backup {
  app: 'workout-log';
  version: 1;
  createdAt: string;
  settings: Settings;
  sessions: Session[];
  body: BodyEntry[];
  mobility: MobilityDay[];
  weightEvents: WeightEvent[];
}

export async function makeBackup(): Promise<Backup> {
  return {
    app: 'workout-log', version: 1, createdAt: new Date().toISOString(),
    settings: await getSettings(),
    sessions: await db.sessions.toArray(),
    body: await db.body.toArray(),
    mobility: await db.mobility.toArray(),
    weightEvents: await db.weightEvents.toArray(),
  };
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown) => typeof x === 'string';
const n = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
const nn = (x: unknown) => x === null || n(x);
const list = (x: unknown, ok: (o: Obj) => boolean) => Array.isArray(x) && x.every((i) => isObj(i) && ok(i));

const okSet = (s: Obj) =>
  str(s.id) && ['normal', 'warmup', 'dropset', 'failure'].includes(s.type as string) && nn(s.weight) && nn(s.reps) && nn(s.left) && typeof s.done === 'boolean';
const okEntry = (e: Obj) =>
  str(e.id) && (e.slotId === null || str(e.slotId)) && str(e.name) && str(e.hevy) && str(e.muscle) && str(e.note) && list(e.sets, okSet) &&
  (e.target === undefined || (isObj(e.target) && ['sets', 'repMin', 'repMax', 'step', 'rest'].every((k) => n((e.target as Obj)[k])) && nn(e.target.weight)));
const okCardio = (c: unknown) =>
  c === null || (isObj(c) && ['treadmill', 'walking', 'cycling', 'elliptical'].includes(c.type as string) && ['minutes', 'km', 'avgHr', 'maxHr'].every((k) => nn(c[k])) && str(c.notes) && typeof c.done === 'boolean');
const okSession = (s: Obj) =>
  str(s.id) && str(s.title) && ['active', 'done'].includes(s.status as string) && [null, 'push', 'pull', 'legs', 'upper', 'lower'].includes(s.workoutId as string | null) &&
  n(s.start) && nn(s.end) && n(s.savedAt) && str(s.description) && Array.isArray(s.separate) && s.separate.every(str) && (s.mobility === undefined || (Array.isArray(s.mobility) && s.mobility.every(str))) && list(s.entries, okEntry) && okCardio(s.cardio);

const okSlot = (s: Obj) =>
  ['id', 'name', 'hevy', 'muscle', 'best'].every((k) => str(s[k])) && ['sets', 'repMin', 'repMax', 'step', 'rest'].every((k) => n(s[k])) && nn(s.start) &&
  ['group', 'pair', 'nextText'].every((k) => s[k] === undefined || str(s[k]));
const okPlan = (p: unknown) =>
  p === null || (isObj(p) && PLAN.rotation.every((k) => { const w = p[k]; return isObj(w) && str(w.title) && list(w.slots, okSlot) && (w.slots as unknown[]).length > 0; }));

/** Checks the whole file before anything is touched. Throws a readable error. */
export function parseBackup(text: string): Backup {
  let x: unknown;
  try {
    x = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!isObj(x) || x.app !== 'workout-log') throw new Error('This is not a Workout Log backup.');
  if (x.version !== 1) throw new Error(`Backup version ${String(x.version)} is not supported.`);
  const st = x.settings;
  if (!isObj(st) || !Object.entries(st).every(([k, v]) => {
    if (k === 'lastExportAt') return nn(v);
    if (k === 'planStart') return str(v) && /^\d{4}-\d{2}-\d{2}$/.test(v as string);
    if (k === 'plan') return okPlan(v);
    if (k === 'dismissedReviews') return Array.isArray(v) && v.every(n);
    return !(k in DEFAULTS) || typeof v === typeof DEFAULTS[k as keyof Settings];
  })) throw new Error('The settings in this backup are damaged.');
  if (!list(x.sessions, okSession)) throw new Error('The sessions in this backup are damaged.');
  if ((x.sessions as Session[]).filter((s) => s.status === 'active').length > 1) throw new Error('The sessions in this backup are damaged.');
  if (!list(x.body, (b) => str(b.id) && str(b.date) && str(b.time) && str(b.notes) && n(b.savedAt) && ['weight', 'waist', 'sys', 'dia', 'kneeL', 'kneeR', 'steps', 'sleep'].every((k) => nn(b[k])))) throw new Error('The body entries in this backup are damaged.');
  if (!list(x.mobility, (m) => str(m.date) && n(m.savedAt) && Array.isArray(m.done) && m.done.every(str))) throw new Error('The mobility days in this backup are damaged.');
  if (!list(x.weightEvents, (w) => str(w.id) && str(w.key) && n(w.at) && nn(w.weight) && n(w.step))) throw new Error('The weight changes in this backup are damaged.');
  return x as unknown as Backup;
}

export async function restoreBackup(b: Backup) {
  await db.transaction('rw', [db.sessions, db.body, db.mobility, db.weightEvents, db.kv], async () => {
    await Promise.all([db.sessions.clear(), db.body.clear(), db.mobility.clear(), db.weightEvents.clear(), db.kv.clear()]);
    await db.sessions.bulkPut(b.sessions);
    await db.body.bulkPut(b.body);
    await db.mobility.bulkPut(b.mobility);
    await db.weightEvents.bulkPut(b.weightEvents);
    await db.kv.put({ key: 'settings', value: { ...DEFAULTS, ...b.settings } });
  });
}

export async function eraseAll() {
  await db.transaction('rw', [db.sessions, db.body, db.mobility, db.weightEvents, db.kv], () =>
    Promise.all([db.sessions.clear(), db.body.clear(), db.mobility.clear(), db.weightEvents.clear(), db.kv.clear()]),
  );
}
