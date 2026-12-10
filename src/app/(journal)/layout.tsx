"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/components/shell";
import { JournalProvider } from "@/lib/client/journal";
import { useSession } from "@/lib/client/session";
import { useI18n } from "@/lib/i18n";

export default function JournalLayout({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const { copy } = useI18n();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === "loading") return;
    if (status === "anonymous") router.replace("/login");
    else if (status === "locked" && path !== "/unlock") router.replace("/unlock");
    else if (status === "unlocked" && path === "/unlock") router.replace("/dashboard");
  }, [path, router, status]);

  if (status === "loading" || status === "anonymous" || (status === "locked" && path !== "/unlock")) {
    return <p className="p-8 text-muted">{copy.common.loading}</p>;
  }

  return (
    <AppShell>
      <JournalProvider>{children}</JournalProvider>
    </AppShell>
  );
}
