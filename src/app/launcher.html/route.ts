import { getTranslations } from 'next-intl/server';
import { SITE } from '@/config/site';
import { DEFAULT_LOCALE, LOCALE_META, LOCALE_STORAGE_KEY, LOCALES } from '@/i18n/config';

const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

/** Serializes data for an inline <script> without allowing `</script>` breakouts. */
function inlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replaceAll(LINE_SEPARATOR, '\\u2028')
    .replaceAll(PARAGRAPH_SEPARATOR, '\\u2029');
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

/**
 * Offline launcher, precached by the service worker and served for any page that isn't cached
 * (e.g. `/` or `/app/people` without a language prefix). It forwards to the last used language
 * (localStorage, then the NEXT_LOCALE cookie, then the browser languages), keeping the path.
 * The page is built from config, so the name and languages never drift from the app.
 */
export async function GET(): Promise<Response> {
  const offline: Record<string, { text: string; dir: 'ltr' | 'rtl' }> = {};
  for (const locale of LOCALES) {
    const t = await getTranslations({ locale, namespace: 'common' });
    offline[locale] = { text: t('offlineBanner'), dir: LOCALE_META[locale].dir };
  }

  const script = `(function () {
  var locales = ${inlineJson(LOCALES)};
  var messages = ${inlineJson(offline)};
  var storageKey = ${inlineJson(LOCALE_STORAGE_KEY)};
  function known(value) { return value && locales.indexOf(value) !== -1 ? value : null; }
  function fromBrowser() {
    var tags = navigator.languages || [navigator.language || ''];
    for (var i = 0; i < tags.length; i++) {
      var tag = String(tags[i] || '').toLowerCase();
      for (var j = 0; j < locales.length; j++) if (locales[j].toLowerCase() === tag) return locales[j];
      var lang = tag.split('-')[0];
      if (lang === 'zh') return 'zh-CN';
      if (lang === 'pt') return 'pt-BR';
      for (var k = 0; k < locales.length; k++) if (locales[k].split('-')[0] === lang) return locales[k];
    }
    return null;
  }
  var locale = null;
  try { locale = known(localStorage.getItem(storageKey)); } catch (e) {}
  if (!locale) {
    var match = document.cookie.match(/(?:^|;\\s*)NEXT_LOCALE=([^;]+)/);
    locale = known(match && decodeURIComponent(match[1]));
  }
  locale = locale || fromBrowser() || ${inlineJson(DEFAULT_LOCALE)};

  var path = location.pathname;
  var first = known(path.split('/')[1] || '');
  var target;
  if (first) target = '/' + first + '/app';
  else if (path === '/' || path === '/launcher.html') target = '/' + locale + '/app';
  else target = '/' + locale + path;

  // Loop guard: if we are running at the very page we just forwarded to, it isn't cached.
  var guardKey = 'dhannest:launcher';
  var last = null;
  try { last = JSON.parse(sessionStorage.getItem(guardKey) || 'null'); } catch (e) {}
  var looping = last && last.target === path && Date.now() - last.at < 10000;
  if (target === path || looping) {
    // The app isn't cached yet: explain instead of looping.
    var note = document.getElementById('note');
    var message = messages[first || locale] || messages[${inlineJson(DEFAULT_LOCALE)}];
    note.textContent = message.text;
    note.dir = message.dir;
    note.hidden = false;
    return;
  }
  try { sessionStorage.setItem(guardKey, JSON.stringify({ target: target, at: Date.now() })); } catch (e) {}
  location.replace(target + location.search + location.hash);
})();`;

  const name = escapeHtml(SITE.name);
  const html = `<!doctype html>
<html lang="${DEFAULT_LOCALE}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>${name}</title>
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
<style>
  html, body { height: 100%; margin: 0; }
  body { display: grid; place-items: center; background: #f3f3f9; color: #1c1c28;
    font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  @media (prefers-color-scheme: dark) { body { background: #101018; color: #ececf4; } }
  main { display: grid; justify-items: center; gap: 16px; padding: 24px; text-align: center; }
  img { width: 72px; height: 72px; border-radius: 18px; box-shadow: 0 12px 32px -12px #7965f0; }
  p { max-width: 22rem; margin: 0; opacity: 0.75; }
</style>
</head>
<body>
<main>
<img src="/icons/icon.svg" alt="${name}">
<p id="note" hidden></p>
</main>
<script>${script}</script>
</body>
</html>`;

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
}
