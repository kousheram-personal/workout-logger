/** The looks to choose from. Colours: the top of styles.css (Charcoal) and themes.css (all others). */
export const THEMES = [
  { id: 'charcoal', name: 'Charcoal', mood: 'The first look', dark: true },
  { id: 'ember', name: 'Ember', mood: 'Fired up', dark: true },
  { id: 'volt', name: 'Volt', mood: 'High energy', dark: true },
  { id: 'deep-ocean', name: 'Deep Ocean', mood: 'Calm and focused', dark: true },
  { id: 'neon-night', name: 'Neon Night', mood: 'Party', dark: true },
  { id: 'black-gold', name: 'Black Gold', mood: 'Classy', dark: true },
  { id: 'forest', name: 'Forest', mood: 'Fresh and natural', dark: true },
  { id: 'clean-blue', name: 'Clean Blue', mood: 'Simple and bright', dark: false },
  { id: 'sunrise', name: 'Sunrise', mood: 'Warm and happy', dark: false },
  { id: 'fresh-mint', name: 'Fresh Mint', mood: 'Light and airy', dark: false },
  { id: 'berry', name: 'Berry', mood: 'Playful', dark: false },
  { id: 'sunny', name: 'Sunny', mood: 'Cheerful', dark: false },
  { id: 'mono', name: 'Mono', mood: 'Minimal', dark: false },
] as const;

export function applyTheme(id: string) {
  const root = document.documentElement;
  if (root.dataset.theme === id) return;
  root.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--base').trim());
  // index.html reads this before the first paint, so a light theme does not start with a dark flash.
  try { localStorage.setItem('theme', id); } catch { /* storage may be blocked */ }
}
