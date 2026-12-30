import { memo, type CSSProperties } from 'react';
import body from './body.json';

const PARTS = Object.entries(body.parts);

/**
 * Front and back of the body with the trained muscles lit: more sets, brighter colour.
 * With a goal the colour is the share of it that is done, and the brightest means all of it.
 * Shapes from GymMane by InlitX (GPL-3.0), regrouped to the muscles of this plan.
 */
export const BodyMap = memo(function BodyMap({ sets, goal, animate, mini, plain }: { sets: Record<string, number>; goal?: Record<string, number>; animate?: boolean; mini?: boolean; plain?: boolean }) {
  const worked = Object.keys(sets).filter((m) => sets[m] > 0).sort((a, b) => sets[b] - sets[a]);
  const top = Math.max(1, ...worked.map((m) => sets[m]));
  return (
    <svg className={['body-map', animate && 'animate', mini && 'mini-body', plain && 'plain'].filter(Boolean).join(' ')} viewBox="0 0 535 462"
      {...(mini ? { 'aria-hidden': true } : { role: 'img', 'aria-label': worked.length ? `Muscles: ${worked.join(', ')}` : 'No muscles trained yet' })}>
      {!mini && body.base.map((d) => <path key={d.slice(0, 24)} className="base" d={d} />)}
      {PARTS.map(([m, d]) => {
        const at = worked.indexOf(m);
        if (at < 0) return <path key={m} className="muscle" d={d} />;
        const level = goal?.[m] ? Math.floor(Math.min(1, sets[m] / goal[m]) * 3) : Math.round((sets[m] / top) * 3);
        const style = { '--c': `var(--h${1 + level})`, '--at': `${300 + at * 220}ms` } as CSSProperties;
        return <path key={m} className="muscle on" style={style} d={d} />;
      })}
    </svg>
  );
});
