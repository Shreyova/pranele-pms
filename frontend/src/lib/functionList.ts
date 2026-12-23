import type { FunctionStatus } from "./api"

/** The parts of a function (a Venue Booking) the Events pages sort it by. */
export interface FunctionFacts {
  status: FunctionStatus
  balance_due: number
  quote_sent_on: string | null
  quote_emailed_on: string | null
  customer_confirm_outcome: string | null
}

/** A quote has gone out and the guest hasn't answered yet. */
export const awaitingGuest = (f: FunctionFacts) =>
  (f.status === "Enquiry" || f.status === "Tentative") &&
  !!(f.quote_emailed_on || f.quote_sent_on) && !f.customer_confirm_outcome

/** Sold, with money still to come: what the server counts as outstanding. */
export const unpaid = (f: FunctionFacts) =>
  (f.status === "Confirmed" || f.status === "Completed") && Number(f.balance_due) > 0

const iso = (y: number, month: number, day: number) => new Date(Date.UTC(y, month, day)).toISOString().slice(0, 10)

/** Six months from the 1st of this one, as the server counts them. */
export function salesWindow(today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number)
  return { from: iso(y, m - 1, 1), to: iso(y, m + 5, 0) }
}

/** A hall's record is named "<property>-<hall>"; people say only the hall. */
export const hallName = (venue: string | null | undefined, property: string) =>
  venue?.startsWith(`${property}-`) ? venue.slice(property.length + 1) : (venue ?? "")

export interface Bar<T> {
  item: T
  /** first and last column, from 0 */
  start: number
  end: number
  /** functions on the same day go one under the other */
  lane: number
  /** it runs on past the edge of the fortnight */
  before: boolean
  after: boolean
}

/** One bar for each function in the days shown, however many days it runs. */
export function functionBars<T extends { event_date: string; end_date: string | null }>(items: T[], dates: string[]): Bar<T>[] {
  const first = dates[0]
  const last = dates[dates.length - 1]
  const lanes: number[] = [] // the last column each lane is taken to
  return items
    .map((item) => ({ item, from: item.event_date, to: item.end_date || item.event_date }))
    .filter((x) => x.from <= last && x.to >= first)
    .sort((a, b) => a.from.localeCompare(b.from))
    .map(({ item, from, to }) => {
      const start = from < first ? 0 : dates.indexOf(from)
      const end = to > last ? dates.length - 1 : dates.indexOf(to)
      let lane = lanes.findIndex((taken) => taken < start)
      if (lane < 0) lane = lanes.length
      lanes[lane] = end
      return { item, start, end, lane, before: from < first, after: to > last }
    })
}
