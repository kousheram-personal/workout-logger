import { useEffect, useState } from 'react';
import type { Ctx } from '../App';
import { eraseAll, makeBackup, parseBackup, restoreBackup, type Backup } from '../backup';
import { db, saveSettings, setIntervalsAllowed } from '../db';
import { beep, buzz, shareOrSave, unlockAudio, wakeLockSupported } from '../device';
import { ALL_SLOTS, PLAN, weightKey } from '../logic/plan';
import { workingWeights } from '../logic/progression';
import { num, uid } from '../logic/session';
import { fmtDayYear, ymd } from '../logic/dates';
import { Head, Icon, Num, Sheet, Switch, ask, go, toast } from '../ui';

export function More() {
  const items = [['mobility', 'Mobility', 'Before gym, evening and Saturday', 'stretch'], ['export', 'Export and import', 'CSV files', 'file'], ['settings', 'Settings', 'Weights, timer, backup', 'sliders'], ['about', 'About', 'Safety note, how the app decides, credits', 'info']] as const;
  return (
    <div>
      <Head title="More" back="today" />
      <div className="stack">{items.map(([r, t, d, i]) => <button key={r} className="row" onClick={() => go(r)}><i className="disc"><Icon n={i} /></i><span className="grow">{t}<small>{d}</small></span><Icon n="go" /></button>)}</div>
    </div>
  );
}

export function About() {
  return (
    <div className="prose">
      <Head title="About" back="more" />
      <p className="notice"><b>Stop and get medical help for chest pain, fainting or unusual breathlessness. This app is a log, not medical advice.</b></p>
      <h2>When a weight goes up</h2>
      <p>When every planned working set used at least the current working weight and reached the top of the rep range. Warm-ups, dropsets and floor push-ups do not count. For assisted pull-ups the assistance goes down instead.</p>
      <h2>What comes next</h2>
      <p>Always the workout after the last one you finished. A missed day moves everything on by one.</p>
      <h2>Your data</h2>
      <p>Everything stays in this browser on this device. Nothing is sent anywhere. Save a backup now and then, because clearing the browser's data also clears this log.</p>
      <h2>Credits</h2>
      <p>Based on GymMane by InlitX (github.com/InlitX/GymMane). The look, body map, medals and runner come from GymMane, changed for this app in December 2026.</p>
      <p>Exercise drawings: Workout Guide by Bryl Lim, based on Everkinetic, under CC BY-SA 4.0 (creativecommons.org/licenses/by-sa/4.0). Font: Nunito, under the SIL Open Font License.</p>
      <p>This app is free software under the GNU General Public License, version 3, and comes with no warranty. Source code and licence: github.com/kousheram-personal/workout-logger.</p>
    </div>
  );
}

export function SettingsScreen({ sessions, settings, events }: Ctx) {
  const [edit, setEdit] = useState<string | null>(null);
  const st = workingWeights(events, sessions);
  const rows = [...new Map(ALL_SLOTS.filter((s) => s.start !== null).map((s) => [weightKey(s), s])).values()].map((s) => {
    const days = PLAN.rotation.filter((k) => PLAN.workouts[k].slots.some((x) => weightKey(x) === weightKey(s))).map((k) => PLAN.workouts[k].title);
    return { key: weightKey(s), name: s.name, days: days.join(' and '), assisted: !!s.assisted };
  });
  const row = rows.find((r) => r.key === edit);
  return (
    <div>
      <Head title="Settings" back="more" />
      <section className="card">
        <h2>Cardio</h2>
        <Switch label="Intervals allowed" hint="Upper day. While off, it shows a slow jog. The app never turns this on by itself." on={settings.intervalsAllowed} onChange={setIntervalsAllowed} />
      </section>
      <section className="card">
        <h2>Timer</h2>
        <Switch label="Sound" on={settings.sound} onChange={(sound) => { void saveSettings({ sound }); if (sound) { unlockAudio(); setTimeout(() => beep(1), 150); } }} />
        <Switch label="Vibration" hint={'vibrate' in navigator ? undefined : 'Not supported by this browser.'} on={settings.vibration} onChange={(vibration) => { void saveSettings({ vibration }); if (vibration) buzz([150]); }} />
        <Switch label="Keep screen on" hint={wakeLockSupported ? 'During a workout. Phones may not sound the timer while locked.' : 'Not supported by this browser.'} disabled={!wakeLockSupported} on={settings.keepAwake && wakeLockSupported} onChange={(keepAwake) => saveSettings({ keepAwake })} />
      </section>
      <section className="card">
        <h2>Plan</h2>
        <label className="field">Start date<input type="date" value={settings.planStart} onChange={(e) => e.target.value && saveSettings({ planStart: e.target.value })} /></label>
        <p className="muted">Week 1 begins on the first Monday on or after this date.</p>
      </section>
      <section className="card">
        <h2>Working weights</h2>
        <ul className="lines tap">
          {rows.map((r) => <li key={r.key}><button onClick={() => setEdit(r.key)}><span className="grow">{r.name}<small>{r.days}</small></span><span className="fig strong">{num(st[r.key].weight!)} kg</span><Icon n="go" /></button></li>)}
        </ul>
      </section>
      <Storage />
      <Backups />
      {row && <WeightSheet key={row.key} name={`${row.name}, ${row.days}`} assisted={row.assisted} weight={st[row.key].weight!} step={st[row.key].step} onClose={() => setEdit(null)}
        onSave={async (weight, step) => {
          const id = uid();
          await db.weightEvents.add({ id, key: row.key, at: Date.now(), weight, step });
          setEdit(null);
          toast('Weight saved', () => db.weightEvents.delete(id));
        }} />}
    </div>
  );
}

