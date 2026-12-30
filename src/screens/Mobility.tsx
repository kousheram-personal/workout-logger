import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, toggleMobility } from '../db';
import { PLAN } from '../logic/plan';
import { addDays, fmtDayYear, parseYmd, ymd } from '../logic/dates';
import { Head, Icon } from '../ui';

type When = 'before' | 'evening' | 'saturday';

export function MobilityList({ when, done, onToggle }: { when: When; done: string[]; onToggle: (key: string) => void }) {
  return (
    <ul className="mob">
      {PLAN.mobility.filter((m) => m.when.includes(when)).map((m) => {
        const key = `${when}:${m.id}`;
        const on = done.includes(key);
        return (
          <li key={key} className={on ? 'done' : ''}>
            <button className="tick" aria-pressed={on} aria-label={`${m.name} done`} onClick={() => onToggle(key)}><Icon n="check" /></button>
            <details>
              <summary><b>{m.name}</b><small>{m.dose}</small></summary>
              <ol>{m.steps.map((x) => <li key={x}>{x}</li>)}</ol>
              {m.link && <a href={m.link} target="_blank" rel="noreferrer noopener">Open guide</a>}
            </details>
          </li>
        );
      })}
    </ul>
  );
}

export function Mobility() {
  const [date, setDate] = useState(() => ymd(Date.now()));
  const today = ymd(Date.now());
  const done = useLiveQuery(async () => (await db.mobility.get(date))?.done ?? [], [date]) ?? [];
  const toggle = (k: string) => toggleMobility(date, k);
  return (
    <div>
      <Head title="Mobility" back="more" />
      <div className="pager">
        <button className="icon-btn" aria-label="Day before" onClick={() => setDate(ymd(addDays(parseYmd(date), -1)))}><Icon n="back" /></button>
        <b>{date === today ? 'Today' : fmtDayYear(parseYmd(date))}</b>
        <button className="icon-btn" aria-label="Day after" disabled={date >= today} onClick={() => setDate(ymd(addDays(parseYmd(date), 1)))}><Icon n="go" /></button>
      </div>
      <h2>Before gym</h2><MobilityList when="before" done={done} onToggle={toggle} />
      <h2>Evening</h2><MobilityList when="evening" done={done} onToggle={toggle} />
      <h2>Saturday</h2><MobilityList when="saturday" done={done} onToggle={toggle} />
    </div>
  );
}
