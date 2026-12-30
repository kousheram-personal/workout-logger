import { useEffect } from 'react';
import { beep, buzz, useNow, useWakeLock } from './device';
import { db, setRest, useRest, useSessions, useSettings, useWeightEvents, type Rest } from './db';
import type { Session, Settings, WeightEvent } from './types';
import { fmtClock } from './logic/dates';
import { Icon, Overlays, go, useRoute } from './ui';
import { LOOKS, LookPills } from './looks';
import { Scene } from './Scene';
import { Today } from './screens/Today';
import { SessionScreen } from './screens/Workout';
import { Summary } from './screens/Summary';
import { Intervals } from './screens/Intervals';
import { History } from './screens/History';
import { Progress } from './screens/Progress';
import { Body } from './screens/Body';
import { Mobility } from './screens/Mobility';
import { ExportImport } from './screens/ExportImport';
import { About, More, SettingsScreen } from './screens/Settings';

export interface Ctx {
  sessions: Session[];
  settings: Settings;
  events: WeightEvent[];
}

const TABS = [
  ['today', 'Today', 'today'],
  ['history', 'History', 'history'],
  ['progress', 'Progress', 'progress'],
  ['body', 'Body', 'body'],
  ['more', 'More', 'more'],
] as const;

export function App() {
  const sessions = useSessions();
  const settings = useSettings();
  const events = useWeightEvents();
  const [page, id] = useRoute();

  const look = settings?.look ?? 'glass';
  useEffect(() => {
    document.documentElement.dataset.look = look;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', LOOKS.find((l) => l.v === look)!.bar);
  }, [look]);
  useEffect(() => {
    // Braces matter: newer browsers return a promise from scrollTo, which React would treat as a cleanup.
    window.scrollTo(0, 0);
  }, [page, id]);

  const active = sessions?.find((s) => s.status === 'active');
  useWakeLock(!!settings?.keepAwake && !!active && ['workout', 'intervals'].includes(page));

  if (!sessions || !settings || !events) return null;
  const ctx: Ctx = { sessions, settings, events };
  // The interval timer exists only on Upper, and only while the blood pressure switch is on.
  const view = page === 'intervals' && !(active?.workoutId === 'upper' && settings.intervalsAllowed) ? 'workout' : page;
  const focus = ['workout', 'session', 'summary', 'intervals'].includes(view);

  const screen = () => {
    switch (view) {
      case 'workout':
        return active ? <SessionScreen key={active.id} s={active} {...ctx} /> : <Today {...ctx} />;
      case 'session': {
        const s = sessions.find((x) => x.id === id);
        return s ? <SessionScreen key={s.id} s={s} {...ctx} /> : <History {...ctx} />;
      }
      case 'summary': {
        const s = sessions.find((x) => x.id === id);
        return s ? <Summary s={s} {...ctx} /> : <Today {...ctx} />;
      }
      case 'intervals':
        return active ? <Intervals s={active} {...ctx} /> : <Today {...ctx} />;
      case 'history': return <History {...ctx} />;
      case 'progress': return <Progress {...ctx} />;
      case 'body': return <Body {...ctx} />;
      case 'mobility': return <Mobility />;
      case 'export': return <ExportImport {...ctx} />;
      case 'settings': return <SettingsScreen {...ctx} />;
      case 'about': return <About />;
      case 'more': return <More />;
      default: return <Today {...ctx} />;
    }
  };
  const tab = TABS.some((t) => t[0] === page) ? page : ['mobility', 'export', 'settings', 'about'].includes(page) ? 'more' : 'today';

  return (
    <>
      <Scene />
      <main data-page={view}>
        <LookPills look={look} />
        <div className="screen" key={`${view}/${id ?? ''}`}>{screen()}</div>
      </main>
      <div className="dock">
        {active && view !== 'intervals' && <RestBar settings={settings} />}
        {!focus && (
          <nav aria-label="Main">
            {TABS.map(([r, t, i]) => (
              <button key={r} aria-current={tab === r ? 'page' : undefined} onClick={() => go(r)}><Icon n={i} />{t}</button>
            ))}
          </nav>
        )}
      </div>
      <Overlays />
    </>
  );
}

function RestBar({ settings }: { settings: Settings }) {
  const rest = useRest();
  return rest ? <RestRunning rest={rest} settings={settings} /> : null;
}

function RestRunning({ rest, settings }: { rest: Rest; settings: Settings }) {
  const now = useNow(250);
  const left = Math.ceil((rest.end - now) / 1000);
  const over = left <= 0;
  useEffect(() => {
    if (!over || rest.alerted) return;
    // Coming back long after the end: show it, but do not make noise.
    if (Date.now() - rest.end < 5000) {
      if (settings.sound) beep(3);
      if (settings.vibration) buzz([250, 120, 250]);
    }
    void setRest({ ...rest, alerted: true });
  }, [over, rest, settings]);

  const add = (s: number) =>
    db.transaction('rw', db.kv, async () => {
      const r = (await db.kv.get('rest'))?.value as Rest | undefined;
      if (!r) return;
      const end = Math.max(Date.now(), Math.max(r.end, s > 0 ? Date.now() : 0) + s * 1000);
      await setRest({ ...r, end, total: Math.max(r.total, (end - Date.now()) / 1000), alerted: end <= Date.now() });
    });
  return (
    <section className={over ? 'rest over' : 'rest'} aria-label="Rest timer">
      <div className="rest-fill" style={{ transform: `scaleX(${over ? 1 : Math.min(1, left / rest.total)})` }} />
      <div className="rest-time"><b data-testid="rest-left">{over ? 'Go' : fmtClock(left)}</b><small>{over ? `Rest ended ${fmtClock(-left)} ago` : rest.label}</small></div>
      <button onClick={() => add(-15)} aria-label="15 seconds less">-15</button>
      <button onClick={() => add(15)} aria-label="15 seconds more">+15</button>
      <button onClick={() => setRest(null)}>{over ? 'Close' : 'Skip'}</button>
    </section>
  );
}
