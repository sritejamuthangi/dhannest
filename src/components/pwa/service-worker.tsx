'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { captureInstallEvents } from './install';

const OFFLINE_READY_KEY = 'dhannest:offline-ready';
const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Registers the service worker (production builds only) and handles updates. A new version
 * installs in the background and waits; the user applies it from a toast, then the page reloads
 * once — so an open tab never mixes files from two builds.
 */
export function ServiceWorkerManager() {
  const t = useTranslations('pwa');

  useEffect(captureInstallEvents, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const container = navigator.serviceWorker;
    const hadController = container.controller !== null;
    let acceptedUpdate = false;
    let disposed = false;
    const cleanups: (() => void)[] = [];
    let timer: number | undefined;
    let registration: ServiceWorkerRegistration | undefined;

    const promptUpdate = (worker: ServiceWorker) => {
      toast(t('updateAvailable'), {
        id: 'sw-update',
        duration: Number.POSITIVE_INFINITY,
        action: {
          label: t('reload'),
          onClick: () => {
            acceptedUpdate = true;
            worker.postMessage({ type: 'SKIP_WAITING' });
          },
        },
      });
    };

    const onControllerChange = () => {
      if (acceptedUpdate) {
        window.location.reload();
        return;
      }
      // First install: the worker just took control and everything is precached.
      if (!hadController) {
        try {
          if (localStorage.getItem(OFFLINE_READY_KEY)) return;
          localStorage.setItem(OFFLINE_READY_KEY, String(Date.now()));
        } catch {
          return;
        }
        toast.success(t('offlineReady'), { duration: 3000 });
      }
    };

    const watch = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && container.controller) promptUpdate(reg.waiting);
      const onUpdateFound = () => {
        const installing = reg.installing;
        if (!installing) return;
        const onStateChange = () => {
          if (installing.state === 'installed' && container.controller) promptUpdate(installing);
        };
        installing.addEventListener('statechange', onStateChange);
        cleanups.push(() => installing.removeEventListener('statechange', onStateChange));
      };
      reg.addEventListener('updatefound', onUpdateFound);
      cleanups.push(() => reg.removeEventListener('updatefound', onUpdateFound));
      if (reg.installing) onUpdateFound();
    };

    const checkForUpdate = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => {});
    };

    const register = () => {
      container
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          if (disposed) return;
          registration = reg;
          watch(reg);
          timer = window.setInterval(checkForUpdate, UPDATE_CHECK_MS);
        })
        .catch((error: unknown) => console.warn('Service worker registration failed', error));
    };

    container.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', checkForUpdate);
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });

    return () => {
      disposed = true;
      for (const cleanup of cleanups) cleanup();
      container.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', checkForUpdate);
      window.removeEventListener('load', register);
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [t]);

  return null;
}
