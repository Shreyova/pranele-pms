import type { RoomRow } from "./api"

type T = (s: string, vars?: Record<string, string | number>) => string

type Known = Pick<RoomRow, "name" | "room_number">[]

/** The room's number or name as the hotel wrote it. A renamed room keeps its
 *  old id, so the id itself never goes on screen when the room is known. */
export const roomNumber = (id: string, rooms: Known) =>
  rooms.find((r) => r.name === id)?.room_number ?? id.split("-").pop() ?? id

/** "Room 204" for a number, the name alone for a named room ("Mist View
 *  Villa"). */
export const roomLabel = (id: string, rooms: Known, t: T) => numberLabel(roomNumber(id, rooms), t)

/** The same from the number itself; a rental's room is a unit. */
export const numberLabel = (n: string, t: T, rental = false) =>
  !/^\S*\d\S*$/.test(n) ? n : rental ? t("Unit {n}", { n }) : t("Room {n}", { n })
