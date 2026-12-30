import { useState } from 'react';
import type { Ctx } from '../App';
import type { Session, WorkoutKey } from '../types';
import { db } from '../db';
import { PLAN } from '../logic/plan';
import { workingWeights } from '../logic/progression';
import { createSession } from '../logic/session';
import { volume, workingSets } from '../logic/stats';
import { fmtDayYear, fmtDuration, fromLocalInput, hm, toLocalInput } from '../logic/dates';
import { Calendar } from './Calendar';
import { Head, Icon, Num, Seg, Sheet, go, toast } from '../ui';

export function History({ sessions, settings, events }: Ctx) {
  const [limit, setLimit] = useState(40);
  const [adding, setAdding] = useState(false);
  const list = sessions.filter((s) => s.status === 'done').sort((a, b) => b.start - a.start);
  const remove = async (s: Session) => {
    await db.sessions.delete(s.id);
    toast(`${s.title} deleted`, () => db.sessions.put(s));
  };
  return (
    <div>
      <Head title="History"><button className="btn small" onClick={() => setAdding(true)}><Icon n="plus" />Past session</button></Head>
      <Calendar sessions={sessions} />
      {list.length === 0 && <p className="empty">Finished workouts appear here. You can also add a past session, or import a CSV under More, the button at the top right of Today.</p>}
      <ul className="sessions">
        {list.slice(0, limit).map((s) => {
          const sets = workingSets(s);
          const vol = Math.round(volume(s));
          return (
            <li key={s.id} data-day={s.workoutId ?? 'none'}>
              <button className="session" onClick={() => go(`session/${s.id}`)}>
                <i className="chip" />
                <span className="grow"><b>{s.title}</b><small>{fmtDayYear(s.start)}, {hm(s.start)}{s.imported ? ', imported' : ''}</small>
                  <small>{sets || s.cardio?.done ? [`${sets} ${sets === 1 ? 'set' : 'sets'}`, vol ? `${vol.toLocaleString('en-GB')} kg` : '', fmtDuration((s.end ?? s.start) - s.start)].filter(Boolean).join(' / ') : 'Nothing ticked yet'}</small></span>
              </button>
              <button className="icon-btn" aria-label={`Delete ${s.title}, ${fmtDayYear(s.start)}`} onClick={() => remove(s)}><Icon n="trash" /></button>
            </li>
          );
        })}
      </ul>
      {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 40)}>Show more</button>}
      {adding && <AddPast onClose={() => setAdding(false)} onAdd={async (k, start, minutes) => {
        const end = start + minutes * 60000;
        const s = createSession(k, start, workingWeights(events, sessions, start), { ...settings, end });
        await db.sessions.add(s);
        go(`session/${s.id}`);
      }} />}
    </div>
  );
}

function AddPast({ onClose, onAdd }: { onClose: () => void; onAdd: (k: WorkoutKey, start: number, minutes: number) => void }) {
  const [k, setK] = useState<WorkoutKey>('push');
  const [when, setWhen] = useState(() => toLocalInput(Date.now() - 86400000));
  const [minutes, setMinutes] = useState<number | null>(75);
  const start = fromLocalInput(when);
  const bad = start === null || start > Date.now();
  return (
    <Sheet title="Add a past session" onClose={onClose}>
      <Seg label="Workout" value={k} options={PLAN.rotation.map((v) => ({ v, t: PLAN.workouts[v].title }))} onChange={setK} />
      <div className="fields">
        <label className="wide">Date and time<input type="datetime-local" value={when} max={toLocalInput(Date.now())} onChange={(e) => setWhen(e.target.value)} /></label>
        <label>Minutes<Num whole label="Length in minutes" value={minutes} onChange={setMinutes} /></label>
      </div>
      {bad && <p className="error">Choose a date and time in the past.</p>}
      <button className="btn primary" disabled={bad} onClick={() => onAdd(k, start!, minutes ?? 60)}>Add and fill in sets</button>
    </Sheet>
  );
}
