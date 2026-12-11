"use client";

import { useEffect } from "react";
import { en } from "@/lib/i18n/en";

export function I18nProvider({ children }: { children: React.ReactNode }) {
  return children;
}

export function useI18n() {
  return { copy: en };
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title === "Lattix" ? title : `${title} — Lattix`;
  }, [title]);
}
