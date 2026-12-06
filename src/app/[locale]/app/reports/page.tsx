import { PageTransition } from '@/components/layout/page-transition';
import { ReportsScreen } from '@/features/reports/reports-screen';

export default function Page() {
  return (
    <PageTransition>
      <ReportsScreen />
    </PageTransition>
  );
}
