import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { fmtDayYear, fmtShort } from './logic/dates';
import type { Point } from './logic/stats';

export interface Line {
  name: string;
  points: Point[];
}
const r1 = (n: number) => String(Math.round(n * 10) / 10);

function niceTicks(min: number, max: number): number[] {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const raw = (max - min) / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/** Line chart with a crosshair readout and a table view. `flip` puts low values on top (assistance). */
export function LineChart({ title, unit, lines, flip }: { title: string; unit: string; lines: Line[]; flip?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width)));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const used = lines.filter((l) => l.points.length);
  const all = used.flatMap((l) => l.points);
  const times = [...new Set(all.map((p) => p.at))].sort((a, b) => a - b);
  const H = 176;
  const L = 40;
  const R = 14;
  const T = 12;
  const B = 24;
  const ticks = all.length ? niceTicks(Math.min(...all.map((p) => p.value)), Math.max(...all.map((p) => p.value))) : [0, 1];
  const lo = ticks[0];
  const hi = ticks.at(-1)!;
  const t0 = times[0] ?? 0;
  const t1 = times.at(-1) ?? 1;
  const x = (t: number) => (t1 === t0 ? L + (w - L - R) / 2 : L + ((t - t0) / (t1 - t0)) * (w - L - R));
  const y = (v: number) => {
    const f = (v - lo) / (hi - lo);
    return T + (flip ? f : 1 - f) * (H - T - B);
  };
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setAt(times.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a), times[0]));
  };
  const shown = at !== null && times.includes(at) ? at : (times.at(-1) ?? null);
  const valueAt = (l: Line, t: number) => l.points.findLast((p) => p.at === t)?.value;
  return (
    <figure className="chart">
      <figcaption>
        <b>{title}</b>
        {shown !== null && (
          <span className="readout">{used.map((l, i) => valueAt(l, shown) === undefined ? null : <span key={l.name}>{used.length > 1 && <><i className={`key s${i}`} />{l.name} </>}<strong>{r1(valueAt(l, shown)!)}</strong></span>)} {unit}<small>{fmtDayYear(shown)}</small></span>
        )}
      </figcaption>
      <div ref={box}>
        {all.length === 0 ? <p className="empty">No data yet.</p> : (
          <svg width={w} height={H} role="img" aria-label={`${title}, ${times.length} points. Values are in the table below.`} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setAt(null)}>
            {ticks.map((v) => <g key={v}><line className="grid" x1={L} x2={w - R} y1={y(v)} y2={y(v)} /><text x={L - 6} y={y(v) + 4} textAnchor="end">{Math.round(v * 100) / 100}</text></g>)}
            <text x={times.length > 1 ? L : x(t0)} y={H - 6} textAnchor={times.length > 1 ? 'start' : 'middle'}>{fmtShort(t0)}</text>
            {times.length > 1 && <text x={w - R} y={H - 6} textAnchor="end">{fmtShort(t1)}</text>}
            {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />}
            {used.map((l, i) => (
              <g key={l.name} className={`s${i}`}>
                <polyline points={l.points.map((p) => `${x(p.at)},${y(p.value)}`).join(' ')} />
                {l.points.filter((p, j) => l.points.length <= 12 || j === l.points.length - 1 || p.at === at).map((p, j) => <circle key={`${p.at}-${j}`} cx={x(p.at)} cy={y(p.value)} r={p.at === shown ? 5 : 4} />)}
              </g>
            ))}
          </svg>
        )}
      </div>
      {all.length > 0 && (
        <details className="table"><summary>Table</summary>
          <table><thead><tr><th>Date</th>{used.map((l) => <th key={l.name}>{used.length > 1 ? l.name : unit}</th>)}</tr></thead>
            <tbody>{[...times].reverse().map((t) => <tr key={t}><td>{fmtDayYear(t)}</td>{used.map((l) => <td key={l.name}>{valueAt(l, t) === undefined ? '' : r1(valueAt(l, t)!)}</td>)}</tr>)}</tbody></table>
        </details>
      )}
    </figure>
  );
}
