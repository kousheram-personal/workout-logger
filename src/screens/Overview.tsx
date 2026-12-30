import { useMemo } from 'react';
import type { Ctx } from '../App';
import { isCompleted } from '../logic/plan';
import { heat, volume, workingSets } from '../logic/stats';
import { fmtDay, mondayOf } from '../logic/dates';

const WEEKS = 12;
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "850 kg" or "14.4 t". */
const weightText = (kg: number) => (kg < 1000 ? [String(Math.round(kg)), 'kg'] : [String(Math.round(kg / 100) / 10), 't']);

/** Totals and the last twelve weeks. */
export function Overview({ sessions }: Pick<Ctx, 'sessions'>) {
  const v = useMemo(() => {
    const done = sessions.filter(isCompleted);
    return {
      n: done.length,
      sets: done.reduce((x, s) => x + workingSets(s), 0),
      hours: done.reduce((x, s) => x + ((s.end ?? s.start) - s.start), 0) / 3600000,
      kg: weightText(done.reduce((x, s) => x + volume(s), 0)),
      weeks: heat(sessions, +mondayOf(Date.now()), WEEKS),
    };
  }, [sessions]);
  const days = v.weeks.flat().filter((d) => d.level).length;
  return (
    <>
      <dl className="tiles">
        <div><dt>Workouts</dt><dd>{v.n}</dd></div>
        <div><dt>Sets</dt><dd>{v.sets.toLocaleString('en-GB')}</dd></div>
        <div><dt>Time</dt><dd>{Math.round(v.hours)}<small> h</small></dd></div>
        <div><dt>Lifted</dt><dd>{v.kg[0]}<small> {v.kg[1]}</small></dd></div>
      </dl>
      <section className="card">
        <h2 className="kicker">Consistency</h2>
        <div className="heat" role="img" aria-label={`Trained on ${days} days in the last ${WEEKS} weeks`}>
          <div className="heat-days">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
          {v.weeks.map((w, i) => {
            const m = new Date(w[0].at).getMonth();
            const first = i === 0 ? false : m !== new Date(v.weeks[i - 1][0].at).getMonth();
            return <div key={w[0].at}><span>{first && MONTH[m]}</span>{w.map((d) => <i key={d.at} className={`l${d.level}`} title={fmtDay(d.at)} />)}</div>;
          })}
        </div>
        <p className="muted">{days} {days === 1 ? 'day' : 'days'} trained in the last {WEEKS} weeks</p>
      </section>
    </>
  );
}
