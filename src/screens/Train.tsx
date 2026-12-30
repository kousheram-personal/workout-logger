import { useMemo } from 'react';
import type { Ctx } from '../App';
import type { WorkoutKey } from '../types';
import { BodyMap } from '../BodyMap';
import { PLAN, nextWorkout, plannedSets, weightKey } from '../logic/plan';
import { workingWeights } from '../logic/progression';
import { num } from '../logic/session';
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
  const rows = PLAN.workouts[k].slots;
  return (
    <section>
      <div className="card-head edit-head"><h2 className="kicker">Exercises <b>{rows.length}</b></h2><button className="link" onClick={() => go(`plan/${k}`)}>Edit</button></div>
      <ul className="card lines">
        {rows.map((x) => {
          const weight = st[weightKey(x)].weight;
          return (
            <li key={x.id}>
              <span className="grow">{x.name}<small>{x.sets} sets ({x.repMin === x.repMax ? x.repMax : `${x.repMin}-${x.repMax}`}){x.assisted && ', assistance'}</small></span>
              {weight !== null && <span className="mini">{num(weight)} kg</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
