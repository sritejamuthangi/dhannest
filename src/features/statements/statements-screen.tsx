'use client';

import { useSearchParams } from 'next/navigation';
import { idSchema } from '@/core/domain';
import { StatementDetail } from './statement-detail';
import { StatementList } from './statement-list';

/** Rejects anything that is not a valid statement id, so a crafted URL just shows the list. */
function idParam(value: string | null): string | null {
  const parsed = idSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Statement archive, or one statement's printable detail (`?statement=<id>`). */
export function StatementsScreen() {
  const params = useSearchParams();
  const statementId = idParam(params.get('statement'));
  if (statementId) return <StatementDetail key={statementId} statementId={statementId} />;
  return <StatementList />;
}
