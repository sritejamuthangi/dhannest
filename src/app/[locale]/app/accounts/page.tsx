import { PageTransition } from '@/components/layout/page-transition';
import { AccountsScreen } from '@/features/accounts/accounts-screen';

export default function Page() {
  return (
    <PageTransition>
      <AccountsScreen />
    </PageTransition>
  );
}
