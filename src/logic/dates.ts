const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const p2 = (n: number) => String(n).padStart(2, '0');

type D = Date | number;
const d = (x: D) => new Date(x);

export const ymd = (x: D) => `${d(x).getFullYear()}-${p2(d(x).getMonth() + 1)}-${p2(d(x).getDate())}`;
export const hm = (x: D) => `${p2(d(x).getHours())}:${p2(d(x).getMinutes())}`;

export function parseYmd(s: string): Date {
  const [y, m, day] = s.split('-').map(Number);
  return new Date(y, m - 1, day);
}

export const startOfDay = (x: D) => new Date(d(x).getFullYear(), d(x).getMonth(), d(x).getDate());
export const addDays = (x: D, n: number) => new Date(d(x).getFullYear(), d(x).getMonth(), d(x).getDate() + n);
export const mondayOf = (x: D) => addDays(x, -((d(x).getDay() + 6) % 7));
/** Whole calendar days from a to b, unaffected by clock changes. */
export const daysBetween = (a: D, b: D) => Math.round((+startOfDay(b) - +startOfDay(a)) / 86400000);

/** "4 Jan 2027, 07:18" */
export const fmtCsv = (x: D) => `${d(x).getDate()} ${MONTHS[d(x).getMonth()]} ${d(x).getFullYear()}, ${hm(x)}`;

export function parseCsvDate(s: string): number | null {
  const m = /^\s*(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})\s*$/.exec(s);
  if (!m) return null;
  const month = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  if (month < 0) return null;
  return +new Date(+m[3], month, +m[1], +m[4], +m[5]);
}

/** "Mon 4 Jan" */
export const fmtDay = (x: D) => `${DAYS[d(x).getDay()]} ${d(x).getDate()} ${MONTHS[d(x).getMonth()]}`;
export const fmtDayYear = (x: D) => `${fmtDay(x)} ${d(x).getFullYear()}`;
/** "4 Jan" */
export const fmtShort = (x: D) => `${d(x).getDate()} ${MONTHS[d(x).getMonth()]}`;

export function fmtDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  return (h ? `${h}:${p2(Math.floor(s / 60) % 60)}` : `${Math.floor(s / 60)}`) + `:${p2(s % 60)}`;
}

/** Value for <input type="datetime-local">. */
export const toLocalInput = (x: D) => `${ymd(x)}T${hm(x)}`;
export const fromLocalInput = (s: string) => {
  const t = +new Date(s);
  return Number.isNaN(t) ? null : t;
};
