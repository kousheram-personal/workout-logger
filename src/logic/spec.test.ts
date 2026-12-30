import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BodyEntry, MobilityDay, Session, WorkoutKey } from '../types';
import { ALL_SLOTS, PLAN, SLOW_JOG_NOTE, cardioFor, nextWorkout, week1Of, weightKey } from './plan';
import { applySession, startingWeights, suggest, workingWeights } from './progression';
import { createSession, lastTime, newSet, previousFor, swapEntry, units } from './session';
import { parseWorkoutCsv, splitNew, workoutCsv } from './csv';
import { ymd } from './dates';
import { heat, medalsOf, monthDays } from './stats';
import { exportOverdue, marksAfter, pickExport } from './export';

const at = (d: string, h = 7) => +new Date(`${d}T${String(h).padStart(2, '0')}:18:00`);
const HOUR = 3600000;
const fresh = (k: WorkoutKey, d: string) => createSession(k, at(d), startingWeights(), { end: at(d) + HOUR });
const entry = (s: Session, slot: string) => s.entries.find((e) => e.slotId === slot)!;
const work = (s: Session, slot: string) => entry(s, slot).sets.filter((x) => x.type !== 'warmup');
const fill = (s: Session, slot: string, reps: number) => work(s, slot).forEach((x) => Object.assign(x, { reps, done: true }));

describe('section 4', () => {
  it('the rotation is a full circle and a chosen workout moves it', () => {
    const order: WorkoutKey[] = ['push', 'pull', 'legs', 'upper', 'lower', 'push'];
    for (let i = 0; i < 5; i++) {
      const s = fresh(order[i], '2027-01-05');
      fill(s, s.entries[0].slotId!, 8);
      expect(nextWorkout([s])).toBe(order[i + 1]);
    }
  });
  it('the default start date gives the plan its own week 1', () => {
    expect(ymd(week1Of(PLAN.startDate))).toBe(PLAN.week1Start);
  });
  it('all working sets start at the same weight', () => {
    for (const k of PLAN.rotation) for (const e of fresh(k, '2027-01-05').entries) expect(new Set(e.sets.filter((x) => x.type !== 'warmup').map((x) => x.weight)).size).toBe(1);
  });
  it('every weighted slot goes up by its own step, together with its group and nothing else', () => {
    for (const k of PLAN.rotation) for (const slot of PLAN.workouts[k].slots) {
      if (slot.start === null) continue;
      const s = fresh(k, '2027-01-05');
      fill(s, slot.id, slot.repMax);
      const st = workingWeights([], [s]);
      for (const other of ALL_SLOTS) {
        const moved = other.id === slot.id || (!!slot.group && other.group === slot.group);
        expect(st[weightKey(other)].weight, `${slot.id} > ${other.id}`).toBe(moved ? other.start! + slot.step : other.start);
      }
    }
  });
  it('an extra set cannot replace a planned set left unticked', () => {
    const s = fresh('push', '2027-01-04');
    fill(s, 'push-bench', 10);
    work(s, 'push-bench')[1].done = false;
    entry(s, 'push-bench').sets.push(newSet({ weight: 45, reps: 10, done: true }));
    expect(applySession(s, startingWeights()).changes).toEqual([]);
    work(s, 'push-bench')[1].done = true;
    expect(applySession(s, startingWeights()).changes[0]).toMatchObject({ from: 45, to: 47.5 });
  });
  it('a suggestion changes no weight by itself and never suggests 0 kg', () => {
    const s = createSession('push', at('2027-01-04'), startingWeights());
    const bench = work(s, 'push-bench');
    Object.assign(bench[0], { reps: 4, done: true });
    expect(suggest(entry(s, 'push-bench'))).toEqual({ kind: 'less', weight: 42.5 });
    expect(bench.map((x) => x.weight)).toEqual([45, 45, 45]);
    bench[1].weight = bench[2].weight = 42.5;
    expect(suggest(entry(s, 'push-bench'))).toBeNull();
    s.status = 'done';
    expect(workingWeights([], [s])['push-bench'].weight).toBe(45);
    bench.forEach((x) => (x.weight = 2.5));
    expect(suggest(entry(s, 'push-bench'))).toBeNull();
  });
  it('push-ups have variants and no weight, also when swapped in', () => {
    const s = fresh('push', '2027-01-04');
    expect(work(s, 'push-pushup').map((x) => [x.variant, x.weight])).toEqual([['floor', null], ['band', null], ['band', null]]);
    const bench = entry(s, 'push-bench');
    swapEntry(bench, 'Push Up', { warm: [], work: [newSet({ weight: 20, reps: 5, done: true })], imported: true });
    expect(bench.sets.map((x) => [x.variant, x.weight])).toEqual([['band', null], ['band', null], ['band', null]]);
  });
});

