import { PageTransition } from '@/components/layout/page-transition';
import { DashboardScreen } from '@/features/dashboard/dashboard-screen';

export default function Page() {
  return (
    <PageTransition>
      <DashboardScreen />
    </PageTransition>
  );
}
