'use client';

import { Command } from 'cmdk';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Moon,
  Repeat,
  Search,
  Split,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Dialog as DialogPrimitive, VisuallyHidden } from 'radix-ui';
import type { ReactNode } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useUiStore } from '@/lib/stores/ui';
import { NAV_ITEMS } from './nav';

const itemClass =
  'flex min-h-11 cursor-default items-center gap-3 rounded-xl px-3 text-[15px] outline-none select-none data-[selected=true]:bg-accent [&_svg]:size-4 [&_svg]:text-muted-foreground';

/** ⌘K / Ctrl+K command palette: navigation and quick actions. */
export function CommandPalette() {
  const t = useTranslations('command');
  const nav = useTranslations('nav');
  const open = useUiStore((state) => state.paletteOpen);
  const setOpen = useUiStore((state) => state.setPaletteOpen);
  const openEntry = useUiStore((state) => state.openEntry);
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  const run = (action: () => void) => {
    setOpen(false);
    // Let the palette close before opening another dialog.
    window.setTimeout(action, 60);
  };

  const item = (key: string, label: string, icon: ReactNode, action: () => void) => (
    <Command.Item
      key={key}
      value={`${key} ${label}`}
      onSelect={() => run(action)}
      className={itemClass}
    >
      {icon}
      {label}
    </Command.Item>
  );

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed start-1/2 top-[12dvh] z-50 w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-3xl glass-strong depth-float outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 rtl:translate-x-1/2"
        >
          <VisuallyHidden.Root>
            <DialogPrimitive.Title>{nav('commandPalette')}</DialogPrimitive.Title>
          </VisuallyHidden.Root>
          <Command loop label={nav('commandPalette')}>
            <div className="flex items-center gap-3 border-b border-border/70 px-4">
              <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <Command.Input
                placeholder={t('placeholder')}
                className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
            </div>
            <Command.List className="max-h-[min(60dvh,420px)] overflow-y-auto p-2">
              <Command.Empty className="py-8 text-center text-sm text-muted-foreground">
                {t('empty')}
              </Command.Empty>
              <Command.Group
                heading={t('actions')}
                className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground"
              >
                {item('expense', t('newExpense'), <ArrowUpRight />, () =>
                  openEntry({ type: 'expense' }),
                )}
                {item('income', t('newIncome'), <ArrowDownLeft />, () =>
                  openEntry({ type: 'income' }),
                )}
                {item('transfer', t('newTransfer'), <ArrowLeftRight />, () =>
                  openEntry({ type: 'transfer' }),
                )}
                {item('split', t('newSplit'), <Split />, () =>
                  openEntry({ type: 'expense', split: true }),
                )}
                {item('repeat', t('repeatLast'), <Repeat />, () => openEntry({ repeatLast: true }))}
                {item('theme', t('toggleTheme'), <Moon />, () =>
                  setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
                )}
              </Command.Group>
              <Command.Group
                heading={t('navigation')}
                className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground"
              >
                {NAV_ITEMS.map((navItem) =>
                  item(`go-${navItem.key}`, nav(navItem.key), <navItem.icon />, () =>
                    router.push(navItem.href),
                  ),
                )}
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
