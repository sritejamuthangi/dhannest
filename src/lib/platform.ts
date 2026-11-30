export type Platform = 'ios' | 'android' | 'desktop';

interface NavigatorUAData {
  platform?: string;
  mobile?: boolean;
}

/** Best-effort platform detection (UA-CH first, then user agent; iPadOS reports as Mac). */
export function detectPlatform(nav: Navigator | undefined = globalThis.navigator): Platform {
  if (!nav) return 'desktop';
  const uaData = (nav as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;
  const platform = uaData?.platform?.toLowerCase() ?? '';
  if (platform === 'android') return 'android';
  if (platform === 'ios') return 'ios';
  const ua = nav.userAgent ?? '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1) return 'ios';
  return 'desktop';
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches === true
  );
}

/** Heuristic for low-end devices: disables blur and heavy effects. */
export function isLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return true;
  const memory = nav.deviceMemory ?? 8;
  const cores = nav.hardwareConcurrency ?? 8;
  return memory <= 2 || cores <= 2;
}

/**
 * Inline script run before paint (root layout) to set platform, accent, motion and perf
 * attributes from localStorage so there is no flash of the wrong theme.
 */
export const PREPAINT_SCRIPT = `(function(){try{var d=document.documentElement,s=localStorage;var a=s.getItem('dhannest:accent');if(a)d.dataset.accent=a;var m=s.getItem('dhannest:motion');if(m&&m!=='system')d.dataset.motion=m;var n=navigator,u=n.userAgent||'',p='desktop';if(/android/i.test(u))p='android';else if(/iphone|ipad|ipod/i.test(u)||(/macintosh/i.test(u)&&n.maxTouchPoints>1))p='ios';d.dataset.platform=p;var st=n.standalone===true||matchMedia('(display-mode: standalone)').matches;d.dataset.standalone=st?'true':'false';var mem=n.deviceMemory||8,c=n.hardwareConcurrency||8;if(mem<=2||c<=2||(n.connection&&n.connection.saveData))d.dataset.perf='low';}catch(e){}})();`;
