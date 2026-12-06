import { PageTransition } from '@/components/layout/page-transition';
import { SettingsScreen } from '@/features/settings/settings-screen';

export default function Page() {
  return (
    <PageTransition>
      <SettingsScreen />
    </PageTransition>
  );
}
