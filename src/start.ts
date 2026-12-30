import type { Ctx } from './App';
import type { WorkoutKey } from './types';
import { db } from './db';
import { unlockAudio } from './device';
import { workingWeights } from './logic/progression';
import { createSession } from './logic/session';
import { go } from './ui';

export async function startWorkout(k: WorkoutKey, { sessions, settings, events }: Ctx) {
  unlockAudio();
  // Checked inside the transaction, so a double tap cannot start two workouts.
  await db.transaction('rw', db.sessions, async () => {
    if (await db.sessions.where('status').equals('active').count()) return;
    await db.sessions.add(createSession(k, Date.now(), workingWeights(events, sessions), settings));
  });
  go('workout', window.location.hash.startsWith('#/train'));
}
