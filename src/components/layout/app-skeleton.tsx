import { Skeleton } from '@/components/ui/display';

/**
 * Static placeholder for the client-rendered app (server HTML + first paint). Mirrors the shell
 * layout so there is no layout shift when data arrives.
 */
export function AppSkeleton() {
  return (
    <div aria-busy="true" className="min-h-dvh">
      <div className="app-backdrop" />
      <div className="fixed inset-y-3 start-3 hidden w-[64px] rounded-3xl glass md:block lg:w-[244px]" />
      <div className="mx-auto max-w-6xl px-4 pt-[calc(env(safe-area-inset-top)+1rem)] md:ps-[100px] md:pt-8 lg:ps-[280px]">
        <Skeleton className="h-9 w-40" />
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-40 rounded-3xl md:col-span-2 xl:col-span-1" />
          <Skeleton className="h-40 rounded-3xl" />
          <Skeleton className="h-40 rounded-3xl" />
        </div>
        <div className="mt-4 grid gap-2">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 h-[calc(64px+env(safe-area-inset-bottom))] glass-strong md:hidden" />
    </div>
  );
}
