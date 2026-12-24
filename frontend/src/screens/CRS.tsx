/** Central reservations: the trips that span several properties, booking one
 *  (crs/BookTrip) and one trip's stays and money (crs/TripSheet). */
import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { Search } from "lucide-react"
import BookingStatus from "../components/BookingStatus"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import {
  PrimaryAction,
  SelectBox,
  copySelectedAction,
  exportSelectedAction,
  useRowSelection,
} from "../components/ui/row-selection"
import { call } from "../lib/api"
import { downloadCsv } from "../lib/csv"
import { t as translate, useT } from "../lib/i18n"
import { useLocale } from "../lib/money"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import BookTrip from "./crs/BookTrip"
import TripSheet from "./crs/TripSheet"
import type { TripRow } from "./crs/types"

const first = (r: TripRow) => r.legs[0]?.check_in_date
const last = (r: TripRow) => r.legs[r.legs.length - 1]?.check_out_date
const route = (r: TripRow) => r.legs.map((l) => l.property).join(" → ")

const tripTable = (list: TripRow[]) => ({
  header: [translate("Trip"), translate("Guest"), translate("Status"), translate("Properties"),
    translate("Arrival"), translate("Departure"), translate("Bookings")],
  rows: list.map((r) => [r.name, r.guest_name, r.status, route(r), first(r), last(r), r.legs.map((l) => l.reservation).join(", ")]),
})
const tripActions = [
  exportSelectedAction<TripRow>((list) => {
    const { header, rows } = tripTable(list)
    downloadCsv(`trips-${new Date().toISOString().slice(0, 10)}`, header, rows)
  }),
  copySelectedAction<TripRow>(tripTable),
]

/** How many properties the trip visits, and which, in order. */
function Properties({ row }: { row: TripRow }) {
  return (
    <div className="flex min-w-0 gap-2" title={route(row)}>
      <span className="tabular-nums text-zinc-900">{new Set(row.legs.map((l) => l.property)).size}</span>
      <span className="truncate text-zinc-500">{route(row)}</span>
    </div>
  )
}

const WIDE = "hidden whitespace-nowrap @[52rem]:table-cell"

