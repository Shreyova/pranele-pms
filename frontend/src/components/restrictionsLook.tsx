import { CircleCheck, CircleSlash } from "lucide-react"
import type { ListLook } from "./ResourceScreen"
import { getLang } from "../lib/dir"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { ruleText } from "../lib/stayRule"
import { formatWeekdays } from "../lib/weekdays"

type Shows = (field: string) => boolean

const text = (v: unknown) => (v == null ? "" : String(v))
const num = (v: unknown) => Number(v) || 0
const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(" · ")
const plan = (row: Row) => (row.rate_plan ? text(row.rate_plan_name) || text(row.rate_plan) : t("All"))
const type = (row: Row) => (row.room_type ? text(row.room_type_name) || text(row.room_type) : t("All"))
const days = (row: Row) => formatWeekdays(row.days_of_week, getLang(), t("Every day"))
const nights = (v: unknown) => num(v) || <span className="text-zinc-500">-</span>

/** What the rule asks. Minimum and maximum nights have columns of their own
 *  on a wide list, so there they are left out. */
const asks = (row: Row, withNights: boolean) =>
  ruleText({
    stop_sell: num(row.stop_sell), closed_to_arrival: num(row.closed_to_arrival), closed_to_departure: num(row.closed_to_departure),
    min_nights: withNights ? num(row.min_nights) : 0, max_nights: withNights ? num(row.max_nights) : 0,
    cut_off_hours: num(row.cut_off_hours), max_advance_days: num(row.max_advance_days),
  }, t)

/** Where it applies, for a list with no room for those columns. */
const where = (row: Row, shows: Shows) =>
  join(
    shows("room_type") && !!row.room_type && type(row),
    shows("rate_plan") && !!row.rate_plan && plan(row),
    shows("days_of_week") && !!row.days_of_week && days(row),
  )

function Status({ row }: { row: Row }) {
  const off = num(row.disabled) > 0
  const Icon = off ? CircleSlash : CircleCheck
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={off ? "size-3.5 shrink-0 text-zinc-400" : "size-3.5 shrink-0 text-emerald-600"} aria-hidden />
      {t(off ? "Disabled" : "Active")}
    </span>
  )
}

const WIDE = "hidden whitespace-nowrap @[52rem]:table-cell"

/** Stay restrictions, drawn like All bookings. The line under the name says
 *  what the rule asks when no column does, such as "Stop-sell". */
export const restrictionsLook: ListLook = {
  nameField: "restriction_name",
  fields: [
    "rate_plan.rate_plan_name as rate_plan_name", "room_type.room_type_name as room_type_name",
    "closed_to_arrival", "closed_to_departure", "stop_sell", "cut_off_hours", "max_advance_days",
  ],
  cells: [
    {
      key: "name", label: "Name", fields: ["restriction_name"], sort: "restriction_name", className: "w-full max-w-0 min-w-36",
      render: (row, shows) => (
        <>
          <div className="truncate font-medium text-zinc-900" title={text(row.restriction_name)}>{text(row.restriction_name)}</div>
          <div className="hidden truncate text-xs text-zinc-500 @[52rem]:block">{asks(row, false)}</div>
          <div className="truncate text-xs text-zinc-500 @[52rem]:hidden">{join(asks(row, true), where(row, shows))}</div>
        </>
      ),
    },
    { key: "plan", label: "Rate plan", fields: ["rate_plan"], sort: "rate_plan", className: WIDE, tone: "text-zinc-600", render: plan },
    { key: "type", label: "Room type", fields: ["room_type"], sort: "room_type", className: WIDE, tone: "text-zinc-600", render: type },
    { key: "from", label: "From", fields: ["start_date"], sort: "start_date", className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => shortDay(row.start_date) },
    { key: "to", label: "To", fields: ["end_date"], sort: "end_date", className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => shortDay(row.end_date) },
    { key: "days", label: "Days", fields: ["days_of_week"], className: WIDE, tone: "text-zinc-600", render: days },
    { key: "min", label: "Min", fields: ["min_nights"], sort: "min_nights", end: true, className: WIDE, tone: "text-zinc-900", render: (row) => nights(row.min_nights) },
    { key: "max", label: "Max", fields: ["max_nights"], sort: "max_nights", end: true, className: WIDE, tone: "text-zinc-900", render: (row) => nights(row.max_nights) },
    { key: "status", label: "Status", fields: ["disabled"], sort: "disabled", render: (row) => <Status row={row} /> },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 truncate font-medium text-zinc-900">{text(row.restriction_name)}</div>
        {shows("disabled") ? <span className="shrink-0"><Status row={row} /></span> : null}
      </div>
      <div className="text-zinc-700">{asks(row, true)}</div>
      <div className="text-xs text-zinc-500">
        {join([shows("start_date") && shortDay(row.start_date), shows("end_date") && row.end_date !== row.start_date && shortDay(row.end_date)].filter(Boolean).join(" - "), where(row, shows))}
      </div>
    </>
  ),
}
