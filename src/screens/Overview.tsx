import { useMemo } from 'react';
import type { Ctx } from '../App';
import { isCompleted } from '../logic/plan';
import { MEDALS, heat, medalsOf, volume, workingSets } from '../logic/stats';
import { fmtDay, mondayOf } from '../logic/dates';
import { weightText } from './Today';

const WEEKS = 12;
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const Medal = ({ id, name, off }: { id: string; name: string; off?: boolean }) => (
  <li className={off ? 'off' : ''}><img src={`./medals/${id}${off ? '_off' : ''}.webp`} width="64" height="64" loading="lazy" alt="" /><span>{name}</span></li>
);

/** Totals, the last twelve weeks and the medals. */
export function Overview({ sessions }: Pick<Ctx, 'sessions'>) {
  const v = useMemo(() => {
    const done = sessions.filter(isCompleted);
    return {
      n: done.length,
      sets: done.reduce((x, s) => x + workingSets(s), 0),
      hours: done.reduce((x, s) => x + ((s.end ?? s.start) - s.start), 0) / 3600000,
      kg: weightText(done.reduce((x, s) => x + volume(s), 0)),
      weeks: heat(sessions, +mondayOf(Date.now()), WEEKS),
      medals: medalsOf(sessions),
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
      <section className="card">
        <h2 className="kicker">Medals <b>{v.medals.size} of {MEDALS.length}</b></h2>
        <ul className="medals">{MEDALS.map(([id, name]) => <Medal key={id} id={id} name={name} off={!v.medals.has(id)} />)}</ul>
      </section>
    </>
  );
}
