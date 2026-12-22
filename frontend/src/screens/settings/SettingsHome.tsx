import { ChevronRight, Building2 } from "lucide-react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"

import { PageTitle } from "../../components/ui/page-title"
import type { AppNavItem, PropertyMode } from "../../lib/apps"
import { useT } from "../../lib/i18n"
import { settingsCards } from "../../lib/settingsCards"

const TYPE_NAME: Record<PropertyMode, string> = { rental: "Rental", hotel: "Hotel", resort: "Resort" }

/** Settings opens here: what kind of property this is, and its settings in
 *  eight cards - only the ones this person has pages in. */
export function SettingsHome({
  pages, mode, canSetType, search,
}: {
  pages: AppNavItem[]
  mode: PropertyMode
  /** may change the property kind and its modules */
  canSetType: boolean
  search: ReactNode
}) {
  const { t } = useT()
  const cards = settingsCards(pages)
  const linkCls =
    "inline-flex items-center rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <PageTitle>{t("Settings")}</PageTitle>
      {search}

      <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3.5 dark:border-blue-500/30 dark:bg-blue-500/10">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300">
          <Building2 className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-[15px] font-semibold text-zinc-900">
            {t("Property type: {type}", { type: t(TYPE_NAME[mode]) })}
          </h2>
          <p className="text-sm text-zinc-600">
            {t("Decides which menu your team sees. It follows the property kind and the modules you run.")}
          </p>
        </div>
        {canSetType ? (
          <div className="flex flex-wrap gap-2">
            <Link to="/settings/general?focus=property_kind" className={linkCls}>{t("Property kind")}</Link>
            <Link to="/settings/modules" className={linkCls}>{t("Modules")}</Link>
          </div>
        ) : null}
      </section>

      <ul className="grid gap-3 sm:grid-cols-2">
        {cards.map((c) => (
          <li key={c.id}>
            <Link
              to={c.to}
              className="flex h-full items-center gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 outline-none hover:border-zinc-300 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-brand-600"
            >
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${c.tone}`}>
                <c.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-zinc-900">{t(c.name)}</span>
                <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-zinc-500">
                  {c.whole ? t(c.about) : c.pages.map((p) => t(p.label)).join(", ")}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-zinc-400 rtl:rotate-180" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
