"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { bn } from "@/lib/i18n/bn";
import { en, type Dictionary } from "@/lib/i18n/en";

type Lang = "en" | "bn";

const dictionaries: Record<Lang, Dictionary> = { en, bn };

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  copy: Dictionary;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const saved = localStorage.getItem("lattix.lang");
    if (saved === "bn" || saved === "en") setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "bn" ? "bn" : "en";
  }, [lang]);

  const value = useMemo<I18nValue>(() => {
    return {
      lang,
      copy: dictionaries[lang],
      setLang: (next) => {
        localStorage.setItem("lattix.lang", next);
        setLangState(next);
      },
    };
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n outside provider");
  return value;
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title === "Lattix" ? title : `${title} — Lattix`;
  }, [title]);
}

export function LanguageToggle() {
  const { lang, setLang, copy } = useI18n();
  return (
    <div className="inline-flex rounded-full border border-line p-0.5 text-sm">
      <button
        type="button"
        className={`rounded-full px-2.5 py-1 ${lang === "en" ? "bg-mint text-ink" : "text-muted"}`}
        onClick={() => setLang("en")}
      >
        EN
      </button>
      <button
        type="button"
        className={`rounded-full px-2.5 py-1 ${lang === "bn" ? "bg-mint text-ink" : "text-muted"}`}
        onClick={() => setLang("bn")}
      >
        {copy.meta.bangla}
      </button>
    </div>
  );
}
