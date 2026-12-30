import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import type { BodyEntry, MobilityDay, Session, Settings, WeightEvent } from './types';
import { PLAN } from './logic/plan';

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
  theme: 'dark', sound: true, vibration: true, keepAwake: false, planStart: PLAN.startDate, intervalsAllowed: false,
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
    await db.sessions.put(s);
    return out;
  });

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
