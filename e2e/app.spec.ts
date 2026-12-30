import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const SHOTS = 'report/screens';
const errors: string[] = [];
const outside: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  outside.length = 0;
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => !/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  // Always use the plain download path.
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

const open = async (page: Page, time: string) => {
  await page.clock.install({ time: new Date(time) });
  await page.goto('/');
};
const to = (page: Page, route: string) => page.evaluate((r) => { location.hash = `/${r}`; }, route);
async function fits(page: Page) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide, 'no sideways scrolling').toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main button, nav button, .rest button, dialog button')].filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)).map((b) => `${b.ariaLabel ?? b.textContent} ${b.offsetWidth}x${b.offsetHeight}`));
  expect(small, 'tap targets').toEqual([]);
}
async function shot(page: Page, name: string, fullPage = true) {
  await fits(page);
  await page.screenshot({ animations: 'disabled', path: `${SHOTS}/${name}.png`, fullPage });
}
/** Ticks every set on screen, warm-ups included. */
async function logAll(page: Page, reps: string) {
  const sets = page.locator('.set');
  for (let i = 0; i < (await sets.count()); i++) {
    const set = sets.nth(i);
    if ((await set.getAttribute('data-testid')) === 'work-set') await set.getByLabel(/, reps$/).fill(reps);
    await set.locator('.tick').click();
    await expect(set).toHaveClass(/done/);
  }
}
async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish workout' }).click();
}

test('11. a refresh in the middle of a workout loses nothing', async ({ page }) => {
  await open(page, '2027-01-04T07:18:00');
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  await page.getByRole('group', { name: 'Workout' }).getByRole('button', { name: 'Push' }).click();
  await expect(page.getByRole('img', { name: 'Muscles: Chest, Shoulders, Triceps' })).toBeVisible();
  await shot(page, '02-choose');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
  await shot(page, '03-workout-start');
  const bench = page.locator('.ex').first();
  const sets = bench.getByTestId('work-set');
  await sets.nth(0).getByLabel(/, reps$/).fill('5');
  await sets.nth(0).locator('.tick').click();
  await expect(bench.getByText(/Below 6 reps/)).toBeVisible();
  await expect(page.getByTestId('rest-left')).toHaveText(/1:59|2:00/);
  await expect(sets.nth(1), 'moves on past skipped warm-ups').toHaveClass(/open/);
  await bench.scrollIntoViewIfNeeded();
  await shot(page, '04-suggestion', false);
  await bench.getByRole('button', { name: 'Apply' }).click();
  await expect(sets.nth(1).getByLabel(/, weight$/)).toHaveValue('42.5');
  await sets.nth(1).getByLabel(/, reps$/).fill('9');
  await page.waitForTimeout(250); // the save itself takes a few milliseconds
  await page.reload();
  await to(page, 'settings');
  await expect(page.getByRole('button', { name: /Bench press.*45 kg/ }), 'Apply leaves the saved weight alone').toBeVisible();
  await to(page, 'workout');
  await expect(sets.nth(0)).toHaveClass(/done/);
  await expect(sets.nth(0).getByLabel(/, reps$/)).toHaveValue('5');
  await expect(sets.nth(1).getByLabel(/, reps$/)).toHaveValue('9');
  await expect(page.getByTestId('rest-left')).toBeVisible();
  await to(page, 'today');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await shot(page, '05-today-resume');
  // The timer follows the clock, not a countdown.
  await page.clock.fastForward(130000);
  await expect(page.getByTestId('rest-left')).toHaveText('Go');
});

