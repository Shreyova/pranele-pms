import { Ban, CircleCheck, Clock } from "lucide-react"

import type { ListLook } from "./ResourceScreen"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

/** Open is a quotation, with no rooms kept; Confirmed keeps them. */
const SIGNS = {
  Open: [Clock, "text-amber-600"],
  Confirmed: [CircleCheck, "text-emerald-600"],
  Cancelled: [Ban, "text-zinc-500"],
} as const

const status = (row: Row) => {
  const name = String(row.status || "Open")
  const [Icon, tone] = SIGNS[name as keyof typeof SIGNS] ?? SIGNS.Open
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
      {t(name)}
    </span>
  )
}
const day = (field: string) => (row: Row) => shortDay(row[field]) || "-"
const date = (key: string, label: string) => ({
  key, label, fields: [key], sort: key, className: "whitespace-nowrap", tone: "text-zinc-600", render: day(key),
})

/** Groups & Blocks, drawn like All bookings. */
export const groupsLook: ListLook = {
  nameField: "group_name",
  then: "creation desc",
  fields: [],
  cells: [
    { key: "group", label: "Group", fields: ["group_name"], sort: "group_name", className: "w-1/3", tone: "font-medium text-zinc-900", render: (row) => String(row.group_name ?? row.name) },
    { key: "company", label: "Company", fields: ["company"], sort: "company", tone: "text-zinc-600", render: (row) => String(row.company || "-") },
    date("check_in_date", "Arrive"),
    date("check_out_date", "Depart"),
    date("cutoff_date", "Cutoff"),
    { key: "status", label: "Status", fields: ["status"], sort: "status", className: "whitespace-nowrap", render: status },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="break-words font-medium text-zinc-900">{String(row.group_name ?? row.name)}</span>
        {shows("status") ? <span className="text-sm">{status(row)}</span> : null}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
        {shows("check_in_date") ? <span>{shortDay(row.check_in_date)} – {shortDay(row.check_out_date)}</span> : null}
        {shows("company") && row.company ? <span>{String(row.company)}</span> : null}
        {shows("cutoff_date") && row.cutoff_date ? <span>{t("Cutoff")}: {shortDay(row.cutoff_date)}</span> : null}
      </div>
    </>
  ),
}
