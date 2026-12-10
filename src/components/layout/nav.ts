import {
  ArrowLeftRight,
  ChartPie,
  Ellipsis,
  FileText,
  History,
  LayoutDashboard,
  Settings,
  Tags,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export type NavKey =
  | 'home'
  | 'transactions'
  | 'people'
  | 'activity'
  | 'accounts'
  | 'budgets'
  | 'reports'
  | 'statements'
  | 'categories'
  | 'settings'
  | 'more';

export interface NavItem {
  key: NavKey;
  href: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'home', href: '/app', icon: LayoutDashboard },
  { key: 'transactions', href: '/app/transactions', icon: ArrowLeftRight },
  { key: 'people', href: '/app/people', icon: Users },
  { key: 'activity', href: '/app/activity', icon: History },
  { key: 'accounts', href: '/app/accounts', icon: Wallet },
  { key: 'budgets', href: '/app/budgets', icon: Target },
  { key: 'reports', href: '/app/reports', icon: ChartPie },
  { key: 'statements', href: '/app/statements', icon: FileText },
  { key: 'categories', href: '/app/categories', icon: Tags },
  { key: 'settings', href: '/app/settings', icon: Settings },
];

/** Phone tab bar: Home, Transactions, Reports, People, More. Add floats above it. */
export const TAB_ITEMS: readonly NavItem[] = [
  NAV_ITEMS[0] as NavItem,
  NAV_ITEMS[1] as NavItem,
  NAV_ITEMS[6] as NavItem,
  NAV_ITEMS[2] as NavItem,
  { key: 'more', href: '/app/more', icon: Ellipsis },
];

/** Destinations listed on the phone "More" page. */
export const MORE_ITEMS: readonly NavItem[] = NAV_ITEMS.filter((item) =>
  ['activity', 'accounts', 'budgets', 'statements', 'categories', 'settings'].includes(item.key),
);

export function isActive(pathname: string, href: string): boolean {
  if (href === '/app') return pathname === '/app' || pathname === '/app/';
  if (href === '/app/more') {
    return (
      pathname.startsWith('/app/more') || MORE_ITEMS.some((item) => pathname.startsWith(item.href))
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
