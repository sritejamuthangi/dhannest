import { SITE } from '@/config/site';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 p-8">
      <h1 className="text-4xl font-semibold tracking-tight">{SITE.name}</h1>
      <p className="text-lg opacity-80">{SITE.tagline}</p>
    </main>
  );
}