test('12. opens and logs a full workout with the network off', async ({ page, context }) => {
  await open(page, '2027-01-01T07:18:00');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Upper' })).toBeVisible();
  await shot(page, '01-today');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByText('Slow jog until your home blood pressure')).toBeVisible();
  await expect(page.getByText('Alternate')).toHaveCount(3);
  await logAll(page, '12');
  await page.getByLabel('Average heart rate').fill('128');
  await page.getByRole('button', { name: 'Tick cardio as done' }).click();
  const bg = (label: string) => page.getByLabel(label).evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await bg('Cardio minutes'), 'cardio boxes stay visible').not.toBe('rgba(0, 0, 0, 0)');
  await shot(page, '06-workout-done');
  await finish(page);
  await expect(page.getByRole('heading', { name: 'Upper done' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Muscles: Back, Chest, Shoulders, Biceps, Triceps' })).toBeVisible();
  await expect(page.getByText('You moved 3,510 kg')).toBeVisible();
  await expect(page.getByText('Workout 1 of 5 this week')).toBeVisible();
  await expect(page.getByText('First workout')).toBeVisible();
  await expect(page.getByText('1 tonne lifted')).toBeVisible();
  // The drawings and medals work without a network too.
  expect(await page.locator('.medals img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth > 0))).toEqual([true, true]);
  await page.waitForTimeout(1500);
  await expect(page.getByText('17.5 → 20 kg')).toBeVisible();
  await expect(page.getByText('45 → 40 kg')).toBeVisible();
  await shot(page, '07-summary');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Lower' })).toBeVisible();
  await expect(page.getByRole('img', { name: '1 of 5 workouts done this week' })).toBeVisible();
  await to(page, 'progress');
  await page.getByRole('button', { name: 'Exercises' }).click();
  await page.getByLabel('Exercise').selectOption('Pull Up (Assisted)');
  await expect(page.getByText('Assistance (less is better)')).toBeVisible();
  await expect(page.getByText('Volume')).toHaveCount(0);
  await shot(page, '17b-assisted');
  await to(page, 'export');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Workout CSV' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('workouts_2027-01-01_to_2027-01-01.csv');
  const csv = readFileSync(await file.path(), 'utf8');
  expect(csv.split('\n')[1]).toMatch(/^"Upper","1 Jan 2027, 07:\d\d"/);
  // The app's own file, read back in: nothing new.
  await page.locator('input[type=file]').setInputFiles({ name: 'own.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('button', { name: 'Nothing new to import' })).toBeVisible();
  await context.setOffline(false);
});

test('pairs, swap, skip, reorder, undo, set types and discard', async ({ page }) => {
  await open(page, '2027-01-07T07:18:00');
  await page.getByRole('button', { name: 'Start workout' }).click();
  // No default weight in the plan: an empty box that fills every set, and no + or - buttons.
  await expect(page.getByRole('button', { name: /(More|Less|Fewer) (weight|reps)/ })).toHaveCount(0);
  await page.getByLabel('Push-up, weight for all sets').fill('5');
  await expect(page.getByLabel('Push-up, set 2, weight')).toHaveValue('5');
  await expect(page.getByLabel('Push-up, set 1, reps', { exact: true })).toHaveAttribute('placeholder', '(8-12)');
  await page.getByRole('button', { name: 'Do separately' }).first().click();
  await expect(page.getByText('Alternate')).toHaveCount(2);
  await page.getByRole('button', { name: 'Pair again' }).first().click();
  await expect(page.getByText('Alternate')).toHaveCount(3);
  const row = page.locator('.ex', { has: page.getByRole('heading', { name: 'Machine row' }) });
  await row.getByRole('button', { name: 'Options for Machine row' }).click();
  await shot(page, '08-exercise-menu', false);
  await page.getByRole('button', { name: 'Move up' }).click();
  await expect(page.locator('.ex').first()).toContainText('Machine row');
  await row.getByRole('button', { name: 'Set 1: type and delete' }).or(row.getByRole('button', { name: 'Machine row, set 1: type and delete' })).click();
  await page.getByRole('button', { name: 'Dropset' }).click();
  await shot(page, '09-set-menu', false);
  await page.getByRole('button', { name: 'Delete set' }).click();
  await expect(row.getByTestId('work-set')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row.getByTestId('work-set')).toHaveCount(3);
  await row.getByRole('button', { name: 'Add set' }).click();
  await expect(row.getByTestId('work-set')).toHaveCount(4);
  await row.getByRole('button', { name: 'Options for Machine row' }).click();
  await page.getByRole('button', { name: 'Swap exercise' }).click();
  await page.getByLabel('Exercise name').fill('Seated Cable Row');
  await shot(page, '10-swap', false);
  await page.getByRole('button', { name: 'Use "Seated Cable Row"' }).click();
  await expect(page.getByRole('heading', { name: 'Seated Cable Row' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Machine row' })).toBeVisible();
  await page.getByRole('button', { name: 'Options for Machine row' }).click();
  await page.getByRole('button', { name: 'Skip exercise' }).click();
  await expect(page.locator('.ex').first()).toContainText('Skipped');
  await page.getByRole('button', { name: 'Discard workout' }).click();
  await shot(page, '11-discard', false);
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
});

test('interval timer', async ({ page }) => {
  await open(page, '2027-01-14T07:18:00');
  await to(page, 'settings');
  const sw = page.getByRole('switch', { name: /Intervals allowed/ });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await to(page, 'today');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await page.getByRole('button', { name: 'Open interval timer' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('Warm up')).toBeVisible();
  await page.clock.fastForward(310000);
  await expect(page.getByText('Round 1 of 4')).toBeVisible();
  await expect(page.locator('.phase-name')).toHaveText('Hard');
  await shot(page, '12-intervals');
  await page.reload();
  await expect(page.getByText('Round 1 of 4')).toBeVisible();
  await page.clock.fastForward(1800000);
  await page.getByRole('button', { name: 'Save 30 min' }).click();
  await expect(page.getByRole('button', { name: 'Cardio done' })).toBeVisible();
});

test('history, progress, body, mobility, import and backup', async ({ page }) => {
  await open(page, '2027-01-16T10:00:00');
  // Import two old sessions, then the same file again.
  await to(page, 'export');
  const H = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"';
  const line = (d: string, w: number, i: number, r: number) => `"Old push","${d} Dec 2026, 07:00","${d} Dec 2026, 08:00","","Bench Press (Barbell)",,"note, with ""quotes""\nand a break",${i},"normal",${w},${r},,,8`;
  const csv = [H, line('21', 45, 0, 10), line('21', 45, 1, 9), line('14', 42.5, 0, 10), line('7', 40, 0, 10)].join('\n');
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'old.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('button', { name: 'Import 3 sessions' })).toBeVisible();
  await shot(page, '13-import');
  await page.getByRole('button', { name: 'Import 3 sessions' }).click();
  await input.setInputFiles({ name: 'old.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('button', { name: 'Nothing new to import' })).toBeVisible();

  // Past session on Push: imported history shows as Previous.
  await to(page, 'history');
  await page.getByRole('button', { name: 'Past session' }).click();
  await shot(page, '14-add-past', false);
  await page.getByRole('button', { name: 'Add and fill in sets' }).click();
  await expect(page.locator('.box.last').first()).toContainText('Last time (imported)45 kg10, 9 reps'); await expect(page.getByText('Best 50 x 10')).toBeVisible();
  await logAll(page, '10');
  await shot(page, '15-edit-session');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('1 day trained in January')).toBeVisible();
  await shot(page, '16-history');
  await page.getByRole('button', { name: 'Month before' }).click();
  await expect(page.getByText('3 days trained in December')).toBeVisible();
  await page.getByRole('button', { name: '21 December: Old push' }).click();
  await expect(page.getByRole('heading', { name: 'Old push' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /^Delete Push/ }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Delete Push/ })).toBeVisible();

  await to(page, 'progress');
  await expect(page.getByRole('img', { name: 'Trained on 4 days in the last 12 weeks' })).toBeVisible();
  await shot(page, '17a-overview');
  await page.getByRole('button', { name: 'Exercises' }).click();
  await expect(page.getByText('Top working weight')).toBeVisible();
  await shot(page, '17-progress');
  await page.getByRole('button', { name: 'Weekly sets' }).click();
  await shot(page, '18-weekly-sets');

  await to(page, 'body');
  await expect(page.getByText('3 of 11 muscles covered')).toBeVisible();
  await expect(page.getByRole('img', { name: /Chest/ })).toBeVisible();
  await expect(page.getByText('Still to train this week')).toBeVisible();
  await expect(page.getByText(/systolic|new entry/i)).toHaveCount(0);
  await page.waitForTimeout(1500);
  await shot(page, '19-body');
  await page.getByRole('button', { name: 'Week before' }).click();
  await expect(page.getByText('0 of 11 muscles covered')).toBeVisible();

  await to(page, 'mobility');
  await page.getByRole('button', { name: 'Banded ankle drives done' }).first().click();
  await page.getByText('Banded ankle drives').first().click();
  await shot(page, '21-mobility');
  await to(page, 'more');
  await shot(page, '22-more');
  await to(page, 'about');
  await expect(page.getByText('Based on GymMane by InlitX')).toBeVisible();
  await shot(page, '23-about');
  await to(page, 'export');
  await shot(page, '24-export');

  await to(page, 'settings');
  await page.getByRole('button', { name: /Machine row/ }).click();
  await page.getByLabel('Working weight').fill('55');
  await shot(page, '25-weight', false);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /Machine row.*55 kg/ })).toBeVisible();
  await shot(page, '26-settings');

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save full backup' }).click();
  const backup = readFileSync(await (await dl).path());
  await page.getByRole('button', { name: 'Erase all data' }).click();
  const erase = page.getByRole('button', { name: 'Erase everything' });
  await expect(erase).toBeDisabled();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await erase.click();
  await expect(page.getByText('All data erased')).toBeVisible();
  await to(page, 'history');
  await expect(page.getByText('Finished workouts appear here')).toBeVisible();
  await to(page, 'settings');
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByRole('button', { name: /Machine row.*55 kg/ })).toBeVisible();

});

test('fits 360 px and a desktop', async ({ page }) => {
  await open(page, '2027-01-10T10:00:00');
  await expect(page.getByText('Rest day')).toBeVisible();
  for (const [w, h] of [[360, 740], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const r of ['today', 'train', 'history', 'progress', 'body', 'more', 'mobility', 'export', 'settings', 'about']) {
      await to(page, r);
      await page.waitForTimeout(50);
      await fits(page);
    }
  }
  await to(page, 'today');
  await shot(page, '29-desktop-rest-day', false);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole('button', { name: 'Train anyway' }).click();
  await page.getByRole('group', { name: 'Workout' }).getByRole('button', { name: 'Upper' }).click();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('.set').first()).toBeVisible(); await shot(page, '30-workout-360');
});

/** Puts finished sessions straight into the database, one per date. */
async function seed(page: Page, days: [string, string][]) {
  await expect(page.getByText('Next workout')).toBeVisible(); // the app has created its database
  await page.evaluate(async (list) => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('workout-log');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const tx = db.transaction('sessions', 'readwrite');
    for (const [workoutId, date] of list) {
      const start = +new Date(`${date}T07:18:00`);
      tx.objectStore('sessions').put({
        id: date, workoutId, title: workoutId[0].toUpperCase() + workoutId.slice(1), status: 'done', start, end: start + 3600000, savedAt: start + 3600000,
        description: '', separate: [], entries: [], cardio: { type: 'walking', minutes: 30, km: null, avgHr: null, maxHr: null, notes: '', done: true },
      });
    }
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, days);
  await page.reload();
}
const WEEK: [string, string][] = [['push', '2027-01-04'], ['pull', '2027-01-05'], ['legs', '2027-01-06'], ['upper', '2027-01-07'], ['lower', '2027-01-08']];

test('Today: optional Saturday, review and export reminders', async ({ page }) => {
  await open(page, '2027-01-09T09:00:00');
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await seed(page, WEEK);
  await expect(page.getByText('Optional: slow jog and stretching, or rest')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start workout' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Train anyway' })).toBeVisible();
  await expect(page.getByText('You have not exported yet')).toHaveCount(0);
  await shot(page, '31-optional-saturday');
  await page.clock.setSystemTime(new Date('2027-01-23T09:00:00'));
  await page.reload();
  await expect(page.getByText('End of week 3: time to review')).toBeVisible(); await expect(page.getByText('1 rep left')).toBeVisible();
  await expect(page.getByText('You have not exported yet')).toBeVisible();
  await shot(page, '32-reminders');
});

test('export through the share sheet', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { cancel: boolean; shared: string[] };
    w.cancel = true;
    w.shared = [];
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ files }: { files: File[] }) => {
        if (w.cancel) throw new DOMException('no', 'AbortError');
        w.shared = files.map((f) => f.name);
      },
    });
  });
  await open(page, '2027-01-09T09:00:00');
  await seed(page, WEEK);
  await to(page, 'export');
  await expect(page.getByText('5 workouts, 0 days of body data')).toBeVisible();
  await page.getByRole('button', { name: 'Export both' }).click();
  await expect(page.getByText('Export cancelled.')).toBeVisible();
  await expect(page.getByText('No export yet.')).toBeVisible();
  await page.evaluate(() => { (window as unknown as { cancel: boolean }).cancel = false; });
  await page.getByRole('button', { name: 'This week' }).click();
  await page.getByRole('button', { name: 'Export both' }).click();
  await expect(page.getByText('Last export: Sat 9 Jan 2027')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual(['workouts_2027-01-04_to_2027-01-09.csv', 'body_2027-01-04_to_2027-01-09.csv']);
  await page.getByRole('button', { name: 'Since last export' }).click();
  await expect(page.getByText('5 workouts, 0 days of body data'), 'a one-week export does not move the mark').toBeVisible();
  await page.getByRole('button', { name: 'Workout CSV' }).click();
  await expect(page.getByText('0 workouts, 0 days of body data')).toBeVisible();
  // Nothing is deleted, and an edited session is offered again.
  await to(page, 'history');
  await expect(page.locator('.session')).toHaveCount(5);
  await page.locator('.session').first().click();
  await page.getByLabel('Workout note').fill('corrected');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await to(page, 'export');
  await expect(page.getByText('1 workout, 0 days of body data')).toBeVisible();
});

