import ActiveStatus from "./ActiveStatus"
import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import { cur, fmtAmount, moneyLocale } from "../lib/money"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { todayPlus } from "../lib/stay"

const text = (v: unknown) => (v == null ? "" : String(v))
const num = (v: unknown) => Number(v) || 0
const percent = (row: Row) => row.discount_type !== "Amount"
/** "500", not "500.00"; the paise show when there are any */
const amount = (n: number) => (Number.isInteger(n) ? n.toLocaleString(moneyLocale()) : fmtAmount(n))
const value = (row: Row) => (percent(row) ? `${num(row.value)}%` : `${cur()}${amount(num(row.value))}`)
const code = (row: Row) => <Badge>{text(row.voucher_code)}</Badge>
/** Why a code no longer works, in the order kamra.pricing.validate_voucher checks. */
const ended = (row: Row) =>
  row.valid_to && text(row.valid_to).slice(0, 10) < todayPlus(0) ? "Expired"
    : num(row.max_uses) > 0 && num(row.times_used) >= num(row.max_uses) ? "Used up" : null
const status = (row: Row) => <ActiveStatus disabled={row.disabled} ended={ended(row)} />

const WIDE = "hidden whitespace-nowrap @[45rem]:table-cell"

/** Vouchers, drawn like All bookings. */
export const vouchersLook: ListLook = {
  nameField: "voucher_code",
  fields: [],
  cells: [
    { key: "code", label: "Code", fields: ["voucher_code"], sort: "voucher_code", className: "w-1/4", render: code },
    { key: "type", label: "Type", fields: ["discount_type"], sort: "discount_type", className: WIDE, tone: "text-zinc-600", render: (row) => t(percent(row) ? "Percent" : "Amount") },
    { key: "value", label: "Value", fields: ["value"], end: true, className: "whitespace-nowrap", tone: "font-medium text-zinc-900", render: value },
    { key: "until", label: "Valid until", fields: ["valid_to"], sort: "valid_to", className: "whitespace-nowrap ps-6", tone: "text-zinc-600", render: (row) => shortDay(row.valid_to) || "-" },
    { key: "min", label: "Min nights", fields: ["min_nights"], sort: "min_nights", end: true, className: WIDE, tone: "text-zinc-600", render: (row) => num(row.min_nights) },
    { key: "used", label: "Used", fields: ["times_used"], sort: "times_used", end: true, className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => num(row.times_used) },
    { key: "max", label: "Max uses", fields: ["max_uses"], sort: "max_uses", end: true, className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => num(row.max_uses) },
    { key: "status", label: "Status", fields: ["disabled"], sort: "disabled", className: "ps-6", render: status },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {code(row)}
          {shows("value") ? <span className="font-medium text-zinc-900">{value(row)}</span> : null}
        </div>
        {shows("disabled") ? status(row) : null}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
        {shows("valid_to") && row.valid_to ? <span>{t("Valid until")} {shortDay(row.valid_to)}</span> : null}
        {shows("min_nights") && num(row.min_nights) > 1 ? <span>{t("Min {n} nights", { n: num(row.min_nights) })}</span> : null}
        {shows("times_used") ? <span>{t("Used")} {num(row.times_used)}</span> : null}
        {shows("max_uses") && num(row.max_uses) > 0 ? <span>{t("Max uses")} {num(row.max_uses)}</span> : null}
      </div>
    </>
  ),
}
