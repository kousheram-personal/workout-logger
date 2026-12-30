import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Ctx } from '../App';
import type { Session } from '../types';
import { db, saveSettings } from '../db';
import { shareOrSave } from '../device';
import { bodyCsv, fileName, parseWorkoutCsv, sessionDay, splitNew, workoutCsv } from '../logic/csv';
import { addDays, fmtDayYear, mondayOf, parseYmd, ymd } from '../logic/dates';
import { isCompleted } from '../logic/plan';
import { Head, toast } from '../ui';

type Range = 'since' | 'week' | 'last' | 'all' | 'custom';
const RANGES: { v: Range; t: string }[] = [
  { v: 'since', t: 'Since last export' }, { v: 'week', t: 'This week' }, { v: 'last', t: 'Last week' }, { v: 'all', t: 'All' }, { v: 'custom', t: 'Custom' },
];

export function ExportImport({ sessions, settings }: Ctx) {
  const today = ymd(Date.now());
  const [range, setRange] = useState<Range>('since');
  const [from, setFrom] = useState(ymd(addDays(Date.now(), -6)));
  const [to, setTo] = useState(today);
  const body = useLiveQuery(() => db.body.toArray(), []);
  const mobility = useLiveQuery(() => db.mobility.toArray(), []);
  if (!body || !mobility) return null;

  const monday = mondayOf(Date.now());
  const bounds: [string, string] | null =
    range === 'week' ? [ymd(monday), today] : range === 'last' ? [ymd(addDays(monday, -7)), ymd(addDays(monday, -1))] : range === 'custom' ? [from, to] : null;
  const within = (d: string) => !bounds || (d >= bounds[0] && d <= bounds[1]);

  const done = sessions.filter(isCompleted);
  const ws = done.filter((s) => (range === 'since' ? !s.imported && s.savedAt > settings.workoutsExportedTo : within(sessionDay(s))));
  const bs = body.filter((b) => (range === 'since' ? b.savedAt > settings.bodyExportedTo : within(b.date)));
  const ms = mobility.filter((m) => m.done.length && (range === 'since' ? m.savedAt > settings.bodyExportedTo || bs.some((b) => b.date === m.date) : within(m.date)));

  const span = (days: string[]): [string, string] => bounds ?? (days.length ? [days.reduce((a, b) => (a < b ? a : b)), days.reduce((a, b) => (a > b ? a : b))] : [today, today]);
  const files = {
    workouts: () => new File([workoutCsv(ws)], fileName('workouts', ...span(ws.map(sessionDay))), { type: 'text/csv' }),
    body: () => new File([bodyCsv(bs, ms)], fileName('body', ...span([...bs, ...ms].map((x) => x.date))), { type: 'text/csv' }),
  };
  const run = async (kinds: ('workouts' | 'body')[]) => {
    const now = Date.now();
    if (!(await shareOrSave(kinds.map((k) => files[k]())))) return toast('Export cancelled.');
    // Only ranges that include everything new may move the "since last export" mark.
    const full = range === 'since' || range === 'all';
    await saveSettings({ lastExportAt: now, ...(full && kinds.includes('workouts') && { workoutsExportedTo: now }), ...(full && kinds.includes('body') && { bodyExportedTo: now }) });
    toast('Export ready');
  };
  const bodyCount = new Set([...bs, ...ms].map((x) => x.date)).size;

  return (
    <div>
      <Head title="Export and import" back="more" />
      <section className="card">
        <h2>Export</h2>
        <p className="muted">{settings.lastExportAt ? `Last export: ${fmtDayYear(settings.lastExportAt)}` : 'No export yet.'} Exporting never deletes anything.</p>
        <div className="choices" role="group" aria-label="Range">
          {RANGES.map((r) => <button key={r.v} aria-pressed={range === r.v} onClick={() => setRange(r.v)}>{r.t}</button>)}
        </div>
        {range === 'custom' && (
          <div className="fields">
            <label>From<input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
            <label>To<input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
          </div>
        )}
        <p>{ws.length} {ws.length === 1 ? 'workout' : 'workouts'}, {bodyCount} {bodyCount === 1 ? 'day' : 'days'} of body data</p>
        <div className="stack">
          <button className="btn primary" disabled={!ws.length && !bodyCount} onClick={() => run(['workouts', 'body'])}>Export both</button>
          <button className="btn" disabled={!ws.length} onClick={() => run(['workouts'])}>Workout CSV</button>
          <button className="btn" disabled={!bodyCount} onClick={() => run(['body'])}>Body CSV</button>
        </div>
      </section>
      <Import sessions={sessions} />
    </div>
  );
}

function Import({ sessions }: { sessions: Session[] }) {
  const [parsed, setParsed] = useState<Session[] | null>(null);
  const [error, setError] = useState('');
  const load = async (f: File | undefined) => {
    setParsed(null);
    setError('');
    if (!f) return;
    try {
      const p = parseWorkoutCsv(await f.text());
      if (!p.length) throw new Error('There are no sessions in this file.');
      setParsed(p);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const split = parsed && splitNew(parsed, sessions);
  const sets = split?.fresh.reduce((n, s) => n + s.entries.reduce((m, e) => m + e.sets.length, 0) + (s.cardio ? 1 : 0), 0) ?? 0;
  const starts = parsed?.map((s) => s.start) ?? [];
  return (
    <section className="card">
      <h2>Import workout CSV</h2>
      <p className="muted">Adds old sessions to History, Previous and Progress. The plan's weights and the next workout stay as they are.</p>
      <label className="btn file">Choose a CSV file<input type="file" accept=".csv,text/csv" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      {split && (
        <div className="stack gap">
          <dl className="facts">
            <div><dt>New sessions</dt><dd>{split.fresh.length}</dd></div>
            <div><dt>Sets</dt><dd>{sets}</dd></div>
            <div><dt>Dates in the file</dt><dd>{fmtDayYear(starts.reduce((a, b) => Math.min(a, b)))} to {fmtDayYear(starts.reduce((a, b) => Math.max(a, b)))}</dd></div>
            {split.duplicates > 0 && <div><dt>Already here, skipped</dt><dd>{split.duplicates}</dd></div>}
          </dl>
          <button className="btn primary" disabled={!split.fresh.length} onClick={async () => {
            await db.sessions.bulkAdd(split.fresh);
            const ids = split.fresh.map((s) => s.id);
            setParsed(null);
            toast(`${ids.length} ${ids.length === 1 ? 'session' : 'sessions'} imported`, () => db.sessions.bulkDelete(ids));
          }}>{split.fresh.length ? `Import ${split.fresh.length} ${split.fresh.length === 1 ? 'session' : 'sessions'}` : 'Nothing new to import'}</button>
          <button className="btn" onClick={() => setParsed(null)}>Cancel</button>
        </div>
      )}
    </section>
  );
}
