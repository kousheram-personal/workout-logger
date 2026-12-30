import type { BodyEntry, MobilityDay, Session, Settings } from '../types';
import { fileName, sessionDay } from './csv';
import { addDays, daysBetween, mondayOf, ymd } from './dates';
import { isCompleted } from './plan';

export type Range = 'since' | 'week' | 'last' | 'all' | 'custom';
type Marks = Pick<Settings, 'workoutsExportedTo' | 'bodyExportedTo'>;

/** What a range contains, and the file names for it. */
export function pickExport(range: Range, now: number, all: { sessions: Session[]; body: BodyEntry[]; mobility: MobilityDay[] }, marks: Marks, custom: [string, string]) {
  const today = ymd(now);
  const monday = mondayOf(now);
  const bounds: [string, string] | null =
    range === 'week' ? [ymd(monday), today] : range === 'last' ? [ymd(addDays(monday, -7)), ymd(addDays(monday, -1))] : range === 'custom' ? custom : null;
  const within = (d: string) => !bounds || (d >= bounds[0] && d <= bounds[1]);
  const since = range === 'since';

  const sessions = all.sessions.filter((s) => isCompleted(s) && (since ? !s.imported && s.savedAt > marks.workoutsExportedTo : within(sessionDay(s))));
  const body = all.body.filter((b) => (since ? b.savedAt > marks.bodyExportedTo : within(b.date)));
  const mobility = all.mobility.filter((m) => m.done.length > 0 && (since ? m.savedAt > marks.bodyExportedTo || body.some((b) => b.date === m.date) : within(m.date)));

  const span = (days: string[]): [string, string] => {
    if (bounds) return bounds;
    const sorted = [...days].sort();
    return [sorted[0] ?? today, sorted.at(-1) ?? today];
  };
  return {
    sessions, body, mobility,
    workoutsName: fileName('workouts', ...span(sessions.map(sessionDay))),
    bodyName: fileName('body', ...span([...body, ...mobility].map((x) => x.date))),
  };
}

/** Only ranges that include everything new may move the "since last export" marks. */
export function marksAfter(range: Range, kinds: ('workouts' | 'body')[], now: number): Partial<Settings> {
  const full = range === 'since' || range === 'all';
  return {
    lastExportAt: now,
    ...(full && kinds.includes('workouts') && { workoutsExportedTo: now }),
    ...(full && kinds.includes('body') && { bodyExportedTo: now }),
  };
}

/** Days since the last export when that is more than 7, else null. Never exported: counts from the first saved workout. */
export function exportOverdue(lastExportAt: number | null, sessions: Session[], now: number): number | null {
  const own = sessions.filter((s) => isCompleted(s) && !s.imported);
  const from = lastExportAt ?? (own.length ? Math.min(...own.map((s) => s.savedAt)) : null);
  if (from === null) return null;
  const days = daysBetween(from, now);
  return days > 7 ? days : null;
}
