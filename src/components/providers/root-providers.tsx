'use client';

import { LazyMotion, MotionConfig } from 'motion/react';
import { ThemeProvider, useTheme } from 'next-themes';
import { useCallback, useSyncExternalStore, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { ServiceWorkerManager } from '@/components/pwa/service-worker';
import { TooltipProvider } from '@/components/ui/overlays';

const loadMotionFeatures = () => import('@/lib/motion-features').then((mod) => mod.default);

function useMotionPreference(): string {
  const subscribe = useCallback((onChange: () => void) => {
    const observer = new MutationObserver(onChange);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-motion'],
    });
    return () => observer.disconnect();
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.motion ?? 'system',
    () => 'system',
  );
}

function ThemedToaster({ dir }: { dir: 'ltr' | 'rtl' }) {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      position="top-center"
      dir={dir}
      theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
      offset={{ top: 'calc(env(safe-area-inset-top) + 12px)' }}
      mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 8px)' }}
      toastOptions={{
        classNames: {
          toast:
            '!glass-strong !depth-float !rounded-2xl !border-[var(--glass-border)] !text-foreground !font-sans',
          description: '!text-muted-foreground',
          actionButton:
            '!bg-primary !text-primary-foreground !rounded-lg !font-semibold !h-8 !px-3',
        },
      }}
    />
  );
}

/** Providers shared by every page (landing + app): theme, motion, tooltips, toasts. */
export function RootProviders({ children, dir }: { children: ReactNode; dir: 'ltr' | 'rtl' }) {
  const motion = useMotionPreference();
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="dhannest:theme"
    >
      <LazyMotion features={loadMotionFeatures} strict>
        <MotionConfig
          reducedMotion={motion === 'reduced' ? 'always' : motion === 'full' ? 'never' : 'user'}
        >
          <TooltipProvider delayDuration={400}>
            {children}
            <ThemedToaster dir={dir} />
            <ServiceWorkerManager />
          </TooltipProvider>
        </MotionConfig>
      </LazyMotion>
    </ThemeProvider>
  );
}
