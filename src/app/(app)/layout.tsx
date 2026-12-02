import Link from "next/link";
import type { ReactNode } from "react";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { BellLink, LivePulse, LogoutButton, NavLinks } from "@/components/client";
import { Logo } from "@/components/icons";
import DeveloperCredit from "@/components/credit";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { NAV } from "@/lib/nav";
import { getSettings } from "@/lib/settings";
import { fmtDayLong, fmtTime } from "@/lib/time";
import { ROLE_LABEL } from "@/lib/types";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const s = await getSettings();
  const now = new Date();
  const [[{ unread }], [latest]] = await Promise.all([
    db
      .select({ unread: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt))),
    db
      .select({ id: notifications.id })
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.id))
      .limit(1),
  ]);
  const items = NAV[user.role];

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      <aside className="on-board sticky top-0 hidden h-dvh flex-col bg-board p-5 text-chalk lg:flex">
        <Link href="/dashboard" className="self-start rounded-lg">
          <Logo onBoard />
        </Link>
        <p className="mt-2 text-[13px] text-chalk-dim">{s.institutionName}</p>
        {s.departmentName && <p className="text-xs text-chalk-dim/80">{s.departmentName}</p>}
        <nav aria-label="Main" className="mt-8 flex-1 overflow-y-auto">
          <NavLinks items={items} variant="side" />
        </nav>
        <div className="border-t border-board-line pt-4">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-[13px] text-chalk-dim">
            {ROLE_LABEL[user.role]}
            {user.identifier ? ` · ${user.identifier}` : ""}
          </p>
          <LogoutButton variant="side" />
          <DeveloperCredit variant="side" />
        </div>
      </aside>

      <div className="min-w-0 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 lg:px-10">
            <Link href="/dashboard" className="rounded-lg lg:hidden">
              <Logo />
            </Link>
            <p className="hidden font-mono text-xs text-muted lg:block">
              {fmtDayLong(now, s.timezone)} · {fmtTime(now, s.timezone)} · {s.timezone}
            </p>
            <div className="flex items-center gap-2">
              <BellLink count={unread} />
              <LogoutButton variant="icon" />
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-5xl px-4 py-7 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>

      <nav
        aria-label="Main"
        className="on-board fixed inset-x-0 bottom-0 z-30 border-t border-board-line bg-board pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <NavLinks items={items} variant="bottom" />
      </nav>
      <LivePulse latestId={latest?.id ?? 0} />
    </div>
  );
}
