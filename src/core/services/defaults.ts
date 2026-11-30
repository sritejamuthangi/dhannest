import type { CategoryKind } from '@/core/domain/entities';
import { stableId } from '@/core/domain/stable-id';

export interface DefaultCategory {
  key: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  parent?: string;
  /** English keywords for offline natural-language matching; locale words come from messages. */
  keywords: string[];
}

/**
 * Default categories. Names are translated at display time from `categories.defaults.<key>`,
 * so changing the language never rewrites stored data. IDs are stable so independent devices
 * create identical records (clean merges for sync and backup import).
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  {
    key: 'food',
    kind: 'expense',
    icon: 'utensils',
    color: 'orange',
    keywords: [
      'food',
      'lunch',
      'dinner',
      'breakfast',
      'meal',
      'restaurant',
      'cafe',
      'coffee',
      'snacks',
      'swiggy',
      'zomato',
    ],
  },
  {
    key: 'groceries',
    kind: 'expense',
    icon: 'shopping-basket',
    color: 'lime',
    parent: 'food',
    keywords: ['grocery', 'groceries', 'vegetables', 'fruits', 'milk', 'supermarket', 'kirana'],
  },
  {
    key: 'diningOut',
    kind: 'expense',
    icon: 'chef-hat',
    color: 'amber',
    parent: 'food',
    keywords: ['restaurant', 'dining', 'pizza', 'burger', 'biryani'],
  },
  {
    key: 'transport',
    kind: 'expense',
    icon: 'bus',
    color: 'sky',
    keywords: [
      'transport',
      'bus',
      'train',
      'metro',
      'auto',
      'cab',
      'taxi',
      'uber',
      'ola',
      'rapido',
      'travel',
    ],
  },
  {
    key: 'fuel',
    kind: 'expense',
    icon: 'fuel',
    color: 'cyan',
    parent: 'transport',
    keywords: ['fuel', 'petrol', 'diesel', 'gas', 'cng'],
  },
  {
    key: 'shopping',
    kind: 'expense',
    icon: 'shopping-bag',
    color: 'pink',
    keywords: ['shopping', 'clothes', 'shoes', 'amazon', 'flipkart', 'myntra', 'mall'],
  },
  {
    key: 'housing',
    kind: 'expense',
    icon: 'home',
    color: 'violet',
    keywords: ['rent', 'house', 'home', 'maintenance', 'repair'],
  },
  {
    key: 'bills',
    kind: 'expense',
    icon: 'receipt',
    color: 'indigo',
    keywords: [
      'bill',
      'bills',
      'electricity',
      'water',
      'internet',
      'wifi',
      'phone',
      'mobile',
      'recharge',
      'gas bill',
    ],
  },
  {
    key: 'health',
    kind: 'expense',
    icon: 'heart-pulse',
    color: 'red',
    keywords: ['health', 'doctor', 'medicine', 'pharmacy', 'hospital', 'gym', 'clinic'],
  },
  {
    key: 'entertainment',
    kind: 'expense',
    icon: 'clapperboard',
    color: 'fuchsia',
    keywords: ['movie', 'movies', 'cinema', 'netflix', 'spotify', 'games', 'concert', 'party'],
  },
  {
    key: 'education',
    kind: 'expense',
    icon: 'graduation-cap',
    color: 'blue',
    keywords: ['education', 'school', 'college', 'fees', 'course', 'books', 'tuition'],
  },
  {
    key: 'travel',
    kind: 'expense',
    icon: 'plane',
    color: 'teal',
    keywords: ['trip', 'flight', 'hotel', 'vacation', 'holiday', 'tour'],
  },
  {
    key: 'gifts',
    kind: 'expense',
    icon: 'gift',
    color: 'rose',
    keywords: ['gift', 'gifts', 'donation', 'charity'],
  },
  {
    key: 'personalCare',
    kind: 'expense',
    icon: 'sparkles',
    color: 'purple',
    keywords: ['salon', 'haircut', 'spa', 'cosmetics'],
  },
  { key: 'other', kind: 'expense', icon: 'circle-dashed', color: 'slate', keywords: [] },
  {
    key: 'salary',
    kind: 'income',
    icon: 'briefcase',
    color: 'emerald',
    keywords: ['salary', 'paycheck', 'payroll', 'wages'],
  },
  {
    key: 'business',
    kind: 'income',
    icon: 'store',
    color: 'green',
    keywords: ['business', 'sales', 'freelance', 'client'],
  },
  {
    key: 'interest',
    kind: 'income',
    icon: 'percent',
    color: 'teal',
    keywords: ['interest', 'dividend', 'returns'],
  },
  {
    key: 'giftsReceived',
    kind: 'income',
    icon: 'hand-heart',
    color: 'pink',
    keywords: ['gift received', 'cashback', 'reward'],
  },
  {
    key: 'otherIncome',
    kind: 'income',
    icon: 'circle-plus',
    color: 'slate',
    keywords: ['refund', 'income'],
  },
];

export function defaultCategoryId(key: string): string {
  return stableId(`dhannest:category:default:${key}`);
}

export const DEFAULT_CASH_ACCOUNT_ID = stableId('dhannest:account:default:cash');

export const ACCOUNT_COLORS = [
  'emerald',
  'sky',
  'violet',
  'amber',
  'rose',
  'indigo',
  'teal',
  'orange',
] as const;
export const AVATAR_COLORS = [
  'indigo',
  'emerald',
  'rose',
  'amber',
  'sky',
  'violet',
  'teal',
  'orange',
  'pink',
  'lime',
] as const;

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? 'indigo';
}

export const ACCOUNT_TYPE_ICONS: Record<string, string> = {
  cash: 'wallet',
  bank: 'landmark',
  card: 'credit-card',
  wallet: 'smartphone',
};
