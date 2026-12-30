/**
 * Stores the app for offline use. One failed file cancels the browser's whole install,
 * so try again: files already saved are kept, and every try gets further.
 */
export async function storeOffline(triesLeft = 10) {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  const again = () => { if (triesLeft > 1) setTimeout(() => void storeOffline(triesLeft - 1), 1500); };
  try {
    const worker = (await navigator.serviceWorker.register('./sw.js', { scope: './' })).installing;
    let stored = false;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') stored = true;
      // After a good install this state only means that a newer version took over.
      if (worker.state === 'redundant' && !stored) again();
    });
  } catch {
    if (navigator.onLine) again();
  }
}
