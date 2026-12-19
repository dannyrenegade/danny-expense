// Service worker registration and the "New version — reload" flow.
import { useEffect, useState } from 'preact/hooks';

const listeners = new Set();
let update = null; // { apply() } when a new version is waiting
let registration = null;

const emit = () => listeners.forEach((f) => f(update));

export function useUpdate() {
  const [u, setU] = useState(update);
  useEffect(() => {
    listeners.add(setU);
    return () => listeners.delete(setU);
  }, []);
  return u;
}

export async function checkForUpdate() {
  if (!registration) return false;
  try {
    await registration.update();
  } catch {
    return false; // offline: nothing to check
  }
  return true;
}

export function registerSW() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  let reloadOnTakeover = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload when the user tapped "Reload". The very first install also fires
    // this event, and the app must not reload then.
    if (reloadOnTakeover) {
      reloadOnTakeover = false;
      location.reload();
    }
  });

  navigator.serviceWorker
    .register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then((reg) => {
      registration = reg;
      window.__swRegistration = reg; // used by the e2e tests
      const offer = () => {
        update = {
          apply() {
            const waiting = registration.waiting;
            if (!waiting) return location.reload();
            reloadOnTakeover = true;
            waiting.postMessage('SKIP_WAITING');
          },
        };
        emit();
      };
      if (reg.waiting && navigator.serviceWorker.controller) offer();
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer();
        });
      });
      // Look for a new version each time the app comes to the front, and hourly.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
      setInterval(checkForUpdate, 60 * 60 * 1000);
    })
    .catch(() => {});
}

export async function requestPersistence() {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function isPersisted() {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch {
    return null;
  }
}
