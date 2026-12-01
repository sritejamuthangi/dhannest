import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE } from '@/config/site';
import './globals.css';

export const metadata: Metadata = {
  title: `404 · ${SITE.name}`,
  robots: { index: false },
  metadataBase: new URL(SITE.url),
};

/** 404 for URLs outside any locale (e.g. unknown files). */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-8 text-center">
          <p className="text-6xl font-bold tracking-tight opacity-20">404</p>
          <h1 className="text-2xl font-semibold">Page not found</h1>
          <Link href="/" className="rounded-full border px-5 py-2.5 font-medium">
            {SITE.name}
          </Link>
        </main>
      </body>
    </html>
  );
}
