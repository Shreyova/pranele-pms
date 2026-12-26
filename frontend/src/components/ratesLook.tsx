import type { ReactNode } from "react"
import { Check } from "lucide-react"

import ActiveStatus from "./ActiveStatus"
import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { getLang } from "../lib/dir"
import { t } from "../lib/i18n"
import { fmtAmount, fmtMoney } from "../lib/money"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { formatWeekdays } from "../lib/weekdays"

type Shows = (field: string) => boolean
type Cell = ListLook["cells"][number]

export const text = (v: unknown) => (v == null || v === "" ? "-" : String(v))
export const num = (v: unknown) => Number(v) || 0
const on = (v: unknown) => num(v) > 0
const nowrap = "whitespace-nowrap"
const grey = "text-zinc-700"

/** What a price change does: "+15%", "-₹200.00", or the price it sets. The
 *  sign stays in front in languages written from the right. */
const change = (type: unknown, value: unknown) => {
  const n = num(value)
  if (type === "Absolute") return fmtMoney(n)
  const sign = n > 0 ? "+" : n < 0 ? "-" : ""
  return <bdi dir="ltr">{sign + (type === "Amount" ? fmtMoney(Math.abs(n)) : `${Math.abs(n)}%`)}</bdi>
}
const amount = (v: unknown) => (num(v) ? fmtAmount(v) : "-")
const share = (v: unknown) => (num(v) ? `${num(v)}%` : "-")
const roomType = (row: Row) => (row.room_type ? text(row.room_type_name ?? row.room_type) : t("All room types"))
const days = (row: Row) => formatWeekdays(row.days_of_week, getLang(), t("Every day"))
const status = (row: Row) => <ActiveStatus disabled={row.disabled} />
const isDefault = (row: Row) => (on(row.is_default) ? <Badge tone="brand">{t("Default")}</Badge> : "-")
/** The file's own name; the whole address when the pointer rests on it. */
const file = (v: unknown) =>
  v ? <span className="block max-w-28 truncate" title={String(v)}>{String(v).split("/").pop()}</span> : "-"

/** The field that names a record: the only column that gives way when the list is narrow. */
export const named = (field: string, label: string): Cell => ({
  key: field, label, fields: [field], sort: field, className: "min-w-40", tone: "break-words font-medium text-zinc-900",
  render: (row) => text(row[field]),
})
export const plain = (field: string, label: string, render: Cell["render"], more: Partial<Cell> = {}): Cell => ({
  key: field, label, fields: [field], sort: field, className: nowrap, tone: grey, render, ...more,
})
export const price = (field: string, label: string): Cell =>
  plain(field, label, (row) => amount(row[field]), { money: true, end: true })
const from = plain("start_date", "From", (row) => shortDay(row.start_date))
const to = plain("end_date", "To", (row) => shortDay(row.end_date))
const type = plain("room_type", "Room type", roomType, { className: undefined })
const weekdays = plain("days_of_week", "Days", days, { sort: undefined })
const state = plain("disabled", "Status", status)

/** One record on a phone: its name, its status, then the rest in small print. */
export const card = (title: ReactNode, side: ReactNode, rest: ReactNode[]) => (
  <>
    <div className="flex items-start justify-between gap-3">
      <span className="min-w-0 break-words font-medium text-zinc-900">{title}</span>
      {side ? <span className="shrink-0">{side}</span> : null}
    </div>
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
      {rest.filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}
    </div>
  </>
)
const span = (row: Row, shows: Shows) =>
  [shows("start_date") && shortDay(row.start_date), shows("end_date") && shortDay(row.end_date)].filter(Boolean).join(" - ")

