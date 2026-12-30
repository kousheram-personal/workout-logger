import { useEffect, useState } from 'react';
import type { Ctx } from '../App';
import type { Session } from '../types';
import { BodyMap } from '../BodyMap';
import { applySession, workingWeights } from '../logic/progression';
import { MEDALS, isWorking, medalsOf, musclesOf, personalBests, volume, workingSets } from '../logic/stats';
import { doneThisWeek } from '../logic/plan';
import { fmtDayYear, fmtDuration } from '../logic/dates';
import { num } from '../logic/session';
import { go } from '../ui';
import { Medal } from './Overview';

/** Counts up once when the screen opens. */
function Count({ to }: { to: number }) {
  const [v, setV] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? to : 0));
  useEffect(() => {
    let id = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const f = Math.min(1, Math.max(0, (t - t0) / 1400));
      setV((cur) => (cur === to ? cur : Math.round(to * (1 - (1 - f) ** 3))));
      if (f < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [to]);
  return <>{v.toLocaleString('en-GB')}</>;
}

export function Summary({ s, sessions, events }: { s: Session } & Ctx) {
  const end = s.end ?? s.start;
  const out = applySession(s, workingWeights(events, sessions.filter((x) => x.id !== s.id), end));
  const pbs = personalBests(s, sessions);
  const before = sessions.filter((x) => x.id !== s.id && x.start < s.start);
  const had = medalsOf(before);
  const won = medalsOf([...before, s]);
  const medals = MEDALS.filter(([m]) => won.has(m) && !had.has(m));
  const muscles = musclesOf([s]);
  const kg = Math.round(volume(s));
  const reps = s.entries.flatMap((e) => e.sets).filter(isWorking).reduce((n, x) => n + (x.reps ?? 0), 0);
  const week = doneThisWeek(sessions, s.start).filter((x) => x.start <= s.start).length;
  return (
    <div className="summary">
      <header>
        <p className="kicker">{fmtDayYear(s.start)}</p>
        <h1 className="shout">{s.title} done</h1>
        {kg > 0 && <p className="moved">You moved <b><Count to={kg} /> kg</b></p>}
      </header>
      <section className="card burst">
        <i /><i />
        <BodyMap sets={muscles} animate />
        <ul className="tags">{Object.entries(muscles).sort((a, b) => b[1] - a[1]).map(([m, n]) => <li key={m}>{m} <b>{n}</b></li>)}</ul>
      </section>
      <dl className="stats card">
        <div><dt>Duration</dt><dd>{fmtDuration(end - s.start)}</dd></div>
        <div><dt>Working sets</dt><dd><Count to={workingSets(s)} /></dd></div>
        <div><dt>Reps</dt><dd><Count to={reps} /></dd></div>
      </dl>
      {medals.length > 0 && (
        <section className="card won">
          <h2>{medals.length === 1 ? 'New medal' : `${medals.length} new medals`}</h2>
          <ul className="medals">{medals.map(([id, name]) => <Medal key={id} id={id} name={name} />)}</ul>
        </section>
      )}
      {week > 0 && (
        <section className="card">
          <h2>{week >= 5 ? 'All five workouts done this week' : `Workout ${week} of 5 this week`}</h2>
          <div className="five" aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= week ? 'on' : ''} />)}</div>
        </section>
      )}
      {pbs.length > 0 && (
        <section className="card best">
          <h2>{pbs.length === 1 ? 'New personal best' : `${pbs.length} new personal bests`}</h2>
          <ul className="lines">{pbs.map((p) => <li key={p.name + p.text}><span className="grow">{p.name}<small>{p.text}</small></span></li>)}</ul>
        </section>
      )}
      <section className="card">
        <h2>Next time</h2>
        {out.changes.length + out.messages.length === 0 && <p className="muted">Same weights. One goes up when every planned set reaches the top of its rep range.</p>}
        <ul className="lines">
          {out.changes.map((c) => <li key={c.key}><span className="grow">{c.name}{c.assisted && <small>assistance</small>}</span><span className="fig strong">{num(c.from)} → {num(c.to)} kg</span></li>)}
          {out.messages.map((m) => <li key={m.name}><span className="grow">{m.name}<small>{m.text}</small></span></li>)}
        </ul>
      </section>
      <div className="stack gap">
        <button className="btn day big" onClick={() => go('today', true)}>Close</button>
        <button className="btn" onClick={() => go(`session/${s.id}`)}>Edit this session</button>
      </div>
    </div>
  );
}
