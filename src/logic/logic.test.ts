import { describe, expect, it } from 'vitest';
import type { Session, WorkoutKey } from '../types';
import { SLOW_JOG_NOTE, cardioFor, dayKind, intervalPhases, nextWorkout, planWeek, reviewDue, targetLeft } from './plan';
import { applySession, lighter, startingWeights, suggest, workingWeights } from './progression';
import { createSession, newSet, previousFor, setOrder, units, describeSets } from './session';
import { bestOf, bodyAverages, exerciseSeries, personalBests, volume, weeklySets, workingSets } from './stats';
import { WORKOUT_HEADER, bodyCsv, parseWorkoutCsv, splitNew, workoutCsv } from './csv';
import { mondayOf } from './dates';

const at = (d: string, h = 7) => +new Date(`${d}T${String(h).padStart(2, '0')}:18:00`);
const HOUR = 3600000;

/** A finished session; `log` gives [weight, reps] for the working sets of some slots. */
function done(k: WorkoutKey, date: string, log: Record<string, [number | null, number][]> = {}, history: Session[] = []): Session {
  const s = createSession(k, at(date), workingWeights([], history, at(date)), { end: at(date) + HOUR });
  if (!Object.keys(log).length) s.cardio!.done = true;
  for (const [slot, sets] of Object.entries(log)) {
    const work = s.entries.find((e) => e.slotId === slot)!.sets.filter((x) => x.type !== 'warmup');
    sets.forEach(([weight, reps], i) => Object.assign(work[i], { weight, reps, done: true }));
  }
  return s;
}
const weightsAfter = (...s: Session[]) => workingWeights([], s);

describe('rotation', () => {
  it('1. starts with Upper, then Lower, then Push', () => {
    const h: Session[] = [];
    expect(nextWorkout(h)).toBe('upper');
    h.push(done('upper', '2027-01-01'));
    expect(nextWorkout(h)).toBe('lower');
    h.push(done('lower', '2027-01-02'));
    expect(nextWorkout(h)).toBe('push');
  });
  it('2. a missed day moves everything on by one', () => {
    const h = [done('push', '2027-01-04'), done('pull', '2027-01-05')];
    expect(nextWorkout(h)).toBe('legs');
    expect(dayKind(h, at('2027-01-07'))).toBe('train');
  });
  it('ignores imported, unfinished and empty sessions', () => {
    const empty = createSession('push', at('2027-01-05'), startingWeights(), { end: at('2027-01-05') });
    const imported = { ...done('push', '2027-01-06'), imported: true };
    const active = createSession('push', at('2027-01-07'), startingWeights());
    expect(nextWorkout([empty, imported, active])).toBe('upper');
  });
  it('offers an optional day after five workouts and rest on Sunday', () => {
    const h = (['push', 'pull', 'legs', 'upper', 'lower'] as const).map((k, i) => done(k, `2027-01-0${4 + i}`));
    expect(dayKind(h, at('2027-01-09'))).toBe('optional');
    expect(dayKind(h.slice(1), at('2027-01-09'))).toBe('train');
    expect(dayKind(h, at('2027-01-10'))).toBe('rest');
    expect(dayKind(h, at('2027-01-11'))).toBe('train');
  });
});

describe('plan week', () => {
  it('has starter days, 12 weeks and target effort', () => {
    expect(planWeek(at('2026-12-31')).phase).toBe('before');
    expect(planWeek(at('2027-01-03'))).toMatchObject({ week: 1, phase: 'starter' });
    expect(planWeek(at('2027-01-04')).label).toBe('Week 1 of 12');
    expect(planWeek(at('2027-01-11')).week).toBe(2);
    expect(planWeek(at('2027-03-28')).week).toBe(12);
    expect(planWeek(at('2027-03-29')).phase).toBe('after');
    expect([1, 2, 3, 4, 9].map(targetLeft)).toEqual(['2-3', '1-2', '1', '1-2', '1-2']);
  });
  it('reminds to review at the end of weeks 3, 8 and 12', () => {
    const due = (d: string, dismissed: number[] = []) => reviewDue(at(d), '2027-01-01', dismissed);
    expect(due('2027-01-22')).toBeNull();
    expect(due('2027-01-23')).toBe(3);
    expect(due('2027-01-23', [3])).toBeNull();
    expect(due('2027-02-27')).toBe(8);
    expect(due('2027-03-27')).toBe(12);
  });
});

