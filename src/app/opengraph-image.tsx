import { ImageResponse } from 'next/og';
import { SITE } from '@/config/site';

/**
 * Open Graph image (1200×630) for the localized landing page, generated at build time with
 * `next/og` (Satori + Resvg). Content is static, so the route is statically optimized.
 */
export const alt = `${SITE.name}: ${SITE.tagline}`;
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function Image() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#0b1020',
        padding: '80px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ fontSize: 104, fontWeight: 700, color: '#ffffff', letterSpacing: '-2px' }}>
        DhanNest
      </div>
      <div style={{ fontSize: 40, color: '#c7d2fe', marginTop: 24, textAlign: 'center' }}>
        Your money, safely nested on your device.
      </div>
      <div style={{ fontSize: 26, color: '#8b93b8', marginTop: 44 }}>{SITE.tagline}</div>
    </div>,
    {
      ...size,
    },
  );
}
