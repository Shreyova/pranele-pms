import { Ban, BedDouble, CircleAlert, CircleCheck, ClipboardCheck, DoorOpen, Sparkles, type LucideIcon } from "lucide-react"

import ActiveStatus from "./ActiveStatus"
import { card, named, num, plain, text } from "./ratesLook"
import type { ListLook } from "./ResourceScreen"
import { HK_TEXT } from "../lib/hkTone"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"
import type { HkStatus } from "../lib/rooms"
import { cn } from "../lib/utils"

/** The floors, drawn like All bookings, with the columns the list always had. */
export const floorsLook: ListLook = {
  nameField: "floor_name",
  fields: [],
  cells: [
    named("floor_name", "Floor"),
    plain("sort_order", "Floor order", (row) => num(row.sort_order)),
    plain("disabled", "Status", (row) => <ActiveStatus disabled={row.disabled} />),
  ],
  phone: (row, shows) => card(String(row.floor_name ?? row.name), shows("disabled") && <ActiveStatus disabled={row.disabled} />, [
    shows("sort_order") && `${t("Floor order")} ${num(row.sort_order)}`,
  ]),
}

const HK_ICON: Record<HkStatus, LucideIcon> = {
  Clean: Sparkles,
  Dirty: CircleAlert,
  Inspected: ClipboardCheck,
  Ready: CircleCheck,
  "Out of Order": Ban,
}
const state = (Icon: LucideIcon | undefined, tone: string | undefined, label: unknown) => (label ? (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
    {Icon && <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />}
    {t(String(label))}
  </span>
) : "-")
const housekeeping = (row: Row) => {
  const status = row.housekeeping_status as HkStatus
  return state(HK_ICON[status], HK_TEXT[status], status)
}
const occupancy = (row: Row) => (row.occupancy_status === "Occupied"
  ? state(BedDouble, "text-brand-600", "Occupied") : state(DoorOpen, "text-zinc-400", row.occupancy_status))
const roomType = (row: Row) => text(row.room_type_name ?? row.room_type)

/** The rooms (a rental's units), by number, with their live status. */
export const roomsLook: ListLook = {
  nameField: "room_number",
  fields: ["room_type.room_type_name as room_type_name"],
  cells: [
    { ...named("room_number", "Room"), rentalLabel: "Unit" },
    plain("room_type", "Room type", roomType, { rentalLabel: "Unit type", className: undefined }),
    plain("floor", "Floor", (row) => text(row.floor)),
    plain("housekeeping_status", "Housekeeping", housekeeping),
    plain("occupancy_status", "Occupancy", occupancy),
  ],
  phone: (row, shows) => card(text(row.room_number), shows("housekeeping_status") && housekeeping(row), [
    shows("room_type") && roomType(row),
    shows("floor") && row.floor ? `${t("Floor")} ${row.floor}` : null,
    shows("occupancy_status") && row.occupancy_status ? t(String(row.occupancy_status)) : null,
  ]),
}
