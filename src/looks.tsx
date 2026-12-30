import { saveSettings } from './db';
import type { Look } from './types';

export const LOOKS: { v: Look; t: string; bar: string }[] = [
  { v: 'glass', t: 'Glass', bar: '#0c1c1b' },
  { v: 'calm', t: 'Calm', bar: '#f1e6d3' },
  { v: 'editorial', t: 'Editorial', bar: '#f6f2e8' },
  { v: 'night', t: 'Night', bar: '#000000' },
  { v: 'kinetic', t: 'Kinetic', bar: '#1b1c1e' },
];

export const LookPills = ({ look }: { look: Look }) => (
  <div className="looks" role="group" aria-label="Look">
    {LOOKS.map((l) => <button key={l.v} aria-pressed={look === l.v} onClick={() => saveSettings({ look: l.v })}><span>{l.t}</span></button>)}
  </div>
);
