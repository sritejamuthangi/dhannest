'use client';

import { useSearchParams } from 'next/navigation';
import { idSchema } from '@/core/domain';
import { GroupDetail } from './group-detail';
import { PeopleOverview } from './people-overview';
import { PersonDetail } from './person-detail';

/** Reads an id from the URL; anything that isn't a valid id is ignored. */
function idParam(value: string | null): string | null {
  const parsed = idSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * People overview, or a person/group detail view. Details use query params
 * (`?person=<id>`, `?group=<id>`) so the page stays static and works offline.
 */
export function PeopleScreen() {
  const params = useSearchParams();
  const personId = idParam(params.get('person'));
  const groupId = idParam(params.get('group'));
  if (personId) return <PersonDetail key={personId} personId={personId} />;
  if (groupId) return <GroupDetail key={groupId} groupId={groupId} />;
  return <PeopleOverview />;
}
