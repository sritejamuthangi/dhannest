import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

/** Locale detection + prefixing (`/` → `/en`, `/app` → `/te/app`, …). */
export default createMiddleware(routing);

export const config = {
  // Skip API routes, Next internals, metadata image routes and any path with a dot (files).
  matcher: ['/((?!api|_next|_vercel|opengraph-image|twitter-image|icon|apple-icon|.*\\..*).*)'],
};
