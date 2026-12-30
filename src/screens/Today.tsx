import { useState } from 'react';
import type { Ctx } from '../App';
import type { WorkoutKey } from '../types';
import { db, saveSettings } from '../db';
import { unlockAudio, useNow } from '../device';
import { PLAN, cardioFor, dayKind, doneThisWeek, nextWorkout, planWeek, reviewDue, targetLeft, weightKey } from '../logic/plan';
import { exportOverdue } from '../logic/export';
import { workingWeights } from '../logic/progression';
import { createSession, lastTime, num, previousFor } from '../logic/session';
import { fmtDay, fmtDuration, parseYmd } from '../logic/dates';
import { BodyMap } from '../BodyMap';
import { Icon, Sheet, go } from '../ui';

export function Today({ sessions, settings, events }: Ctx) {
  const now = useNow(30000);
  const [choose, setChoose] = useState(false);
  const active = sessions.find((s) => s.status === 'active');
  const next = active?.workoutId ?? nextWorkout(sessions);
  const week = planWeek(now, settings.planStart);
  const kind = dayKind(sessions, now);
  const cardio = cardioFor(next, week.week, settings.intervalsAllowed);
  const st = workingWeights(events, sessions);
  const review = reviewDue(now, settings.planStart, settings.dismissedReviews);
  const exportDays = exportOverdue(settings.lastExportAt, sessions, now);

  const start = async (k: WorkoutKey) => {
    unlockAudio();
    // Checked again inside the transaction, so a double tap cannot start two workouts.
    await db.transaction('rw', db.sessions, async () => {
      if (await db.sessions.where('status').equals('active').count()) return;
      await db.sessions.add(createSession(k, Date.now(), st, settings));
    });
    go('workout');
  };

  const w = PLAN.workouts[next];
  const done = doneThisWeek(sessions, now);
  const planned: Record<string, number> = {};
  for (const x of w.slots) planned[x.muscle] = (planned[x.muscle] ?? 0) + x.sets;
  const effort = targetLeft(week.week);
  return (
    <div className="today">
      <header className="today-head">
        <span>{fmtDay(now)}</span>
        <span>{week.phase === 'before' ? `Plan starts ${fmtDay(parseYmd(settings.planStart))}` : week.label}</span>
      </header>

      <section className="hero">
        <div>
          <p className="kicker">{active ? 'In progress' : 'Next workout'}</p>
          <h1 className="today-title">{w.title}</h1>
          <p>{active ? `Started ${fmtDuration(now - active.start)} ago` : `${w.slots.length} exercises, ${w.slots.reduce((n, x) => n + x.sets, 0)} sets`}</p>
        </div>
        <BodyMap sets={planned} plain />
      </section>

      {!active && kind !== 'train' && (
        <p className="notice"><b>{kind === 'rest' ? 'Rest day' : 'Optional: slow jog and stretching, or rest'}</b></p>
      )}
      <div>
        {active ? (
          <button className="btn day big" onClick={() => { unlockAudio(); go('workout'); }}>Resume</button>
        ) : kind === 'train' ? (
          <button className="btn day big" onClick={() => start(next)}>Start workout</button>
        ) : null}
        {!active && <button className="link" onClick={() => setChoose(true)}>Choose another</button>}
      </div>

      <section className="card week">
        <svg className="ring" viewBox="0 0 100 100" role="img" aria-label={`${done.length} of 5 workouts done this week`}>
          <circle cx="50" cy="50" r="43" /><circle className="on" cx="50" cy="50" r="43" pathLength="100" strokeDasharray={`${Math.min(5, done.length) * 20} 100`} />
          <text x="50" y="54" textAnchor="middle">{done.length}</text><text className="of" x="50" y="71" textAnchor="middle">of 5</text>
        </svg>
        <div className="grow">
          <h2>This week</h2>
          <ul className="tags">{PLAN.rotation.map((k) => <li key={k} className={done.some((s) => s.workoutId === k) ? 'on' : ''}>{PLAN.workouts[k].title}</li>)}</ul>
          <button className="link left" onClick={() => go('body')}>Muscles covered</button>
        </div>
      </section>

      {review && (
        <div className="notice">
          <b>End of week {review}: time to review</b>
          <p>Look at your progress, effort and how you feel before the next block.</p>
          <div className="btn-row">
            <button className="btn" onClick={() => go('progress')}>Open progress</button>
            <button className="btn" onClick={() => saveSettings({ dismissedReviews: [...settings.dismissedReviews, review] })}>Done</button>
          </div>
        </div>
      )}
      {exportDays !== null && (
        <div className="notice">
          <b>{settings.lastExportAt ? `Last export was ${exportDays} days ago` : 'You have not exported yet'}</b>
          <button className="btn" onClick={() => go('export')}>Export now</button>
        </div>
      )}

      <section className="card">
        <h2>Exercises</h2>
        <ul className="lines">
          {w.slots.map((x) => {
            const weight = st[weightKey(x)].weight;
            const last = lastTime(previousFor({ slotId: x.id, hevy: x.hevy }, sessions, now));
            return (
              <li key={x.id}>
                <span className="grow">{x.name}<small>{x.sets} sets ({x.repMin === x.repMax ? x.repMax : `${x.repMin}-${x.repMax}`})</small></span>
                {last && <span className="mini"><small>Last time</small>{last.weight}</span>}
                <span className={weight === null ? 'mini now blank' : 'mini now'}><small>{x.assisted ? 'Assist' : 'Today'}</small>{weight === null ? 'kg' : `${num(weight)} kg`}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <dl className="facts">
          <div><dt>Effort</dt><dd>{effort} {effort === '1' ? 'rep' : 'reps'} left</dd></div>
          <div><dt>Cardio</dt><dd>{cardio.title}<small>{cardio.detail}</small>{cardio.note && <small>{cardio.note}</small>}</dd></div>
        </dl>
      </section>

      {choose && (
        <Sheet title="Choose a workout" onClose={() => setChoose(false)}>
          <div className="stack">
            {PLAN.rotation.map((k) => (
              <button key={k} className="row pick" data-day={k} onClick={() => start(k)}>
                <i className="chip" /><span className="grow">{PLAN.workouts[k].title}<small>{cardioFor(k, week.week, settings.intervalsAllowed).title}</small></span>
                {k === next && <small>Next</small>}<Icon n="go" />
              </button>
            ))}
          </div>
          <p className="muted">The plan then continues from the workout you pick.</p>
        </Sheet>
      )}
    </div>
  );
}
