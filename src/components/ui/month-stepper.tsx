'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MonthKey } from '@/core/domain';
import { addMonthsToKey } from '@/core/domain';
import { useFormat } from '@/hooks/use-format';
import { Button } from './button';

/** Month pagination with a localized month name. */
export function MonthStepper({
  month,
  onChange,
  previousLabel,
  nextLabel,
  className,
}: {
  month: MonthKey;
  onChange: (month: MonthKey) => void;
  previousLabel: string;
  nextLabel: string;
  className?: string;
}) {
  const format = useFormat();
  return (
    <div className={className}>
      <div className="inline-flex items-center gap-1 rounded-2xl border border-border/70 bg-surface/60 p-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={previousLabel}
          onClick={() => onChange(addMonthsToKey(month, -1))}
        >
          <ChevronLeft className="rtl:rotate-180" />
        </Button>
        <span className="min-w-36 px-2 text-center text-sm font-semibold" aria-live="polite">
          {format.month(month, { month: 'long', year: 'numeric' })}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={nextLabel}
          onClick={() => onChange(addMonthsToKey(month, 1))}
        >
          <ChevronRight className="rtl:rotate-180" />
        </Button>
      </div>
    </div>
  );
}
