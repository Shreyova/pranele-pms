import type { ReservationRow, RoomRow } from "./api"

/** Rooms the desk can hand over now: empty, clean (or inspected) and not
 *  held out of service. The rest are counted by what holds them back. */
export function roomsReady(rooms: RoomRow[], arrivals: Pick<ReservationRow, "room">[]) {
  const out = { ready: 0, total: rooms.length, occupied: 0, dirty: 0, outOfOrder: 0 }
  const ready = new Set<string>()
  for (const r of rooms) {
    if (r.occupancy_status === "Occupied") out.occupied++
    else if (r.block || r.housekeeping_status === "Out of Order") out.outOfOrder++
    else if (r.housekeeping_status === "Dirty") out.dirty++
    else {
      out.ready++
      ready.add(r.name)
    }
  }
  return {
    ...out,
    /** guests due in whose own room is not ready for them yet */
    arrivalsWaiting: arrivals.filter((a) => a.room && !ready.has(a.room)).length,
  }
}
