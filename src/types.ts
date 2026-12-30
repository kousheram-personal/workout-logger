export type WorkoutKey = 'push' | 'pull' | 'legs' | 'upper' | 'lower';
export type SetType = 'normal' | 'warmup' | 'dropset' | 'failure';
export type Variant = 'floor' | 'band' | 'raised bar';
export type CardioType = 'treadmill' | 'walking' | 'cycling' | 'elliptical';

export interface Slot {
  id: string;
  name: string;
  hevy: string;
  muscle: string;
  sets: number;
  repMin: number;
  repMax: number;
  start: number | null;
  step: number;
  rest: number;
  best: string;
  group?: string;
  pair?: string;
  assisted?: boolean;
  /** 1-based number of the set done as floor push-ups. */
  floorSet?: number;
  nextText?: string;
}

export interface MobilityItem {
  id: string;
  when: ('before' | 'evening' | 'saturday')[];
  name: string;
  dose: string;
  link: string;
  steps: string[];
}

export interface Plan {
  startDate: string;
  week1Start: string;
  rotation: WorkoutKey[];
  firstWorkout: WorkoutKey;
  workouts: Record<WorkoutKey, { title: string; slots: Slot[] }>;
  mobility: MobilityItem[];
}

export interface SetRow {
  id: string;
  type: SetType;
  /** kg. For assisted pull-ups this is the assistance. */
  weight: number | null;
  reps: number | null;
  /** Reps left in reserve; 4 means "4+". */
  left: number | null;
  done: boolean;
  doneAt?: number;
  variant?: Variant;
  /** Floor push-up set: ignored by progression. */
  floor?: boolean;
  km?: number | null;
  secs?: number | null;
}

export interface Target {
  sets: number;
  repMin: number;
  repMax: number;
  weight: number | null;
  step: number;
  rest: number;
}

export interface Entry {
  id: string;
  slotId: string | null;
  name: string;
  hevy: string;
  muscle: string;
  assisted?: boolean;
  pair?: string;
  target?: Target;
  sets: SetRow[];
  note: string;
  skipped?: boolean;
  /** A different exercise was done in this slot, for this session only. */
  swapped?: boolean;
}

export interface Cardio {
  type: CardioType;
  minutes: number | null;
  km: number | null;
  avgHr: number | null;
  maxHr: number | null;
  notes: string;
  done: boolean;
}

export interface Session {
  id: string;
  workoutId: WorkoutKey | null;
  title: string;
  status: 'active' | 'done';
  start: number;
  end: number | null;
  /** When it was finished or last added, used by "since last export". */
  savedAt: number;
  description: string;
  entries: Entry[];
  /** Pair letters the user chose to do as separate exercises. */
  separate: string[];
  cardio: Cardio | null;
  mobilitySkipped?: boolean;
  /** Mobility ticked in this workout. The day's own list, for the Mobility screen and the export, is kept separately. */
  mobility?: string[];
  imported?: boolean;
}

export interface WeightEvent {
  id: string;
  key: string;
  at: number;
  weight: number | null;
  step: number;
}

export interface BodyEntry {
  id: string;
  date: string;
  time: string;
  weight: number | null;
  waist: number | null;
  sys: number | null;
  dia: number | null;
  bpWhen: 'morning' | 'evening';
  kneeL: number | null;
  kneeR: number | null;
  steps: number | null;
  sleep: number | null;
  notes: string;
  savedAt: number;
}

/** done holds "when:itemId", for example "before:ankle". */
export interface MobilityDay {
  date: string;
  done: string[];
  savedAt: number;
}

export interface Settings {
  sound: boolean;
  vibration: boolean;
  keepAwake: boolean;
  planStart: string;
  /** Last export of any kind, for the reminder. */
  lastExportAt: number | null;
  /** Everything saved up to here is covered by "since last export". */
  workoutsExportedTo: number;
  bodyExportedTo: number;
  dismissedReviews: number[];
  theme: string;
  /** The five workouts as changed by the user; null is the original plan. */
  plan: Plan['workouts'] | null;
}
