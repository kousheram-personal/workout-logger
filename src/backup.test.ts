import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { makeBackup, parseBackup, restoreBackup, eraseAll } from './backup';
import { db, getSettings, mutate, saveSettings, setIntervalsAllowed } from './db';
import { createSession } from './logic/session';
import { startingWeights } from './logic/progression';

it('backs up and restores everything', async () => {
  const s = createSession('push', Date.now(), startingWeights());
  await db.sessions.add(s);
  await db.weightEvents.add({ id: 'e', key: 'row', at: 1, weight: 55, step: 5 });
  await db.mobility.put({ date: '2027-01-04', done: ['before:ankle'], savedAt: 1 });
  await saveSettings({ theme: 'light', intervalsAllowed: true });
  const before = await makeBackup();
  await eraseAll();
  expect(await db.sessions.count()).toBe(0);
  await restoreBackup(parseBackup(JSON.stringify(before)));
  expect({ ...(await makeBackup()), createdAt: '' }).toEqual({ ...before, createdAt: '' });
});

it('refuses damaged files', () => {
  expect(() => parseBackup('nope')).toThrow(/JSON/);
  expect(() => parseBackup('{"app":"other"}')).toThrow(/not a Workout Log/);
  const ok = { app: 'workout-log', version: 1, createdAt: '', settings: {}, sessions: [], body: [], mobility: [], weightEvents: [] };
  expect(() => parseBackup(JSON.stringify(ok))).not.toThrow();
  expect(() => parseBackup(JSON.stringify({ ...ok, sessions: [{ id: 1 }] }))).toThrow(/sessions/);
});

it('quick changes in a row are all kept', async () => {
  const s = createSession('pull', Date.now(), startingWeights());
  await db.sessions.put(s);
  await Promise.all(s.entries.map((e) => mutate(s.id, (x) => { x.entries.find((y) => y.id === e.id)!.note = 'n'; })));
  expect((await db.sessions.get(s.id))!.entries.every((e) => e.note === 'n')).toBe(true);
});

it('intervals are off until the user turns them on, and a running Upper follows the switch', async () => {
  await eraseAll();
  expect((await getSettings()).intervalsAllowed).toBe(false);
  const s = createSession('upper', +new Date('2027-01-14T07:00:00'), startingWeights());
  await db.sessions.put(s);
  await setIntervalsAllowed(true);
  expect((await db.sessions.get(s.id))!.cardio!.type).toBe('cycling');
  await setIntervalsAllowed(false);
  expect((await db.sessions.get(s.id))!.cardio!.type).toBe('treadmill');
});

it('an edited session counts as new for the next export, an imported one does not', async () => {
  const s = { ...createSession('push', 1000, startingWeights(), { end: 2000 }), savedAt: 1 };
  await db.sessions.bulkPut([s, { ...s, id: 'old', imported: true }]);
  await mutate(s.id, (x) => { x.description = 'a'; });
  await mutate('old', (x) => { x.description = 'a'; });
  expect((await db.sessions.get(s.id))!.savedAt).toBeGreaterThan(1);
  expect((await db.sessions.get('old'))!.savedAt).toBe(1);
});
