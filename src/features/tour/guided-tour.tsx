'use client';

import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  History,
  Plus,
  Settings,
  Sparkles,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils';

/** Set by onboarding; the tour opens once the app is usable. */
export const TOUR_PENDING_KEY = 'dhannest:tour-pending';

type StepId = 'welcome' | 'add' | 'transactions' | 'people' | 'activity' | 'settings';

interface TourStep {
  id: StepId;
  icon: LucideIcon;
  /** `data-tour` names in priority order; the first visible one is spotlighted. */
  targets: readonly string[];
  title: string;
  body: string;
}

const STEPS = [
  {
    id: 'welcome',
    icon: Sparkles,
    targets: [],
    title: 'welcomeTitle',
    body: 'welcomeBody',
  },
  { id: 'add', icon: Plus, targets: ['add'], title: 'steps.add.title', body: 'steps.add.body' },
  {
    id: 'transactions',
    icon: ArrowLeftRight,
    targets: ['nav-transactions'],
    title: 'steps.transactions.title',
    body: 'steps.transactions.body',
  },
  {
    id: 'people',
    icon: Users,
    targets: ['nav-people'],
    title: 'steps.people.title',
    body: 'steps.people.body',
  },
  {
    id: 'activity',
    icon: History,
    targets: ['nav-activity', 'nav-more'],
    title: 'steps.activity.title',
    body: 'steps.activity.body',
  },
  {
    id: 'settings',
    icon: Settings,
    targets: ['more-settings', 'nav-settings', 'nav-more'],
    title: 'steps.settings.title',
    body: 'steps.settings.body',
  },
] as const satisfies readonly TourStep[];

const DESKTOP_QUERY = '(min-width: 768px)';
const DIM_PAD = 8;
const CARD_GAP = 14;
const CARD_MARGIN = 12;

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

function findTarget(targets: readonly string[]): HTMLElement | null {
  for (const name of targets) {
    const elements = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return element;
    }
  }
  return null;
}

interface Frame {
  box: { top: number; left: number; width: number; height: number } | null;
  viewportWidth: number;
  viewportHeight: number;
}

/** Opens the tour automatically after first-run onboarding (once per device). */
export function TourGate() {
  const { settings } = useAppData();
  const tourDone = useUiStore((state) => state.tourDone);
  const startTour = useUiStore((state) => state.startTour);
  // Someone opened a shared-group link: show that first, the tour follows when it closes.
  const sharedLinkPending = useUiStore((state) => state.sharedLink !== null);

  useEffect(() => {
    if (!settings.onboardingCompleted || tourDone || sharedLinkPending) return;
    let pending = false;
    try {
      pending = sessionStorage.getItem(TOUR_PENDING_KEY) === '1';
    } catch {
      /* private mode */
    }
    if (!pending) return;
    try {
      sessionStorage.removeItem(TOUR_PENDING_KEY);
    } catch {
      /* ignore */
    }
    startTour();
  }, [settings.onboardingCompleted, tourDone, startTour, sharedLinkPending]);

  return null;
}

/** Renders the spotlight tour only while it is open. */
export function GuidedTour() {
  const open = useUiStore((state) => state.tourOpen);
  return open ? <TourOverlay /> : null;
}

