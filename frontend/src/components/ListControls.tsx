import { ArrowDownUp, ListFilter, X } from "lucide-react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"

import { Drop } from "./DeskToolbar"
import type { Sort } from "../lib/bookingList"
import { useT } from "../lib/i18n"
import { cn } from "../lib/utils"

/** Two lists on one page: which one is open, and how many each holds. */
export function ListSwitch({ label, lists }: {
  label: string
  lists: { to: string; label: string; count: number | null; current: boolean }[]
}) {
  return (
    <nav aria-label={label} className="inline-flex h-9 items-center gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 text-sm">
      {lists.map((l) => (
        <Link key={l.to} to={l.to} aria-current={l.current ? "page" : undefined}
          className={cn("inline-flex h-full items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 font-medium",
            l.current ? "bg-brand-50 text-brand-700" : "text-zinc-600 hover:bg-zinc-100")}>
          {l.label}
          {l.count === null ? null : <span className="font-normal tabular-nums opacity-70">{l.count}</span>}
        </Link>
      ))}
    </nav>
  )
}

export interface FilterChoice {
  field: string
  label: string
  options: { value: string; label: string }[]
}

/** Every filter of a list behind one button. What is picked shows beside it,
 *  each with an × of its own. Several values are kept as "a,b". */
export function FilterDrop({ filters, value, onChange, children }: {
  filters: FilterChoice[]
  value: Record<string, string>
  onChange: (next: Record<string, string>) => void
  /** what stands between the button and the picked filters */
  children?: ReactNode
}) {
  const { t } = useT()
  const picked = (field: string) => (value[field] ?? "").split(",").filter(Boolean)
  const turn = (f: FilterChoice, v: string) => {
    const now = picked(f.field)
    onChange({ ...value, [f.field]: (now.includes(v) ? now.filter((x) => x !== v) : [...now, v]).join(",") })
  }
  const chips = filters.flatMap((f) => f.options.filter((o) => picked(f.field).includes(o.value)).map((o) => ({ f, o })))
  return (
    <>
      {filters.length ? <Drop icon={ListFilter} label={chips.length ? t("Filter ({n})", { n: chips.length }) : t("Filter")} on={chips.length > 0}>
        <div className="max-h-[60vh] space-y-3 overflow-y-auto p-1.5">
          {filters.filter((f) => f.options.length).map((f) => (
            <div key={f.field} role="group" aria-label={t(f.label)}>
              <div className="mb-1.5 text-xs font-medium text-zinc-500">{t(f.label)}</div>
              <div className="flex flex-wrap gap-1.5">
                {f.options.map((o) => {
                  const on = picked(f.field).includes(o.value)
                  return (
                    <button key={o.value} type="button" aria-pressed={on} onClick={() => turn(f, o.value)}
                      className={cn("rounded-full border px-2.5 py-1 text-sm",
                        on ? "border-brand-200 bg-brand-50 text-brand-700" : "border-zinc-200 text-zinc-700 hover:bg-zinc-50")}>
                      {o.label}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </Drop> : null}
      {children}
      {chips.map(({ f, o }) => (
        <button key={f.field + o.value} type="button" onClick={() => turn(f, o.value)}
          className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800 hover:bg-brand-100">
          {t(f.label)}: {o.label}
          <X className="size-3" aria-hidden />
          <span className="sr-only">{t("Clear filter")}</span>
        </button>
      ))}
      {chips.length > 1 ? (
        <button type="button" onClick={() => onChange({})} className="text-sm font-medium text-brand-700 hover:underline">
          {t("Clear filters")}
        </button>
      ) : null}
    </>
  )
}

/** What the list is sorted by, and which way. */
export function SortDrop({ choices, value, onChange }: {
  choices: { field: string; label: string }[]
  value: Sort | null
  onChange: (next: Sort) => void
}) {
  const { t } = useT()
  const now = choices.find((c) => c.field === value?.field)
  const dir = value?.dir ?? "asc"
  const row = (on: boolean) => cn("flex w-full items-center rounded-lg px-2.5 py-1.5 text-start text-sm",
    on ? "bg-brand-50 font-medium text-brand-700" : "text-zinc-700 hover:bg-zinc-50")
  return (
    <Drop icon={ArrowDownUp} label={now ? `${t("Sort: {name}", { name: now.label })} ${dir === "asc" ? "↑" : "↓"}` : t("Sort by")}>
      <div role="group" aria-label={t("Sort by")}>
        {choices.map((c) => (
          <button key={c.field} type="button" aria-pressed={c === now} className={row(c === now)}
            onClick={() => onChange({ field: c.field, dir })}>
            {c.label}
          </button>
        ))}
      </div>
      {value ? (
        <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-zinc-100 pt-1.5">
          {(["asc", "desc"] as const).map((d) => (
            <button key={d} type="button" aria-pressed={d === dir} className={cn(row(d === dir), "justify-center")}
              onClick={() => onChange({ field: value.field, dir: d })}>
              {t(d === "asc" ? "Ascending" : "Descending")}
            </button>
          ))}
        </div>
      ) : null}
    </Drop>
  )
}
