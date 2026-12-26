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
