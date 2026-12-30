import { useMemo, useState } from 'react';
import type { Ctx } from '../App';
import type { CardioType, Entry, Session, SetRow, SetType, Variant } from '../types';
import { db, mutate, saveSettings, setIntervalRun, setRest, toggleMobility } from '../db';
import { buzz, unlockAudio, useNow, wakeLockSupported } from '../device';
import { ALL_SLOTS, PLAN, SLOT, cardioFor, isCompleted, planWeek, targetLeft } from '../logic/plan';
import { suggest } from '../logic/progression';
import { describeSets, lastTime, moveUnit, newSet, num, previousFor, setOrder, swapEntry, units, type Previous, type Unit } from '../logic/session';
import { fmtClock, fmtDayYear, fromLocalInput, toLocalInput, ymd } from '../logic/dates';
import { Head, Icon, Note, Num, Seg, Sheet, Switch, ask, go, toast } from '../ui';
import { MobilityList } from './Mobility';
import { Drawing } from '../art';

const LEFT = [0, 1, 2, 3, 4].map((v) => ({ v, t: v === 4 ? '4+' : String(v) }));
const TYPES: { v: SetType; t: string }[] = [
  { v: 'normal', t: 'Normal' }, { v: 'warmup', t: 'Warm-up' }, { v: 'dropset', t: 'Dropset' }, { v: 'failure', t: 'Failure' },
];
const VARIANTS: { v: Variant; t: string }[] = [{ v: 'floor', t: 'Floor' }, { v: 'band', t: 'Band' }, { v: 'raised bar', t: 'Raised bar' }];
const CARDIO: { v: CardioType; t: string }[] = [
  { v: 'treadmill', t: 'Treadmill' }, { v: 'walking', t: 'Walk' }, { v: 'cycling', t: 'Bike' }, { v: 'elliptical', t: 'Cross-trainer' },
];
const range = (a: number, b: number) => (a === b ? `${a}` : `${a}-${b}`);

/** The live workout, and the editor for a finished one. */
export function SessionScreen({ s, sessions, settings }: { s: Session } & Ctx) {
  const live = s.status === 'active';
  const week = planWeek(s.start, settings.planStart).week;
  const all = units(s);

  const finish = async () => {
    const open = s.entries.filter((e) => !e.skipped).reduce((n, e) => n + e.sets.filter((x) => !x.done && x.type !== 'warmup').length, 0);
    if (!isCompleted({ ...s, status: 'done' })) return toast('Tick at least one set or the cardio first.');
    const missing = [open ? `${open} ${open === 1 ? 'set is' : 'sets are'} not ticked.` : '', s.cardio && !s.cardio.done ? 'Cardio is not ticked.' : ''].filter(Boolean);
    if (missing.length && !(await ask({ title: 'Finish workout?', body: `${missing.join(' ')} Only ticked work is saved.`, action: 'Finish' }))) return;
    const now = Date.now();
    await mutate(s.id, (x) => { x.status = 'done'; x.end = now; x.savedAt = now; });
    await setRest(null);
    await setIntervalRun(null);
    if (settings.vibration) buzz([60, 50, 60, 50, 200]);
    go(`summary/${s.id}`, true);
  };
  const remove = async () => {
    if (!(await ask({ title: live ? 'Discard this workout?' : 'Delete this session?', body: 'Everything logged in it is removed.', action: live ? 'Discard' : 'Delete', danger: true }))) return;
    const copy = await db.sessions.get(s.id);
    await db.sessions.delete(s.id);
    if (live) { await setRest(null); await setIntervalRun(null); }
    go(live ? 'today' : 'history', true);
    toast(live ? 'Workout discarded' : 'Session deleted', async () => {
      // A workout started in the meantime stays the active one.
      const busy = copy!.status === 'active' && (await db.sessions.where('status').equals('active').count()) > 0;
      if (busy) return toast('Another workout is already running.');
      await db.sessions.put(copy!);
    });
  };

  return (
    <div className="workout" data-day={s.workoutId ?? 'none'}>
      <div className="sticky">
        <Head title={s.title} back={live ? 'today' : 'history'}>
          {live ? <Elapsed start={s.start} /> : null}
          {live ? <button className="btn day small" onClick={finish}>Finish</button> : <button className="btn day small" onClick={() => go('history')}>Done</button>}
        </Head>
        <div className="segs" aria-hidden="true">{all.map((u) => {
          const sets = u.entries.filter((e) => !e.skipped).flatMap((e) => e.sets.filter((x) => x.type !== 'warmup'));
          return <i key={u.entries[0].id}><b style={{ width: `${sets.length ? (sets.filter((x) => x.done).length / sets.length) * 100 : 100}%` }} /></i>;
        })}</div>
      </div>

      {live ? (
        <>
          <p className="effort">Aim for <b>{targetLeft(week)} {targetLeft(week) === '1' ? 'rep' : 'reps'} left</b> on each working set.</p>
          <Switch on={settings.keepAwake && wakeLockSupported} disabled={!wakeLockSupported} label="Keep screen on"
            hint={wakeLockSupported ? undefined : 'Not supported by this browser.'} onChange={(keepAwake) => saveSettings({ keepAwake })} />
          <MobilityBlock s={s} />
        </>
      ) : <Times s={s} />}

      {all.map((u, i) => <UnitCard key={u.entries.map((e) => e.id).join()} s={s} unit={u} index={i} count={all.length} live={live} sessions={sessions} />)}

      <CardioBlock s={s} week={week} live={live} allowed={settings.intervalsAllowed} />

      <section className="card">
        <h2>Workout note</h2>
        <Note label="Workout note" placeholder="Anything about the whole workout" value={s.description} onChange={(v) => mutate(s.id, (x) => { x.description = v; })} />
      </section>
      <div className="stack">
        {live && <button className="btn day big" onClick={finish}>Finish workout</button>}
        {!live && !s.imported && <button className="btn" onClick={() => go(`summary/${s.id}`)}>Show summary</button>}
        <button className="btn danger" onClick={remove}>{live ? 'Discard workout' : 'Delete session'}</button>
      </div>
    </div>
  );
}