describe('progression', () => {
  it('3. bench press goes up only when every set reaches the top', () => {
    expect(weightsAfter(done('push', '2027-01-04', { 'push-bench': [[45, 10], [45, 10], [45, 10]] }))['push-bench'].weight).toBe(47.5);
    expect(weightsAfter(done('push', '2027-01-04', { 'push-bench': [[45, 10], [45, 9], [45, 8]] }))['push-bench'].weight).toBe(45);
    expect(weightsAfter(done('push', '2027-01-04', { 'push-bench': [[45, 10], [45, 10]] }))['push-bench'].weight).toBe(45);
    expect(weightsAfter(done('push', '2027-01-04', { 'push-bench': [[45, 10], [45, 10], [42.5, 10]] }))['push-bench'].weight).toBe(45);
  });
  it('4. assistance goes down on Pull and leaves Upper alone', () => {
    const st = weightsAfter(done('pull', '2027-01-05', { 'pull-pullup': [[40, 8], [40, 8], [40, 8], [40, 8]] }));
    expect(st['pull-pullup'].weight).toBe(35);
    expect(st['upper-pullup'].weight).toBe(45);
  });
  it('assistance never goes below 0 and more assistance does not count', () => {
    const s = done('pull', '2027-01-05', { 'pull-pullup': [[0, 8], [0, 8], [0, 8], [0, 8]] });
    const st = startingWeights();
    st['pull-pullup'].weight = 3;
    applySession(s, st);
    expect(st['pull-pullup'].weight).toBe(0);
    expect(weightsAfter(done('pull', '2027-01-05', { 'pull-pullup': [[45, 8], [40, 8], [40, 8], [40, 8]] }))['pull-pullup'].weight).toBe(40);
  });
  it('5. leg curl on Legs raises Lower too', () => {
    const legs = done('legs', '2027-01-06', { 'legs-legcurl': [[45, 12], [45, 12], [45, 12]] });
    const lower = createSession('lower', at('2027-01-08'), weightsAfter(legs));
    const curl = lower.entries.find((e) => e.slotId === 'lower-legcurl')!;
    expect(curl.target!.weight).toBe(50);
    expect(curl.sets.filter((x) => x.type === 'normal').map((x) => x.weight)).toEqual([50, 50, 50]);
  });
  it('6. warm-ups never count', () => {
    const s = done('push', '2027-01-04', { 'push-bench': [[45, 10], [45, 10]] });
    const bench = s.entries[0];
    bench.sets.filter((x) => x.type === 'warmup').forEach((x) => Object.assign(x, { weight: 100, reps: 20, done: true }));
    expect(weightsAfter(s)['push-bench'].weight).toBe(45);
    expect(volume(s)).toBe(900);
    expect(workingSets(s)).toBe(2);
    expect(weeklySets([s], +mondayOf(s.start))).toEqual([{ muscle: 'Chest', sets: 2 }]);
    expect(bestOf('Bench Press (Barbell)', [s]).weight!.weight).toBe(45);
  });
  it('7. the floor push-up set never blocks progression', () => {
    const run = (a: number, b: number, c: number) => applySession(done('push', '2027-01-04', { 'push-pushup': [[null, a], [null, b], [null, c]] }), startingWeights());
    expect(run(3, 12, 12).messages).toEqual([{ name: 'Push-up', text: 'Use a lighter band or a lower bar' }]);
    expect(run(3, 12, 11).messages).toEqual([]);
  });
  it('shows the message for body-weight work', () => {
    const s = done('lower', '2027-01-08', { 'lower-legraise': [[null, 15], [null, 15]] });
    expect(applySession(s, startingWeights()).messages[0].text).toBe('Use slower reps');
  });
  it('replays manual changes in time order and ignores swaps', () => {
    const s = done('push', '2027-01-04', { 'push-bench': [[45, 10], [45, 10], [45, 10]] });
    const ev = [{ id: 'x', key: 'push-bench', at: at('2027-01-06'), weight: 40, step: 5 }];
    expect(workingWeights(ev, [s])['push-bench']).toEqual({ weight: 40, step: 5 });
    s.entries[0].swapped = true;
    expect(workingWeights([], [s])['push-bench'].weight).toBe(45);
  });
});

