"use client";

import { MarketingShell } from "@/components/shell";
import { useI18n, useTitle } from "@/lib/i18n";

export default function SecurityPage() {
  const { copy } = useI18n();
  useTitle(copy.nav.security);
  return (
    <MarketingShell>
      <article className="mx-auto max-w-3xl px-4 pb-20">
        <p className="text-base font-semibold tracking-[0.14em] text-gold uppercase">Lattix</p>
        <h1 className="mt-3 text-4xl leading-tight font-bold md:text-5xl">{copy.security.title}</h1>
        <p className="mt-5 text-xl leading-8 text-muted">{copy.security.lede}</p>
        <div className="mt-10 space-y-8">
          {copy.security.sections.map((section) => (
            <section key={section.heading} className="card">
              <h2 className="text-2xl font-bold">{section.heading}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph.slice(0, 48)} className="mt-3 text-lg leading-8 text-muted">
                  {paragraph}
                </p>
              ))}
              {"bullets" in section && section.bullets ? (
                <ul className="mt-4 list-disc space-y-2 pl-5 text-muted">
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      </article>
    </MarketingShell>
  );
}
