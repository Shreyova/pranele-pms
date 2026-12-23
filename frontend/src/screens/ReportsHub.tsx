import { Link, useOutletContext } from "react-router-dom"

import type { ShellContext } from "../AppShell"
import { PageTitle } from "../components/ui/page-title"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { reportSections } from "../lib/reportSections"
import { cn } from "../lib/utils"

/** Every report in one place, grouped by area (lib/reportSections). */
export default function ReportsHub() {
  const { t } = useT()
  const { roles, can } = useAuth()
  const { modules, mode } = useOutletContext<ShellContext>()
  const sections = reportSections({ roles, can, modules, mode })

  return (
    <div className="w-full space-y-5">
      <PageTitle>{t("Reports")}</PageTitle>
      {sections.length === 0 && (
        <p className="py-10 text-center text-sm text-zinc-500">{t("Your role has no reports.")}</p>
      )}
      {sections.map((s) => (
        <section key={s.title}>
          <h2 className="mb-2 text-sm font-semibold text-zinc-700">{t(s.title)}</h2>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {s.items.map((r) => (
              <li key={r.to}>
                <Link
                  to={r.to}
                  className={cn(
                    "flex h-full gap-3 rounded-xl border border-zinc-200 px-4 py-3 outline-none transition-colors hover:border-brand-300 focus-visible:ring-2 focus-visible:ring-brand-600",
                    s.wash,
                  )}
                >
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", s.tone)}>
                    <r.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-zinc-900">{t(r.label)}</span>
                    <span className="mt-0.5 block text-xs text-zinc-600">{t(r.blurb)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