describe('suggestions', () => {
  const first = (k: WorkoutKey, slot: string, p: object) => {
    const e = createSession(k, at('2027-01-05'), startingWeights()).entries.find((x) => x.slotId === slot)!;
    Object.assign(e.sets.find((x) => x.type === 'normal')!, { done: true }, p);
    return suggest(e);
  };
  it('goes lighter below the rep range', () => {
    expect(first('push', 'push-bench', { reps: 5 })).toEqual({ kind: 'less', weight: 42.5 });
    expect(first('pull', 'pull-pullup', { reps: 5 })).toEqual({ kind: 'less', weight: 45 });
    expect(first('push', 'push-bench', { reps: 6 })).toBeNull();
    expect([45, 50, 100, 120, 5].map(lighter)).toEqual([42.5, 47.5, 92.5, 110, 2.5]);
  });
  it('goes heavier with 4+ reps left', () => {
    expect(first('push', 'push-bench', { reps: 10, left: 4 })).toEqual({ kind: 'more', weight: 47.5 });
    expect(first('pull', 'pull-pullup', { reps: 8, left: 4 })).toEqual({ kind: 'more', weight: 35 });
    expect(first('push', 'push-bench', { reps: 10, left: 3 })).toBeNull();
  });
});

describe('cardio', () => {
  it('8. Upper is a slow jog until intervals are allowed', () => {
    expect(cardioFor('upper', 2, false)).toMatchObject({ kind: 'jog', note: SLOW_JOG_NOTE });
    expect(cardioFor('upper', 1, true)).toMatchObject({ kind: 'intervals', rounds: 3 });
    expect(cardioFor('upper', 2, true).rounds).toBe(4);
  });
  it('changes Pull from a walk to a jog in week 2', () => {
    expect(cardioFor('pull', 1, true).kind).toBe('walk');
    expect(cardioFor('pull', 2, true).kind).toBe('jog');
  });
  it('makes intervals of exactly 30 minutes', () => {
    for (const r of [3, 4]) {
      const p = intervalPhases(r);
      expect(p.at(-1)!.end).toBe(1800);
      expect(p.filter((x) => x.name === 'Hard')).toHaveLength(r);
      p.slice(1).forEach((x, i) => expect(x.start).toBe(p[i].end));
    }
  });
});

