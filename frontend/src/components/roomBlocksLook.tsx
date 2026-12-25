import { Lock, LockOpen } from "lucide-react"

import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

const TONES = { "House Use": "sky", "VIP Hold": "indigo", Owner: "green", Maintenance: "amber", Other: "zinc" } as const
const reason = (row: Row) => (row.reason
  ? <Badge tone={TONES[row.reason as keyof typeof TONES] ?? "zinc"}>{t(String(row.reason))}</Badge> : "-")
/** Active keeps the room out of sale; Released gave it back. */
const status = (row: Row) => {
  const released = row.block_status === "Released"
  const Icon = released ? LockOpen : Lock
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", released ? "text-zinc-500" : "text-amber-600")} aria-hidden />
      {t(released ? "Released" : "Active")}
    </span>
  )
}
const room = (row: Row) => String(row.room_number || row.room || "-")

/** Rooms held out of sale, drawn like All bookings. */
export const roomBlocksLook: ListLook = {
  nameField: "room",
  fields: ["room.room_number as room_number"],
  cells: [
    { key: "room", label: "Room", rentalLabel: "Unit", fields: ["room"], sort: "room", className: "whitespace-nowrap", tone: "font-medium text-zinc-900", render: room },
    { key: "reason", label: "Reason", fields: ["reason"], sort: "reason", className: "whitespace-nowrap", render: reason },
    { key: "from", label: "From", fields: ["from_date"], sort: "from_date", className: "whitespace-nowrap", tone: "text-zinc-700", render: (row) => shortDay(row.from_date) },
    { key: "to", label: "To", fields: ["to_date"], sort: "to_date", className: "whitespace-nowrap", tone: "text-zinc-700", render: (row) => shortDay(row.to_date) },
    { key: "status", label: "Status", fields: ["block_status"], sort: "block_status", className: "whitespace-nowrap", render: status },
    { key: "note", label: "Note", fields: ["note"], className: "w-2/5", tone: "break-words text-zinc-700", render: (row) => String(row.note || "-") },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 font-medium text-zinc-900">{room(row)}{shows("reason") ? reason(row) : null}</span>
        {shows("block_status") ? status(row) : null}
      </div>
      <div className="mt-1 text-xs text-zinc-600">
        {[shows("from_date") && shortDay(row.from_date), shows("to_date") && shortDay(row.to_date)].filter(Boolean).join(" - ")}
      </div>
      {shows("note") && row.note ? <div className="mt-1 break-words text-xs text-zinc-600">{String(row.note)}</div> : null}
    </>
  ),
}
