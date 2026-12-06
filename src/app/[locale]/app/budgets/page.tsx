import { PageTransition } from '@/components/layout/page-transition';
import { BudgetsScreen } from '@/features/budgets/budgets-screen';

export default function Page() {
  return (
    <PageTransition>
      <BudgetsScreen />
    </PageTransition>
  );
}
