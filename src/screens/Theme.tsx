import type { Ctx } from '../App';
import { saveSettings } from '../db';
import { THEMES } from '../themes';
import { Head, Icon } from '../ui';

/** Every card is drawn in its own colours. */
export function ThemeScreen({ settings }: Ctx) {
  return (
    <div>
      <Head title="Theme" back="more" />
      {[true, false].map((dark) => (
        <section key={String(dark)}>
          <h2 className="kicker">{dark ? 'Dark' : 'Light'}</h2>
          <div className="looks" role="group" aria-label={dark ? 'Dark themes' : 'Light themes'}>
            {THEMES.filter((t) => t.dark === dark).map((t) => (
              <button key={t.id} className="look" data-theme={t.id} aria-label={t.name} aria-pressed={settings.theme === t.id} onClick={() => saveSettings({ theme: t.id })}>
                <span className="look-hero"><b>{t.name}</b><small>{t.mood}</small><i>Start</i></span>
                <span className="look-row"><i /><i /><i /><i /><i />{settings.theme === t.id && <Icon n="check" />}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