function TourOverlay() {
  const t = useTranslations('tour');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const pathname = usePathname();
  const isDesktop = useIsDesktop();
  const endTour = useUiStore((state) => state.endTour);
  const [stepIndex, setStepIndex] = useState(0);
  const [frame, setFrame] = useState<Frame | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();

  const step = STEPS[stepIndex] ?? STEPS[0];
  const isLast = stepIndex === STEPS.length - 1;

  const finish = useCallback(() => {
    endTour();
    if (pathname === '/app/more') router.push('/app');
  }, [endTour, pathname, router]);

  // Measure the target after every step (retry while a route is still rendering).
  useEffect(() => {
    let raf = 0;
    let attempts = 0;
    const measure = () => {
      const target = findTarget(step.targets);
      if (!target && attempts < 60) {
        attempts += 1;
        raf = requestAnimationFrame(measure);
        return;
      }
      if (target) {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const rect = target.getBoundingClientRect();
        setFrame({
          box: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        });
      } else {
        setFrame({
          box: null,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        });
      }
    };
    raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [step, pathname, isDesktop]);

  // Keep the spotlight aligned when the window changes size.
  useEffect(() => {
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const target = findTarget(step.targets);
        const rect = target?.getBoundingClientRect();
        setFrame({
          box: rect
            ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
            : null,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        });
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
    };
  }, [step]);

  // Focus the card on every step and keep the page from scrolling behind it.
  useEffect(() => {
    cardRef.current?.focus();
  }, [stepIndex]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  function goNext() {
    if (isLast) {
      finish();
      return;
    }
    const next = stepIndex + 1;
    // On phones the last two destinations live under More; show that page for the last step.
    if (!isDesktop && next === STEPS.length - 1 && pathname !== '/app/more') {
      router.push('/app/more');
    }
    setStepIndex(next);
  }

  function goBack() {
    setStepIndex((current) => Math.max(0, current - 1));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goNext();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (stepIndex > 0) goBack();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = cardRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable || focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (
      event.shiftKey &&
      (document.activeElement === first || document.activeElement === cardRef.current)
    ) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const title = t(step.title);
  const body = t(step.body);
  const Icon = step.icon;

  const hole = frame?.box
    ? {
        top: frame.box.top - DIM_PAD,
        left: frame.box.left - DIM_PAD,
        width: frame.box.width + DIM_PAD * 2,
        height: frame.box.height + DIM_PAD * 2,
      }
    : null;

  let cardStyle: CSSProperties;
  if (frame?.box) {
    const { box, viewportWidth, viewportHeight } = frame;
    const width = Math.min(380, viewportWidth - CARD_MARGIN * 2);
    const left = Math.min(
      Math.max(CARD_MARGIN, box.left + box.width / 2 - width / 2),
      viewportWidth - width - CARD_MARGIN,
    );
    const below = box.top + box.height + CARD_GAP;
    const spaceBelow = viewportHeight - below - CARD_MARGIN;
    const spaceAbove = box.top - CARD_GAP - CARD_MARGIN;
    cardStyle =
      spaceBelow >= 280 || spaceBelow >= spaceAbove
        ? { top: below, left, width }
        : { bottom: viewportHeight - box.top + CARD_GAP, left, width };
  } else {
    cardStyle = {
      top: '50%',
      left: '50%',
      width: 'min(380px, calc(100vw - 24px))',
      transform: 'translate(-50%, -50%)',
    };
  }

  return (
    <div className="fixed inset-0 z-[70]" onKeyDown={onKeyDown}>
      {hole && frame ? (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-x-0 top-0 bg-black/55"
            style={{ height: Math.max(0, hole.top) }}
          />
          <div
            aria-hidden="true"
            className="fixed inset-x-0 bottom-0 bg-black/55"
            style={{ top: hole.top + hole.height }}
          />
          <div
            aria-hidden="true"
            className="fixed bg-black/55"
            style={{
              top: hole.top,
              left: 0,
              width: Math.max(0, hole.left),
              height: hole.height,
            }}
          />
          <div
            aria-hidden="true"
            className="fixed bg-black/55"
            style={{
              top: hole.top,
              left: hole.left + hole.width,
              right: 0,
              height: hole.height,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-10 rounded-2xl border-2 border-primary transition-all duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none"
            style={{
              top: hole.top,
              left: hole.left,
              width: hole.width,
              height: hole.height,
              boxShadow:
                '0 0 0 6px color-mix(in oklch, var(--primary) 22%, transparent), 0 18px 40px -18px var(--primary)',
            }}
          />
        </>
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-black/55" />
      )}

      {/* Blocks every click on the page while the tour is open. */}
      <div aria-hidden="true" className="fixed inset-0 z-20" />

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        data-testid="guided-tour"
        data-step={step.id}
        className="fixed z-30 max-h-[calc(100dvh-24px)] overflow-y-auto rounded-3xl glass-strong p-5 depth-float outline-none"
        style={cardStyle}
      >
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t('step', { current: stepIndex + 1, total: STEPS.length })}
            </p>
            <h2 id={titleId} className="mt-0.5 text-lg font-bold tracking-tight">
              {title}
            </h2>
            <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {body}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('close')}
            className="text-muted-foreground"
            onClick={finish}
          >
            <X />
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1" aria-hidden="true">
            {STEPS.map((item, index) => (
              <span
                key={item.id}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none',
                  index === stepIndex ? 'w-5 bg-primary' : 'w-1.5 bg-muted',
                )}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {stepIndex > 0 ? (
              <Button variant="ghost" size="sm" onClick={goBack}>
                <ArrowLeft className="rtl:rotate-180" />
                {t('back')}
              </Button>
            ) : null}
            <Button variant="gradient" size="sm" onClick={goNext}>
              {stepIndex === 0 ? t('start') : isLast ? t('done') : t('next')}
              {!isLast ? <ArrowRight className="rtl:rotate-180" /> : null}
            </Button>
          </div>
        </div>

        {!isLast ? (
          <button
            type="button"
            onClick={finish}
            className="mt-3 flex min-h-11 w-full items-center justify-center rounded-lg py-1 text-center text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
          >
            {t('skip')}
          </button>
        ) : (
          <p className="mt-3 text-center text-xs text-muted-foreground">{tCommon('tagline')}</p>
        )}
      </div>
    </div>
  );
}