describe('session', () => {
  it('alternates paired sets and can separate them', () => {
    const s = createSession('upper', at('2027-01-07'), startingWeights());
    const u = units(s);
    expect(u.map((x) => x.pair)).toEqual(['A', null, 'B', 'C']);
    expect(setOrder(u[0]).map((o) => (o.set.type === 'warmup' ? 'w' : '') + (o.entry === u[0].entries[0] ? 1 : 2))).toEqual(['w1', 'w2', '1', '2', '1', '2', '1', '2']);
    s.separate = ['A'];
    expect(units(s)).toHaveLength(5);
  });
  it('Previous uses the slot first, then imported history', () => {
    const imported: Session = { ...done('pull', '2026-12-20', { 'pull-pullup': [[35, 9]] }), imported: true, workoutId: null };
    imported.entries.forEach((e) => (e.slotId = null));
    const pull = done('pull', '2027-01-05', { 'pull-pullup': [[40, 8], [40, 7]] });
    const now = at('2027-01-20');
    const look = (slotId: string, h: Session[]) => previousFor({ slotId, hevy: 'Pull Up (Assisted)' }, h, now);
    expect(describeSets(look('pull-pullup', [imported, pull])!.work)).toBe('40 x 8, 7');
    expect(describeSets(look('upper-pullup', [imported, pull])!.work)).toBe('35 x 9');
    expect(look('upper-pullup', [pull])).toBeNull();
  });
});

describe('stats', () => {
  it('less assistance is a personal best, without 1RM or volume', () => {
    const a = done('pull', '2027-01-05', { 'pull-pullup': [[40, 8]] });
    const b = done('pull', '2027-01-12', { 'pull-pullup': [[35, 6]] });
    const c = done('pull', '2027-01-19', { 'pull-pullup': [[45, 10]] });
    expect(personalBests(b, [a, b, c])[0].text).toBe('Least assistance: 35 kg x 6');
    expect(personalBests(c, [a, b, c])).toEqual([]);
    const s = exerciseSeries('Pull Up (Assisted)', [a, b, c]);
    expect(s.top.map((p) => p.value)).toEqual([40, 35, 45]);
    expect([s.oneRm, s.volume]).toEqual([[], []]);
  });
  it('uses Epley for 1RM', () => {
    expect(bestOf('Bench Press (Barbell)', [done('push', '2027-01-04', { 'push-bench': [[45, 10]] })]).oneRm!.value).toBeCloseTo(60);
  });
  it('averages blood pressure only from 3 days on', () => {
    const e = (date: string, weight: number | null, sys: number | null) => ({ id: date + sys, date, time: '07:00', weight, waist: null, sys, dia: sys && 80, bpWhen: 'morning' as const, kneeL: null, kneeR: null, steps: null, sleep: null, notes: '', savedAt: 1 });
    const two = [e('2027-01-04', 80, 120), e('2027-01-04', null, 130), e('2027-01-05', 81, 122)];
    expect(bodyAverages(two, '2027-01-06')).toMatchObject({ weight: 80.5, bp: null, bpDays: 2 });
    expect(bodyAverages([...two, e('2027-01-06', null, 128)], '2027-01-06').bp!.sys).toBe(125);
    expect(bodyAverages([e('2026-12-30', 90, null), ...two], '2027-01-06').weight).toBe(80.5);
  });
});

