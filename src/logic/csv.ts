import type { BodyEntry, Cardio, CardioType, Entry, MobilityDay, Session, SetRow, SetType, Variant } from '../types';
import { fmtCsv, parseCsvDate, ymd } from './dates';
import { isCompleted, slotByHevy } from './plan';
import { newSet, uid } from './session';

const COLS = ['title', 'start_time', 'end_time', 'description', 'exercise_title', 'superset_id', 'exercise_notes', 'set_index', 'set_type', 'weight_kg', 'reps', 'distance_km', 'duration_seconds', 'rpe'];
export const WORKOUT_HEADER = COLS.map((c) => `"${c}"`).join(',');
export const BODY_HEADER = 'date,time,weight_kg,waist_cm,systolic,diastolic,knee_to_wall_left_cm,knee_to_wall_right_cm,steps,sleep_hours,mobility_done,notes';

export const CARDIO_TITLES: Record<CardioType, string> = {
  treadmill: 'Treadmill', walking: 'Walking', cycling: 'Cycling', elliptical: 'Elliptical Trainer',
};

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const n = (x: number | null | undefined) => (x === null || x === undefined ? '' : String(Math.round(x * 1000) / 1000));

function inOrderDone(entries: Entry[]): Entry[] {
  const first = (e: Entry) => Math.min(...e.sets.filter((s) => s.done && s.doneAt).map((s) => s.doneAt!));
  // Exercises without a time (ticked later, while editing) come last, in list order.
  return [...entries].sort((a, b) => (first(a) === first(b) ? 0 : first(a) - first(b)));
}

function setNotes(e: Entry, done: SetRow[]): string {
  const variants = done.flatMap((s, i) => (s.variant ? [`set ${i + 1} ${s.variant}`] : [])).join('; ');
  return [variants, e.note].filter(Boolean).join('; ');
}

function cardioNotes(c: Cardio): string {
  return [c.avgHr !== null && `avg HR ${c.avgHr}`, c.maxHr !== null && `max HR ${c.maxHr}`, c.notes].filter(Boolean).join('; ');
}

export function workoutCsv(sessions: Session[]): string {
  const lines = [WORKOUT_HEADER];
  for (const s of sessions.filter(isCompleted).sort((a, b) => b.start - a.start)) {
    const head = [q(s.title), q(fmtCsv(s.start)), q(fmtCsv(s.end ?? s.start)), q(s.description)];
    const entries = inOrderDone(s.entries.filter((e) => e.sets.some((x) => x.done)));
    const supersets = new Map<string, number>();
    for (const e of entries) {
      const done = e.sets.filter((x) => x.done);
      let superset = '';
      if (e.pair && !s.separate.includes(e.pair) && entries.filter((x) => x.pair === e.pair).length > 1) {
        if (!supersets.has(e.pair)) supersets.set(e.pair, supersets.size);
        superset = String(supersets.get(e.pair));
      }
      done.forEach((x, i) => {
        lines.push([...head, q(e.hevy), superset, q(setNotes(e, done)), i, q(x.type), n(x.weight), n(x.reps), n(x.km), n(x.secs), x.left === null ? '' : n(10 - x.left)].join(','));
      });
    }
    if (s.cardio?.done) {
      const c = s.cardio;
      lines.push([...head, q(CARDIO_TITLES[c.type]), '', q(cardioNotes(c)), 0, q('normal'), '', '', n(c.km), c.minutes === null ? '' : n(Math.round(c.minutes * 60)), ''].join(','));
    }
  }
  return lines.join('\n') + '\n';
}

