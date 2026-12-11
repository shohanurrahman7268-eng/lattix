"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/client/session";
import { Logo } from "@/components/logo";
import { PriceTicker } from "@/components/ticker";

export function MarketingShell({ children }: { children: React.ReactNode }) {
  const { copy } = useI18n();
  return (
    <div className="lattice min-h-screen">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5">
        <Link href="/" className="flex items-center gap-3 text-text no-underline">
          <Logo />
          <span className="text-2xl font-bold tracking-tight">Lattix</span>
        </Link>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <Link href="/security" className="btn btn-ghost hidden sm:inline-flex">
            {copy.nav.security}
          </Link>
          <Link href="/login" className="btn btn-ghost">
            {copy.nav.login}
          </Link>
          <Link href="/signup" className="btn btn-primary">
            {copy.nav.signup}
          </Link>
        </div>
      </header>
      <PriceTicker />
      {children}
    </div>
  );
}

const links = [
  ["/dashboard", "dashboard"],
  ["/trades", "trades"],
  ["/trade", "trade"],
  ["/market", "market"],
  ["/import", "import"],
  ["/settings", "settings"],
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { copy } = useI18n();
  const { user, lock, logout } = useSession();
  const path = usePathname();
  const router = useRouter();
  const label = {
    dashboard: copy.nav.dashboard,
    trades: copy.nav.trades,
    trade: copy.nav.trade,
    market: copy.nav.market,
    import: copy.nav.import,
    settings: copy.nav.settings,
  };

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr]">
      <aside className="hidden border-r border-line bg-panel md:flex md:flex-col md:px-4 md:py-6">
        <Link href="/dashboard" className="mb-8 flex items-center gap-3 no-underline">
          <Logo size={42} />
          <span className="text-2xl font-bold tracking-tight">Lattix</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          {links.map(([href, key]) => (
            <Link key={href} href={href} data-active={path === href || path.startsWith(`${href}/`)} className="nav-link">
              {label[key]}
            </Link>
          ))}
        </nav>
        <div className="mt-6 space-y-3">
          <p className="truncate text-base text-muted">{user?.email}</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => { lock(); router.push("/unlock"); }}>
              {copy.nav.lock}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => { void logout().then(() => router.push("/")); }}>
              {copy.nav.logout}
            </button>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between border-b border-line px-4 py-3 md:hidden">
          <Link href="/dashboard" className="flex items-center gap-2 no-underline">
            <Logo size={32} />
            <span className="text-xl font-bold">Lattix</span>
          </Link>
        </header>
        <PriceTicker />
        <main className="mx-auto w-full max-w-6xl px-4 py-6 pb-48 md:px-8 md:py-8 md:pb-10">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-line bg-ink/95 backdrop-blur md:hidden">
          {links.map(([href, key]) => (
            <Link key={href} href={href} data-active={path === href || path.startsWith(`${href}/`)} className="nav-link justify-center rounded-none px-2 py-3.5 text-[15px]">
              {label[key]}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
