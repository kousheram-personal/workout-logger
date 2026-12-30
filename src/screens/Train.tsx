import { useMemo } from 'react';
import type { Ctx } from '../App';
import type { WorkoutKey } from '../types';
import { BodyMap } from '../BodyMap';
import { Thumb } from '../art';
import { PLAN, nextWorkout, plannedSets, weightKey } from '../logic/plan';
import { workingWeights } from '../logic/progression';
import { lastTime, num, previousFor } from '../logic/session';
import { startWorkout } from '../start';
import { Head, Icon, go } from '../ui';

/** Pick one of the five workouts and see what it trains. */
export function Train({ picked, ...ctx }: { picked?: string } & Ctx) {
  const next = nextWorkout(ctx.sessions);
  const k = PLAN.rotation.find((x) => x === picked) ?? next;
  return (
    <div className="train">
      <Head title="Train" back="today" />
      <p className="kicker">{k === next ? 'Next in your plan' : 'Instead of ' + PLAN.workouts[next].title}</p>
      <h2 className="shout">Choose your workout</h2>
      <div className="choices" role="group" aria-label="Workout">
        {PLAN.rotation.map((x) => <button key={x} aria-pressed={x === k} onClick={() => go(`train/${x}`, true)}>{PLAN.workouts[x].title}</button>)}
      </div>
      <section className="card"><BodyMap sets={plannedSets(k)} plain /></section>
      <button className="btn day big gap" onClick={() => startWorkout(k, ctx)}><Icon n="play" />Start workout</button>
      <p className="muted center after">The plan then continues from the workout you pick.</p>
      <ExerciseList k={k} {...ctx} />
    </div>
  );
}

export function ExerciseList({ k, sessions, events }: { k: WorkoutKey } & Ctx) {
  const st = useMemo(() => workingWeights(events, sessions), [events, sessions]);
  const rows = useMemo(() => PLAN.workouts[k].slots.map((x) => ({ x, last: lastTime(previousFor({ slotId: x.id, hevy: x.hevy }, sessions, Date.now())) })), [k, sessions]);
  return (
    <section>
      <h2 className="kicker">Exercises <b>{rows.length}</b></h2>
      <ul className="card lines thumbs">
        {rows.map(({ x, last }) => {
          const weight = st[weightKey(x)].weight;
          return (
            <li key={x.id}>
              <Thumb hevy={x.hevy} />
              <span className="grow">{x.name}<small>{x.sets} sets ({x.repMin === x.repMax ? x.repMax : `${x.repMin}-${x.repMax}`}){last && `, last ${last.weight}`}</small></span>
              <span className={weight === null ? 'mini blank' : 'mini'}><small>{x.assisted ? 'Assist' : 'Today'}</small>{weight === null ? 'kg' : `${num(weight)} kg`}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
