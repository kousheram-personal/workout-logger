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
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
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
    [...document.querySelectorAll<HTMLElement>('main button, nav button, .rest button, dialog button')].filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 40)).map((b) => `${b.ariaLabel ?? b.textContent} ${b.offsetWidth}x${b.offsetHeight}`));
  expect(small, 'tap targets').toEqual([]);
}
async function shot(page: Page, name: string, fullPage = true) {
  await fits(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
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
  await page.getByRole('button', { name: 'Choose another' }).click();
  await shot(page, '02-choose', false);
  await page.locator('.pick[data-day=push]').click();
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
  await expect(page.getByText('17.5 → 20 kg')).toBeVisible();
  await expect(page.getByText('45 → 40 kg')).toBeVisible();
  await shot(page, '07-summary');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Lower' })).toBeVisible();
  await to(page, 'progress');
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
  await context.setOffline(false);
});

test('pairs, swap, skip, reorder, undo, set types and discard', async ({ page }) => {
  await open(page, '2027-01-07T07:18:00');
  await page.getByRole('button', { name: 'Start workout' }).click();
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
  await expect(page.getByText('Previous: 45 x 10, 9 (imported)')).toBeVisible();
  await logAll(page, '10');
  await shot(page, '15-edit-session');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await shot(page, '16-history');
  await page.getByRole('button', { name: /^Delete Push/ }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Delete Push/ })).toBeVisible();

  await to(page, 'progress');
  await expect(page.getByText('Top working weight')).toBeVisible();
  await shot(page, '17-progress');
  await page.getByRole('button', { name: 'Weekly sets' }).click();
  await shot(page, '18-weekly-sets');

  await to(page, 'body');
  for (const [day, kg, sys] of [['12', '80.4', '128'], ['14', '80.1', '124'], ['16', '79.8', '126']]) {
    await page.getByLabel('Date').fill(`2027-01-${day}`);
    await page.getByLabel('Weight in kg').fill(kg);
    await page.getByLabel('Systolic').fill(sys);
    await page.getByLabel('Diastolic').fill('80');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByLabel('Weight in kg')).toHaveValue('');
  }
  await expect(page.getByText('126/80', { exact: true })).toBeVisible();
  await expect(page.getByText('80.1 kg', { exact: true })).toBeVisible();
  await shot(page, '19-body');
  await to(page, 'progress');
  await page.getByRole('button', { name: 'Body' }).first().click();
  await shot(page, '20-body-charts');

  await to(page, 'mobility');
  await page.getByRole('button', { name: 'Banded ankle drives done' }).first().click();
  await page.getByText('Banded ankle drives').first().click();
  await shot(page, '21-mobility');
  await to(page, 'more');
  await shot(page, '22-more');
  await to(page, 'about');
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

  await page.getByRole('button', { name: 'Light' }).click();
  await to(page, 'today');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await shot(page, '27-light-today');
  await page.getByRole('button', { name: 'Start workout' }).click();
  await shot(page, '28-light-workout', false);
});

test('fits 360 px and a desktop', async ({ page }) => {
  await open(page, '2027-01-10T10:00:00');
  await expect(page.getByText('Rest day')).toBeVisible();
  for (const [w, h] of [[360, 740], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const r of ['today', 'history', 'progress', 'body', 'mobility', 'export', 'settings', 'about']) {
      await to(page, r);
      await page.waitForTimeout(50);
      await fits(page);
    }
  }
  await to(page, 'today');
  await shot(page, '29-desktop-rest-day', false);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole('button', { name: 'Choose another' }).click();
  await page.locator('.pick[data-day=upper]').click();
  await shot(page, '30-workout-360', false);
});