/** The kinds of room, cheapest first. */
export const roomTypesLook: ListLook = {
  nameField: "room_type_name",
  fields: [],
  cells: [
    named("room_type_name", "Name"),
    plain("room_type_code", "Code", (row) => <Badge>{text(row.room_type_code)}</Badge>),
    plain("room_category", "Unit kind", (row) => (row.room_category ? t(String(row.room_category)) : "-")),
    // a free extra adult says 0.00
    plain("base_price", "Base price / night", (row) => fmtAmount(row.base_price), { money: true, end: true, tone: "text-zinc-900" }),
    plain("base_occupancy", "Base occ.", (row) => num(row.base_occupancy), { end: true }),
    plain("extra_adult_price", "Extra adult / night", (row) => fmtAmount(row.extra_adult_price), { money: true, end: true }),
    plain("tax_percent", "Tax %", (row) => `${num(row.tax_percent)}%`, { end: true }),
  ],
  phone: (row, shows) => card(text(row.room_type_name), shows("base_price") && fmtMoney(row.base_price), [
    shows("room_type_code") && <Badge>{text(row.room_type_code)}</Badge>,
    shows("room_category") && row.room_category ? t(String(row.room_category)) : null,
    shows("base_occupancy") && `${t("Base occ.")} ${num(row.base_occupancy)}`,
    shows("extra_adult_price") && `${t("Extra adult / night")} ${fmtMoney(row.extra_adult_price)}`,
    shows("tax_percent") && `${t("Tax %")} ${num(row.tax_percent)}`,
  ]),
}

/** The price rules, drawn like All bookings. Each list keeps the columns,
 *  and their order, that it had. */
export const ratePlansLook: ListLook = {
  nameField: "rate_plan_name",
  fields: [],
  cells: [
    named("rate_plan_name", "Name"),
    plain("code", "Code", (row) => <Badge>{text(row.code)}</Badge>),
    plain("billing_basis", "Day-use", (row) => (row.billing_basis ? t(String(row.billing_basis)) : "-")),
    plain("modifier_type", "Modifier", (row) => (row.modifier_type ? t(String(row.modifier_type)) : "-")),
    plain("modifier_value", "Value", (row) => change(row.modifier_type, row.modifier_value), { end: true, tone: "text-zinc-900" }),
    plain("is_default", "Default", isDefault, { className: "whitespace-nowrap ps-6" }),
    state,
  ],
  phone: (row, shows) => card(text(row.rate_plan_name), shows("disabled") && status(row), [
    shows("code") && <Badge>{text(row.code)}</Badge>,
    shows("modifier_value") && change(row.modifier_type, row.modifier_value),
    shows("billing_basis") && row.billing_basis ? t(String(row.billing_basis)) : null,
    shows("is_default") && on(row.is_default) && isDefault(row),
  ]),
}

export const seasonsLook: ListLook = {
  nameField: "season_name",
  fields: [],
  cells: [
    named("season_name", "Season"),
    from,
    to,
    plain("adjustment_type", "Type", (row) => (row.adjustment_type ? t(String(row.adjustment_type)) : "-")),
    plain("adjustment_value", "Value", (row) => change(row.adjustment_type, row.adjustment_value), { end: true, tone: "text-zinc-900" }),
    { ...weekdays, className: "whitespace-nowrap ps-6" },
    plain("priority", "Priority", (row) => num(row.priority), { end: true }),
    { ...state, className: "whitespace-nowrap ps-6" },
  ],
  phone: (row, shows) => card(text(row.season_name), shows("disabled") && status(row), [
    span(row, shows),
    shows("adjustment_value") && change(row.adjustment_type, row.adjustment_value),
    shows("days_of_week") && days(row),
    shows("priority") && `${t("Priority")} ${num(row.priority)}`,
  ]),
}

export const guardrailsLook: ListLook = {
  nameField: "name",
  fields: ["room_type.room_type_name as room_type_name"],
  cells: [
    named("name", "Rail"),
    type,
    price("floor_price", "Floor price"),
    price("ceiling_price", "Ceiling price"),
    { ...weekdays, className: "ps-6" },
    state,
  ],
  phone: (row, shows) => card(shows("room_type") ? roomType(row) : text(row.name), shows("disabled") && status(row), [
    shows("room_type") && text(row.name),
    shows("floor_price") && `${t("Floor price")} ${fmtMoney(row.floor_price)}`,
    shows("ceiling_price") && `${t("Ceiling price")} ${fmtMoney(row.ceiling_price)}`,
    shows("days_of_week") && days(row),
  ]),
}

export const longStayLook: ListLook = {
  nameField: "min_nights",
  fields: ["room_type.room_type_name as room_type_name"],
  cells: [
    plain("min_nights", "From nights", (row) => num(row.min_nights), { tone: "font-medium text-zinc-900" }),
    plain("discount_percent", "Discount %", (row) => share(row.discount_percent), { tone: "text-zinc-900" }),
    type,
    state,
  ],
  phone: (row, shows) => card(`${t("From nights")} ${num(row.min_nights)}`, shows("disabled") && status(row), [
    shows("discount_percent") && share(row.discount_percent),
    shows("room_type") && roomType(row),
  ]),
}

