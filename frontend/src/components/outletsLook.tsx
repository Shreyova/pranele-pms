import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"

const text = (v: unknown) => (v == null ? "" : String(v))
const tax = (row: Row) => (row.gst_rate == null || row.gst_rate === "" ? "-" : `${Number(row.gst_rate)}%`)
const type = (row: Row) => (row.outlet_type ? <Badge>{t(text(row.outlet_type))}</Badge> : "-")
const name = (row: Row) => (
  <span className="inline-flex flex-wrap items-center gap-x-2">
    <span className="font-medium text-zinc-900">{text(row.outlet_name)}</span>
    {Number(row.disabled) > 0 ? <span className="text-xs text-zinc-500">{t("Disabled")}</span> : null}
  </span>
)

/** Outlets, drawn like All bookings. One that is switched off says so. */
export const outletsLook: ListLook = {
  nameField: "outlet_name",
  fields: ["disabled"],
  cells: [
    { key: "outlet", label: "Outlet", fields: ["outlet_name"], sort: "outlet_name", className: "w-1/2", render: name },
    { key: "type", label: "Type", fields: ["outlet_type"], sort: "outlet_type", className: "whitespace-nowrap", render: type },
    { key: "tax", label: "Tax %", fields: ["gst_rate"], sort: "gst_rate", end: true, className: "whitespace-nowrap", tone: "text-zinc-700", render: tax },
  ],
  phone: (row, shows) => (
    <div className="flex items-center justify-between gap-3">
      {name(row)}
      <span className="flex shrink-0 items-center gap-3 text-xs text-zinc-600">
        {shows("outlet_type") ? type(row) : null}
        {shows("gst_rate") ? <span className="tabular-nums">{t("Tax")} {tax(row)}</span> : null}
      </span>
    </div>
  ),
}
