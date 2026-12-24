import { CircleCheck, Clock } from "lucide-react"

import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import { fmtAmount, fmtMoney } from "../lib/money"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

const slot = (row: Row) => (row.shift ? <Badge>{t(String(row.shift))}</Badge> : "-")
/** Open waits for the next shift; Closed was taken over. */
const status = (row: Row) => {
  const closed = row.status === "Closed"
  const Icon = closed ? CircleCheck : Clock
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", closed ? "text-emerald-600" : "text-amber-600")} aria-hidden />
      {t(String(row.status || "Open"))}
    </span>
  )
}

/** Shift Handover, drawn like All bookings. */
export const handoversLook: ListLook = {
  nameField: "name",
  then: "creation desc",
  fields: [],
  cells: [
    { key: "name", label: "Shift", fields: ["name"], className: "w-1/3 whitespace-nowrap", tone: "font-medium text-zinc-900", render: (row) => row.name },
    { key: "date", label: "Date", fields: ["shift_date"], sort: "shift_date", className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => shortDay(row.shift_date) || "-" },
    { key: "slot", label: "Slot", fields: ["shift"], className: "whitespace-nowrap", render: slot },
    { key: "status", label: "Status", fields: ["status"], sort: "status", className: "whitespace-nowrap", render: status },
    { key: "cash", label: "Closing cash", money: true, fields: ["closing_cash"], sort: "closing_cash", end: true, className: "whitespace-nowrap", tone: "font-medium text-zinc-900", render: (row) => fmtAmount(row.closing_cash ?? 0) },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="break-words font-medium text-zinc-900">{shows("name") ? row.name : shortDay(row.shift_date)}</span>
        {shows("closing_cash") ? <span className="whitespace-nowrap font-medium tabular-nums text-zinc-900">{fmtMoney(row.closing_cash)}</span> : null}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
        {shows("shift_date") ? <span>{shortDay(row.shift_date)}</span> : null}
        {shows("shift") ? slot(row) : null}
        {shows("status") ? status(row) : null}
      </div>
    </>
  ),
}
