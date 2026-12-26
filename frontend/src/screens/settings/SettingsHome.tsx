import { Building2, ChevronRight } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"

import { PageTitle } from "../../components/ui/page-title"
import type { AppNavItem, PropertyMode } from "../../lib/apps"
import { useT } from "../../lib/i18n"
import { settingsCards, type OpenCard } from "../../lib/settingsCards"
import { cn } from "../../lib/utils"

const TYPE_NAME: Record<PropertyMode, string> = { rental: "Rental", hotel: "Hotel", resort: "Resort" }

/** Pages a card lists before "+n more". */
const FIRST = 6

/** What the filter box found: a page, or (with `key`) one setting on it. */
export interface Found {
  to: string
  label: string
  key?: string
}

/** Settings opens here: what kind of property this is, and its settings in
 *  eight cards - only the ones this person has pages in, each listing its
 *  pages. The filter box narrows the lists to what it finds. */
export function SettingsHome({
  pages, mode, modulesOn, canSetType, filterBox, q, found, onClear, picked,
}: {
  pages: AppNavItem[]
  mode: PropertyMode
  /** how many of the modules a property can switch are on */
  modulesOn: number
  /** may change the property kind and its modules */
  canSetType: boolean
  filterBox: ReactNode
  /** what is typed in it, and what that finds */
  q: string
  found: Found[]
  onClear: () => void
  /** the card the side menu asked for */
  picked: string | null
}) {
  const { t } = useT()
  // pages this kind of property seldom needs are not listed, only found
  const cards = settingsCards(
    q ? pages.filter((p) => found.some((f) => f.to === p.to)) : pages.filter((p) => !p.tucked),
  )

  useEffect(() => {
    if (picked) document.getElementById(`settings-${picked}`)?.scrollIntoView({ block: "center" })
  }, [picked])

  const linkCls =
    "inline-flex items-center rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <PageTitle>{t("Settings")}</PageTitle>
      {filterBox}

      {q ? null : (
        <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3.5 dark:border-blue-500/30 dark:bg-blue-500/10">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300">
            <Building2 className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-[15px] font-semibold text-zinc-900">
              {t("Property type: {type}", { type: t(TYPE_NAME[mode]) })}
              {" · "}
              {t("{n} modules on", { n: modulesOn })}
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
      )}

      {cards.length ? (
        <ul className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <li key={c.id}>
              <Card card={c} about={(mode === "rental" && c.aboutRental) || c.about} picked={picked === c.id} found={q ? found : null} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-10 text-center text-sm text-zinc-500">
          {t("No settings match “{q}”.", { q })}{" "}
          <button type="button" onClick={onClear} className="font-medium text-brand-700 hover:underline">
            {t("Clear")}
          </button>
        </p>
      )}
    </div>
  )
}

function Card({ card, about, picked, found }: { card: OpenCard; about: string; picked: boolean; found: Found[] | null }) {
  const { t } = useT()
  const [all, setAll] = useState(false)
  const shown = all || found ? card.pages : card.pages.slice(0, FIRST)
  const more = card.pages.length - shown.length
  const rowCls =
    "group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-zinc-700 outline-none hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-brand-600"
  return (
    <section
      id={`settings-${card.id}`}
      aria-labelledby={`settings-${card.id}-name`}
      className={cn(
        "overflow-hidden rounded-xl border bg-white",
        picked ? "border-brand-600 ring-2 ring-brand-600/30" : "border-zinc-200",
      )}
    >
      <header className={cn("flex items-center gap-3 px-4 py-3", card.band)}>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", card.tone)}>
          <card.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id={`settings-${card.id}-name`} className="text-sm font-semibold text-zinc-900">{t(card.name)}</h2>
          {card.whole ? (
            <p className="truncate text-xs text-zinc-600" title={t(about)}>{t(about)}</p>
          ) : null}
        </div>
      </header>
      <ul className="p-2">
        {shown.map((p) => {
          // one setting on the page matched, not the page's own name
          const hits = found?.filter((f) => f.to === p.to) ?? []
          const setting = hits.length && hits.every((f) => f.key) ? hits[0] : undefined
          const body = (
            <>
              <p.icon className="size-4 shrink-0 text-zinc-400 group-hover:text-zinc-600" aria-hidden />
              <span className="min-w-0 flex-1">
                {t(p.label)}
                {setting ? <span className="block text-xs text-zinc-500">{t(setting.label)}</span> : null}
              </span>
              <ChevronRight className="size-4 shrink-0 text-zinc-300 rtl:rotate-180" aria-hidden />
            </>
          )
          return (
            <li key={p.to ?? p.href}>
              {p.to ? (
                <Link to={setting ? `${p.to}?focus=${setting.key}` : p.to} className={rowCls}>{body}</Link>
              ) : (
                <a href={p.href} target="_blank" rel="noreferrer" className={rowCls}>{body}</a>
              )}
            </li>
          )
        })}
        {more > 0 ? (
          <li>
            <button type="button" onClick={() => setAll(true)}
              className="rounded-lg px-2 py-1.5 text-sm font-medium text-brand-700 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-600">
              {t("+{n} more", { n: more })}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  )
}