function Elapsed({ start }: { start: number }) {
  const now = useNow();
  return <span className="fig elapsed" aria-label="Time since start">{fmtClock((now - start) / 1000)}</span>;
}

function Times({ s }: { s: Session }) {
  const set = (k: 'start' | 'end') => (v: string) => {
    const t = fromLocalInput(v);
    if (t === null) return;
    void mutate(s.id, (x) => {
      const length = (x.end ?? x.start) - x.start;
      if (k === 'start') { x.start = t; x.end = t + length; }
      else if (t >= x.start) x.end = t;
      else toast('The end must be after the start.');
    });
  };
  return (
    <section className="card">
      <p className="muted">{fmtDayYear(s.start)}{s.imported ? ', imported' : ''}</p>
      <div className="two">
        <label>Start<input type="datetime-local" max={toLocalInput(Date.now())} value={toLocalInput(s.start)} onChange={(e) => set('start')(e.target.value)} /></label>
        <label>End<input type="datetime-local" value={toLocalInput(s.end ?? s.start)} onChange={(e) => set('end')(e.target.value)} /></label>
      </div>
    </section>
  );
}

function MobilityBlock({ s }: { s: Session }) {
  if (s.mobilitySkipped)
    return <button className="row quiet" onClick={() => mutate(s.id, (x) => { x.mobilitySkipped = false; })}><span className="grow">Mobility closed</span>Show</button>;
  return (
    <section className="card">
      <div className="card-head"><h2>Mobility first</h2><button className="link" onClick={() => mutate(s.id, (x) => { x.mobilitySkipped = true; })}>Skip or close</button></div>
      <MobilityList when="before" date={ymd(s.start)} onToggle={(k) => toggleMobility(ymd(s.start), k)} />
    </section>
  );
}

