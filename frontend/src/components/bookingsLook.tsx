import { Star } from "lucide-react"
import { Avatar } from "./ui/avatar"
import BookingStatus from "./BookingStatus"
import type { ListLook } from "./ResourceScreen"
import { dayMonth } from "../lib/bookingList"
import { sourceOf } from "../lib/deskList"
import { cur, fmtAmount } from "../lib/money"
import type { Row } from "../lib/resource"
import { stayNights } from "../lib/stayNights"
import { getLang } from "../lib/dir"
import { t, tn, uiDateLocale } from "../lib/i18n"

type Shows = (field: string) => boolean

const text = (v: unknown) => (v == null ? "" : String(v))
const money = (v: unknown) => `${cur()}${fmtAmount(Number(v) || 0)}`
const dash = <span className="font-normal text-zinc-400">-</span>
// "20 Dec" in English everywhere, not "Dec 20" on a browser set to the US
const day = (v: unknown) =>
  v ? dayMonth(text(v), getLang() === "en" ? "en-GB" : uiDateLocale(undefined), new Date().getFullYear()) : ""
const source = (row: Row) => t(text(sourceOf({ source: text(row.source), channel: text(row.channel) })))
const room = (row: Row) => text(row.room_number) || text(row.room).split("-").pop() || ""
const advance = (row: Row) => Number(row.advance_paid) || 0
const dates = (row: Row, shows: Shows) =>
  [shows("check_in_date") && day(row.check_in_date), shows("check_out_date") && day(row.check_out_date)].filter(Boolean).join(" - ")
const join = (...parts: string[]) => parts.filter(Boolean).join(" · ")

/** The guest, with what the list has no column for in small print. A narrow
 *  list says there what its missing columns would. */
function Guest({ row, shows, phone }: { row: Row; shows: Shows; phone?: boolean }) {
  const name = text(row.guest_name) || row.name
  const type = text(row.booking_type)
  const about = join(text(row.room_type_name), stayNights(Number(row.nights) || 0, t, tn))
  const where = join(shows("source") ? source(row) : "", shows("booking_type") && type && type !== "Individual" ? t(type) : "")
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {shows("guest_name") ? <Avatar name={name} /> : null}
      <div className="min-w-0">
        {shows("guest_name") ? (
          <div className="flex items-center gap-1">
            <span className="truncate font-medium text-zinc-900" title={name}>{name}</span>
            {Number(row.vip) ? (
              <Star className="size-3 shrink-0 fill-current text-violet-600 dark:text-violet-400" role="img" aria-label={t("VIP")} />
            ) : null}
          </div>
        ) : null}
        {phone ? (
          shows("name") ? <div className="truncate text-xs text-zinc-500">{row.name}</div> : null
        ) : (
          <>
            <div className="truncate text-xs text-zinc-500 @[52rem]:hidden">{join(shows("name") ? row.name : "", where)}</div>
            <div className="hidden truncate text-xs text-zinc-500 @[52rem]:block @5xl:hidden">{where || about}</div>
            <div className="truncate text-xs text-zinc-500 @[45rem]:hidden">
              {join(dates(row, shows), shows("room") ? room(row) : "")}
            </div>
          </>
        )}
        <div className="hidden truncate text-xs text-zinc-500 @5xl:block" title={about}>{about}</div>
      </div>
    </div>
  )
}

const WIDE = "hidden whitespace-nowrap @5xl:table-cell"
const MIDDLE = "hidden whitespace-nowrap @[45rem]:table-cell"

/** The bookings list drawn like the Front desk's lists. Every column has its
 *  place on a wide screen. A narrower one moves them under the guest and the
 *  total instead of cutting them off: first Type, Source and Advance, then
 *  Ref, and beside the open panel the dates and the room too. */
export const bookingsLook: ListLook = {
  nameField: "guest_name",
  fields: ["nights", "channel", "room.room_number as room_number", "room_type.room_type_name as room_type_name", "guest.vip as vip"],
  cells: [
    {
      key: "ref", label: "Ref", fields: ["name"], sort: "name",
      className: "hidden whitespace-nowrap @[52rem]:table-cell", tone: "text-xs text-zinc-500",
      render: (row) => row.name,
    },
    {
      key: "guest", label: "Guest", fields: ["guest_name"], sort: "guest_name",
      // takes the room the other columns leave, and cuts its text there
      className: "w-full max-w-0 min-w-36",
      render: (row, shows) => <Guest row={row} shows={shows} />,
    },
    {
      key: "room", label: "Room", rentalLabel: "Unit", fields: ["room"], sort: "room",
      className: MIDDLE, tone: "font-medium text-zinc-900",
      render: (row) => room(row) || dash,
    },
    {
      key: "in", label: "In", fields: ["check_in_date"], sort: "check_in_date",
      className: MIDDLE, tone: "text-zinc-600", render: (row) => day(row.check_in_date),
    },
    {
      key: "out", label: "Out", fields: ["check_out_date"], sort: "check_out_date",
      className: MIDDLE, tone: "text-zinc-600", render: (row) => day(row.check_out_date),
    },
    { key: "status", label: "Status", fields: ["status"], sort: "status", render: (row) => <BookingStatus status={text(row.status)} /> },
    {
      key: "type", label: "Type", fields: ["booking_type"], sort: "booking_type", className: WIDE, tone: "text-zinc-600",
      render: (row) => (row.booking_type ? t(text(row.booking_type)) : dash),
    },
    {
      key: "source", label: "Source", fields: ["source"], sort: "source", className: WIDE, tone: "text-zinc-600",
      render: (row) => source(row) || dash,
    },
    {
      key: "total", label: "Total", money: true, fields: ["amount_after_tax"], sort: "amount_after_tax", end: true,
      className: "whitespace-nowrap",
      render: (row, shows) => (
        <>
          <div className="font-medium text-zinc-900">{fmtAmount(Number(row.amount_after_tax) || 0)}</div>
          {shows("advance_paid") && advance(row) > 0 ? (
            <div className="text-xs text-zinc-500 @5xl:hidden">{t("Advance")} {fmtAmount(advance(row))}</div>
          ) : null}
        </>
      ),
    },
    {
      key: "advance", label: "Advance", money: true, fields: ["advance_paid"], sort: "advance_paid", end: true,
      className: WIDE, tone: "text-zinc-600", render: (row) => fmtAmount(advance(row)),
    },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1"><Guest row={row} shows={shows} phone /></div>
        <div className="shrink-0 text-end tabular-nums">
          {shows("amount_after_tax") ? <div className="font-medium text-zinc-900">{money(row.amount_after_tax)}</div> : null}
          {shows("advance_paid") && advance(row) > 0 ? (
            <div className="text-xs text-zinc-500">{t("Advance")} {money(row.advance_paid)}</div>
          ) : null}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-600">
        {shows("status") ? <BookingStatus status={text(row.status)} /> : null}
        <span>{dates(row, shows)}</span>
        {shows("room") && room(row) ? <span className="font-medium text-zinc-900">{room(row)}</span> : null}
        {shows("source") ? <span>{source(row)}</span> : null}
      </div>
    </>
  ),
}
