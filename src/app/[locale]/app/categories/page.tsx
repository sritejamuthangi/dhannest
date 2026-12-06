import { PageTransition } from '@/components/layout/page-transition';
import { CategoriesScreen } from '@/features/categories/categories-screen';

export default function Page() {
  return (
    <PageTransition>
      <CategoriesScreen />
    </PageTransition>
  );
}
