import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Ctx } from '../App';
import type { BodyEntry } from '../types';
import { db } from '../db';
import { LineChart } from '../Chart';
import { ALL_SLOTS, isCompleted, slotByHevy } from '../logic/plan';
import { bestOf, exerciseSeries, weeklySets, type Point } from '../logic/stats';
import { addDays, fmtDayYear, fmtShort, mondayOf, parseYmd } from '../logic/dates';
import { num } from '../logic/session';
import { Head, Icon, Seg } from '../ui';
import { Overview } from './Overview';

export function Progress({ sessions }: Ctx) {
  const [tab, setTab] = useState<'all' | 'ex' | 'sets' | 'body'>('all');
  const measured = useLiveQuery(() => db.body.count(), []) ?? 0;
  return (
    <div>
      <Head title="Progress" />
      <Seg label="View" value={tab} onChange={setTab} options={[{ v: 'all', t: 'Overview' }, { v: 'ex', t: 'Exercises' }, { v: 'sets', t: 'Weekly sets' }, ...(measured ? [{ v: 'body' as const, t: 'Body' }] : [])]} />
      {tab === 'all' ? <Overview sessions={sessions} /> : tab === 'ex' ? <Exercises sessions={sessions} /> : tab === 'sets' ? <Sets sessions={sessions} /> : <BodyCharts />}
    </div>
  );
}

function Exercises({ sessions }: Pick<Ctx, 'sessions'>) {
  const names = useMemo(() => {
    const plan = [...new Set(ALL_SLOTS.map((s) => s.hevy))];
    const other = [...new Set(sessions.filter(isCompleted).flatMap((s) => s.entries.filter((e) => e.sets.some((x) => x.done)).map((e) => e.hevy)))].filter((x) => !plan.includes(x)).sort();
    return { plan, other };
  }, [sessions]);
  const [hevy, setHevy] = useState(names.plan[0]);
  const series = useMemo(() => exerciseSeries(hevy, sessions), [hevy, sessions]);
  const best = useMemo(() => bestOf(hevy, sessions), [hevy, sessions]);
  const slot = slotByHevy(hevy);
  const assisted = !!slot?.assisted;
  const empty = !series.top.length && !series.reps.length;
  return (
    <>
      <label className="field">Exercise
        <select value={hevy} onChange={(e) => setHevy(e.target.value)}>
          <optgroup label="Plan">{names.plan.map((n) => <option key={n} value={n}>{slotByHevy(n)!.name}</option>)}</optgroup>
          {names.other.length > 0 && <optgroup label="Other">{names.other.map((n) => <option key={n}>{n}</option>)}</optgroup>}
        </select>
      </label>
      {empty ? <p className="empty">Nothing logged for this exercise yet.{slot?.best && ` Best before this plan: ${slot.best}.`}</p> : (
        <>
          <dl className="stats">
            {best.weight && <div><dt>{assisted ? 'Least assistance' : 'Heaviest set'}</dt><dd>{num(best.weight.weight)} kg x {best.weight.reps}<small>{fmtShort(best.weight.at)}</small></dd></div>}
            {best.oneRm && <div><dt>Best estimated 1RM</dt><dd>{best.oneRm.value.toFixed(1)} kg<small>{fmtShort(best.oneRm.at)}</small></dd></div>}
            {best.reps && <div><dt>Most reps</dt><dd>{best.reps.reps}<small>{fmtShort(best.reps.at)}</small></dd></div>}
          </dl>
          {series.top.length > 0 && <LineChart title={assisted ? 'Assistance (less is better)' : 'Top working weight'} unit={assisted ? 'kg assistance' : 'kg'} flip={assisted} lines={[{ name: 'Weight', points: series.top }]} />}
          {series.oneRm.length > 0 && <LineChart title="Estimated 1RM" unit="kg" lines={[{ name: '1RM', points: series.oneRm }]} />}
          {series.volume.length > 0 && <LineChart title="Volume" unit="kg" lines={[{ name: 'Volume', points: series.volume }]} />}
          {series.reps.length > 0 && <LineChart title="Most reps in a set" unit="reps" lines={[{ name: 'Reps', points: series.reps }]} />}
        </>
      )}
    </>
  );
}

function Sets({ sessions }: Pick<Ctx, 'sessions'>) {
  const thisWeek = +mondayOf(Date.now());
  const [mon, setMon] = useState(thisWeek);
  const rows = weeklySets(sessions, mon);
  const max = Math.max(1, ...rows.map((r) => r.sets));
  return (
    <>
      <div className="pager">
        <button className="icon-btn" aria-label="Week before" onClick={() => setMon(+addDays(mon, -7))}><Icon n="back" /></button>
        <b>{mon === thisWeek ? 'This week' : `${fmtShort(mon)} to ${fmtShort(addDays(mon, 6))}`}</b>
        <button className="icon-btn" aria-label="Week after" disabled={mon >= thisWeek} onClick={() => setMon(+addDays(mon, 7))}><Icon n="go" /></button>
      </div>
      {rows.length === 0 ? <p className="empty">No working sets in this week.</p> : (
        <ul className="bars" aria-label={`Working sets per muscle, week of ${fmtDayYear(mon)}`}>
          {rows.map((r) => <li key={r.muscle}><span>{r.muscle}</span><span className="bar-track"><i style={{ width: `${(r.sets / max) * 100}%` }} /></span><b>{r.sets}</b></li>)}
        </ul>
      )}
      <p className="muted">Each exercise counts once, for its main muscle. Warm-ups are left out.</p>
    </>
  );
}

function BodyCharts() {
  const body = useLiveQuery(() => db.body.toArray(), []);
  if (!body) return null;
  const pts = (k: 'weight' | 'waist' | 'sys' | 'dia' | 'kneeL' | 'kneeR' | 'steps' | 'sleep'): Point[] =>
    body.filter((e: BodyEntry) => e[k] !== null).map((e) => {
      const [h, m] = (e.time || '0:0').split(':').map(Number);
      return { at: +parseYmd(e.date) + (h * 60 + m) * 60000, value: e[k]! };
    }).sort((a, b) => a.at - b.at);
  const charts = [
    { title: 'Weight', unit: 'kg', lines: [{ name: 'Weight', points: pts('weight') }] },
    { title: 'Waist', unit: 'cm', lines: [{ name: 'Waist', points: pts('waist') }] },
    { title: 'Blood pressure', unit: 'mmHg', lines: [{ name: 'Systolic', points: pts('sys') }, { name: 'Diastolic', points: pts('dia') }] },
    { title: 'Knee-to-wall', unit: 'cm', lines: [{ name: 'Left', points: pts('kneeL') }, { name: 'Right', points: pts('kneeR') }] },
    { title: 'Steps', unit: 'steps', lines: [{ name: 'Steps', points: pts('steps') }] },
    { title: 'Sleep', unit: 'hours', lines: [{ name: 'Sleep', points: pts('sleep') }] },
  ].filter((c) => c.lines.some((l) => l.points.length));
  return charts.length ? <>{charts.map((c) => <LineChart key={c.title} {...c} />)}</> : <p className="empty">No measurements.</p>;
}
