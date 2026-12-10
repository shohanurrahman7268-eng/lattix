"use client";

import Link from "next/link";
import { MarketingShell } from "@/components/shell";
import { useI18n, useTitle } from "@/lib/i18n";

export default function HomePage() {
  const { copy } = useI18n();
  useTitle("Lattix");
  return (
    <MarketingShell>
      <main className="mx-auto max-w-6xl px-4 pb-20">
        <section className="max-w-3xl py-10 md:py-20">
          <p className="text-sm uppercase tracking-[0.18em] text-gold">{copy.landing.kicker}</p>
          <h1 className="font-display mt-4 text-4xl leading-tight text-balance md:text-6xl">{copy.landing.title}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-muted">{copy.landing.lede}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn btn-primary">
              {copy.landing.primary}
            </Link>
            <Link href="/security" className="btn btn-ghost">
              {copy.landing.secondary}
            </Link>
          </div>
        </section>
        <section className="grid gap-4 md:grid-cols-3">
          {copy.landing.pillars.map((pillar) => (
            <article key={pillar.title} className="card">
              <h2 className="font-display text-2xl">{pillar.title}</h2>
              <p className="mt-3 leading-7 text-muted">{pillar.body}</p>
            </article>
          ))}
        </section>
      </main>
    </MarketingShell>
  );
}