/** RFC 4180 parser: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

function numOrNull(s: string, line: number): number | null {
  if (s.trim() === '') return null;
  const v = Number(s);
  if (!Number.isFinite(v)) throw new Error(`Row ${line}: "${s}" is not a number.`);
  return v;
}

const TYPES: SetType[] = ['normal', 'warmup', 'dropset', 'failure'];
const sessionKey = (title: string, start: number) => `${title}|${fmtCsv(start)}`;

function takeVariants(e: Entry) {
  if (e.hevy !== 'Push Up') return;
  const m = /^set \d+ (?:floor|band|raised bar)(?:; set \d+ (?:floor|band|raised bar))*(?:; |$)/.exec(e.note);
  if (!m) return;
  for (const p of m[0].matchAll(/set (\d+) (floor|band|raised bar)/g)) {
    const s = e.sets[+p[1] - 1];
    if (s) s.variant = p[2] as Variant;
  }
  e.note = e.note.slice(m[0].length);
}

function asCardio(e: Entry): Cardio | null {
  const type = (Object.keys(CARDIO_TITLES) as CardioType[]).find((k) => CARDIO_TITLES[k] === e.hevy);
  const s = e.sets[0];
  if (!type || e.sets.length !== 1 || s.type !== 'normal' || s.reps !== null || s.weight !== null || s.left !== null) return null;
  let notes = e.note;
  const take = (re: RegExp) => {
    const m = re.exec(notes);
    if (!m) return null;
    notes = notes.slice(m[0].length);
    return +m[1];
  };
  const avgHr = take(/^avg HR ([\d.]+)(?:; |$)/);
  const maxHr = take(/^max HR ([\d.]+)(?:; |$)/);
  return { type, minutes: s.secs ? s.secs / 60 : null, km: s.km ?? null, avgHr, maxHr, notes, done: true };
}

/** Throws an Error with a readable message when the file is not a workout CSV. */
export function parseWorkoutCsv(text: string): Session[] {
  const [header, ...rows] = parseCsv(text);
  if (!header || COLS.some((c, i) => header[i]?.trim() !== c)) throw new Error('This is not a workout CSV in the expected format. The header row does not match.');
  const byKey = new Map<string, Session>();
  rows.forEach((r, i) => {
    const line = i + 2;
    if (r.length < COLS.length) throw new Error(`Row ${line}: ${COLS.length} columns expected, ${r.length} found.`);
    const [title, startText, endText, description, exercise, superset, notes, index, type] = r;
    const start = parseCsvDate(startText ?? '');
    if (start === null) throw new Error(`Row ${line}: cannot read the start time "${startText ?? ''}".`);
    if (!exercise) return;
    if (!TYPES.includes(type as SetType)) throw new Error(`Row ${line}: unknown set type "${type}".`);
    const key = sessionKey(title, start);
    let s = byKey.get(key);
    if (!s) {
      s = { id: uid(), workoutId: null, title, status: 'done', start, end: parseCsvDate(endText) ?? start, savedAt: Date.now(), description, entries: [], separate: [], cardio: null, imported: true };
      byKey.set(key, s);
    }
    const setIndex = numOrNull(index, line) ?? 0;
    let e = s.entries.at(-1);
    if (!e || e.hevy !== exercise || setIndex === 0) {
      const slot = slotByHevy(exercise);
      const pairNo = numOrNull(superset, line);
      e = { id: uid(), slotId: null, name: slot?.name ?? exercise, hevy: exercise, muscle: slot?.muscle ?? 'Other', sets: [], note: notes, ...(slot?.assisted && { assisted: true }), ...(pairNo !== null && { pair: String.fromCharCode(65 + pairNo) }) };
      s.entries.push(e);
    }
    const rpe = numOrNull(r[13] ?? '', line);
    const km = numOrNull(r[11] ?? '', line);
    const secs = numOrNull(r[12] ?? '', line);
    e.sets.push(newSet({
      type: type as SetType, weight: numOrNull(r[9] ?? '', line), reps: numOrNull(r[10] ?? '', line),
      left: rpe === null ? null : 10 - rpe, done: true, ...(km !== null && { km }), ...(secs !== null && { secs }),
    }));
  });
  for (const s of byKey.values()) {
    s.entries.forEach(takeVariants);
    const last = s.entries.at(-1);
    const c = last ? asCardio(last) : null;
    if (c) {
      s.cardio = c;
      s.entries.pop();
    }
  }
  return [...byKey.values()];
}

export function splitNew(parsed: Session[], existing: Session[]): { fresh: Session[]; duplicates: number } {
  const have = new Set(existing.map((s) => sessionKey(s.title, s.start)));
  const fresh = parsed.filter((s) => !have.has(sessionKey(s.title, s.start)));
  return { fresh, duplicates: parsed.length - fresh.length };
}

const plain = (s: string) => (/[",\r\n]/.test(s) ? q(s) : s);

export function bodyCsv(entries: BodyEntry[], mobility: MobilityDay[]): string {
  const mob = new Map(mobility.map((m) => [m.date, [...new Set(m.done.map((d) => d.split(':')[1]))].join(';')]));
  const rows = [...entries].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((e) => {
    // Several entries on one day: list the mobility work once.
    const done = mob.get(e.date) ?? '';
    mob.delete(e.date);
    return { key: e.date + e.time, line: [e.date, e.time, n(e.weight), n(e.waist), n(e.sys), n(e.dia), n(e.kneeL), n(e.kneeR), n(e.steps), n(e.sleep), done, plain(e.notes)].join(',') };
  });
  for (const [date, done] of mob) if (done) rows.push({ key: date, line: [date, '', '', '', '', '', '', '', '', '', done, ''].join(',') });
  rows.sort((a, b) => a.key.localeCompare(b.key));
  return [BODY_HEADER, ...rows.map((r) => r.line)].join('\n') + '\n';
}

export const fileName = (kind: 'workouts' | 'body', from: string, to: string) => `${kind}_${from}_to_${to}.csv`;
export const sessionDay = (s: Session) => ymd(s.start);
