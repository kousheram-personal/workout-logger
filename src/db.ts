import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import type { BodyEntry, MobilityDay, Session, Settings, WeightEvent } from './types';
import { PLAN, cardioFor, planWeek } from './logic/plan';

export interface Rest {
  end: number;
  total: number;
  label: string;
  alerted: boolean;
}
export interface IntervalRun {
  sessionId: string;
  rounds: number;
  /** Moves forward when resuming, so elapsed = now - start. */
  start: number;
  pausedAt: number | null;
}
type Kv = { key: 'settings'; value: Settings } | { key: 'rest'; value: Rest } | { key: 'interval'; value: IntervalRun };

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
  look: 'glass', sound: true, vibration: true, keepAwake: false, planStart: PLAN.startDate, intervalsAllowed: false,
  lastExportAt: null, workoutsExportedTo: 0, bodyExportedTo: 0, dismissedReviews: [],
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

/** The blood pressure switch. A running Upper workout follows it, so its cardio is not exported as the wrong type. */
export async function setIntervalsAllowed(on: boolean) {
  await saveSettings({ intervalsAllowed: on });
  const { planStart } = await getSettings();
  const s = await db.sessions.where('status').equals('active').first();
  if (s?.workoutId !== 'upper') return;
  await mutate(s.id, (x) => {
    if (x.cardio && !x.cardio.done) x.cardio.type = cardioFor('upper', planWeek(x.start, planStart).week, on).type;
  });
}

export const setRest = (r: Rest | null) => (r ? db.kv.put({ key: 'rest', value: r }) : db.kv.delete('rest'));
export const setIntervalRun = (r: IntervalRun | null) => (r ? db.kv.put({ key: 'interval', value: r }) : db.kv.delete('interval'));

export const useSettings = () => useLiveQuery(getSettings, []);
export const useSessions = () => useLiveQuery(() => db.sessions.toArray(), []);
export const useWeightEvents = () => useLiveQuery(() => db.weightEvents.toArray(), []);
export const useRest = () => useLiveQuery(async () => ((await db.kv.get('rest'))?.value as Rest | undefined) ?? null, []);
export const useIntervalRun = () => useLiveQuery(async () => ((await db.kv.get('interval'))?.value as IntervalRun | undefined) ?? null, []);

export async function toggleMobility(date: string, key: string) {
  await db.transaction('rw', db.mobility, async () => {
    const day = (await db.mobility.get(date)) ?? { date, done: [], savedAt: 0 };
    const done = day.done.includes(key) ? day.done.filter((x) => x !== key) : [...day.done, key];
    await db.mobility.put({ date, done, savedAt: Date.now() });
  });
}
