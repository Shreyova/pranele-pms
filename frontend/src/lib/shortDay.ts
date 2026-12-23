import { dayMonth } from "./bookingList"
import { getLang } from "./dir"
import { uiDateLocale } from "./i18n"

/** "20 Dec" in English everywhere, not "Dec 20" on a browser set to the US. */
export const shortDay = (v: unknown) =>
  v ? dayMonth(String(v).slice(0, 10), getLang() === "en" ? "en-GB" : uiDateLocale(undefined), new Date().getFullYear()) : ""
