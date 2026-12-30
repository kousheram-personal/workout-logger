import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

/* ---------- routing: plain hash links, so the phone's back button works ---------- */
const subHash = (f: () => void) => {
  window.addEventListener('hashchange', f);
  return () => window.removeEventListener('hashchange', f);
};
export const useRoute = () => useSyncExternalStore(subHash, () => window.location.hash.replace(/^#\/?/, '') || 'today').split('/');
export const go = (r: string, replace = false) => {
  if (replace) window.location.replace(`#/${r}`);
  else window.location.hash = `/${r}`;
};

/* ---------- toast and confirm ---------- */
interface ToastMsg { id: number; text: string; undo?: () => unknown }
interface Ask { title: string; body?: string; action: string; danger?: boolean; resolve: (ok: boolean) => void }
function store<T>(value: T) {
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T) => {
      value = v;
      subs.forEach((f) => f());
    },
    sub: (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
const toastStore = store<ToastMsg | null>(null);
const askStore = store<Ask | null>(null);
let toastId = 0;
export const toast = (text: string, undo?: () => unknown) => toastStore.set({ id: ++toastId, text, undo });
export const ask = (o: Omit<Ask, 'resolve'>) => new Promise<boolean>((resolve) => askStore.set({ ...o, resolve }));

export function Overlays() {
  const t = useSyncExternalStore(toastStore.sub, toastStore.get);
  const a = useSyncExternalStore(askStore.sub, askStore.get);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => toastStore.get() === t && toastStore.set(null), t.undo ? 8000 : 3500);
    return () => clearTimeout(h);
  }, [t]);
  const answer = (ok: boolean) => {
    a?.resolve(ok);
    askStore.set(null);
  };
  return (
    <>
      <div className="toast-area" role="status">
        {t && (
          <div className="toast" key={t.id}>
            <span>{t.text}</span>
            {t.undo && <button onClick={() => { void t.undo!(); toastStore.set(null); }}>Undo</button>}
          </div>
        )}
      </div>
      {a && (
        <Sheet title={a.title} onClose={() => answer(false)}>
          {a.body && <p>{a.body}</p>}
          <div className="stack">
            <button className={a.danger ? 'btn danger' : 'btn primary'} onClick={() => answer(true)}>{a.action}</button>
            <button className="btn" onClick={() => answer(false)}>Cancel</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet-in">
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon n="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/* ---------- small parts ---------- */
const PATHS = {
  today: 'M2 12h3m14 0h3M5 7v10M8.5 4.5v15M15.5 4.5v15M19 7v10M8.5 12h7',
  history: 'M4 6h16M4 12h16M4 18h10',
  progress: 'M4 18l5-6 4 3 7-9M4 21h16',
  body: 'M5 4h14v16H5zM9 8.5a4 4 0 0 1 6 0M12 9l1.2-1.8',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  plus: 'M12 5v14M5 12h14',
  go: 'M9 5l7 7-7 7',
} as const;
export const Icon = ({ n }: { n: keyof typeof PATHS }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={n === 'more' ? 3.4 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>
);

export const Head = ({ title, back, children }: { title: string; back?: string; children?: ReactNode }) => (
  <header className="head">
    {back && <button className="icon-btn" aria-label="Back" onClick={() => go(back)}><Icon n="back" /></button>}
    <h1>{title}</h1>
    {children}
  </header>
);

const show = (n: number | null) => (n === null ? '' : String(Math.round(n * 1000) / 1000));
const parse = (s: string) => {
  const v = parseFloat(s.replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/** Number box that opens the numeric keypad and saves on every keystroke. */
export function Num({ value, onChange, label, placeholder, whole, id, onFocus }: {
  value: number | null; onChange: (v: number | null) => void; label: string; placeholder?: string; whole?: boolean; id?: string; onFocus?: () => void;
}) {
  const [text, setText] = useState(show(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(show(value));
  }, [value]);
  return (
    <input
      id={id} className="num" type="text" inputMode={whole ? 'numeric' : 'decimal'} autoComplete="off" enterKeyHint="done"
      aria-label={label} placeholder={placeholder} value={text}
      onFocus={(e) => { focused.current = true; e.target.select(); onFocus?.(); }}
      onBlur={() => { focused.current = false; setText(show(parse(text))); }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onChange={(e) => {
        const t = e.target.value.replace(whole ? /[^\d]/g : /[^\d.,]/g, '');
        setText(t);
        onChange(parse(t));
      }}
    />
  );
}

/** Text that keeps its own copy while typing, so slow saves never move the cursor. */
export function Note({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  return (
    <textarea rows={2} aria-label={label} placeholder={placeholder ?? label} value={text}
      onFocus={() => (focused.current = true)} onBlur={() => (focused.current = false)}
      onChange={(e) => { setText(e.target.value); onChange(e.target.value); }} />
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label }: {
  value: T | null; options: readonly { v: T; t: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.v} aria-pressed={value === o.v} onClick={() => onChange(o.v)}>{o.t}</button>)}
    </div>
  );
}

export const Switch = ({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) => (
  <button className="row switch" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
    <span className="grow">{label}{hint && <small>{hint}</small>}</span>
    <i aria-hidden="true" />
  </button>
);
