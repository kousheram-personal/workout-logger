import { useState } from 'react';
import type { Ctx } from '../App';
import { BodyMap } from '../BodyMap';
import { addDays, fmtShort, mondayOf } from '../logic/dates';
import { MUSCLES } from '../logic/plan';
import { weeklySets } from '../logic/stats';
import { Head, Icon } from '../ui';

/** The muscles trained in one week. */
export function Body({ sessions }: Ctx) {
  const thisWeek = +mondayOf(Date.now());
  const [mon, setMon] = useState(thisWeek);
  const rows = weeklySets(sessions, mon);
  const covered = rows.filter((r) => MUSCLES.includes(r.muscle));
  const missing = MUSCLES.filter((m) => !covered.some((r) => r.muscle === m));
  const max = Math.max(1, ...rows.map((r) => r.sets));
  return (
    <div>
      <Head title="Body" />
      <section className="card">
        <div className="pager">
          <button className="icon-btn" aria-label="Week before" onClick={() => setMon(+addDays(mon, -7))}><Icon n="back" /></button>
          <b>{mon === thisWeek ? 'This week' : `${fmtShort(mon)} to ${fmtShort(addDays(mon, 6))}`}</b>
          <button className="icon-btn" aria-label="Week after" disabled={mon >= thisWeek} onClick={() => setMon(+addDays(mon, 7))}><Icon n="go" /></button>
        </div>
        <BodyMap key={mon} sets={Object.fromEntries(rows.map((r) => [r.muscle, r.sets]))} animate />
        <p className="legend" aria-hidden="true">Untouched<i /><i /><i /><i /><i />Most sets</p>
        <p className="covered"><b>{covered.length}</b> of {MUSCLES.length} muscles covered</p>
      </section>
      {rows.length > 0 && (
        <section className="card">
          <h2>Sets per muscle</h2>
          <ul className="bars">{rows.map((r) => <li key={r.muscle}><span>{r.muscle}</span><span className="bar-track"><i style={{ width: `${(r.sets / max) * 100}%` }} /></span><b>{r.sets}</b></li>)}</ul>
        </section>
      )}
      {missing.length > 0 && (
        <section className="card">
          <h2>{mon === thisWeek ? 'Still to train this week' : 'Not trained that week'}</h2>
          <ul className="tags">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
