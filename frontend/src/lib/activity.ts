import { uiDateLocale } from "./i18n"
import { moneyLocale } from "./money"

/** A moment from the server as day, month and time: "25 Dec, 09:40 am". */
export const fmtWhen = (d: string) =>
  new Date(d.replace(" ", "T")).toLocaleString(uiDateLocale(moneyLocale()), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })

/** "copilot_create_reservation" as people say it: "create reservation". */
export const prettyAction = (type: string) => type
  .replace(/^copilot_/, "")
  .replace(/_/g, " ")
  .replace(/\b(pos|kot|ota)\b/g, (x) => x.toUpperCase())