function WeightSheet({ name, assisted, weight, step, onClose, onSave }: { name: string; assisted: boolean; weight: number; step: number; onClose: () => void; onSave: (w: number, step: number) => void }) {
  const [w, setW] = useState<number | null>(weight);
  const [s, setS] = useState<number | null>(Math.abs(step));
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="fields">
        <label>{assisted ? 'Assistance, kg' : 'Working weight, kg'}<Num label="Working weight" value={w} onChange={setW} /></label>
        <label>{assisted ? 'Goes down by, kg' : 'Goes up by, kg'}<Num label="Weight step" value={s} onChange={setS} /></label>
      </div>
      <p className="muted">Used from the next workout you start.</p>
      <button className="btn primary" disabled={w === null || !s} onClick={() => onSave(w!, assisted ? -s! : s!)}>Save</button>
    </Sheet>
  );
}

function Storage() {
  const [info, setInfo] = useState<{ persisted: boolean | null; mb: string | null }>({ persisted: null, mb: null });
  const load = async () => {
    const persisted = (await navigator.storage?.persisted?.()) ?? null;
    const est = await navigator.storage?.estimate?.();
    setInfo({ persisted, mb: est?.usage === undefined ? null : (est.usage / 1048576).toFixed(1) });
  };
  useEffect(() => void load(), []);
  return (
    <section className="card">
      <h2>Storage</h2>
      <p>{info.persisted === null ? 'This browser does not report whether storage is protected.' : info.persisted ? 'Protected: the browser will not clear this log on its own.' : 'Not protected: the browser may clear this log if space runs low. Installing the app to the home screen usually helps.'}{info.mb && ` Using ${info.mb} MB.`}</p>
      {info.persisted === false && <button className="btn" onClick={async () => { await navigator.storage.persist(); await load(); }}>Ask again</button>}
    </section>
  );
}

function Backups() {
  const [erasing, setErasing] = useState(false);
  const [word, setWord] = useState('');
  const [error, setError] = useState('');
  const save = async () => {
    const f = new File([JSON.stringify(await makeBackup())], `workout-log-backup_${ymd(Date.now())}.json`, { type: 'application/json' });
    if (await shareOrSave([f])) toast('Backup ready');
  };
  const restore = async (f: File | undefined) => {
    setError('');
    if (!f) return;
    let b: Backup;
    try {
      b = parseBackup(await f.text());
    } catch (e) {
      return setError((e as Error).message);
    }
    if (!(await ask({ title: 'Restore this backup?', body: `From ${fmtDayYear(+new Date(b.createdAt))}, with ${b.sessions.length} sessions and ${b.body.length} body entries. It replaces everything now in the app.`, action: 'Restore', danger: true }))) return;
    await restoreBackup(b);
    toast('Backup restored');
  };
  return (
    <section className="card">
      <h2>Backup</h2>
      <div className="stack">
        <button className="btn" onClick={save}>Save full backup</button>
        <label className="btn file">Restore from a backup<input type="file" accept=".json,application/json" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn danger" onClick={() => { setWord(''); setErasing(true); }}>Erase all data</button>
      </div>
      {erasing && (
        <Sheet title="Erase all data" onClose={() => setErasing(false)}>
          <p>This removes every session, measurement and setting from this device. It cannot be undone. Save a backup first if you may need it.</p>
          <label className="field">Type DELETE to confirm<input type="text" autoCapitalize="characters" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} /></label>
          <button className="btn danger" disabled={word !== 'DELETE'} onClick={async () => { await eraseAll(); setErasing(false); go('today'); toast('All data erased'); }}>Erase everything</button>
        </Sheet>
      )}
    </section>
  );
}
