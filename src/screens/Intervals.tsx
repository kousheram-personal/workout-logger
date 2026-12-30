import { useEffect, useRef } from 'react';
import type { Ctx } from '../App';
import type { Session } from '../types';
import { mutate, setIntervalRun, useIntervalRun } from '../db';
import { beep, buzz, unlockAudio, useNow } from '../device';
import { cardioFor, intervalPhases, planWeek } from '../logic/plan';
import { fmtClock } from '../logic/dates';
import { Head, ask, go } from '../ui';

const TOTAL = 1800;

export function Intervals({ s, settings }: { s: Session } & Ctx) {
  const run = useIntervalRun();
  const now = useNow(250);
  const rounds = run?.rounds ?? cardioFor('upper', planWeek(s.start, settings.planStart).week, true).rounds!;
  const phases = intervalPhases(rounds);
  const t = run ? Math.min(TOTAL, Math.max(0, ((run.pausedAt ?? now) - run.start) / 1000)) : 0;
  const done = t >= TOTAL;
  const index = done ? phases.length : phases.findIndex((p) => t < p.end);
  const phase = phases[Math.min(index, phases.length - 1)];
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (!run) {
      last.current = null;
      return;
    }
    if (last.current !== null && index > last.current) {
      if (settings.sound) beep(phases[index]?.name === 'Hard' ? 3 : 2, phases[index]?.name === 'Hard' ? 1046 : 660);
      if (settings.vibration) buzz([300, 100, 300]);
    }
    last.current = index;
  }, [index, run, settings, phases]);

  if (run === undefined) return null;
  const save = async (minutes: number) => {
    await mutate(s.id, (x) => { if (x.cardio) { x.cardio.minutes = minutes; x.cardio.done = true; } });
    await setIntervalRun(null);
    go('workout', true);
  };
  const stop = async () => {
    const minutes = Math.round(t / 60);
    if (await ask({ title: 'Stop the intervals?', body: `${minutes} min will be saved as cardio.`, action: 'Stop and save' })) await save(minutes);
  };
  return (
    <div className={`intervals ${run && !done ? phase.name.toLowerCase() : ''}`}>
      <Head title="Intervals" back="workout" />
      <div className="phase">
        <p className="phase-name" aria-live="polite">{done ? 'Finished' : phase.name}</p>
        <p className="phase-time">{fmtClock(done ? 0 : Math.ceil(phase.end - t))}</p>
        <p className="phase-round">{done ? '30 min' : phase.round ? `Round ${phase.round} of ${rounds}` : index === 0 ? 'Warm up' : 'Easy to the end'}</p>
      </div>
      <div className="track" aria-hidden="true">{phases.map((p, i) => <i key={p.start} className={`${p.name.toLowerCase()} ${i < index ? 'past' : i === index ? 'now' : ''}`} style={{ flexGrow: p.end - p.start }} />)}</div>
      <p className="muted center">{fmtClock(t)} of 30:00. Hard parts at heart rate 155-165.</p>
      <div className="stack">
        {!run && <button className="btn primary big" onClick={() => { unlockAudio(); void setIntervalRun({ sessionId: s.id, rounds, start: Date.now(), pausedAt: null }); }}>Start</button>}
        {run && !done && (run.pausedAt
          ? <button className="btn primary big" onClick={() => { unlockAudio(); void setIntervalRun({ ...run, start: run.start + Date.now() - run.pausedAt!, pausedAt: null }); }}>Continue</button>
          : <button className="btn primary big" onClick={() => setIntervalRun({ ...run, pausedAt: Date.now() })}>Pause</button>)}
        {run && !done && <button className="btn" onClick={stop}>Stop</button>}
        {done && <button className="btn primary big" onClick={() => save(30)}>Save 30 min</button>}
      </div>
    </div>
  );
}
