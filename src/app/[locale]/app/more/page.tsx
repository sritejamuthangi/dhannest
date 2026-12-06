import { PageTransition } from '@/components/layout/page-transition';
import { MoreScreen } from '@/features/more/more-screen';

export default function Page() {
  return (
    <PageTransition>
      <MoreScreen />
    </PageTransition>
  );
}
