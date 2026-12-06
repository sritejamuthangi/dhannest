import { PageTransition } from '@/components/layout/page-transition';
import { ActivityScreen } from '@/features/activity/activity-screen';

export default function Page() {
  return (
    <PageTransition>
      <ActivityScreen />
    </PageTransition>
  );
}
