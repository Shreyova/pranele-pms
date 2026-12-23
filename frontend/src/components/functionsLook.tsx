import type { ListLook } from "./ResourceScreen"
import { StatusPill } from "../screens/banquet/shared"
import { getCurrentProperty, type FunctionStatus } from "../lib/api"
import { hallName } from "../lib/functionList"
import { t } from "../lib/i18n"
import { cur, fmtAmount } from "../lib/money"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"

const text = (v: unknown) => (v == null ? "" : String(v))
const num = (v: unknown) => Number(v) || 0
const hall = (row: Row) => hallName(text(row.venue), getCurrentProperty())
const pax = (row: Row) => num(row.pax_guaranteed) || num(row.attendees)
const day = (row: Row) => {
  const end = text(row.end_date)
  return shortDay(row.event_date) + (end && end !== row.event_date ? ` - ${shortDay(end)}` : "")
}
const status = (row: Row) => <StatusPill status={text(row.status) as FunctionStatus} />

const MIDDLE = "hidden whitespace-nowrap @[45rem]:table-cell"

/** All functions, drawn like All bookings. */
export const functionsLook: ListLook = {
  nameField: "customer_name",
  fields: ["end_date", "attendees"],
  cells: [
    {
      key: "ref", label: "Ref", fields: ["name"], sort: "name",
      className: "hidden whitespace-nowrap @[60rem]:table-cell", tone: "text-xs text-zinc-500", render: (row) => row.name,
    },
    {
      key: "customer", label: "Customer", fields: ["customer_name"], sort: "customer_name", className: "w-full max-w-0 min-w-36",
      render: (row, shows) => (
        <>
          <div className="truncate font-medium text-zinc-900">{text(row.customer_name)}</div>
          {shows("event_type") ? <div className="truncate text-xs text-zinc-500">{t(text(row.event_type))}</div> : null}
          <div className="truncate text-xs text-zinc-500 @[45rem]:hidden">{hall(row)}</div>
        </>
      ),
    },
    { key: "hall", label: "Hall", fields: ["venue"], sort: "venue", className: MIDDLE, tone: "text-zinc-600", render: hall },
    { key: "date", label: "Date", fields: ["event_date"], sort: "event_date", className: "whitespace-nowrap", tone: "text-zinc-600", render: day },
    { key: "pax", label: "Pax", fields: ["pax_guaranteed"], end: true, className: MIDDLE, tone: "text-zinc-600", render: (row) => pax(row) || "-" },
    { key: "status", label: "Status", fields: ["status"], sort: "status", render: status },
    {
      key: "quote", label: "Quote", money: true, fields: ["grand_total"], sort: "grand_total", end: true, className: "whitespace-nowrap",
      tone: "font-medium text-zinc-900", render: (row) => fmtAmount(num(row.grand_total)),
    },
    {
      key: "due", label: "Due", money: true, fields: ["balance_due"], sort: "balance_due", end: true, className: MIDDLE,
      tone: "text-zinc-600", render: (row) => fmtAmount(num(row.balance_due)),
    },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-medium text-zinc-900">{text(row.customer_name)}</div>
          <div className="truncate text-xs text-zinc-500">
            {[shows("event_type") && t(text(row.event_type)), shows("venue") && hall(row)].filter(Boolean).join(" · ")}
          </div>
        </div>
        {shows("grand_total") ? <div className="shrink-0 font-medium tabular-nums">{cur()}{fmtAmount(num(row.grand_total))}</div> : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-600">
        {shows("status") ? status(row) : null}
        {shows("event_date") ? <span>{day(row)}</span> : null}
        {shows("pax_guaranteed") && pax(row) ? <span>{t("{pax} pax", { pax: pax(row) })}</span> : null}
      </div>
    </>
  ),
}
