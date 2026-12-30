import { useMemo, useState } from 'react';
import type { Session } from '../types';
import { isCompleted } from '../logic/plan';
import { monthDays } from '../logic/stats';
import { ymd } from '../logic/dates';
import { Icon, go } from '../ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** One month with a mark on every day trained. Tap a marked day to open its workout. */
export function Calendar({ sessions }: { sessions: Session[] }) {
  const now = new Date();
  const [back, setBack] = useState(0);
  const month = new Date(now.getFullYear(), now.getMonth() - back, 1);
  const byDay = useMemo(() => new Map([...sessions].filter(isCompleted).sort((a, b) => a.start - b.start).map((s) => [ymd(s.start), s])), [sessions]);
  const days = monthDays(month.getFullYear(), month.getMonth());
  const n = days.filter((d) => d && byDay.has(ymd(d))).length;
  const today = ymd(now);
  const name = MONTHS[month.getMonth()];
  return (
    <section className="card calendar">
      <div className="pager">
        <button className="icon-btn" aria-label="Month before" onClick={() => setBack(back + 1)}><Icon n="back" /></button>
        <b>{name} {month.getFullYear()}</b>
        <button className="icon-btn" aria-label="Month after" disabled={back === 0} onClick={() => setBack(back - 1)}><Icon n="go" /></button>
      </div>
      <p className="covered"><b>{n}</b> {n === 1 ? 'day' : 'days'} trained in {name}</p>
      <div className="month">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <small key={i}>{d}</small>)}
        {days.map((d, i) => {
          if (!d) return <span key={i} />;
          const k = ymd(d);
          const s = byDay.get(k);
          const cls = k === today ? 'today' : '';
          return s
            ? <button key={i} className={`on ${cls}`} data-day={s.workoutId ?? 'none'} aria-label={`${d.getDate()} ${name}: ${s.title}`} onClick={() => go(`session/${s.id}`)}><i>{d.getDate()}</i></button>
            : <span key={i} className={cls}><i>{d.getDate()}</i></span>;
        })}
      </div>
    </section>
  );
}
