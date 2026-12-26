/*  What the Front desk lists show: the two saved views, the filters over the
    rows already loaded, and the columns each list can show. */

import type { ReservationRow } from "./api"

export type DeskTab = "arrivals" | "in-house" | "departures"

/** Saved views of Arrivals, by their ?view=. */
export type DeskView = "vip" | "late"
export const VIEW_LABEL: Record<DeskView, string> = { vip: "VIP arrivals", late: "Late arrivals" }

export const inView = (row: ReservationRow, view: DeskView | null) =>
  view === "vip" ? !!row.vip : view === "late" ? !!row.late_arrival : true

/** Arrivals keeps the guests who are already in, after the ones still to come:
 *  the desk sees the whole day. Late arrivals are only those not here yet. */
export const arrivalsOf = (due: ReservationRow[], inHouse: ReservationRow[], from: string, until: string, view: DeskView | null) =>
  [
    ...due,
    ...inHouse.filter((r) => view !== "late" && r.check_in_date >= from && r.check_in_date <= (until || from)),
  ].filter((r) => inView(r, view))

/** Where the booking came from: the OTA by name. */
export const sourceOf = (row: Pick<ReservationRow, "source" | "channel">) =>
  row.source === "OTA" ? row.channel || "OTA" : row.source

export type FilterKey = "source" | "status" | "room_type" | "booking_type"
export type DeskFilters = Partial<Record<FilterKey, string>>
export const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "source", label: "Source" },
  { key: "status", label: "Status" },
  { key: "room_type", label: "Room type" },
  { key: "booking_type", label: "Booking type" },
]

const valueOf = (row: ReservationRow, key: FilterKey) =>
  key === "source" ? sourceOf(row) : key === "room_type" ? row.room_type_name : row[key]

/** The choices each filter offers: only what the list holds. One choice is
 *  no choice, so such a filter has none - unless it is set. */
export function filterChoices(rows: ReservationRow[], set: DeskFilters): Record<FilterKey, string[]> {
  const out = {} as Record<FilterKey, string[]>
  for (const { key } of FILTERS) {
    const found = new Set(rows.map((r) => valueOf(r, key)).filter((v): v is string => !!v))
    if (set[key]) found.add(set[key])
    out[key] = found.size > 1 || set[key] ? [...found].sort() : []
  }
  return out
}

export const filterRows = (rows: ReservationRow[], set: DeskFilters) =>
  rows.filter((r) => FILTERS.every(({ key }) => !set[key] || valueOf(r, key) === set[key]))

export type ColumnKey = "room" | "status" | "expected" | "out" | "out_time" | "nights" | "due"
export const COLUMNS: Record<DeskTab, ColumnKey[]> = {
  arrivals: ["room", "status", "expected", "due"],
  "in-house": ["room", "status", "out", "nights", "due"],
  departures: ["room", "status", "out_time", "due"],
}

/** The columns someone hid, as saved; none when it can't be read. */
export function readHidden(saved: string | null): ColumnKey[] {
  try {
    const v: unknown = JSON.parse(saved ?? "")
    if (Array.isArray(v)) return v.filter((k): k is ColumnKey => Object.values(COLUMNS).some((c) => c.includes(k)))
  } catch {
    /* never saved */
  }
  return []
}

/** The row the up and down keys go to; the first press takes an end. */
export function stepRow(names: string[], current: string | null, by: 1 | -1): string | undefined {
  const at = current ? names.indexOf(current) : -1
  if (at < 0) return by > 0 ? names[0] : names[names.length - 1]
  return names[Math.min(names.length - 1, Math.max(0, at + by))]
}

/** The numbers beside the lists and saved views in the side menu. */
export const deskCountsOf = (arrivals: ReservationRow[], inHouse: ReservationRow[], departures: ReservationRow[]) => ({
  arrivals: arrivals.length,
  "in-house": inHouse.length,
  departures: departures.length,
  "arrivals&view=vip": arrivals.filter((r) => inView(r, "vip")).length,
  "arrivals&view=late": arrivals.filter((r) => inView(r, "late")).length,
})
