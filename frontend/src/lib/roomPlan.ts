import { shiftDate } from "./stay"

/** What the room plan reads of a stay to colour its bar. */
export interface PlanStay {
  status: string
  vip?: 0 | 1
  booking_type?: string
  group_booking?: string | null
}

export type StayTone = "problem" | "hold" | "special" | "in_house" | "confirmed"

/** One colour per bar, the most urgent thing first: a changeover clash, a
 *  booking not confirmed yet, a VIP or a group, then in house or not. */
export function stayTone(b: PlanStay, clash = false): StayTone {
  if (clash) return "problem"
  if (b.status === "Held" || b.status === "Pending Payment") return "hold"
  if (b.vip || b.booking_type === "Group" || b.group_booking) return "special"
  return b.status === "Checked In" ? "in_house" : "confirmed"
}

/** The bar's soft fill, light and dark. */
export const STAY_BAR: Record<StayTone, string> = {
  problem: "border-rose-300 bg-rose-100 text-rose-900 hover:bg-rose-200 dark:border-rose-400/50 dark:bg-rose-400/20 dark:hover:bg-rose-400/30",
  hold: "border-dashed border-amber-500 bg-amber-100 text-amber-900 hover:bg-amber-200 dark:border-amber-400/60 dark:bg-amber-400/15 dark:hover:bg-amber-400/25",
  special: "border-violet-300 bg-violet-100 text-violet-900 hover:bg-violet-200 dark:border-violet-400/50 dark:bg-violet-400/20 dark:text-violet-100 dark:hover:bg-violet-400/30",
  in_house: "border-emerald-300 bg-emerald-100 text-emerald-900 hover:bg-emerald-200 dark:border-emerald-400/50 dark:bg-emerald-400/20 dark:hover:bg-emerald-400/30",
  confirmed: "border-blue-300 bg-blue-100 text-blue-900 hover:bg-blue-200 dark:border-blue-400/50 dark:bg-blue-400/20 dark:text-blue-100 dark:hover:bg-blue-400/30",
}

/** Room for the room numbers, beside the dates. */
export const ROOM_COL = 130

/** A day's width: the dates fill the space there is, and scroll sideways
 *  once a day would get narrower than its name. */
export function dayWidth(space: number, days: number): number {
  const least = days === 1 ? 240 : days <= 7 ? 96 : days <= 10 ? 76 : 60
  return Math.max(least, (space - ROOM_COL) / days)
}

/** The day the plan opens on. A bar ends on the guest's last night, so a plan
 *  that starts today has nothing for the guests leaving today: start a day
 *  earlier, except where the view is one day long. */
export const planHome = (today: string, days: number) => (days === 1 ? today : shiftDate(today, -1) || today)

/** "10:30" (or "10:30:00") → 10.5 */
export const hhmmToNum = (t?: string | null): number => {
  if (!t) return 0
  const [h, m] = t.split(":").map(Number)
  return h + (m || 0) / 60
}

/** What the hourly view reads of an overnight stay. */
export interface NightStay {
  status: string
  check_in_date: string
  check_out_date: string
  planned_check_in_time?: string | null
  planned_check_out_time?: string | null
  /** "2026-12-26 13:05:00", once checked in */
  checked_in_at?: string | null
}
export interface PlanDay {
  date: string
  start_hour: number
  end_hour: number
  checkin_time: string
  checkout_time: string
}
export interface NightSpan {
  from: number
  to: number
  /** what the guest does that day, and by when */
  doing: "leaving" | "arriving" | "staying"
  at: string
}

/** An overnight stay on one day of the hourly view: until its check-out on the
 *  day it leaves, from its check-in on the day it arrives, else all day. A
 *  guest already in the room shows from the time they came. */
export function nightSpan(b: NightStay, day: PlanDay): NightSpan {
  const first = day.start_hour
  const last = day.end_hour + 1 // the last column runs to the next hour
  const leaves = b.check_out_date === day.date
  const arrives = !leaves && b.check_in_date === day.date
  const inHouse = b.status === "Checked In"
  const out = (b.planned_check_out_time || day.checkout_time).slice(0, 5)
  const came = b.checked_in_at?.startsWith(day.date) ? b.checked_in_at.slice(11, 16) : null
  const into = came || (b.planned_check_in_time || day.checkin_time).slice(0, 5)
  // half an hour at least, inside the hours shown
  const from = arrives ? Math.min(Math.max(first, hhmmToNum(into)), last - 0.5) : first
  const to = leaves ? Math.max(Math.min(last, hhmmToNum(out)), first + 0.5) : last
  if (leaves) return { from, to, doing: "leaving", at: out }
  return arrives && !inHouse ? { from, to, doing: "arriving", at: into } : { from, to, doing: "staying", at: "" }
}