it('a weight typed for a body-weight exercise is exported, and shown as last time', () => {
  const s = fresh('push', '2027-01-04');
  fill(s, 'push-pushup', 9);
  expect(lastTime(previousFor({ slotId: 'push-pushup', hevy: 'Push Up' }, [s], at('2027-01-11')))).toEqual({ weight: 'No weight', reps: '9, 9, 9 reps' });
  work(s, 'push-pushup').forEach((x) => (x.weight = 5));
  expect(workoutCsv([s])).toContain('"set 1 floor; set 2 band; set 3 band",0,"normal",5,9');
  expect(lastTime(previousFor({ slotId: 'push-pushup', hevy: 'Push Up' }, [s], at('2027-01-11')))!.weight).toBe('5 kg');
  expect(lastTime(null)).toBeNull();
});

it('section 5: the whole cardio table', () => {
  const row = (week: number, on: boolean) => PLAN.rotation.map((k) => cardioFor(k, week, on).title);
  expect(row(1, false)).toEqual(['Slow jog', 'Flat walk', 'Flat brisk walk', 'Slow jog', 'Flat brisk walk']);
  expect(row(2, false)).toEqual(['Slow jog', 'Slow jog', 'Flat brisk walk', 'Slow jog', 'Flat brisk walk']);
  expect(row(2, true)[3]).toBe('Intervals on bike or cross-trainer');
  expect(cardioFor('push', 1, false).detail).toBe('30 min, heart rate up to 135');
  expect(cardioFor('upper', 2, true).detail).toContain('155-165');
  expect(SLOW_JOG_NOTE).toBe('Slow jog until your home blood pressure average is known and below 135/85.');
  for (const k of PLAN.rotation) expect(cardioFor(k, 2, true).detail).toContain('30 min');
});

