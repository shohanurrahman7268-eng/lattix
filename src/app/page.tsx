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
        <section className="grid items-center gap-8 py-10 md:grid-cols-[1.15fr_0.85fr] md:py-16">
          <div>
            <p className="text-base font-semibold tracking-[0.14em] text-gold uppercase">{copy.landing.kicker}</p>
            <h1 className="mt-4 text-4xl leading-tight font-bold text-balance md:text-6xl">{copy.landing.title}</h1>
            <p className="mt-5 max-w-2xl text-xl leading-8 text-muted">{copy.landing.lede}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn btn-primary">
                {copy.landing.primary}
              </Link>
              <Link href="/security" className="btn btn-ghost">
                {copy.landing.secondary}
              </Link>
            </div>
          </div>
          <div className="swap-card">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-lg font-bold">{copy.nav.trade}</p>
              <span className="pill-select pointer-events-none">Ethereum</span>
            </div>
            <div className="swap-leg">
              <p className="text-base text-muted">Sell</p>
              <div className="swap-row mt-2 flex items-center justify-between gap-3">
                <p className="amount-readout">0.10</p>
                <span className="token-pill"><span className="token-mark">E</span>ETH</span>
              </div>
            </div>
            <div className="flip-btn" aria-hidden>↕</div>
            <div className="swap-leg">
              <p className="text-base text-muted">Buy</p>
              <div className="swap-row mt-2 flex items-center justify-between gap-3">
                <p className="amount-readout">USDC</p>
                <span className="token-pill"><span className="token-mark">U</span>USDC</span>
              </div>
            </div>
            <Link href="/signup" className="btn btn-primary btn-block mt-4">
              {copy.landing.primary}
            </Link>
          </div>
        </section>
        <section className="grid gap-4 md:grid-cols-3">
          {copy.landing.pillars.map((pillar) => (
            <article key={pillar.title} className="card">
              <h2 className="text-2xl font-bold">{pillar.title}</h2>
              <p className="mt-3 text-lg leading-8 text-muted">{pillar.body}</p>
            </article>
          ))}
        </section>
      </main>
    </MarketingShell>
  );
}
