import { Suspense } from 'react';
import { PageTransition } from '@/components/layout/page-transition';
import { Skeleton } from '@/components/ui/display';
import { StatementsScreen } from '@/features/statements/statements-screen';

export default function Page() {
  return (
    <PageTransition>
      {/* Detail views read `?statement=` on the client so the page stays static and offline. */}
      <Suspense
        fallback={
          <div className="grid gap-3 pt-8">
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-24" />
            <Skeleton className="h-64" />
          </div>
        }
      >
        <StatementsScreen />
      </Suspense>
    </PageTransition>
  );
}
