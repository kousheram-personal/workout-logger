import type { Ctx } from '../App';
import type { Session } from '../types';
import { saveSettings } from '../db';
import { unlockAudio, useNow } from '../device';
import { MUSCLES, PLAN, dayKind, doneThisWeek, isCompleted, nextWorkout, planWeek, plannedSets, reviewDue, weekPlan } from '../logic/plan';
import { exportOverdue } from '../logic/export';
import { musclesOf, workingSets } from '../logic/stats';
import { addDays, fmtDay, fmtDuration, mondayOf, parseYmd, startOfDay, ymd } from '../logic/dates';
import { BodyMap } from '../BodyMap';
import { startWorkout } from '../start';
import { num } from '../logic/session';
import { Icon, go } from '../ui';

export function Today(ctx: Ctx) {
  const { sessions, settings } = ctx;
  const now = useNow(30000);
  const active = sessions.find((s) => s.status === 'active');
  const next = active?.workoutId ?? nextWorkout(sessions);
  const week = planWeek(now, settings.planStart);
  const kind = active ? 'train' : dayKind(sessions, now);
  const review = reviewDue(now, settings.planStart, settings.dismissedReviews);
  const exportDays = exportOverdue(settings.lastExportAt, sessions, now);
  const w = PLAN.workouts[next];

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
          <span>{active ? `Started ${fmtDuration(now - active.start)} ago` : kind === 'train' ? Object.keys(plannedSets(next)).join(', ') : <>{kind === 'optional' && 'Optional: slow jog and stretching, or rest'}<span className="up-next">Up next: {w.title}</span></>}</span>
        </div>
        {active ? <button className="btn day big" onClick={() => { unlockAudio(); go('workout'); }}><Icon n="play" />Resume</button>
          : kind === 'train' ? <button className="btn day big" onClick={() => startWorkout(next, ctx)}><Icon n="play" />Start workout</button>
          : <button className="btn big" onClick={() => go('train')}><Icon n="play" />Train anyway</button>}
      </section>

      <Week sessions={sessions} now={now} />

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

    </div>
  );
}

/** Monday to Sunday with a tick on every day trained. Opens the month. */
function WeekRow({ sessions, now }: { sessions: Session[]; now: number }) {
  const mon = mondayOf(now);
  const done = new Set(sessions.filter(isCompleted).map((s) => ymd(s.start)));
  return (
    <button className="days" aria-label="Open the calendar" onClick={() => go('history')}>
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((t, i) => {
        const day = addDays(mon, i);
        const on = done.has(ymd(day));
        const today = +day === +startOfDay(now);
        return <span key={i} className={[on && 'on', today && 'today'].filter(Boolean).join(' ')}>{t}<i>{on ? <Icon n="check" /> : i === 6 ? <Icon n="bed" /> : null}</i></span>;
      })}
    </button>
  );
}

/** What was done this week, and how far each muscle is with the sets the plan gives it in a week. */
function Week({ sessions, now }: { sessions: Session[]; now: number }) {
  const mon = +mondayOf(now);
  const week = sessions.filter((s) => isCompleted(s) && s.start >= mon).sort((a, b) => a.start - b.start);
  const done = Math.min(5, doneThisWeek(sessions, now).length);
  const sets = musclesOf(week);
  const share = MUSCLES.reduce((n, m) => n + Math.min(sets[m] ?? 0, weekPlan[m]), 0) / MUSCLES.reduce((n, m) => n + weekPlan[m], 0);
  return (
    <>
      <h2 className="kicker">This week</h2>
      <section className="card week">
        <WeekRow sessions={sessions} now={now} />
        <p className="count"><b>{done}</b> of 5 workouts done</p>
        <div className="five" aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= done ? 'on' : ''} />)}</div>
        {week.length > 0 ? (
          <ul className="lines tap">{week.map((s) => {
            const n = workingSets(s);
            const facts = [fmtDay(s.start).split(' ')[0], fmtDuration((s.end ?? s.start) - s.start), n ? `${n} ${n === 1 ? 'set' : 'sets'}` : '', s.cardio?.done ? `cardio${s.cardio.minutes ? ` ${num(s.cardio.minutes)} min` : ''}` : ''];
            return <li key={s.id}><button onClick={() => go(`session/${s.id}`)}><i className="did"><Icon n="check" /></i><span className="grow">{s.title}<small>{facts.filter(Boolean).join(', ')}</small></span><Icon n="go" /></button></li>;
          })}</ul>
        ) : <p className="muted">Nothing yet. Finished workouts show up here.</p>}
      </section>
      <section className="card">
        <div className="card-head"><h2>Body progress</h2><button className="link" onClick={() => go('body')}>Details</button></div>
        <BodyMap sets={sets} goal={weekPlan} />
        <p className="legend" aria-hidden="true">Not yet<i /><i /><i /><i /><i />Week complete</p>
        <p className="covered"><b>{Math.floor(share * 100)}%</b> of this week's sets</p>
      </section>
    </>
  );
}
