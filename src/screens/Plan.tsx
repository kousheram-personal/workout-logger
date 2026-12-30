import { useState } from 'react';
import type { Ctx } from '../App';
import type { Slot, WorkoutKey } from '../types';
import { changePlan } from '../db';
import { ALL_SLOTS, BODY_PARTS, ORIGINAL_SLOTS, PLAN, nextWorkout, weightKey } from '../logic/plan';
import { workingWeights, type WeightState } from '../logic/progression';
import { moveSlot, partnerOf, removeSlot, saveSlot } from '../logic/edit';
import { num, previousFor, uid } from '../logic/session';
import { Head, Icon, Num, Sheet, Switch, ask, go, toast } from '../ui';

/** Exercises, sets, reps, weights and order of the five workouts. */
export function PlanScreen({ picked, sessions, events, settings }: { picked?: string } & Ctx) {
  const k = PLAN.rotation.find((x) => x === picked) ?? nextWorkout(sessions);
  const { title, slots } = PLAN.workouts[k];
  const st = workingWeights(events, sessions);
  const [form, setForm] = useState<{ slot: Slot; isNew: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const before = settings.plan;

  const start = (name: string) => {
    setAdding(false);
    setForm({ slot: newSlot(name, st, sessions), isNew: true });
  };
  const reset = async () => {
    if (!(await ask({ title: 'Go back to the original plan?', body: 'All five workouts get their original exercises, sets and reps. Your weights and your history stay.', action: 'Use original plan', danger: true }))) return;
    await changePlan(() => null);
    toast('Original plan restored', () => changePlan(() => before));
  };

  return (
    <div className="train">
      <Head title="Edit plan" back="more" />
      <div className="choices" role="group" aria-label="Workout">
        {PLAN.rotation.map((x) => <button key={x} aria-pressed={x === k} onClick={() => go(`plan/${x}`, true)}>{PLAN.workouts[x].title}</button>)}
      </div>
      <ul className="card lines tap plan-list">
        {slots.map((x, i) => {
          const w = st[weightKey(x)].weight;
          const partner = partnerOf(slots, x.id);
          return (
            <li key={x.id}>
              <button className="open" aria-label={`Edit ${x.name}`} onClick={() => setForm({ slot: x, isNew: false })}>
                <span className="grow">{x.name}<small>{x.sets} {x.sets === 1 ? 'set' : 'sets'} ({x.repMin === x.repMax ? x.repMax : `${x.repMin}-${x.repMax}`}){w !== null && `, ${num(w)} kg`}</small>{partner && <small>Alternates with {partner.name}</small>}</span>
              </button>
              <button className="icon-btn" aria-label={`Move ${x.name} up`} disabled={i === 0} onClick={() => changePlan((p) => moveSlot(p[k].slots, x.id, -1))}><Icon n="up" /></button>
              <button className="icon-btn" aria-label={`Move ${x.name} down`} disabled={i === slots.length - 1} onClick={() => changePlan((p) => moveSlot(p[k].slots, x.id, 1))}><Icon n="down" /></button>
            </li>
          );
        })}
      </ul>
      <button className="btn big gap" onClick={() => setAdding(true)}><Icon n="plus" />Add exercise</button>
      <p className="muted center after">Changes are used from the next {title} you start. Finished workouts stay as they are.</p>
      {before && <button className="btn danger gap" onClick={reset}>Go back to the original plan</button>}

      {adding && <AddSheet names={[...new Set([...ALL_SLOTS, ...ORIGINAL_SLOTS].map((x) => x.name))].sort()} onPick={start} onClose={() => setAdding(false)} />}
      {form && <SlotSheet key={form.slot.id} {...form} k={k} weight={form.isNew ? form.slot.start : st[weightKey(form.slot)].weight} step={form.isNew ? form.slot.step : st[weightKey(form.slot)].step} onClose={() => setForm(null)} />}
    </div>
  );
}

/** A known exercise keeps its history, and shares its weight with the other days that have it. */
function newSlot(name: string, st: WeightState, sessions: Ctx['sessions']): Slot {
  const same = (x: Slot) => x.name.toLowerCase() === name.toLowerCase();
  const now = ALL_SLOTS.find(same);
  const known = now ?? ORIGINAL_SLOTS.find(same);
  const base = { id: uid(), sets: 3, rest: 90, best: '' };
  if (!known) return { ...base, name, hevy: name, muscle: BODY_PARTS[0], repMin: 8, repMax: 12, start: null, step: 2.5 };
  const { hevy, muscle, repMin, repMax, rest, assisted, nextText } = known;
  const w = now ? st[weightKey(now)] : { weight: previousFor({ slotId: null, hevy }, sessions, Infinity)?.work[0]?.weight ?? known.start, step: known.step };
  return { ...base, name: known.name, hevy, muscle, repMin, repMax, rest, start: w.weight, step: w.step, ...(assisted && { assisted }), ...(nextText && { nextText }), ...(now && { group: weightKey(now) }) };
}

function AddSheet({ names, onPick, onClose }: { names: string[]; onPick: (name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const text = q.trim();
  const found = names.filter((x) => x.toLowerCase().includes(text.toLowerCase()));
  return (
    <Sheet title="Add exercise" onClose={onClose}>
      <input type="text" aria-label="Exercise name" placeholder="Type a new name or search" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="stack list">
        {text && !names.some((x) => x.toLowerCase() === text.toLowerCase()) && <button className="row" onClick={() => onPick(text)}>Add "{text}"</button>}
        {found.map((x) => <button key={x} className="row" onClick={() => onPick(x)}>{x}</button>)}
      </div>
    </Sheet>
  );
}

function SlotSheet({ slot, isNew, k, weight, step, onClose }: { slot: Slot; isNew: boolean; k: WorkoutKey; weight: number | null; step: number; onClose: () => void }) {
  const { slots } = PLAN.workouts[k];
  const [name, setName] = useState(slot.name);
  const [muscle, setMuscle] = useState(slot.muscle);
  const [sets, setSets] = useState<number | null>(slot.sets);
  const [from, setFrom] = useState<number | null>(slot.repMin);
  const [to, setTo] = useState<number | null>(slot.repMax);
  const [kg, setKg] = useState(weight);
  const [up, setUp] = useState<number | null>(Math.abs(step));
  const [rest, setRest] = useState<number | null>(slot.rest);
  const [assisted, setAssisted] = useState(!!slot.assisted);
  const [partner, setPartner] = useState(partnerOf(slots, slot.id)?.id ?? '');
  const [note, setNote] = useState(slot.note ?? '');
  const shared = PLAN.rotation.filter((x) => PLAN.workouts[x].slots.some((y) => y.id !== slot.id && weightKey(y) === weightKey(slot))).map((x) => PLAN.workouts[x].title);
  const wrong = !name.trim() ? 'Give the exercise a name.'
    : !sets || sets > 10 ? 'Sets must be between 1 and 10.'
    : !from || !to || to > 100 ? 'Reps must be between 1 and 100.'
    : from > to ? 'The lowest reps cannot be more than the highest.' : '';

  const save = async () => {
    const next: Slot = { ...slot, name: name.trim(), muscle, sets: sets!, repMin: from!, repMax: to!, rest: Math.min(rest ?? 90, 900) };
    const signed = assisted && up ? -up : (up ?? 0);
    if (note.trim()) next.note = note.trim();
    else delete next.note;
    if (assisted) next.assisted = true;
    else delete next.assisted;
    if (isNew) Object.assign(next, { start: kg, step: signed });
    if (sets === 1) delete next.floorSet;
    onClose();
    await changePlan((p) => saveSlot(p[k].slots, next, partner || null), { key: weightKey(next), weight: kg, step: signed });
    toast(isNew ? `${next.name} added` : 'Saved');
  };
  const remove = async () => {
    const before = structuredClone(PLAN.workouts);
    onClose();
    await changePlan((p) => removeSlot(p[k].slots, slot.id));
    toast(`${slot.name} removed`, () => changePlan(() => before));
  };
  return (
    <Sheet title={isNew ? 'New exercise' : 'Edit exercise'} onClose={onClose}>
      <label className="field">Name<input type="text" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">Muscle<select value={muscle} onChange={(e) => setMuscle(e.target.value)}>{[...new Set([...BODY_PARTS, slot.muscle, 'Other'])].map((m) => <option key={m}>{m}</option>)}</select></label>
      <div className="fields three">
        <label>Sets<Num whole label="Sets" value={sets} onChange={setSets} /></label>
        <label>Reps from<Num whole label="Reps from" value={from} onChange={setFrom} /></label>
        <label>Reps to<Num whole label="Reps to" value={to} onChange={setTo} /></label>
        <label>{assisted ? 'Help, kg' : 'Weight, kg'}<Num label="Weight" placeholder="none" value={kg} onChange={setKg} /></label>
        <label>{assisted ? 'Down by, kg' : 'Up by, kg'}<Num label="Weight step" value={up} onChange={setUp} /></label>
        <label>Rest, sec<Num whole label="Rest" value={rest} onChange={setRest} /></label>
      </div>
      {shared.length > 0 && <p className="muted">The weight is shared with {shared.join(' and ')}.</p>}
      {isNew && !slot.group && <Switch label="Assisted" hint="The machine helps, so less kg is better." on={assisted} onChange={setAssisted} />}
      <label className="field">Alternate with<select value={partner} onChange={(e) => setPartner(e.target.value)}>
        <option value="">Nothing, on its own</option>
        {slots.filter((x) => x.id !== slot.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select></label>
      <label className="field">Note<input type="text" autoComplete="off" placeholder="Shown under the name" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {wrong && <p className="error" role="alert">{wrong}</p>}
      <div className="stack">
        <button className="btn primary" disabled={!!wrong} onClick={save}>{isNew ? 'Add' : 'Save'}</button>
        {!isNew && <button className="btn danger" disabled={slots.length === 1} onClick={remove}><Icon n="trash" />Remove exercise</button>}
      </div>
    </Sheet>
  );
}