describe('CSV', () => {
  const full = () => {
    const s = createSession('push', at('2027-01-04'), startingWeights(), { end: at('2027-01-04', 8) });
    s.description = 'Good, "strong" day\nline two';
    s.entries.forEach((e, i) => {
      e.sets.forEach((x, j) => Object.assign(x, { reps: x.reps ?? 9 + j, left: x.type === 'warmup' ? null : j % 5, done: true, doneAt: at('2027-01-04') + i * 1000 + j }));
    });
    s.entries[0].note = 'Pins at 4, "low"\nfelt fine; ok';
    s.entries[1].note = 'elbows in';
    s.cardio = { type: 'treadmill', minutes: 30, km: 3.2, avgHr: 128, maxHr: 135, notes: 'easy, flat', done: true };
    return s;
  };
  const facts = (s: Session) => ({
    title: s.title, start: s.start, end: s.end, description: s.description, cardio: s.cardio,
    entries: s.entries.map((e) => ({ hevy: e.hevy, note: e.note, sets: e.sets.map((x) => [x.type, x.weight, x.reps, x.left, x.variant]) })),
  });

  it('10. writes the exact header and row format', () => {
    expect(WORKOUT_HEADER).toBe('"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"');
    const s = done('push', '2027-01-04', { 'push-bench': [[45, 9]] });
    s.entries[0].sets[0].done = true;
    s.entries[0].sets[2].left = 2;
    expect(workoutCsv([s]).split('\n').slice(0, 3)).toEqual([
      WORKOUT_HEADER,
      '"Push","4 Jan 2027, 07:18","4 Jan 2027, 08:18","","Bench Press (Barbell)",,"",0,"warmup",20,10,,,',
      '"Push","4 Jan 2027, 07:18","4 Jan 2027, 08:18","","Bench Press (Barbell)",,"",1,"normal",45,9,,,8',
    ]);
  });
  it('9. survives a round trip without duplicates', () => {
    const s = full();
    const csv = workoutCsv([s]);
    const back = parseWorkoutCsv(csv);
    expect(back.map(facts)).toEqual([facts(s)]);
    expect(splitNew(back, [s])).toEqual({ fresh: [], duplicates: 1 });
    expect(workoutCsv(back)).toBe(csv);
  });
  it('exports push-up variants, supersets, 4+ and cardio as specified', () => {
    const rows = workoutCsv([full()]);
    expect(rows).toContain('"Push Up",,"set 1 floor; set 2 band; set 3 band; elbows in",0,"normal",,9,,,10');
    expect(rows).toMatch(/"Lateral Raise \(Cable\)",0,/);
    expect(rows).toMatch(/"Triceps Pushdown",0,/);
    expect(rows).toContain('"Treadmill",,"avg HR 128; max HR 135; easy, flat",0,"normal",,,3.2,1800,');
    const s = done('push', '2027-01-04', { 'push-bench': [[45, 9]] });
    s.entries[0].sets[2].left = 4;
    expect(workoutCsv([s])).toMatch(/45,9,,,6\n/);
    s.separate = ['A'];
    expect(workoutCsv([s])).not.toMatch(/\(Cable\)",0,/);
  });
  it('puts the newest session first and reads Windows line ends', () => {
    const csv = workoutCsv([done('push', '2027-01-04', { 'push-bench': [[45, 9]] }), done('pull', '2027-01-05', { 'pull-row': [[50, 9]] })]);
    const back = parseWorkoutCsv('\uFEFF' + csv.replace(/\n/g, '\r\n'));
    expect(back.map((s) => s.title)).toEqual(['Pull', 'Push']);
  });
  it('refuses other files', () => {
    expect(() => parseWorkoutCsv('a,b\n1,2')).toThrow(/header/);
    expect(() => parseWorkoutCsv(`${WORKOUT_HEADER}\n"Push","nope","","","X",,"",0,"normal",1,1,,,`)).toThrow(/Row 2/);
  });
  it('writes the body CSV with mobility', () => {
    const e = { id: 'a', date: '2027-01-04', time: '07:00', weight: 80.4, waist: null, sys: 121, dia: 79, bpWhen: 'morning' as const, kneeL: 9, kneeR: 9.5, steps: null, sleep: 7.5, notes: 'a, "b"', savedAt: 1 };
    const csv = bodyCsv([e], [{ date: '2027-01-04', done: ['before:ankle', 'saturday:ankle', 'evening:wideleg'], savedAt: 1 }, { date: '2027-01-05', done: ['before:ankle'], savedAt: 1 }]);
    expect(csv.split('\n')).toEqual([
      'date,time,weight_kg,waist_cm,systolic,diastolic,knee_to_wall_left_cm,knee_to_wall_right_cm,steps,sleep_hours,mobility_done,notes',
      '2027-01-04,07:00,80.4,,121,79,9,9.5,,7.5,ankle;wideleg,"a, ""b"""',
      '2027-01-05,,,,,,,,,,ankle,',
      '',
    ]);
  });
});

it('new sets start empty', () => expect(newSet()).toMatchObject({ type: 'normal', reps: null, done: false }));
