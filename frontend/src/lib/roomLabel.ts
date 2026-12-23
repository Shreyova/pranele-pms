import type { RoomRow } from "./api"

type T = (s: string, vars?: Record<string, string | number>) => string

type Known = Pick<RoomRow, "name" | "room_number">[]

/** The room's number or name as the hotel wrote it. A renamed room keeps its
 *  old id, so the id itself never goes on screen when the room is known. */
export const roomNumber = (id: string, rooms: Known) =>
  rooms.find((r) => r.name === id)?.room_number ?? id.split("-").pop() ?? id

/** "Room 204" for a number, the name alone for a named room ("Mist View
 *  Villa"). */
export function roomLabel(id: string, rooms: Known, t: T) {
  const n = roomNumber(id, rooms)
  return /^\S*\d\S*$/.test(n) ? t("Room {n}", { n }) : n
}
