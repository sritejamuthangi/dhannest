'use client';

import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/display';
import { PageHeader } from './page-header';

/** Temporary screen body used while a feature is being built. */
export function ScreenPlaceholder({
  title,
  icon,
  body,
}: {
  title: string;
  icon?: ReactNode;
  body?: string;
}) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <EmptyState icon={icon} title={title} body={body} />
      </Card>
    </>
  );
}
