import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import type { BodyEntry, MobilityDay, Plan, Session, Settings, WeightEvent } from './types';
import { PLAN, setPlan } from './logic/plan';
import { workingWeights } from './logic/progression';
import { uid } from './logic/session';

export interface Rest {
  end: number;
  total: number;
  label: string;
  alerted: boolean;
}
type Kv = { key: 'settings'; value: Settings } | { key: 'rest'; value: Rest };

class AppDb extends Dexie {
  sessions!: Table<Session, string>;
  body!: Table<BodyEntry, string>;
  mobility!: Table<MobilityDay, string>;
  weightEvents!: Table<WeightEvent, string>;
  kv!: Table<Kv, string>;
  constructor() {
    // strict: a ticked set is on disk before the save counts as done, so a crash cannot lose it.
    super('workout-log', { chromeTransactionDurability: 'strict' });
    this.version(1).stores({ sessions: 'id, status, start', body: 'id, date', mobility: 'date', weightEvents: 'id, at', kv: 'key' });
  }
}
export const db = new AppDb();

export const DEFAULTS: Settings = {
  sound: true, vibration: true, keepAwake: false, planStart: PLAN.startDate,
  lastExportAt: null, workoutsExportedTo: 0, bodyExportedTo: 0, dismissedReviews: [], theme: 'charcoal', plan: null,
};

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings');
  return { ...DEFAULTS, ...(row?.value as Settings | undefined) };
}
export const saveSettings = (patch: Partial<Settings>) =>
  db.transaction('rw', db.kv, async () => {
    await db.kv.put({ key: 'settings', value: { ...(await getSettings()), ...patch } });
  });

/** Read, change and write one session in a single transaction, so quick taps never overwrite each other. */
export const mutate = <T>(id: string, fn: (s: Session) => T): Promise<T | undefined> =>
  db.transaction('rw', db.sessions, async () => {
    const s = await db.sessions.get(id);
    if (!s) return undefined;
    const out = fn(s);
    // An edited session belongs in the next "since last export", like edited body entries.
    if (s.status === 'done' && !s.imported) s.savedAt = Date.now();
    await db.sessions.put(s);
    return out;
  });

type Workouts = Plan['workouts'];
/**
 * Changes the plan. `fn` edits a copy, or returns the workouts to use (null: the original plan).
 * Working weights are replayed from the plan and the sessions, so a change of the plan could move them:
 * every weight that would move is written down as it was, and only `want` gets a new one.
 */
export async function changePlan(fn: (w: Workouts) => Workouts | null | void, want?: { key: string; weight: number | null; step: number }) {
  const old = PLAN.workouts;
  try {
    await db.transaction('rw', [db.kv, db.weightEvents, db.sessions], async () => {
      const settings = await getSettings();
      const events = await db.weightEvents.toArray();
      const sessions = await db.sessions.toArray();
      setPlan(settings.plan);
      const before = workingWeights(events, sessions);
      const copy = structuredClone(PLAN.workouts);
      const out = fn(copy);
      const plan = out === undefined ? copy : out;
      setPlan(plan);
      const after = workingWeights(events, sessions);
      const at = Math.max(Date.now(), ...events.map((e) => e.at + 1));
      for (const key of Object.keys(after)) {
        const w = want?.key === key ? want : before[key];
        if (w && (w.weight !== after[key].weight || w.step !== after[key].step)) await db.weightEvents.add({ id: uid(), key, at, weight: w.weight, step: w.step });
      }
      await db.kv.put({ key: 'settings', value: { ...settings, plan } });
    });
  } catch (e) {
    setPlan(old);
    throw e;
  }
}

export const setRest = (r: Rest | null) => (r ? db.kv.put({ key: 'rest', value: r }) : db.kv.delete('rest'));

export const useSettings = () => useLiveQuery(getSettings, []);
export const useSessions = () => useLiveQuery(() => db.sessions.toArray(), []);
export const useWeightEvents = () => useLiveQuery(() => db.weightEvents.toArray(), []);
export const useRest = () => useLiveQuery(async () => ((await db.kv.get('rest'))?.value as Rest | undefined) ?? null, []);

async function setMobility(date: string, key: string, on: boolean) {
  const day = await db.mobility.get(date);
  const done = (day?.done ?? []).filter((x) => x !== key);
  await db.mobility.put({ date, done: on ? [...done, key] : done, savedAt: Date.now() });
}

export const toggleMobility = (date: string, key: string) =>
  db.transaction('rw', db.mobility, async () => setMobility(date, key, !(await db.mobility.get(date))?.done.includes(key)));

/** A tick inside a workout: it belongs to that workout, and is noted for the day as well. */
export const toggleWorkoutMobility = (id: string, date: string, key: string) =>
  db.transaction('rw', db.sessions, db.mobility, async () => {
    const on = await mutate(id, (s) => {
      const had = !!s.mobility?.includes(key);
      s.mobility = had ? s.mobility!.filter((x) => x !== key) : [...(s.mobility ?? []), key];
      return !had;
    });
    if (on !== undefined) await setMobility(date, key, on);
  });
