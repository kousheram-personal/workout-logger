import { useState } from 'react';
import type { Ctx } from '../App';
import type { WorkoutKey } from '../types';
import { db, saveSettings } from '../db';
import { unlockAudio, useNow } from '../device';
import { PLAN, cardioFor, dayKind, nextWorkout, planWeek, reviewDue, targetLeft } from '../logic/plan';
import { workingWeights } from '../logic/progression';
import { createSession, num } from '../logic/session';
import { daysBetween, fmtDay, fmtDayYear, fmtDuration, parseYmd } from '../logic/dates';
import { Icon, Sheet, go } from '../ui';

/** The five workouts as plates on a bar; the next one is the big coloured plate. */
function Bar({ next }: { next: WorkoutKey }) {
  return (
    <div className="bar" aria-hidden="true">
      {PLAN.rotation.map((k) => <span key={k} data-day={k} className={k === next ? 'plate next' : 'plate'}><i>{PLAN.workouts[k].title}</i></span>)}
    </div>
  );
}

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
  const own = sessions.filter((s) => s.status === 'done' && !s.imported);
  const since = settings.lastExportAt ?? (own.length ? Math.min(...own.map((s) => s.savedAt)) : null);
  const exportDays = since === null || !own.length ? 0 : daysBetween(since, now);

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
  return (
    <div className="today" data-day={next}>
      <header className="today-head">
        <span>{fmtDay(now)}</span>
        <span>{week.phase === 'before' ? `Plan starts ${fmtDay(parseYmd(settings.planStart))}` : week.label}</span>
      </header>
      <Bar next={next} />

      {!active && kind !== 'train' && (
        <p className="notice"><b>{kind === 'rest' ? 'Rest day' : 'Optional: slow jog and stretching, or rest'}</b></p>
      )}

      <p className="kicker">{active ? 'In progress' : 'Next workout'}</p>
      <h1 className="today-title">{w.title}</h1>
      {active && <p className="muted">Started {fmtDuration(now - active.start)} ago</p>}

      {active ? (
        <button className="btn day big" onClick={() => { unlockAudio(); go('workout'); }}>Resume</button>
      ) : kind === 'train' ? (
        <button className="btn day big" onClick={() => start(next)}>Start workout</button>
      ) : null}
      {!active && <button className="link" onClick={() => setChoose(true)}>Choose another</button>}

      <dl className="facts">
        <div><dt>Target effort</dt><dd>{targetLeft(week.week)} reps left</dd></div>
        <div><dt>Cardio</dt><dd>{cardio.title}<small>{cardio.detail}</small>{cardio.note && <small>{cardio.note}</small>}</dd></div>
      </dl>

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
      {exportDays > 7 && (
        <div className="notice">
          <b>{settings.lastExportAt ? `Last export was ${exportDays} days ago` : 'You have not exported yet'}</b>
          <button className="btn" onClick={() => go('export')}>Export now</button>
        </div>
      )}

      <h2>Exercises</h2>
      <ul className="lines">
        {w.slots.map((s) => {
          const weight = st[s.group ?? s.id].weight;
          return (
            <li key={s.id}>
              <span className="grow">{s.name}</span>
              <span className="fig">{s.sets} x {s.repMin === s.repMax ? s.repMax : `${s.repMin}-${s.repMax}`}</span>
              <span className="fig strong">{weight === null ? 'Body' : `${num(weight)} kg`}</span>
            </li>
          );
        })}
      </ul>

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
          <p className="muted">The plan then continues from the workout you pick. {fmtDayYear(now)}.</p>
        </Sheet>
      )}
    </div>
  );
}
