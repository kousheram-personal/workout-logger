import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { makeBackup, parseBackup, restoreBackup, eraseAll } from './backup';
import { changePlan, db, getSettings, mutate, saveSettings } from './db';
import { moveSlot, removeSlot, saveSlot } from './logic/edit';
import { PLAN, setPlan } from './logic/plan';
import { createSession } from './logic/session';
import { startingWeights, workingWeights } from './logic/progression';

it('backs up and restores everything', async () => {
  const s = createSession('push', Date.now(), startingWeights());
  await db.sessions.add(s);
  await db.weightEvents.add({ id: 'e', key: 'row', at: 1, weight: 55, step: 5 });
  await db.mobility.put({ date: '2027-01-04', done: ['before:ankle'], savedAt: 1 });
  await saveSettings({ sound: false });
  const before = await makeBackup();
  await eraseAll();
  expect(await db.sessions.count()).toBe(0);
  await restoreBackup(parseBackup(JSON.stringify(before)));
  expect({ ...(await makeBackup()), createdAt: '' }).toEqual({ ...before, createdAt: '' });
});

it('refuses damaged files', () => {
  expect(() => parseBackup('nope')).toThrow(/JSON/);
  expect(() => parseBackup('{"app":"other"}')).toThrow(/not a Workout Log/);
  const ok = { app: 'workout-log', version: 1, createdAt: '', settings: { intervalsAllowed: true }, sessions: [], body: [], mobility: [], weightEvents: [] };
  expect(() => parseBackup(JSON.stringify(ok))).not.toThrow();
  expect(() => parseBackup(JSON.stringify({ ...ok, sessions: [{ id: 1 }] }))).toThrow(/sessions/);
});

it('quick changes in a row are all kept', async () => {
  const s = createSession('pull', Date.now(), startingWeights());
  await db.sessions.put(s);
  await Promise.all(s.entries.map((e) => mutate(s.id, (x) => { x.entries.find((y) => y.id === e.id)!.note = 'n'; })));
  expect((await db.sessions.get(s.id))!.entries.every((e) => e.note === 'n')).toBe(true);
});

it('an edited session counts as new for the next export, an imported one does not', async () => {
  const s = { ...createSession('push', 1000, startingWeights(), { end: 2000 }), savedAt: 1 };
  await db.sessions.bulkPut([s, { ...s, id: 'old', imported: true }]);
  await mutate(s.id, (x) => { x.description = 'a'; });
  await mutate('old', (x) => { x.description = 'a'; });
  expect((await db.sessions.get(s.id))!.savedAt).toBeGreaterThan(1);
  expect((await db.sessions.get('old'))!.savedAt).toBe(1);
});

const kg = async () => workingWeights(await db.weightEvents.toArray(), await db.sessions.toArray());
/** A finished workout with every set of one exercise at these reps. */
const log = async (k: 'push' | 'legs', slot: string, reps: number, day: string) => {
  const s = createSession(k, +new Date(`${day}T07:00:00`), await kg(), { end: +new Date(`${day}T08:00:00`) });
  s.entries.find((e) => e.slotId === slot)!.sets.forEach((x) => Object.assign(x, { reps, done: true }));
  await db.sessions.put(s);
};

it('changing the plan never moves a weight or an old result by itself', async () => {
  await eraseAll();
  setPlan(null);
  await log('push', 'push-bench', 10, '2026-01-05');
  await log('legs', 'legs-legcurl', 12, '2026-01-06');
  expect((await kg())['push-bench'].weight).toBe(47.5);
  // Lower top reps, fewer sets, and an exercise removed whose weight is shared with Lower.
  await changePlan((p) => { Object.assign(p.push.slots[0], { repMin: 5, repMax: 8, sets: 5 }); removeSlot(p.legs.slots, 'legs-legcurl'); });
  expect(PLAN.workouts.legs.slots.map((x) => x.id)).not.toContain('legs-legcurl');
  expect([(await kg())['push-bench'].weight, (await kg()).legcurl.weight]).toEqual([47.5, 50]);
  const next = createSession('push', Date.now(), await kg());
  expect(next.entries[0].sets.map((x) => [x.weight, x.reps])).toEqual(Array(5).fill([47.5, 5]));
  // A new weight for one exercise, and back to the original plan with the weights kept.
  await changePlan(() => {}, { key: 'push-bench', weight: 52.5, step: 5 });
  await changePlan(() => null);
  expect((await getSettings()).plan).toBeNull();
  expect(PLAN.workouts.legs.slots.map((x) => x.id)).toContain('legs-legcurl');
  expect([(await kg())['push-bench'], (await kg()).legcurl.weight]).toEqual([{ weight: 52.5, step: 5 }, 50]);
});

it('a failed change leaves the plan as it was, and the plan is in the backup', async () => {
  await eraseAll();
  setPlan(null);
  await expect(changePlan(() => { throw new Error('no'); })).rejects.toThrow('no');
  expect(PLAN.workouts.push.slots).toHaveLength(5);
  await changePlan((p) => { p.push.slots.length = 2; });
  const b = JSON.stringify(await makeBackup());
  expect(parseBackup(b).settings.plan!.push.slots).toHaveLength(2);
  const bad = JSON.parse(b);
  bad.settings.plan.push.slots = [];
  expect(() => parseBackup(JSON.stringify(bad))).toThrow(/settings/);
  setPlan(null);
});

it('pairs, order and removal of exercises', () => {
  const p = structuredClone(PLAN.workouts.push.slots); // bench, push-up, shoulder, [lateral, pushdown]
  const names = () => p.map((x) => x.id.slice(5) + (x.pair ?? '')).join(' ');
  moveSlot(p, 'push-pushdown', -1);
  expect(names()).toBe('bench pushup lateralA pushdownA shoulder');
  saveSlot(p, p[0], 'push-pushdown');
  expect(names()).toBe('benchA pushdownA pushup lateral shoulder');
  saveSlot(p, { ...p[2], sets: 4 }, null);
  expect([names(), p[2].sets]).toEqual(['benchA pushdownA pushup lateral shoulder', 4]);
  saveSlot(p, p[2], 'push-shoulder');
  expect(names()).toBe('benchA pushdownA pushupB shoulderB lateral');
  removeSlot(p, 'push-bench');
  expect(names()).toBe('pushdown pushupB shoulderB lateral');
  saveSlot(p, p[1], null);
  expect(names()).toBe('pushdown pushup shoulder lateral');
});
