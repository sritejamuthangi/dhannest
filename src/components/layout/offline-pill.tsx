'use client';

import { CloudOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useOnline } from '@/hooks/use-media';
import { cn } from '@/lib/utils';

/** Small status pill + toast when connectivity changes. The app keeps working offline. */
export function OfflinePill({ className }: { className?: string }) {
  const online = useOnline();
  const t = useTranslations('common');
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (online) toast.success(t('backOnline'), { duration: 2500 });
    else toast(t('offlineBanner'), { icon: <CloudOff className="size-4" />, duration: 4000 });
  }, [online, t]);

  if (online) return null;
  return (
    <span
      role="status"
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full bg-warning/15 px-2.5 text-xs font-semibold text-warning',
        className,
      )}
    >
      <CloudOff className="size-3.5" aria-hidden="true" />
      {t('offline')}
    </span>
  );
}
