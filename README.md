# Workout Log

A phone-first log for a fixed five-day training plan. It works offline, and all data stays in the browser (IndexedDB).

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run dev       # development
npm test          # logic tests
npm run build     # type check and static build in dist/
npx playwright install chromium
npm run e2e       # browser tests, after a build
```

## Deploy to GitHub Pages

1. In the repository, open Settings > Pages and set Source to "GitHub Actions".
2. Push to `main`. The workflow runs all tests and deploys only if they pass.
3. The address is shown in the Actions run and under Settings > Pages.

Each run also saves its test output and screenshots to the `ci-report` branch.

## Add it to the phone

- iPhone: open the address in Safari, tap Share, then Add to Home Screen.
- Android: open it in Chrome, open the menu, then Install app or Add to Home screen.

Open it once from the new icon while online. After that it works offline. Always use the same icon, because the browser and the installed app can keep separate data.

## Where things are

- `src/plan.json`: the original training plan. Changes made in the app (More > Edit plan) are saved on the device, in the settings.
- `src/logic/`: rotation, progression, suggestions, statistics and CSV, with tests.
- `src/screens/`: one file per screen.
- `src/themes.css`: colours of the themes, made by `tools/themes.py`.

Working weights are not stored. They are recalculated from the starting weights, manual edits and finished sessions, so correcting or deleting an old session also corrects the weights.

## Licence and credits

Based on GymMane by InlitX. This app is under the GNU General Public License version 3 (`LICENSE`). See `CREDITS.md`.
