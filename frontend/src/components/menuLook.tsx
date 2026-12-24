import type { ListLook } from "./ResourceScreen"
import { t } from "../lib/i18n"
import { cur, fmtAmount, moneyLocale } from "../lib/money"
import { fmtCost } from "../lib/recipeCost"
import type { Row } from "../lib/resource"
import { cn } from "../lib/utils"

/** What a dish's recipe says of it (kamra.inventory.recipe_overview). */
export interface DishCost {
  name: string
  lines: number
  price: number
  cost: number | null
  margin_pct: number | null
  own_stock: { name: string; uom: string; qty: number } | null
}

const text = (v: unknown) => (v == null ? "" : String(v))
const yes = (v: unknown) => Number(v) > 0
/** "480", not "480.00"; the paise show when there are any */
const price = (row: Row) => {
  const n = Number(row.price) || 0
  return `${cur()}${Number.isInteger(n) ? n.toLocaleString(moneyLocale()) : fmtAmount(n)}`
}

/** The square with a dot that menus use, and a triangle for non-veg, so it is not told by colour alone. */
function VegMark({ veg }: { veg: boolean }) {
  const label = t(veg ? "Veg" : "Non-veg")
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label}
      className={cn("mt-0.5 size-4 shrink-0", veg ? "text-emerald-700" : "text-rose-700")}>
      <title>{label}</title>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {veg ? <circle cx="8" cy="8" r="3.5" fill="currentColor" /> : <path d="M8 4.2 12 11.4H4Z" fill="currentColor" />}
    </svg>
  )
}

const WIDE = "hidden whitespace-nowrap @[52rem]:table-cell"
const MID = "hidden whitespace-nowrap @[38rem]:table-cell"

/** The menu, by category. `costs` is null for someone who may not see them. */
export function menuLook(costs: Map<string, DishCost> | null, outlets: Map<string, string>): ListLook {
  const outlet = (row: Row) => outlets.get(text(row.outlet)) ?? text(row.outlet)
  const own = (row: Row) => {
    const s = costs?.get(row.name)?.own_stock
    return s ? (
      <span className="block text-xs text-zinc-500">
        {t("Tracks its own stock: {name} · {qty} {uom} at this outlet", { name: s.name, qty: String(Math.round(s.qty * 1000) / 1000), uom: s.uom })}
      </span>
    ) : null
  }
  const cost = (row: Row) => {
    const d = costs?.get(row.name)
    if (!d?.lines) return <span className="text-zinc-500">-</span>
    return d.cost === null
      ? <span className="text-xs text-amber-700 dark:text-amber-300">{t("cost not complete")}</span>
      : `${cur()}${fmtCost(d.cost)}`
  }
  const margin = (row: Row) => {
    const d = costs?.get(row.name)
    if (d?.margin_pct == null || !d.lines) return <span className="text-zinc-500">-</span>
    return <span className={d.margin_pct < 0 ? "text-rose-700" : undefined}>{d.margin_pct.toFixed(1)}%</span>
  }
  const sold = (row: Row) => yes(row.available)
    ? <span className="text-zinc-600">{t("Yes")}</span>
    : <span className="font-medium text-amber-700 dark:text-amber-300">{t("No")}</span>
  const item = (row: Row) => (
    <div className="flex gap-2.5">
      <VegMark veg={yes(row.is_veg)} />
      <div className="min-w-0">
        <span className="font-medium text-zinc-900">{text(row.item_name)}</span>
        {own(row)}
      </div>
    </div>
  )
  return {
    nameField: "item_name",
    fields: ["is_veg"],
    group: { field: "category", none: "No category" },
    cells: [
      { key: "item", label: "Item", fields: ["item_name"], sort: "item_name", className: "min-w-44", render: item },
      { key: "outlet", label: "Outlet", fields: ["outlet"], sort: "outlet", className: WIDE, tone: "text-zinc-600", render: outlet },
      { key: "station", label: "Station", fields: ["prep_station"], sort: "prep_station", className: MID, tone: "text-zinc-600", render: (row) => t(text(row.prep_station)) || "-" },
      { key: "price", label: "Price", fields: ["price"], sort: "price", end: true, className: "whitespace-nowrap", tone: "font-medium text-zinc-900", render: price },
      ...(costs ? [
        { key: "cost", label: "Cost", fields: ["price"], end: true, className: MID, tone: "text-zinc-600", render: cost },
        { key: "margin", label: "Margin", fields: ["price"], end: true, className: MID, tone: "text-zinc-600", render: margin },
      ] : []),
      { key: "available", label: "Available", fields: ["available"], sort: "available", className: "ps-6 whitespace-nowrap", render: sold },
    ],
    phone: (row, shows) => (
      <>
        <div className="flex items-start justify-between gap-3">
          {item(row)}
          {shows("price") ? <span className="font-medium tabular-nums text-zinc-900">{price(row)}</span> : null}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 ps-6.5 text-xs text-zinc-500">
          {shows("outlet") ? <span>{outlet(row)}</span> : null}
          {shows("prep_station") && row.prep_station ? <span>{t(text(row.prep_station))}</span> : null}
          {shows("available") && !yes(row.available) ? <span className="font-medium text-amber-700 dark:text-amber-300">{t("Unavailable")}</span> : null}
        </div>
      </>
    ),
  }
}
