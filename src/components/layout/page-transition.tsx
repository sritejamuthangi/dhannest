'use client';

import { ViewTransition } from 'react';
import type { ReactNode } from 'react';
import { usePathname } from '@/i18n/navigation';

/**
 * Crossfades app pages with a subtle glass lift. React names the page wrapper so the browser
 * captures it as one snapshot: the shell (sidebar, tab bar) stays fixed while the content
 * changes. Browsers without View Transitions simply render the next page instantly.
 *
 * The pathname key guarantees an exit/enter pair even if React reuses this component while
 * the router swaps the page slot.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition key={pathname} enter="app-page-enter" exit="app-page-exit" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
