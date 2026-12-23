import type { ReservationRow, Snapshot } from "./api"

export type NeedKind = "overstay" | "no_room" | "dirty" | "unpaid"

export interface Need {
  kind: NeedKind
  row: ReservationRow
}

/** Still in house after the day they were due to leave, longest first. No
 *  other list on Today has them: Departures is only who is due out today. */
export const overstays = ({ date, in_house }: Pick<Snapshot, "date" | "in_house">) =>
  in_house
    .filter((r) => r.check_out_date < date)
    .sort((a, b) => a.check_out_date.localeCompare(b.check_out_date))

/** Who has overstayed, then what today's arrivals still need from the desk,
 *  the earliest guest first: a room, a clean room, a payment. Read from what
 *  Today already loads. */
export function guestNeeds(snap: Pick<Snapshot, "date" | "arrivals" | "in_house" | "rooms">): Need[] {
  const { arrivals, rooms } = snap
  const byName = new Map(rooms.map((r) => [r.name, r]))
  // a whole-villa type without rooms of its own takes the whole place: there
  // is no room to give it (reservation.uses_member_rooms)
  const typesWithRooms = new Set(rooms.map((r) => r.room_type))
  const due = [...arrivals].sort((a, b) => (a.eta || "99").localeCompare(b.eta || "99"))
  const needs: Record<Exclude<NeedKind, "overstay">, (r: ReservationRow) => boolean> = {
    no_room: (r) => !r.room && typesWithRooms.has(r.room_type),
    dirty: (r) => !!r.room && byName.get(r.room)?.housekeeping_status === "Dirty",
    // the same rule as the "Unpaid" chip in the lists
    unpaid: (r) => Number(r.balance_due) > 0 && !(Number(r.paid_total) > 0),
  }
  return [
    ...overstays(snap).map((row) => ({ kind: "overstay" as const, row })),
    ...(Object.keys(needs) as (keyof typeof needs)[]).flatMap((kind) =>
      due.filter(needs[kind]).map((row) => ({ kind, row })),
    ),
  ]
}
