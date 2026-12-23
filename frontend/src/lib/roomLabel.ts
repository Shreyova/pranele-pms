import type { RoomRow } from "./api"

type T = (s: string, vars?: Record<string, string | number>) => string

/** "Room 204" for a number, the name alone for a named room ("Mist View
 *  Villa"). Takes the room's id: a renamed room keeps its old id, so the
 *  id itself never goes on screen when the room is known. */
export function roomLabel(id: string, rooms: Pick<RoomRow, "name" | "room_number">[], t: T) {
  const n = rooms.find((r) => r.name === id)?.room_number ?? id.split("-").pop() ?? id
  return /^\S*\d\S*$/.test(n) ? t("Room {n}", { n }) : n
}
