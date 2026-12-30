import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { BodyEntry } from '../types';
import { db } from '../db';
import { uid } from '../logic/session';
import { bodyAverages } from '../logic/stats';
import { fmtDayYear, hm, parseYmd, ymd } from '../logic/dates';
import { Head, Icon, Note, Num, Seg, toast } from '../ui';

const blank = (): BodyEntry => {
  const now = Date.now();
  return { id: uid(), date: ymd(now), time: hm(now), weight: null, waist: null, sys: null, dia: null, bpWhen: new Date(now).getHours() < 14 ? 'morning' : 'evening', kneeL: null, kneeR: null, steps: null, sleep: null, notes: '', savedAt: 0 };
};
const FIELDS = ['weight', 'waist', 'sys', 'dia', 'kneeL', 'kneeR', 'steps', 'sleep'] as const;

function describe(e: BodyEntry): string {
  return [
    e.weight !== null && `${e.weight} kg`, e.waist !== null && `waist ${e.waist} cm`,
    (e.sys !== null || e.dia !== null) && `${e.sys ?? '-'}/${e.dia ?? '-'} ${e.bpWhen}`,
    (e.kneeL !== null || e.kneeR !== null) && `knee L ${e.kneeL ?? '-'} R ${e.kneeR ?? '-'} cm`,
    e.steps !== null && `${e.steps} steps`, e.sleep !== null && `${e.sleep} h sleep`, e.notes,
  ].filter(Boolean).join(', ');
}

export function Body() {
  const entries = useLiveQuery(() => db.body.toArray(), []);
  const [f, setF] = useState(blank);
  const [editing, setEditing] = useState(false);
  if (!entries) return null;
  const set = (p: Partial<BodyEntry>) => setF((x) => ({ ...x, ...p }));
  const avg = bodyAverages(entries, ymd(Date.now()));
  const list = [...entries].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const save = async () => {
    if (FIELDS.every((k) => f[k] === null) && !f.notes.trim()) return toast('Enter at least one value.');
    if (!f.date) return toast('Choose a date.');
    await db.body.put({ ...f, savedAt: Date.now() });
    setF(blank());
    setEditing(false);
    toast('Saved');
  };
  const remove = async (e: BodyEntry) => {
    await db.body.delete(e.id);
    toast('Entry deleted', () => db.body.put(e));
  };
  return (
    <div>
      <Head title="Body" />
      <dl className="stats two-up">
        <div><dt>Weight, 7-day average</dt><dd>{avg.weight === null ? '-' : `${avg.weight.toFixed(1)} kg`}</dd></div>
        <div><dt>Blood pressure, 7-day average</dt><dd>{avg.bp ? `${Math.round(avg.bp.sys)}/${Math.round(avg.bp.dia)}` : <small>Needs 3 days of readings. You have {avg.bpDays}.</small>}</dd></div>
      </dl>
      <section className="card">
        <h2>{editing ? 'Edit entry' : 'New entry'}</h2>
        <p className="muted">Fill in only what you measured.</p>
        <div className="fields">
          <label>Date<input type="date" value={f.date} max={ymd(Date.now())} onChange={(e) => set({ date: e.target.value })} /></label>
          <label>Time<input type="time" value={f.time} onChange={(e) => set({ time: e.target.value })} /></label>
          <label>Weight, kg<Num label="Weight in kg" value={f.weight} onChange={(weight) => set({ weight })} /></label>
          <label>Waist, cm<Num label="Waist in cm" value={f.waist} onChange={(waist) => set({ waist })} /></label>
          <label>Systolic<Num whole label="Systolic" value={f.sys} onChange={(sys) => set({ sys })} /></label>
          <label>Diastolic<Num whole label="Diastolic" value={f.dia} onChange={(dia) => set({ dia })} /></label>
        </div>
        <Seg label="Blood pressure taken in the" value={f.bpWhen} options={[{ v: 'morning', t: 'Morning' }, { v: 'evening', t: 'Evening' }]} onChange={(bpWhen) => set({ bpWhen })} />
        <div className="fields">
          <label>Knee-to-wall left, cm<Num label="Knee-to-wall left in cm" value={f.kneeL} onChange={(kneeL) => set({ kneeL })} /></label>
          <label>Knee-to-wall right, cm<Num label="Knee-to-wall right in cm" value={f.kneeR} onChange={(kneeR) => set({ kneeR })} /></label>
          <label>Steps<Num whole label="Steps" value={f.steps} onChange={(steps) => set({ steps })} /></label>
          <label>Sleep, hours<Num label="Sleep in hours" value={f.sleep} onChange={(sleep) => set({ sleep })} /></label>
        </div>
        <Note label="Notes" value={f.notes} onChange={(notes) => set({ notes })} />
        <div className="btn-row">
          <button className="btn primary" onClick={save}>Save</button>
          {editing && <button className="btn" onClick={() => { setF(blank()); setEditing(false); }}>Cancel</button>}
        </div>
      </section>
      <h2>Entries</h2>
      {list.length === 0 && <p className="empty">No entries yet.</p>}
      <ul className="sessions">
        {list.slice(0, 60).map((e) => (
          <li key={e.id}>
            <button className="session" onClick={() => { setF(e); setEditing(true); window.scrollTo(0, 0); }}><span className="grow"><b>{fmtDayYear(parseYmd(e.date))}{e.time && `, ${e.time}`}</b><small>{describe(e)}</small></span></button>
            <button className="icon-btn" aria-label={`Delete entry ${e.date}`} onClick={() => remove(e)}><Icon n="trash" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
