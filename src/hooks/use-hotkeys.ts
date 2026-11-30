'use client';

import { useEffect, useRef } from 'react';

export interface Hotkey {
  /** e.g. "n", "/", "mod+k" (mod = ⌘ on Apple, Ctrl elsewhere). */
  combo: string;
  handler: (event: KeyboardEvent) => void;
  /** Allow while typing in inputs (default false). */
  allowInInputs?: boolean;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function matches(event: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split('+');
  const key = parts.at(-1);
  const wantsMod = parts.includes('mod');
  const isApple = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  const mod = isApple ? event.metaKey : event.ctrlKey;
  if (wantsMod !== mod) return false;
  if (!wantsMod && (event.metaKey || event.ctrlKey || event.altKey)) return false;
  return event.key.toLowerCase() === key;
}

/** Global keyboard shortcuts (N = new, / = search, ⌘/Ctrl+K = command palette). */
export function useHotkeys(hotkeys: Hotkey[]): void {
  const ref = useRef(hotkeys);
  useEffect(() => {
    ref.current = hotkeys;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      for (const hotkey of ref.current) {
        if (!matches(event, hotkey.combo)) continue;
        if (!hotkey.allowInInputs && isTypingTarget(event.target)) continue;
        if (
          document.querySelector(
            '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
          ) &&
          !hotkey.allowInInputs
        ) {
          continue;
        }
        event.preventDefault();
        hotkey.handler(event);
        return;
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
