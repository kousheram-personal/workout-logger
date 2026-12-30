import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { THEMES } from './themes';

const css = readFileSync('src/themes.css', 'utf8') + readFileSync('src/styles.css', 'utf8').replace(":root, [data-theme='charcoal']", "[data-theme='charcoal']");
const vars = (id: string) => {
  const block = css.split(`[data-theme='${id}'] {`)[1]?.split('}')[0] ?? '';
  const v = Object.fromEntries([...block.matchAll(/--([\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
  const get = (k: string): string => { const m = /^var\(--([\w-]+)\)$/.exec(v[k]); return m ? get(m[1]) : v[k]; };
  return { names: Object.keys(v), get };
};
const light = (hex: string) => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

it('every theme has all colours and readable text', () => {
  const known = vars('charcoal').names;
  for (const { id } of THEMES) {
    const { names, get } = vars(id);
    expect(names.length, id).toBeGreaterThan(35);
    expect(names.filter((n) => !known.includes(n)), id).toEqual([]);
    for (const [text, on] of [['ink', 'card'], ['ink', 'base'], ['soft', 'card'], ['dim', 'card'], ['on-accent', 'accent'], ['on-action', 'action'], ['on-sage', 'sage']])
      expect(contrast(get(text), get(on)), `${id}: ${text} on ${on}`).toBeGreaterThan(4.4);
  }
});