describe('section 6, workout CSV', () => {
  const titles = (csv: string) => [...new Set([...csv.matchAll(/","","([^"]+)"/g)].map((m) => m[1]))];
  it('lists exercises in the order done, late additions last', () => {
    const s = fresh('legs', '2027-01-06');
    fill(s, 'legs-hack', 8);
    fill(s, 'legs-legcurl', 8);
    fill(s, 'legs-calf', 8);
    work(s, 'legs-calf').forEach((x) => (x.doneAt = 1000));
    work(s, 'legs-hack').forEach((x) => (x.doneAt = 2000));
    expect(titles(workoutCsv([s]))).toEqual(['Standing Calf Raise (Machine)', 'Hack Squat (Machine)', 'Seated Leg Curl (Machine)']);
  });
  it('writes only ticked sets, numbered from 0', () => {
    const s = fresh('legs', '2027-01-06');
    fill(s, 'legs-hack', 8);
    work(s, 'legs-hack')[1].done = false;
    expect(workoutCsv([s]).split('\n').slice(1, -1).map((l) => l.split('"Hack Squat (Machine)",,"",')[1])).toEqual(['0,"normal",50,8,,,', '1,"normal",50,8,,,']);
  });
  it('writes assistance, all set types and all four cardio titles, and reads them back', () => {
    for (const [type, title] of [['treadmill', 'Treadmill'], ['walking', 'Walking'], ['cycling', 'Cycling'], ['elliptical', 'Elliptical Trainer']] as const) {
      const s = fresh('pull', '2027-01-05');
      fill(s, 'pull-pullup', 8);
      const sets = work(s, 'pull-pullup');
      sets[1].type = 'dropset';
      sets[2].type = 'failure';
      s.cardio = { type, minutes: 30, km: 2.5, avgHr: null, maxHr: 140, notes: '', done: true };
      const csv = workoutCsv([s]);
      expect(csv).toContain('"Pull Up (Assisted)",,"",0,"normal",40,8');
      expect(csv).toContain(`"${title}",,"max HR 140",0,"normal",,,2.5,1800,`);
      const [back] = parseWorkoutCsv(csv);
      expect(back.cardio).toEqual(s.cardio);
      expect(back.entries[0].sets.map((x) => x.type)).toEqual(['normal', 'dropset', 'failure', 'normal']);
      expect(back.entries[0].assisted).toBe(true);
    }
  });
  it('keeps a pair as a pair, and an ordinary note that looks like a variant', () => {
    const s = fresh('pull', '2027-01-05');
    fill(s, 'pull-facepull', 10);
    fill(s, 'pull-hammer', 10);
    entry(s, 'pull-facepull').note = 'set 2 band; slow';
    const [back] = parseWorkoutCsv(workoutCsv([s]));
    expect(units(back)).toHaveLength(1);
    expect(back.entries[0].note).toBe('set 2 band; slow');
    expect(back.entries[0].sets.some((x) => x.variant)).toBe(false);
  });
  it('explains a broken row', () => {
    const [header, row] = workoutCsv([Object.assign(fresh('push', '2027-01-04'), { cardio: { type: 'walking', minutes: 1, km: null, avgHr: null, maxHr: null, notes: '', done: true } })]).split('\n');
    expect(() => parseWorkoutCsv(`${header}\n${row.slice(0, 60)}"`)).toThrow(/Row 2/);
  });
});

describe('section 6, import', () => {
  it('feeds Previous but not the weights or the rotation, and skips by title and start time', () => {
    const old = fresh('push', '2026-12-20');
    fill(old, 'push-bench', 10);
    const imported = parseWorkoutCsv(workoutCsv([old]));
    expect(workingWeights([], imported)).toEqual(startingWeights());
    expect(nextWorkout(imported)).toBe('upper');
    expect(previousFor({ slotId: 'push-bench', hevy: 'Bench Press (Barbell)' }, imported, at('2027-01-04'))!.work).toHaveLength(3);
    expect(splitNew(imported, [{ ...old, title: 'Other' }]).fresh).toHaveLength(1);
    expect(splitNew(imported, [{ ...old, start: old.start + 60000 }]).fresh).toHaveLength(1);
    expect(splitNew(imported, [old]).duplicates).toBe(1);
  });
});

describe('section 6, export screen', () => {
  const now = at('2027-01-16', 12); // Saturday of week 2
  const s = (d: string, extra: Partial<Session> = {}) => {
    const x = fresh('push', d);
    fill(x, 'push-bench', 8);
    return { ...x, savedAt: at(d) + HOUR, ...extra };
  };
  const b = (date: string): BodyEntry => ({ id: date, date, time: '07:00', weight: 80, waist: null, sys: null, dia: null, bpWhen: 'morning', kneeL: null, kneeR: null, steps: null, sleep: null, notes: '', savedAt: at(date) });
  const mob: MobilityDay[] = [{ date: '2027-01-15', done: ['evening:openbook'], savedAt: at('2027-01-15') }, { date: '2027-01-14', done: [], savedAt: at('2027-01-14') }];
  const all = { sessions: [s('2026-12-20', { imported: true, savedAt: now }), s('2027-01-04'), s('2027-01-09'), s('2027-01-11'), s('2027-01-16')], body: [b('2027-01-10'), b('2027-01-12')], mobility: mob };
  const pick = (r: Parameters<typeof pickExport>[0], marks = { workoutsExportedTo: 0, bodyExportedTo: 0 }) => {
    const p = pickExport(r, now, all, marks, ['2027-01-09', '2027-01-12']);
    return { w: p.sessions.map((x) => ymd(x.start).slice(5)), b: p.body.map((x) => x.date.slice(5)), m: p.mobility.length, names: [p.workoutsName, p.bodyName] };
  };
  it('picks the right days and file names for every range', () => {
    expect(pick('week')).toEqual({ w: ['01-11', '01-16'], b: ['01-12'], m: 1, names: ['workouts_2027-01-11_to_2027-01-16.csv', 'body_2027-01-11_to_2027-01-16.csv'] });
    expect(pick('last')).toEqual({ w: ['01-04', '01-09'], b: ['01-10'], m: 0, names: ['workouts_2027-01-04_to_2027-01-10.csv', 'body_2027-01-04_to_2027-01-10.csv'] });
    expect(pick('custom')).toMatchObject({ w: ['01-09', '01-11'], b: ['01-10', '01-12'], names: ['workouts_2027-01-09_to_2027-01-12.csv', 'body_2027-01-09_to_2027-01-12.csv'] });
    expect(pick('all').w).toHaveLength(5);
    expect(pick('since', { workoutsExportedTo: at('2027-01-09', 12), bodyExportedTo: at('2027-01-11') })).toEqual({ w: ['01-11', '01-16'], b: ['01-12'], m: 1, names: ['workouts_2027-01-11_to_2027-01-16.csv', 'body_2027-01-12_to_2027-01-15.csv'] });
    expect(pick('since').w, 'imported history is left out').toEqual(['01-04', '01-09', '01-11', '01-16']);
  });
  it('moves the mark only for full ranges and only for the files exported', () => {
    expect(marksAfter('since', ['workouts'], 5)).toEqual({ lastExportAt: 5, workoutsExportedTo: 5 });
    expect(marksAfter('all', ['workouts', 'body'], 5)).toEqual({ lastExportAt: 5, workoutsExportedTo: 5, bodyExportedTo: 5 });
    expect(marksAfter('last', ['workouts', 'body'], 5)).toEqual({ lastExportAt: 5 });
  });
  it('reminds after more than 7 days', () => {
    expect(exportOverdue(at('2027-01-09'), all.sessions, now)).toBeNull();
    expect(exportOverdue(at('2027-01-08'), all.sessions, now)).toBe(8);
    expect(exportOverdue(at('2027-01-08'), [], now)).toBe(8);
    expect(exportOverdue(null, all.sessions, now)).toBe(12);
    expect(exportOverdue(null, [all.sessions[0]], now)).toBeNull();
  });
});

it('calendar, consistency grid and medals', () => {
  // January 2027 starts on a Friday.
  const jan = monthDays(2027, 0);
  expect(jan.slice(0, 4)).toEqual([null, null, null, null]);
  expect(jan.filter(Boolean)).toHaveLength(31);
  expect(monthDays(2028, 1).filter(Boolean)).toHaveLength(29);

  const s = fresh('push', '2027-01-04');
  expect(medalsOf([s]).size).toBe(0); // nothing ticked yet
  fill(s, 'push-bench', 10);
  s.status = 'done';
  expect([...medalsOf([s])]).toEqual(['firstWorkout', 'tonne1']); // 3 x 10 x 45 kg
  const grid = heat([s], at('2027-01-04'), 12);
  expect(grid).toHaveLength(12);
  expect(grid.flat().filter((d) => d.level)).toEqual([{ at: +new Date(2027, 0, 4), level: 4 }]);
});

it('there is a drawing for every exercise in the plan', () => {
  const art = readFileSync('src/art.tsx', 'utf8');
  for (const x of ALL_SLOTS) {
    const file = art.match(new RegExp(`'${x.hevy.replace(/[()]/g, '\\$&')}': '([a-z-]+)'`))?.[1];
    expect(file, x.hevy).toBeTruthy();
    expect(existsSync(`public/art/${file}.svg`) && existsSync(`public/art/${file}.webp`)).toBe(true);
  }
});
