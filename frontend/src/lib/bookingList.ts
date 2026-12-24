/*  How the bookings list writes a date, and how it sorts. */

import { parseDate } from "./stay"

/** "20 Dec", with the year when it is not `thisYear`. A date that can't be
 *  read is shown as it came. */
export function dayMonth(iso: string, locale: string | string[] | undefined, thisYear: number): string {
  const d = parseDate(iso)
  if (!d) return iso
  return new Intl.DateTimeFormat(locale, {
    day: "numeric", month: "short", year: d.getFullYear() === thisYear ? undefined : "numeric",
  }).format(d)
}

export interface Sort {
  field: string
  dir: "asc" | "desc"
}

/** "check_in_date desc" as a sort; the first part when there are several. */
export function sortOf(orderBy: string | undefined): Sort | null {
  const [field, dir] = (orderBy ?? "").split(",")[0].trim().split(/\s+/)
  return field ? { field, dir: dir?.toLowerCase() === "desc" ? "desc" : "asc" } : null
}

/** Another column starts at the top of the alphabet; the same one turns round. */
export const nextSort = (now: Sort | null, field: string): Sort =>
  now?.field === field ? { field, dir: now.dir === "asc" ? "desc" : "asc" } : { field, dir: "asc" }

/** The sort for the server. Records that tie keep one order from page to
 *  page, so none is shown twice or skipped; `then` orders them first. */
export const orderOf = ({ field, dir }: Sort, then?: string) =>
  field === "name" ? `name ${dir}`
    : [`${field} ${dir}`, then && !then.startsWith(`${field} `) ? then : null, "name desc"].filter(Boolean).join(", ")

/** One choice of a filter, or several ("Confirmed,Checked In"), as the
 *  server takes them. */
export const choiceFilter = (field: string, value: string): [string, string, string] =>
  [field, value.includes(",") ? "in" : "=", value]
