import type { Ctx } from '../App';
import type { Session } from '../types';
import { applySession, workingWeights } from '../logic/progression';
import { personalBests, volume, workingSets } from '../logic/stats';
import { fmtDayYear, fmtDuration } from '../logic/dates';
import { num } from '../logic/session';
import { go } from '../ui';

export function Summary({ s, sessions, events }: { s: Session } & Ctx) {
  const end = s.end ?? s.start;
  const out = applySession(s, workingWeights(events, sessions.filter((x) => x.id !== s.id), end));
  const pbs = personalBests(s, sessions);
  return (
    <div className="summary" data-day={s.workoutId ?? 'none'}>
      <p className="kicker">{fmtDayYear(s.start)}</p>
      <h1 className="today-title">{s.title} done</h1>
      <dl className="stats">
        <div><dt>Duration</dt><dd>{fmtDuration(end - s.start)}</dd></div>
        <div><dt>Working sets</dt><dd>{workingSets(s)}</dd></div>
        <div><dt>Volume</dt><dd>{Math.round(volume(s)).toLocaleString('en-GB')} kg</dd></div>
      </dl>
      <h2>Next time</h2>
      {out.changes.length + out.messages.length === 0 && <p className="muted">All weights stay the same. A weight goes up when every planned set reaches the top of its rep range.</p>}
      <ul className="lines">
        {out.changes.map((c) => <li key={c.key}><span className="grow">{c.name}{c.assisted && <small>assistance</small>}</span><span className="fig strong">{num(c.from)} → {num(c.to)} kg</span></li>)}
        {out.messages.map((m) => <li key={m.name}><span className="grow">{m.name}<small>{m.text}</small></span></li>)}
      </ul>
      <h2>Personal bests</h2>
      {pbs.length === 0 && <p className="muted">None this time.</p>}
      <ul className="lines">{pbs.map((p) => <li key={p.name + p.text}><span className="grow">{p.name}<small>{p.text}</small></span></li>)}</ul>
      <div className="stack gap">
        <button className="btn day big" onClick={() => go('today', true)}>Close</button>
        <button className="btn" onClick={() => go(`session/${s.id}`)}>Edit this session</button>
      </div>
    </div>
  );
}
