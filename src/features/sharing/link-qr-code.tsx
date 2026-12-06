'use client';

import { QRCodeSVG } from 'qrcode.react';

/**
 * A QR code for a short link, loaded on demand. Always dark on white (in every theme) with a
 * quiet zone, so phone cameras read it reliably.
 */
export function LinkQrCode({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm">
      <QRCodeSVG
        value={value}
        size={208}
        level="M"
        marginSize={2}
        title={label}
        bgColor="#ffffff"
        fgColor="#111118"
      />
    </div>
  );
}