export default function CRS() {
  const { t } = useT()
  const [trips, setTrips] = useState<TripRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState("")
  const [search, setSearch] = useState("")
  const [booking, setBooking] = useState(false)
  const [openTrip, setOpenTrip] = useState<{ name: string; booked?: string[] } | null>(null)
  const rows = trips ?? []
  const selection = useRowSelection<TripRow>(rows, (r) => r.name, [search])
  const headState = selection.state(rows)
  useLocale() // which currency is the desk's own: other hotels' rates are shown with their code

  useEffect(() => {
    const wait = setTimeout(() => setSearch(typed.trim()), 300)
    return () => clearTimeout(wait)
  }, [typed])

  const newest = useRef(0)
  const load = () => {
    // an older answer that arrives late never replaces a newer one
    const mine = ++newest.current
    call<TripRow[]>("kamra.crs.list_itineraries", { search: search || null })
      .then((r) => { if (mine === newest.current) { setTrips(r); setError(null) } })
      .catch((e) => { if (mine === newest.current) { setTrips([]); setError(serverError(e)) } })
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [search])

  const open = (r: TripRow) => setOpenTrip({ name: r.name })
  const onKey = (r: TripRow) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter" && e.target === e.currentTarget) open(r)
  }
  const tick = (r: TripRow) => (
    <SelectBox checked={selection.isSelected(r)} onChange={() => selection.toggle(r)}
      label={t("Select {name}", { name: r.guest_name || r.name })} />
  )
  const focus = "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"

  return (
    <div>
      <PageTitle>{t("Central reservations")}</PageTitle>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={tripActions}
        add={{ label: t("Book trip"), short: t("Add"), onClick: () => setBooking(true) }} topBar />
      {error && <LoadFailedBanner error={error} onRetry={load} />}
      <div className="relative mb-4 w-60 max-w-full">
        <Search className="pointer-events-none absolute start-2.5 top-2 size-4 text-zinc-400" aria-hidden />
        <input value={typed} onChange={(e) => setTyped(e.target.value)}
          placeholder={t("Guest or ITN reference")} aria-label={t("Guest or ITN reference")}
          className="w-full rounded-lg border border-zinc-300 bg-white py-1.5 pe-3 ps-8 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600" />
      </div>

      {rows.length > 0 && (
        <ul className="divide-y divide-zinc-100 border-y border-zinc-100 text-sm sm:hidden">
          {rows.map((r) => (
            <li key={r.name} tabIndex={0} onKeyDown={onKey(r)} className={`flex gap-3 py-3 ${focus}`} onClick={() => open(r)}>
              <span className="pt-0.5" onClick={(e) => e.stopPropagation()}>{tick(r)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <span className="truncate font-medium text-zinc-900">{r.guest_name}</span>
                  <span className="shrink-0"><BookingStatus status={r.status} /></span>
                </div>
                <div className="text-zinc-600">{shortDay(first(r))} - {shortDay(last(r))}</div>
                <div className="text-xs text-zinc-500">{route(r)}</div>
                <div className="text-xs text-zinc-500">{r.name}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className={`@container overflow-x-auto ${rows.length ? "hidden sm:block" : ""}`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-start text-xs font-medium text-zinc-500">
              <th className="w-9 py-2 pe-2 ps-2.5">
                <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
                  onChange={() => selection.toggleAll(rows)} label={t("Select all")} />
              </th>
              <th className={`px-2 py-2.5 text-start font-medium ${WIDE}`}>{t("Trip")}</th>
              <th className="px-2 py-2.5 text-start font-medium">{t("Guest")}</th>
              <th className="px-2 py-2.5 text-start font-medium">{t("Status")}</th>
              <th className="w-full px-2 py-2.5 text-start font-medium">{t("Properties")}</th>
              <th className="px-2 py-2.5 text-start font-medium">{t("Arrival")}</th>
              <th className="px-2 py-2.5 text-start font-medium">{t("Departure")}</th>
              <th className={`px-2 py-2.5 text-end font-medium ${WIDE}`}>{t("Bookings")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r) => (
              <tr key={r.name} data-row={r.name} tabIndex={0} onKeyDown={onKey(r)} onClick={() => open(r)} className={`hover:bg-zinc-50 ${focus}`}>
                <td className="py-2.5 pe-2 ps-2.5" onClick={(e) => e.stopPropagation()}>{tick(r)}</td>
                <td className={`px-2 py-2.5 text-xs text-zinc-500 ${WIDE}`}>{r.name}</td>
                <td className="max-w-48 px-2 py-2.5">
                  <div className="truncate font-medium text-zinc-900">{r.guest_name}</div>
                  <div className="whitespace-nowrap text-xs text-zinc-500 @[52rem]:hidden">{r.name}</div>
                </td>
                <td className="px-2 py-2.5"><BookingStatus status={r.status} /></td>
                <td className="w-full max-w-0 px-2 py-2.5"><Properties row={r} /></td>
                <td className="whitespace-nowrap px-2 py-2.5 text-zinc-600">{shortDay(first(r))}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-zinc-600">{shortDay(last(r))}</td>
                <td className={`px-2 py-2.5 text-end tabular-nums text-zinc-600 ${WIDE}`}>{r.legs.length}</td>
              </tr>
            ))}
            {trips === null && [0, 1, 2].map((i) => (
              <tr key={i} aria-hidden><td colSpan={8} className="py-2.5"><div className="h-5 animate-pulse rounded bg-zinc-100" /></td></tr>
            ))}
            {trips?.length === 0 && !error && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-zinc-500">
                  {search ? t("Nothing matches.") : t("No trips yet.")}
                  {search && (
                    <button type="button" onClick={() => setTyped("")} className="ms-2 font-medium text-brand-700 hover:underline">
                      {t("Clear filters")}
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <BookTrip open={booking} onClose={() => setBooking(false)}
        onTrip={(name, booked) => { setBooking(false); setOpenTrip({ name, booked }); load() }} />
      {openTrip && <TripSheet {...openTrip} onClose={() => setOpenTrip(null)} onChanged={load} />}
    </div>
  )
}