const ota = (row: Row) => (row.ota_strategy ? t(String(row.ota_strategy)) : "-")

export const packagesLook: ListLook = {
  nameField: "package_name",
  fields: [],
  cells: [
    named("package_name", "Package"),
    from,
    to,
    plain("package_nights", "Nights", (row) => num(row.package_nights), { end: true }),
    plain("extra_night_percent", "Extra %", (row) => share(row.extra_night_percent), { end: true }),
    price("price_2_pax", "Base (2p)"),
    price("price_3_pax", "3p"),
    price("price_4_pax", "4p"),
    price("extra_night_price", "Extra Fixed"),
    plain("flyer_image", "Flyer", (row) => file(row.flyer_image), { sort: undefined }),
    plain("ota_strategy", "OTA Strategy", ota),
    price("ota_daily_rate", "OTA Rate"),
    { ...state, className: "whitespace-nowrap ps-6" },
  ],
  phone: (row, shows) => card(text(row.package_name), shows("disabled") && status(row), [
    span(row, shows),
    shows("package_nights") && `${t("Nights")} ${num(row.package_nights)}`,
    shows("price_2_pax") && `${t("Base (2p)")} ${fmtMoney(row.price_2_pax)}`,
    shows("ota_strategy") && row.ota_strategy ? `${t("OTA Strategy")}: ${ota(row)}` : null,
  ]),
}

export const mealPlansLook: ListLook = {
  nameField: "code",
  fields: [],
  cells: [
    plain("code", "Code", (row) => <Badge>{text(row.code)}</Badge>),
    named("label", "Label"),
    // a plan can be free, and a free one says 0.00
    plain("price_per_adult", "Price per adult / night", (row) => fmtAmount(row.price_per_adult), { money: true, end: true }),
    plain("price_per_child", "Price per child / night", (row) => fmtAmount(row.price_per_child), { money: true, end: true }),
    plain("is_default", "Default", isDefault, { className: "whitespace-nowrap ps-6" }),
  ],
  phone: (row, shows) => card(shows("label") && row.label ? text(row.label) : text(row.code), shows("is_default") && on(row.is_default) && isDefault(row), [
    shows("code") && <Badge>{text(row.code)}</Badge>,
    shows("price_per_adult") && `${t("Price per adult / night")} ${fmtMoney(row.price_per_adult)}`,
    shows("price_per_child") && `${t("Price per child / night")} ${fmtMoney(row.price_per_child)}`,
  ]),
}

const KINDS: Record<string, "sky" | "green" | "amber" | "rose" | "indigo" | "zinc"> = {
  Spa: "rose", Tour: "green", Dining: "amber", Activity: "indigo", Transport: "sky",
}
const kind = (row: Row) =>
  (row.category ? <Badge tone={KINDS[String(row.category)] ?? "zinc"}>{t(String(row.category))}</Badge> : "-")
const listed = (row: Row) => (on(row.show_on_booking_page) ? (
  <>
    <Check className="inline size-4 text-emerald-600" aria-hidden />
    <span className="sr-only">{t("Yes")}</span>
  </>
) : (
  <>
    <span aria-hidden>-</span>
    <span className="sr-only">{t("No")}</span>
  </>
))

export const experiencesLook: ListLook = {
  nameField: "experience_name",
  fields: [],
  cells: [
    named("experience_name", "Experience"),
    plain("category", "Category", kind),
    plain("price", "Price", (row) => fmtAmount(row.price), { money: true, end: true, tone: "text-zinc-900" }),
    plain("posts_as", "Posts as", (row) => (row.posts_as ? t(String(row.posts_as)) : "-"), { className: "whitespace-nowrap ps-6" }),
    plain("duration", "Duration", (row) => text(row.duration), { sort: undefined }),
    plain("show_on_booking_page", "On booking page", listed),
  ],
  phone: (row, shows) => card(text(row.experience_name), shows("price") && fmtMoney(row.price), [
    shows("category") && kind(row),
    shows("duration") && row.duration ? text(row.duration) : null,
    shows("posts_as") && row.posts_as === "Credit" ? t("Credit") : null,
    shows("show_on_booking_page") && on(row.show_on_booking_page) ? <>{t("On booking page")} <Check className="inline size-3.5 text-emerald-600" aria-hidden /></> : null,
  ]),
}
