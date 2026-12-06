import { PageTransition } from '@/components/layout/page-transition';
import { TransactionsScreen } from '@/features/transactions/transactions-screen';

export default function Page() {
  return (
    <PageTransition>
      <TransactionsScreen />
    </PageTransition>
  );
}