function UnitCard({ s, unit, index, count, live, sessions }: { s: Session; unit: Unit; index: number; count: number; live: boolean; sessions: Session[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [setMenuFor, setSetMenuFor] = useState<{ entry: string; set: string } | null>(null);
  const prev = useMemo(() => {
    const m: Record<string, Previous | null> = {};
    for (const e of unit.entries) m[e.id] = previousFor(e, sessions, s.start, s.id);
    return m;
  }, [unit.entries, sessions, s.start, s.id]);

  const paired = unit.entries.length > 1;
  const separated = !paired && unit.entries[0].pair && s.separate.includes(unit.entries[0].pair) ? unit.entries[0].pair : null;
  const order = setOrder(unit);
  // The next set to do comes after the last ticked one, so skipped warm-ups are passed over.
  const following = order.slice(order.findLastIndex((o) => o.set.done) + 1)[0] ?? order.find((o) => !o.set.done);
  const current = picked && order.some((o) => o.set.id === picked) ? picked : live ? following?.set.id : undefined;

  const edit = (entryId: string, fn: (e: Entry) => void) =>
    mutate(s.id, (x) => {
      const e = x.entries.find((y) => y.id === entryId);
      if (e) fn(e);
    });
  const editSet = (entryId: string, setId: string, fn: (r: SetRow, e: Entry) => void) =>
    edit(entryId, (e) => {
      const r = e.sets.find((y) => y.id === setId);
      if (r) fn(r, e);
    });

  const tick = async (entry: Entry, set: SetRow, before: SetRow | undefined) => {
    unlockAudio();
    (document.activeElement as HTMLElement | null)?.blur();
    let missing = false;
    let ticked = false;
    await editSet(entry.id, set.id, (r) => {
      if (r.done) {
        r.done = false;
        if (live) delete r.doneAt; // when editing, keep the time so the export order stays
        return;
      }
      r.reps ??= before?.reps ?? null;
      if (r.reps === null && !r.secs) {
        missing = true;
        return;
      }
      r.done = true;
      if (live) r.doneAt = Date.now();
      ticked = true;
    });
    if (missing) {
      setPicked(set.id);
      toast('Enter the reps first.');
      return;
    }
    setPicked(null);
    if (ticked && live) {
      const rest = entry.target?.rest ?? 90;
      await setRest({ end: Date.now() + rest * 1000, total: rest, label: `Rest after ${entry.name.toLowerCase()}`, alerted: false });
    }
  };

  const removeSet = async (entry: Entry, set: SetRow) => {
    const at = entry.sets.findIndex((x) => x.id === set.id);
    await edit(entry.id, (e) => { e.sets = e.sets.filter((x) => x.id !== set.id); });
    setSetMenuFor(null);
    toast('Set deleted', () => edit(entry.id, (e) => { e.sets.splice(at, 0, set); }));
  };
  const addSet = (entry: Entry) =>
    edit(entry.id, (e) => {
      const last = e.sets.filter((x) => x.type !== 'warmup').at(-1);
      e.sets.push(newSet({ weight: last?.weight ?? e.target?.weight ?? null, ...(last?.variant && { variant: last.variant === 'floor' ? ('band' as const) : last.variant }) }));
    });

  const menuEntry = unit.entries.find((e) => e.id === menu);
  const smEntry = unit.entries.find((e) => e.id === setMenuFor?.entry);
  const smSet = smEntry?.sets.find((x) => x.id === setMenuFor?.set);

  return (
    <section className={paired ? 'card ex paired' : 'card ex'}>
      {(paired || separated) && (
        <div className="card-head pairbar">
          <b>{paired ? 'Alternate' : 'Separate'}</b>
          <button className="link" onClick={() => mutate(s.id, (x) => {
            const p = unit.entries[0].pair!;
            x.separate = paired ? [...x.separate, p] : x.separate.filter((y) => y !== p);
          })}>{paired ? 'Do separately' : 'Pair again'}</button>
        </div>
      )}
      {unit.entries.map((e, i) => <EntryHead key={e.id} e={e} tag={paired ? 'ABCDEFGH'[i] : undefined} prev={prev[e.id]} onMenu={() => setMenu(e.id)} onNote={(v) => edit(e.id, (x) => { x.note = v; })}
        onWeight={(v) => edit(e.id, (x) => { x.sets.forEach((r) => { if (!r.done && r.type !== 'warmup') r.weight = v; }); })} />)}

      {order.length > 0 && (
        <div className="set-grid set-labels" aria-hidden="true"><span>Set</span><span>Previous</span><span>kg</span><span>Reps</span><span>Left</span><span /></div>
      )}
      {order.map(({ entry, set }) => {
        const isWarm = set.type === 'warmup';
        const n = entry.sets.filter((x) => (x.type === 'warmup') === isWarm).findIndex((x) => x.id === set.id);
        const before = prev[entry.id]?.[isWarm ? 'warm' : 'work'][n];
        const tag = paired ? 'ABCDEFGH'[unit.entries.indexOf(entry)] : '';
        return (
          <SetLine key={set.id} e={entry} r={set} n={n + 1} tag={tag} before={before} open={current === set.id}
            onOpen={() => setPicked(set.id)} onMenu={() => setSetMenuFor({ entry: entry.id, set: set.id })}
            onEdit={(fn) => editSet(entry.id, set.id, fn)} onTick={() => tick(entry, set, before)} />
        );
      })}
      {live && unit.entries.map((e) => <Suggest key={e.id} e={e} onApply={(w) => edit(e.id, (x) => {
        x.sets.forEach((r) => { if (!r.done && !r.floor && r.type !== 'warmup') r.weight = w; });
      })} />)}
      <div className="btn-row">
        {unit.entries.filter((e) => !e.skipped).map((e) => <button key={e.id} className="btn small" onClick={() => addSet(e)}><Icon n="plus" />{paired ? `Set for ${'ABCDEFGH'[unit.entries.indexOf(e)]}` : 'Add set'}</button>)}
      </div>

      {menuEntry && (
        <EntryMenu e={menuEntry} index={index} count={count} sessions={sessions} onClose={() => setMenu(null)}
          onMove={(by) => { void mutate(s.id, (x) => moveUnit(x, index, by)); setMenu(null); }}
          onSkip={() => { void edit(menuEntry.id, (e) => { e.skipped = !e.skipped; }); setMenu(null); }}
          onSwap={async (hevy) => {
            const copy = structuredClone(menuEntry);
            setMenu(null);
            if (menuEntry.sets.some((x) => x.done)) return toast('Untick the sets of this exercise first.');
            const p = previousFor({ slotId: null, hevy }, sessions, s.start, s.id);
            await edit(menuEntry.id, (e) => swapEntry(e, hevy, p));
            toast(`Swapped to ${hevy}`, () => edit(copy.id, (e) => { Object.assign(e, copy); if (!copy.assisted) delete e.assisted; if (!copy.swapped) delete e.swapped; }));
          }} />
      )}
      {smEntry && smSet && (
        <Sheet title={`${smEntry.name}, set`} onClose={() => setSetMenuFor(null)}>
          <h3>Type</h3>
          <Seg label="Set type" value={smSet.type} options={TYPES} onChange={(type) => { void editSet(smEntry.id, smSet.id, (r) => { r.type = type; }); }} />
          <div className="stack gap">
            <button className="btn danger" onClick={() => removeSet(smEntry, smSet)}><Icon n="trash" />Delete set</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

function EntryHead({ e, tag, prev, onMenu, onNote, onWeight }: { e: Entry; tag?: string; prev: Previous | null; onMenu: () => void; onNote: (v: string) => void; onWeight: (v: number | null) => void }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const slot = e.slotId && !e.swapped ? SLOT[e.slotId] : undefined;
  const t = e.target;
  const last = lastTime(prev);
  return (
    <div className={e.skipped ? 'ex-head skipped' : 'ex-head'}>
      <div className="card-head">
        <h2>{tag && <i className="tag">{tag}</i>}{e.name}</h2>
        <button className="icon-btn" aria-label={`Options for ${e.name}`} onClick={onMenu}><Icon n="more" /></button>
      </div>
      {e.skipped ? <p className="muted">Skipped</p> : (
        <>
          <p className="chips"><span>{e.muscle}</span></p>
          <Drawing hevy={e.hevy} name={e.name} />
          <div className="boxes">
            <div className="box">
              <small>Today{e.assisted ? ', assistance' : ''}</small>
              {t && t.weight !== null ? <b>{num(t.weight)} kg</b> : (
                <label className="ask-kg"><Num label={`${e.name}, weight for all sets`} placeholder="Your" value={e.sets.find((x) => x.type !== 'warmup')?.weight ?? null} onChange={onWeight} /> kg</label>
              )}
              {t && <span>{t.sets} sets ({range(t.repMin, t.repMax)})</span>}
            </div>
            <div className="box last">
              <small>Last time{prev?.imported ? ' (imported)' : ''}</small>
              <b>{last ? last.weight : '-'}</b>
              <span>{last ? last.reps : 'First time'}</span>
            </div>
          </div>
          {(slot?.best || slot?.note) && <p className="hint">{slot.best && <>Best {slot.best}. </>}{slot.note}</p>}
          {e.note || noteOpen
            ? <Note label={`Note for ${e.name}`} placeholder="Your note" value={e.note} onChange={onNote} />
            : <button className="link left" onClick={() => setNoteOpen(true)}>Add note</button>}
        </>
      )}
    </div>
  );
}

function SetLine({ e, r, n, tag, before, open, onOpen, onMenu, onEdit, onTick }: {
  e: Entry; r: SetRow; n: number; tag: string; before?: SetRow; open: boolean;
  onOpen: () => void; onMenu: () => void; onEdit: (fn: (r: SetRow, e: Entry) => void) => void; onTick: () => void;
}) {
  const warm = r.type === 'warmup';
  const kind = { normal: `${tag}${n}`, warmup: `${tag}W`, dropset: `${tag}D`, failure: `${tag}F` }[r.type];
  const name = `${e.name}, ${warm ? 'warm-up' : 'set'} ${n}`;
  const goal = r.floor ? '(3-4)' : e.target ? `(${range(e.target.repMin, e.target.repMax)})` : '';
  return (
    <div className={['set', warm && 'warm', r.done && 'done', open && 'open'].filter(Boolean).join(' ')} data-testid={warm ? 'warmup-set' : 'work-set'}>
      <div className="set-grid">
        <button className="badge" aria-label={`${name}: type and delete`} onClick={onMenu}>{kind}{r.variant && <small>{r.variant === 'raised bar' ? 'bar' : r.variant}</small>}</button>
        <button className="prev" onClick={onOpen} aria-label={`Open ${name}`}>{before ? describeSets([before]) : warm ? <small>Warm-up</small> : '-'}</button>
        <Num label={`${name}, weight`} placeholder="kg" value={r.weight} onFocus={onOpen} onChange={(v) => onEdit((x) => { x.weight = v; })} />
        <Num whole label={`${name}, reps`} value={r.reps} placeholder={before?.reps != null ? String(before.reps) : goal} onFocus={onOpen} onChange={(v) => onEdit((x) => { x.reps = v; })} />
        <button className="left" onClick={onOpen} aria-label={`${name}, reps left`}>{r.left === null ? '-' : r.left >= 4 ? '4+' : num(r.left)}</button>
        <button className="tick" aria-pressed={r.done} aria-label={`${name} done`} onClick={onTick}><Icon n="check" /></button>
      </div>
      {open && (r.variant || !warm) && (
        <div className="set-open">
          {r.variant && <Seg label="Push-up variant" value={r.variant} options={VARIANTS} onChange={(v) => onEdit((x) => { x.variant = v; })} />}
          {!warm && <div className="left-pick"><span>Reps left</span><Seg label="Reps left" value={r.left} options={LEFT} onChange={(v) => onEdit((x) => { x.left = x.left === v ? null : v; })} /></div>}
        </div>
      )}
    </div>
  );
}

function Suggest({ e, onApply }: { e: Entry; onApply: (w: number) => void }) {
  const g = suggest(e);
  if (!g) return null;
  const what = `${num(g.weight)} kg${e.assisted ? ' assistance' : ''}`;
  return (
    <div className="suggest" role="status">
      <span className="grow">{g.kind === 'less' ? `Below ${e.target!.repMin} reps.` : '4+ reps left.'} Try <b>{what}</b> from the next set.</span>
      <button className="btn day small" onClick={() => onApply(g.weight)}>Apply</button>
    </div>
  );
}

function EntryMenu({ e, index, count, sessions, onClose, onMove, onSkip, onSwap }: {
  e: Entry; index: number; count: number; sessions: Session[]; onClose: () => void; onMove: (by: number) => void; onSkip: () => void; onSwap: (hevy: string) => void;
}) {
  const [swap, setSwap] = useState(false);
  const [q, setQ] = useState('');
  const names = useMemo(() => [...new Set([...ALL_SLOTS.map((x) => x.hevy), ...sessions.flatMap((x) => x.entries.map((y) => y.hevy))])].sort(), [sessions]);
  const found = names.filter((x) => x !== e.hevy && x.toLowerCase().includes(q.trim().toLowerCase()));
  if (swap)
    return (
      <Sheet title={`Swap ${e.name}`} onClose={onClose}>
        <p className="muted">For this session only. It does not change the plan or its weights.</p>
        <input type="text" aria-label="Exercise name" placeholder="Search or type a new name" value={q} onChange={(x) => setQ(x.target.value)} />
        <div className="stack list">
          {q.trim() && !names.some((x) => x.toLowerCase() === q.trim().toLowerCase()) && <button className="row" onClick={() => onSwap(q.trim())}>Use "{q.trim()}"</button>}
          {found.map((x) => <button key={x} className="row" onClick={() => onSwap(x)}>{x}</button>)}
        </div>
      </Sheet>
    );
  return (
    <Sheet title={e.name} onClose={onClose}>
      <div className="stack">
        <button className="row" onClick={() => setSwap(true)}>Swap exercise</button>
        <button className="row" onClick={onSkip}>{e.skipped ? 'Do this exercise after all' : 'Skip exercise'}</button>
        <button className="row" disabled={index === 0} onClick={() => onMove(-1)}>Move up</button>
        <button className="row" disabled={index === count - 1} onClick={() => onMove(1)}>Move down</button>
      </div>
    </Sheet>
  );
}

function CardioBlock({ s, week, live, allowed }: { s: Session; week: number; live: boolean; allowed: boolean }) {
  const c = s.cardio;
  const plan = s.workoutId && PLAN.workouts[s.workoutId] ? cardioFor(s.workoutId, week, allowed) : null;
  if (!c) return null;
  const set = (patch: Partial<typeof c>) => mutate(s.id, (x) => { if (x.cardio) Object.assign(x.cardio, patch); });
  return (
    <section className={c.done ? 'card cardio done' : 'card cardio'}>
      <h2>Cardio</h2>
      {live && plan && <p className="target"><b>{plan.title}</b><span>{plan.detail}</span></p>}
      {live && plan?.note && <p className="hint">{plan.note}</p>}
      {live && plan?.kind === 'intervals' && <button className="btn" onClick={() => { unlockAudio(); go('intervals'); }}>Open interval timer</button>}
      <Seg label="Cardio type" value={c.type} options={CARDIO} onChange={(type) => set({ type })} />
      <div className="fields">
        <label>Minutes<Num label="Cardio minutes" value={c.minutes} onChange={(minutes) => set({ minutes })} /></label>
        <label>Distance, km<Num label="Cardio distance in km" value={c.km} onChange={(km) => set({ km })} /></label>
        <label>Average heart rate<Num whole label="Average heart rate" value={c.avgHr} onChange={(avgHr) => set({ avgHr })} /></label>
        <label>Max heart rate<Num whole label="Max heart rate" value={c.maxHr} onChange={(maxHr) => set({ maxHr })} /></label>
      </div>
      <Note label="Cardio notes" value={c.notes} onChange={(notes) => set({ notes })} />
      <button className={c.done ? 'btn ticked' : 'btn'} aria-pressed={c.done} onClick={() => set({ done: !c.done })}><Icon n="check" />{c.done ? 'Cardio done' : 'Tick cardio as done'}</button>
    </section>
  );
}
