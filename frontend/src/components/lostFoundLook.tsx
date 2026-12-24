import { CircleCheck, Package, Trash2 } from "lucide-react"

import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

const TONES = { Found: "sky", Missing: "amber", Damaged: "rose" } as const
const kind = (row: Row) => (row.condition
  ? <Badge tone={TONES[row.condition as keyof typeof TONES]}>{t(String(row.condition))}</Badge> : "-")
/** In Storage waits for its owner; the other two are dealt with. */
const status = (row: Row) => {
  const at = String(row.status || "In Storage")
  const Icon = at === "Returned" ? CircleCheck : at === "Disposed" ? Trash2 : Package
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0",
        at === "Returned" ? "text-emerald-600" : at === "Disposed" ? "text-zinc-500" : "text-amber-600")} aria-hidden />
      {t(at)}
    </span>
  )
}
/** "Kamra Palace-204" is room 204. */
const room = (row: Row) => String(row.found_in_room ?? "").split("-").pop()

/** Lost & Found, drawn like All bookings. */
export const lostFoundLook: ListLook = {
  nameField: "item_description",
  then: "creation desc",
  fields: [],
  cells: [
    { key: "name", label: "Ref", fields: ["name"], sort: "name", className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => row.name },
    { key: "kind", label: "Kind", fields: ["condition"], sort: "condition", className: "whitespace-nowrap", render: kind },
    { key: "item", label: "Item", fields: ["item_description"], sort: "item_description", className: "w-2/5", tone: "break-words font-medium text-zinc-900", render: (row) => String(row.item_description ?? "-") },
    { key: "room", label: "Room", fields: ["found_in_room"], sort: "found_in_room", className: "whitespace-nowrap", render: (row) => room(row) || "-" },
    { key: "logged", label: "Logged", fields: ["found_on"], sort: "found_on", className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => shortDay(row.found_on) || "-" },
    { key: "status", label: "Status", fields: ["status"], sort: "status", className: "whitespace-nowrap", render: status },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words font-medium text-zinc-900">{shows("item_description") ? String(row.item_description ?? "-") : row.name}</span>
        {shows("condition") ? kind(row) : null}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
        {shows("status") ? status(row) : null}
        {shows("found_in_room") && room(row) ? <span>{t("Room {n}", { n: room(row) ?? "" })}</span> : null}
        {shows("found_on") ? <span>{shortDay(row.found_on)}</span> : null}
        {shows("name") ? <span>{row.name}</span> : null}
      </div>
    </>
  ),
}
