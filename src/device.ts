import { useEffect, useState } from 'react';

let ctx: AudioContext | null = null;
/** Browsers only allow sound after a tap, so this is called from tap handlers. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume();
  } catch {
    /* no audio on this device */
  }
}
export function beep(times = 2, hz = 880) {
  if (!ctx || ctx.state !== 'running') return;
  for (let i = 0; i < times; i++) {
    const t = ctx.currentTime + i * 0.28;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.24);
  }
}
export const buzz = (pattern: number[]) => {
  if ('vibrate' in navigator) navigator.vibrate(pattern);
};

export const wakeLockSupported = 'wakeLock' in navigator;
/** Holds a screen wake lock while `on`, and takes it again when the app returns to the front. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !wakeLockSupported) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const take = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (live) lock = l;
        else void l.release();
      } catch {
        /* refused, for example on low battery */
      }
    };
    void take();
    document.addEventListener('visibilitychange', take);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [on]);
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const t = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ms]);
  return now;
}

/** Share sheet where files can be shared, otherwise a download. Returns false if the user cancelled. */
export async function shareOrSave(files: File[]): Promise<boolean> {
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return true;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false;
    }
  }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (files.length > 1) await new Promise((r) => setTimeout(r, 400));
  }
  return true;
}
