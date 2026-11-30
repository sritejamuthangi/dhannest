/**
 * HTTP security headers, applied from next.config.ts.
 *
 * DhanNest pages are statically prerendered and precached by the service worker so the app
 * works offline. Nonce-based CSP requires per-request rendering, so instead we use a locked-down
 * origin allowlist. `'unsafe-inline'` for scripts is required for Next.js' inline flight data on
 * static pages; every *origin* is still explicitly allowlisted (self + Google Identity/Drive,
 * which are only contacted after the user opts in).
 */

const GOOGLE_SCRIPT_ORIGINS = ['https://accounts.google.com/gsi/client', 'https://apis.google.com'];
const GOOGLE_CONNECT_ORIGINS = [
  'https://accounts.google.com',
  'https://oauth2.googleapis.com',
  'https://www.googleapis.com',
  'https://content.googleapis.com',
];
const GOOGLE_FRAME_ORIGINS = [
  'https://accounts.google.com',
  'https://docs.google.com',
  'https://drive.google.com',
];

export function buildContentSecurityPolicy({ isDev }: { isDev: boolean }): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      "'unsafe-inline'",
      ...GOOGLE_SCRIPT_ORIGINS,
      ...(isDev ? ["'unsafe-eval'"] : []),
    ],
    'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
    'img-src': [
      "'self'",
      'data:',
      'blob:',
      'https://*.googleusercontent.com',
      'https://*.gstatic.com',
    ],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", ...GOOGLE_CONNECT_ORIGINS, ...(isDev ? ['ws:', 'wss:'] : [])],
    'frame-src': GOOGLE_FRAME_ORIGINS,
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'media-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`);
  if (!isDev) policy.push('upgrade-insecure-requests');
  return policy.join('; ');
}

export function securityHeaders({ isDev }: { isDev: boolean }) {
  return [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy({ isDev }) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
    },
    // Google Identity Services popups need to talk back to the opener.
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  ];
}
