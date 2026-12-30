import type { Ctx } from '../App';
import type { Session } from '../types';
import { saveSettings } from '../db';
import { unlockAudio, useNow } from '../device';
import { PLAN, cardioFor, dayKind, doneThisWeek, isCompleted, nextWorkout, planWeek, plannedSets, reviewDue, targetLeft } from '../logic/plan';
import { exportOverdue } from '../logic/export';
import { personalBests, volume, workingSets } from '../logic/stats';
import { addDays, daysBetween, fmtDay, fmtDuration, mondayOf, parseYmd, startOfDay, ymd } from '../logic/dates';
import { BodyMap } from '../BodyMap';
import { startWorkout } from '../start';
import { Icon, go } from '../ui';
import { ExerciseList } from './Train';

/** "850 kg" or "14.4 t". */
export const weightText = (kg: number) => (kg < 1000 ? [String(Math.round(kg)), 'kg'] : [String(Math.round(kg / 100) / 10), 't']);

export function Today(ctx: Ctx) {
  const { sessions, settings } = ctx;
  const now = useNow(30000);
  const active = sessions.find((s) => s.status === 'active');
  const next = active?.workoutId ?? nextWorkout(sessions);
  const week = planWeek(now, settings.planStart);
  const kind = active ? 'train' : dayKind(sessions, now);
  const cardio = cardioFor(next, week.week, settings.intervalsAllowed);
  const review = reviewDue(now, settings.planStart, settings.dismissedReviews);
  const exportDays = exportOverdue(settings.lastExportAt, sessions, now);
  const w = PLAN.workouts[next];
  const effort = targetLeft(week.week);
  const sets = w.slots.reduce((n, x) => n + x.sets, 0);

  return (
    <div className="today">
      <header className="today-head">
        <div className="grow"><p className="kicker">{week.phase === 'before' ? `Plan starts ${fmtDay(parseYmd(settings.planStart))}` : week.label}</p><h1>{fmtDay(now)}</h1></div>
        <button className="round" aria-label="More" onClick={() => go('more')}><Icon n="sliders" /></button>
      </header>

      <section className="hero">
        <img src="./runner.webp" alt="" />
        <p className="kicker">{active ? 'In progress' : kind === 'train' ? 'Next workout' : kind === 'rest' ? 'Sunday' : 'All five done this week'}</p>
        <h2>{kind === 'rest' ? 'Rest day' : kind === 'optional' ? 'Day off' : w.title}</h2>
        <div className="hero-sub">
          <BodyMap sets={plannedSets(next)} mini />
          <span>{active ? `Started ${fmtDuration(now - active.start)} ago` : kind === 'train' ? `${w.slots.length} exercises, ${sets} sets` : <>{kind === 'optional' && 'Optional: slow jog and stretching, or rest'}<span className="up-next">Up next: {w.title}</span></>}</span>
        </div>
        {active ? <button className="btn day big" onClick={() => { unlockAudio(); go('workout'); }}><Icon n="play" />Resume</button>
          : kind === 'train' ? <button className="btn day big" onClick={() => startWorkout(next, ctx)}><Icon n="play" />Start workout</button>
          : <button className="btn big" onClick={() => go('train')}><Icon n="play" />Train anyway</button>}
      </section>

      <WeekRow sessions={sessions} now={now} />
      <WeekStats sessions={sessions} now={now} />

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

      <ExerciseList k={next} {...ctx} />
      <section className="card">
        <dl className="facts">
          <div><dt>Effort</dt><dd>{effort} {effort === '1' ? 'rep' : 'reps'} left</dd></div>
          <div><dt>Cardio</dt><dd>{cardio.title}<small>{cardio.detail}</small>{cardio.note && <small>{cardio.note}</small>}</dd></div>
        </dl>
      </section>

      <h2 className="kicker">Your workouts</h2>
      <div className="folders">
        {PLAN.rotation.map((k) => {
          const last = Math.max(0, ...sessions.filter((s) => s.workoutId === k && isCompleted(s)).map((s) => s.start));
          const ago = last ? daysBetween(last, now) : null;
          return (
            <button key={k} className="folder" data-day={k} onClick={() => go(`train/${k}`)}>
              <i aria-hidden="true" />
              <span className="folder-front"><b>{PLAN.workouts[k].title}</b><small>{PLAN.workouts[k].slots.length} exercises</small><BodyMap sets={plannedSets(k)} mini /></span>
              <span className="folder-foot">{ago === null ? 'Not done yet' : ago === 0 ? 'Done today' : ago === 1 ? 'Done yesterday' : `Done ${ago} days ago`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Monday to Sunday with a tick on every day trained. Opens the month. */
function WeekRow({ sessions, now }: { sessions: Session[]; now: number }) {
  const mon = mondayOf(now);
  const done = new Set(sessions.filter(isCompleted).map((s) => ymd(s.start)));
  return (
    <button className="card days" aria-label="Open the calendar" onClick={() => go('history')}>
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((t, i) => {
        const day = addDays(mon, i);
        const on = done.has(ymd(day));
        const today = +day === +startOfDay(now);
        return <span key={i} className={[on && 'on', today && 'today'].filter(Boolean).join(' ')}>{t}<i>{on ? <Icon n="check" /> : i === 6 ? <Icon n="bed" /> : null}</i></span>;
      })}
    </button>
  );
}

function WeekStats({ sessions, now }: { sessions: Session[]; now: number }) {
  const mon = +mondayOf(now);
  const week = sessions.filter((s) => isCompleted(s) && s.start >= mon);
  const done = Math.min(5, doneThisWeek(sessions, now).length);
  const [v, unit] = weightText(week.reduce((n, s) => n + volume(s), 0));
  return (
    <>
      <h2 className="kicker">This week</h2>
      <section className="card week">
        <dl>
          <div><dt>Lifted</dt><dd>{v}<small> {unit}</small></dd></div>
          <div><dt>Sets</dt><dd>{week.reduce((n, s) => n + workingSets(s), 0)}</dd></div>
          <div><dt>Records</dt><dd>{week.reduce((n, s) => n + personalBests(s, sessions).length, 0)}</dd></div>
        </dl>
        <div className="ring-box">
          <svg className="ring" viewBox="0 0 100 100" role="img" aria-label={`${done} of 5 workouts done this week`}>
            <circle cx="50" cy="50" r="42" /><circle className="on" cx="50" cy="50" r="42" pathLength="100" strokeDasharray={`${done * 20} 100`} />
          </svg>
          <small>{done}/5 days</small>
        </div>
      </section>
    </>
  );
}
