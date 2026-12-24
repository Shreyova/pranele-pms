import { dayMonth } from "./bookingList"
import { getLang } from "./dir"
import { uiDateLocale } from "./i18n"
import { todayPlus } from "./stay"

/** "20 Dec" in English everywhere, not "Dec 20" on a browser set to the US. */
export const shortDay = (v: unknown) =>
  v ? dayMonth(String(v).slice(0, 10), getLang() === "en" ? "en-GB" : uiDateLocale(undefined), new Date().getFullYear()) : ""

/** "2:05 PM" today, "22 Dec, 11:40 PM" on another day. */
export function clock(at?: string) {
  if (!at) return ""
  const time = new Date(at.replace(" ", "T").slice(0, 19))
    .toLocaleTimeString(uiDateLocale(undefined), { hour: "numeric", minute: "2-digit" })
  return at.slice(0, 10) === todayPlus(0) ? time : `${shortDay(at)}, ${time}`
}
