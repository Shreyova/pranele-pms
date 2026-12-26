import { useEffect, useRef, useState, type ReactNode } from "react"
import { LayoutGrid, List, ListFilter, SlidersHorizontal, X, type LucideIcon } from "lucide-react"

import type { ReservationRow } from "../lib/api"
import {
  COLUMNS, FILTERS, filterChoices,
  type ColumnKey, type DeskFilters, type DeskTab,
} from "../lib/deskList"
import { useT } from "../lib/i18n"
import { cn } from "../lib/utils"

const COLUMN_LABEL: Record<ColumnKey, string> = {
  room: "Room",
  status: "Status",
  expected: "Expected",
  out: "Check-out",
  out_time: "Check-out time",
  nights: "Nights",
  due: "Balance",
}
export const columnLabel = (key: ColumnKey, rental: boolean) =>
  key === "room" && rental ? "Unit" : COLUMN_LABEL[key]

/** A toolbar button with a small panel under it. */
export function Drop({ icon: Icon, label, iconOnly, on, end, children }: {
  icon: LucideIcon
  label: string
  iconOnly?: boolean
  on?: boolean
  /** the panel lines up with the button's far side */
  end?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", away)
    return () => document.removeEventListener("mousedown", away)
  }, [open])
  return (
    <div
      ref={wrap}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return
        e.stopPropagation()
        setOpen(false)
        wrap.current?.querySelector("button")?.focus()
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label}
        title={iconOnly ? label : undefined}
        onClick={() => setOpen(!open)}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-medium",
          on ? "border-brand-200 bg-brand-50 text-brand-700" : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
        )}
      >
        <Icon className="size-4" aria-hidden />
        {iconOnly ? null : label}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={label}
          className={cn("absolute z-30 mt-1 w-60 rounded-xl border border-zinc-200 bg-white p-2 shadow-xl", end ? "end-0" : "start-0")}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}

/** List or cards. */
export function ViewSwitch({ cards, onChange }: { cards: boolean; onChange: (cards: boolean) => void }) {
  const { t } = useT()
  return (
    <div role="group" aria-label={t("View")}
      className="hidden h-9 items-center gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 text-sm sm:flex">
      {([[false, List, t("List")], [true, LayoutGrid, t("Cards")]] as const).map(([value, Icon, label]) => (
        <button
          key={label}
          type="button"
          aria-pressed={cards === value}
          onClick={() => onChange(value)}
          className={cn(
            "inline-flex h-full items-center gap-1.5 rounded-md px-2.5 font-medium",
            cards === value ? "bg-brand-50 text-brand-700" : "text-zinc-600 hover:bg-zinc-100",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  )
}

/** Narrow the rows already loaded. Each filter offers what the list holds. */
export function FilterButton({ rows, value, onChange }: {
  rows: ReservationRow[]
  value: DeskFilters
  onChange: (next: DeskFilters) => void
}) {
  const { t } = useT()
  const choices = filterChoices(rows, value)
  const offered = FILTERS.filter(({ key }) => choices[key].length)
  const set = FILTERS.filter(({ key }) => value[key]).length
  return (
    <>
      <Drop icon={ListFilter} label={set ? t("Filter ({n})", { n: set }) : t("Filter")} on={set > 0}>
        {offered.length ? (
          <div className="space-y-2 p-1">
            {offered.map(({ key, label }) => (
              <label key={key} className="block text-xs font-medium text-zinc-500">
                {t(label)}
                <select
                  className="mt-1 h-9 w-full rounded-lg border border-zinc-300 bg-white px-2 text-sm font-normal text-zinc-800"
                  value={value[key] ?? ""}
                  onChange={(e) => onChange({ ...value, [key]: e.target.value || undefined })}
                >
                  <option value="">{t("All")}</option>
                  {/* a room type is the hotel's own name; the others are fixed lists */}
                  {choices[key].map((v) => <option key={v} value={v}>{key === "room_type" ? v : t(v)}</option>)}
                </select>
              </label>
            ))}
          </div>
        ) : (
          <p className="px-2 py-1.5 text-sm text-zinc-500">{t("Nothing to filter by on this list.")}</p>
        )}
      </Drop>
      {set ? (
        <button type="button" onClick={() => onChange({})}
          className="inline-flex h-9 items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <X className="size-3.5" aria-hidden />
          {t("Clear filters")}
        </button>
      ) : null}
    </>
  )
}

/** Which columns the list shows. */
export function DisplayButton({ tab, rental, hidden, onChange, iconOnly }: {
  tab: DeskTab
  rental: boolean
  hidden: ColumnKey[]
  onChange: (hidden: ColumnKey[]) => void
  /** little room: the icon alone */
  iconOnly: boolean
}) {
  const { t } = useT()
  return (
    <div className="hidden sm:block">
      <Drop icon={SlidersHorizontal} label={t("Display")} iconOnly={iconOnly} end>
        {COLUMNS[tab].map((key) => (
          <label key={key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-50">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={!hidden.includes(key)}
              onChange={() => onChange(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])}
            />
            {t(columnLabel(key, rental))}
          </label>
        ))}
      </Drop>
    </div>
  )
}
