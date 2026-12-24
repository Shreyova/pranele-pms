import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import { cur, fmtAmount, moneyLocale } from "../lib/money"
import type { Row } from "../lib/resource"

const text = (v: unknown) => (v == null ? "" : String(v))
/** "₹85,000", not "85000.00"; the paise show when there are any */
const money = (v: unknown) => {
  const n = Number(v) || 0
  return n ? `${cur()}${Number.isInteger(n) ? n.toLocaleString(moneyLocale()) : fmtAmount(n)}` : "-"
}
const type = (row: Row) => (row.venue_type ? <Badge>{t(text(row.venue_type))}</Badge> : "-")
const seats = (row: Row) => (Number(row.capacity) || 0).toLocaleString(moneyLocale())
const name = (row: Row) => (
  <span className="inline-flex flex-wrap items-center gap-x-2">
    <span className="font-medium text-zinc-900">{text(row.venue_name)}</span>
    {Number(row.disabled) > 0 ? <span className="text-xs text-zinc-500">{t("Disabled")}</span> : null}
  </span>
)

/** Halls & Venues, drawn like All bookings. One that is switched off says so. */
export const venuesLook: ListLook = {
  nameField: "venue_name",
  fields: ["disabled"],
  cells: [
    { key: "venue", label: "Venue", fields: ["venue_name"], sort: "venue_name", className: "w-1/3", render: name },
    { key: "type", label: "Type", fields: ["venue_type"], sort: "venue_type", className: "whitespace-nowrap", render: type },
    { key: "seats", label: "Seats", fields: ["capacity"], sort: "capacity", end: true, className: "whitespace-nowrap", tone: "text-zinc-700", render: (row) => (Number(row.capacity) ? seats(row) : "-") },
    { key: "day", label: "Day rental", fields: ["base_price"], sort: "base_price", end: true, className: "whitespace-nowrap", tone: "text-zinc-900", render: (row) => money(row.base_price) },
    { key: "hour", label: "Per hour", fields: ["hourly_rate"], sort: "hourly_rate", end: true, className: "whitespace-nowrap", tone: "text-zinc-900", render: (row) => money(row.hourly_rate) },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        {name(row)}
        {shows("base_price") ? <span className="tabular-nums text-zinc-900">{money(row.base_price)}</span> : null}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-zinc-500">
        {shows("venue_type") ? type(row) : null}
        {shows("capacity") && Number(row.capacity) ? <span>{t("{n} seats", { n: seats(row) })}</span> : null}
        {shows("hourly_rate") && Number(row.hourly_rate) ? <span>{t("Per hour")} {money(row.hourly_rate)}</span> : null}
      </div>
    </>
  ),
}
