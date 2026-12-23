import type { ReservationRow, RoomRow } from "./api"

export type NeedKind = "no_room" | "dirty" | "unpaid"

export interface Need {
  kind: NeedKind
  row: ReservationRow
}

/** What today's arrivals still need from the desk, most urgent kind first
 *  and the earliest guest first within it: a room, a clean room, a payment.
 *  Read from what Today already loads. */
export function arrivalNeeds(arrivals: ReservationRow[], rooms: RoomRow[]): Need[] {
  const byName = new Map(rooms.map((r) => [r.name, r]))
  // a whole-villa type without rooms of its own takes the whole place: there
  // is no room to give it (reservation.uses_member_rooms)
  const typesWithRooms = new Set(rooms.map((r) => r.room_type))
  const due = [...arrivals].sort((a, b) => (a.eta || "99").localeCompare(b.eta || "99"))
  const needs: Record<NeedKind, (r: ReservationRow) => boolean> = {
    no_room: (r) => !r.room && typesWithRooms.has(r.room_type),
    dirty: (r) => !!r.room && byName.get(r.room)?.housekeeping_status === "Dirty",
    // the same rule as the "Unpaid" chip in the lists
    unpaid: (r) => Number(r.balance_due) > 0 && !(Number(r.paid_total) > 0),
  }
  return (Object.keys(needs) as NeedKind[]).flatMap((kind) =>
    due.filter(needs[kind]).map((row) => ({ kind, row })),
  )
}