test('the blood pressure switch controls the interval timer', async ({ page }) => {
  await open(page, '2027-01-14T07:18:00');
  await page.getByRole('button', { name: 'Start workout' }).click();
  const type = (name: string) => page.getByRole('group', { name: 'Cardio type' }).getByRole('button', { name });
  await expect(type('Treadmill')).toHaveAttribute('aria-pressed', 'true');
  await to(page, 'intervals');
  await expect(page.getByRole('heading', { name: 'Upper' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Intervals' })).toHaveCount(0);
  await to(page, 'settings');
  await page.getByRole('switch', { name: /Intervals allowed/ }).click();
  await expect(page.getByRole('switch', { name: /Intervals allowed/ })).toHaveAttribute('aria-checked', 'true');
  await to(page, 'workout');
  await expect(type('Bike')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Open interval timer' })).toBeVisible();
  await to(page, 'settings');
  await page.getByRole('switch', { name: /Intervals allowed/ }).click();
  await to(page, 'workout');
  await expect(type('Treadmill')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Slow jog until your home blood pressure average is known and below 135/85.')).toBeVisible();
  await to(page, 'about');
  await expect(page.getByText('Stop and get medical help for chest pain, fainting or unusual breathlessness. This app is a log, not medical advice.')).toBeVisible();
});

test('drawings move only while on screen, and there is one for every exercise', async ({ page }) => {
  await open(page, '2027-01-11T09:00:00');
  await seed(page, WEEK);
  await page.waitForTimeout(500);
  await shot(page, 'a-today', false);
  for (const k of ['Push', 'Pull', 'Legs', 'Upper', 'Lower']) {
    await to(page, `train/${k.toLowerCase()}`);
    await expect(page.getByRole('button', { name: k, exact: true })).toHaveAttribute('aria-pressed', 'true');
    const n = await page.locator('.thumbs li').count();
    await expect(page.locator('.thumb img')).toHaveCount(n);
    await expect.poll(() => page.locator('.thumb img').evaluateAll((l) => l.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
  }
  await to(page, 'train/legs');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.locator('.drawing')).toHaveCount(5);
  expect(await page.locator('.drawing img').count()).toBeLessThan(4);
  const sets = page.getByTestId('work-set');
  for (const i of [0, 1]) { await sets.nth(i).getByLabel(/, reps$/).fill('10'); await sets.nth(i).locator('.tick').click(); await expect(sets.nth(i)).toHaveClass(/done/); }
  await page.locator('.ex').first().evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 80));
  await expect.poll(() => page.locator('.drawing img').first().evaluate((i) => (i as HTMLImageElement).naturalWidth > 0)).toBe(true);
  await shot(page, 'a-workout', false);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator('.drawing').first().locator('img')).toHaveCount(0);
});
