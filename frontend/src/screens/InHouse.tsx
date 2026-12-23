import { useCallback, useEffect, useState } from "react"
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, LogIn, LogOut, Printer, Receipt, Users } from "lucide-react"

import { call, getSnapshot, reservationDetail, type ReservationRow, type Snapshot } from "../lib/api"
import { useAuth } from "../lib/auth"
import { PageTitle } from "../components/ui/page-title"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { Avatar } from "../components/ui/avatar"
import CheckInDialog from "../components/CheckInDialog"
import CheckOutDialog from "../components/CheckOutDialog"
import type { ShellContext } from "../AppShell"
import { cn } from "../lib/utils"
import { roomLabel, roomNumber } from "../lib/roomLabel"
import { shiftDate } from "../lib/stay"
import { stayNights } from "../lib/stayNights"
import { arrivalTime } from "../lib/timeChoices"
import { cur, fmtAmount } from "../lib/money"
import { serverError } from "../lib/resource"
import { useT, t as translate, uiDateLocale } from "../lib/i18n"
import { downloadCsv } from "../lib/csv"
import {
  SelectBox,
  PrimaryAction,
  copySelectedAction,
  type BulkAction,
  type BulkOutcome,
  exportSelectedAction,
  useRowSelection,
} from "../components/ui/row-selection"

/** Everyone at the property on a day, in one place: who is due in, who is
 *  in house and who is due out, each with the desk's actions. */

type Tab = "arrivals" | "in-house" | "departures"
const TABS: { id: Tab; label: string; icon: typeof LogIn }[] = [
  { id: "arrivals", label: "Arrivals", icon: LogIn },
  { id: "in-house", label: "Who's in", icon: Users },
  { id: "departures", label: "Departures", icon: LogOut },
]

const resKey = (r: ReservationRow) => r.name

const iso = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return z.toISOString().slice(0, 10)
}
// "" for a bad ?date= in the URL rather than an Invalid Date crash
const shift = shiftDate
const money = (n: number) =>
  `${cur()}${fmtAmount(n || 0)}`
/** "22 – 24 Dec" (in the language's own order): the month once when shared. */
const stayDates = (from: string, to: string) =>
  new Intl.DateTimeFormat(uiDateLocale(undefined), { day: "numeric", month: "short" })
    .formatRange(new Date(from + "T00:00:00"), new Date(to + "T00:00:00"))

/** What the desk should know first about someone due in. */
function ArrivalStatus({ row }: { row: ReservationRow }) {
  const { t } = useT()
  if (row.vip) return <Badge tone="indigo">{t("VIP")}</Badge>
  if (row.group_booking) return <Badge tone="brand">{t("Group")}</Badge>
  return <Badge tone="sky">{t(row.status)}</Badge>
}

/** When they are due: the time they gave, marked when flagged late, with the
 *  day when the list covers several. "" when there is nothing to say. */
const expected = (row: ReservationRow, date: string) =>
  [
    row.check_in_date !== date
      ? new Date(row.check_in_date + "T00:00:00").toLocaleDateString(uiDateLocale(undefined), { day: "numeric", month: "short" })
      : "",
    row.late_arrival ? translate("Late") : "",
    row.eta ? arrivalTime(row.eta, uiDateLocale(undefined)) : "",
  ].filter(Boolean).join(" · ")

function Balance({ row, quiet }: { row: ReservationRow; quiet?: boolean }) {
  const { t } = useT()
  const due = Number(row.balance_due ?? 0)
  const paid = Number(row.paid_total ?? 0)
  if (due <= 0 && paid > 0) return <Badge tone="green">{t("Paid")}</Badge>
  if (due > 0) return <span className="font-medium tabular-nums text-amber-700">{money(due)}</span>
  // nothing due and nothing paid: the table keeps its dash, a phone card shows nothing
  return quiet ? null : <span className="text-zinc-400">-</span>
}

/** Who may check stays in and out (kamra.api.bulk_stays checks the same). */
const STAY_ROLES = ["Front Desk", "Night Auditor", "Hotel Admin", "System Manager", "Administrator"]

export default function InHouse() {
  const { t, tn } = useT()
  const navigate = useNavigate()
  const { refreshKey, openDetails, detailsFor, showDeskCounts, menuCollapsed } = useOutletContext<ShellContext>()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some((x) => x.id === params.get("tab")) ? params.get("tab") : "arrivals") as Tab
  const today = iso(new Date())
  const date = params.get("date") || today
  // expected arrivals over a range: date..until (one day when not set)
  const until = tab === "arrivals" && (params.get("until") ?? "") > date ? params.get("until")! : ""
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [rangeArrivals, setRangeArrivals] = useState<ReservationRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checkingIn, setCheckingIn] = useState<string | null>(null)
  const [checkingOut, setCheckingOut] = useState<string | null>(null)

  const load = useCallback(() => {
    getSnapshot(date === today ? undefined : date)
      .then((s) => {
        setSnap(s)
        setError(null)
      })
      .catch((e) => setError(serverError(e)))
  }, [date, today])
  useEffect(load, [load, refreshKey])

  // ponytail: one snapshot per day, capped at 14 days; add a range endpoint
  // if desks want longer lists
  useEffect(() => {
    if (!until) { setRangeArrivals(null); return }
    const days: string[] = []
    for (let d = shift(date, 1); d && d <= until && days.length < 13; d = shift(d, 1)) days.push(d)
    let live = true
    Promise.all(days.map((d) => getSnapshot(d)))
      .then((snaps) => { if (live) setRangeArrivals(snaps.flatMap((s) => s.arrivals ?? [])) })
      .catch((e) => setError(serverError(e)))
    return () => { live = false }
  }, [date, until, refreshKey])

  const setQuery = (next: { tab?: Tab; date?: string; until?: string }) => {
    const p = new URLSearchParams(params)
    if (next.tab) p.set("tab", next.tab)
    if (next.until !== undefined) {
      if (next.until) p.set("until", next.until)
      else p.delete("until")
    }
    if (next.date !== undefined) {
      if (next.date === today) p.delete("date")
      else p.set("date", next.date)
    }
    setParams(p, { replace: true })
  }

  const rows: Record<Tab, ReservationRow[]> = {
    arrivals: [...(snap?.arrivals ?? []), ...(rangeArrivals ?? [])],
    "in-house": snap?.in_house ?? [],
    departures: snap?.departures ?? [],
  }
  const shown = rows[tab]
  const counts = TABS.map((x) => rows[x.id].length).join()
  useEffect(() => {
    if (snap)
      showDeskCounts({ arrivals: rows.arrivals.length, "in-house": rows["in-house"].length, departures: rows.departures.length })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, counts])
  const selection = useRowSelection<ReservationRow>(shown, resKey, [tab, date, until])
  const headState = selection.state(shown)

  // the ticked guests: what the list shows, one column per fact
  const asTable = (list: ReservationRow[]) => ({
    header: [t("Reservation"), t("Guest"), t("Room"), t("Check-in"), t("Check-out"), t("Nights"),
      t("Adults"), t("Children"), t("Source"), t("Due")],
    rows: list.map((r) => [
      r.name, r.guest_name, r.room ? roomNumber(r.room, snap?.rooms ?? []) : "", r.check_in_date, r.check_out_date,
      r.nights, r.adults, r.children ?? 0, r.source === "OTA" ? r.channel || "OTA" : r.source,
      Number(r.balance_due ?? 0),
    ]),
  })
  function exportRows(list: ReservationRow[]) {
    const { header, rows } = asTable(list)
    downloadCsv(`${tab}-${date}`, header, rows)
  }

  // the desk's bulk actions: print the cards, and check in / out together
  // through the same call as one at a time (kamra.api.bulk_stays)
  const { roles } = useAuth()
  const mayHandle = STAY_ROLES.some((r) => roles.includes(r))
  const guestOf = (list: ReservationRow[]) => Object.fromEntries(list.map((r) => [r.name, r.guest_name]))
  const bulkStays = async (action: "check_in" | "check_out", list: ReservationRow[]): Promise<BulkOutcome[]> => {
    const guests = guestOf(list)
    const out = await call<{ results: { reservation: string; error?: string }[] }>("kamra.api.bulk_stays", {
      action, reservations: list.map((r) => r.name),
    })
    load()
    return out.results.map((r) => ({ key: r.reservation, label: guests[r.reservation] ?? r.reservation, error: r.error }))
  }
  const deskActions: BulkAction<ReservationRow>[] = [
    {
      key: "print-grc",
      label: t("Print registration cards"),
      icon: <Printer className="size-4" aria-hidden />,
      run: (list) => navigate(`/grc/print?names=${list.map((r) => encodeURIComponent(r.name)).join(",")}`),
    },
    {
      key: "check-in",
      label: t("Check in"),
      icon: <LogIn className="size-4" aria-hidden />,
      kind: "change",
      hidden: !mayHandle || tab !== "arrivals" || date !== today,
      confirm: (list) => t("Check in {n} guests? Each gets the room on the booking, or a free clean room of its type.", { n: list.length }),
      run: (list) => bulkStays("check_in", list),
    },
    {
      key: "check-out",
      label: t("Check out"),
      icon: <LogOut className="size-4" aria-hidden />,
      kind: "change",
      hidden: !mayHandle || tab === "arrivals",
      confirm: (list) => t("Check out {n} guests? A stay the rules hold back (a balance still due, leaving early) is not checked out and is listed.", { n: list.length }),
      run: (list) => bulkStays("check_out", list),
    },
  ]

  async function openFolio(name: string) {
    try {
      const d = await reservationDetail(name)
      if (d.folio_name) navigate(`/billing/${encodeURIComponent(d.folio_name)}`)
      else navigate(`/grc/${encodeURIComponent(name)}`)
    } catch (e) {
      setError(serverError(e))
    }
  }

  const prettyDate = new Date(date + "T00:00:00").toLocaleDateString(uiDateLocale(undefined), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  })

  // the desk's buttons for one row, shared by the phone cards and the table
  const rowActions = (row: ReservationRow) => (
    <div className="flex justify-end gap-1.5">
      {tab === "arrivals" && date === today && (
        <Button className="whitespace-nowrap px-2.5 py-1 text-xs" onClick={() => setCheckingIn(row.name)}>
          {t("Check in")}
        </Button>
      )}
      {tab !== "arrivals" && (
        <Button
          variant={tab === "departures" ? "primary" : "outline"}
          className="whitespace-nowrap px-2.5 py-1 text-xs"
          onClick={() => setCheckingOut(row.name)}
        >
          {t("Check out")}
        </Button>
      )}
      {tab !== "arrivals" && (
        <Button
          variant="ghost"
          className="px-2 py-1 text-xs"
          title={t("Open folio")}
          aria-label={t("Open folio")}
          onClick={() => void openFolio(row.name)}
        >
          <Receipt className="size-3.5" aria-hidden />
        </Button>
      )}
    </div>
  )

  return (
    <div className="space-y-4">
      <PageTitle>{t(TABS.find((x) => x.id === tab)!.label)}</PageTitle>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5 text-sm">
          <button
            aria-label={t("Previous day")}
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100"
            onClick={() => setQuery({ date: shift(date, -1) })}
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            className={cn("rounded-md px-2.5 py-1 font-medium", date === today ? "text-brand-700" : "text-zinc-700")}
            onClick={() => setQuery({ date: today })}
            title={t("Back to today")}
          >
            {prettyDate}
          </button>
          <button
            aria-label={t("Next day")}
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100"
            onClick={() => setQuery({ date: shift(date, 1) })}
          >
            <ChevronRight className="size-4" />
          </button>
          {tab === "arrivals" && (
            <label className="flex items-center gap-1 border-s border-zinc-200 ps-2 text-xs text-zinc-500">
              {t("Until")}
              <input type="date" className="rounded-md px-1 py-1 text-sm text-zinc-700" value={until}
                min={shift(date, 1)} max={shift(date, 13)}
                onChange={(e) => setQuery({ until: e.target.value })} />
            </label>
          )}
        </div>
        <PrimaryAction
          selected={selection.selected}
          onClear={selection.clear}
          actions={[exportSelectedAction<ReservationRow>(exportRows), copySelectedAction<ReservationRow>(asTable), ...deskActions]}
          topBar
        />
      </div>

      {/* the side menu has these three with their counts; the cards are for
          when it is out of sight (a phone, or folded away) */}
      <div className={cn("grid grid-cols-3 gap-2 sm:max-w-xl", !menuCollapsed && "min-[900px]:hidden")} role="tablist">
        {TABS.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setQuery({ tab: x.id })}
            className={cn(
              "flex flex-col-reverse items-start gap-0.5 rounded-xl border px-3 py-2 text-start transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:py-2.5",
              tab === x.id
                ? "border-brand-600 bg-brand-50 text-brand-800"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300",
            )}
          >
            <span className="flex min-w-0 max-w-full items-center gap-1.5 text-xs font-medium sm:gap-2 sm:text-sm">
              <x.icon className="hidden size-4 shrink-0 sm:block" aria-hidden />
              <span className="truncate">{t(x.label)}</span>
            </span>
            <span className="text-lg font-semibold tabular-nums">{rows[x.id].length}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {translate(error)}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        {shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-zinc-400">
            {tab === "arrivals"
              ? t("No arrivals on this day.")
              : tab === "departures"
                ? t("No departures on this day.")
                : t("Nobody is in house.")}
          </p>
        ) : (
          <>
          {/* phones: one card per guest, so the actions never hide behind a sideways scroll */}
          <ul className="divide-y divide-zinc-100 sm:hidden">
            {shown.map((row) => (
              <li
                key={row.name}
                className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-zinc-50"
                onClick={() => openDetails(row.name)}
              >
                <span className="-m-2 flex p-2" onClick={(e) => e.stopPropagation()}>
                  <SelectBox
                    checked={selection.isSelected(row)}
                    onChange={() => selection.toggle(row)}
                    label={t("Select {name}", { name: row.guest_name })}
                  />
                </span>
                <Avatar name={row.guest_name} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-zinc-900">{row.guest_name}</div>
                  <div className="text-xs text-zinc-500">
                    {row.room ? roomLabel(row.room, snap?.rooms ?? [], t) : t("Unassigned")}
                    {" · "}
                    {t("{n} ad", { n: row.adults })}
                    {row.children ? translate(" + {v0} ch", { v0: String(row.children) }) : ""}
                    {tab === "arrivals" && expected(row, date) ? ` · ${expected(row, date)}` : ""}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs empty:hidden">
                    {tab === "arrivals" ? <ArrivalStatus row={row} /> : null}
                    <Balance row={row} quiet />
                  </div>
                </div>
                <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                  {rowActions(row)}
                </div>
              </li>
            ))}
          </ul>
          {/* with little room (Details open on a small laptop) the amount gives way,
              not the button: Details shows it */}
          <div className="@container hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-100 text-start text-xs font-medium uppercase tracking-wider text-zinc-400">
                  <th className="w-9 py-2.5 ps-4">
                    <SelectBox
                      checked={headState === "all"}
                      indeterminate={headState === "some"}
                      onChange={() => selection.toggleAll(shown)}
                      label={t("Select all")}
                    />
                  </th>
                  <th className="px-4 py-2.5">{t("Guest")}</th>
                  <th className="px-3 py-2.5">{t("Room")}</th>
                  {tab === "arrivals" ? (
                    <>
                      <th className="px-3 py-2.5">{t("Status")}</th>
                      <th className="px-3 py-2.5">{t("Expected")}</th>
                    </>
                  ) : (
                    <th className="px-3 py-2.5">{t("Stay")}</th>
                  )}
                  <th className="hidden px-3 py-2.5 text-right @2xl:table-cell">{t("Due")}</th>
                  <th className="px-4 py-2.5 text-right">{t("Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {shown.map((row) => (
                  <tr
                    key={row.name}
                    className={cn("cursor-pointer", detailsFor === row.name ? "bg-brand-50" : "hover:bg-zinc-50")}
                    onClick={() => openDetails(row.name)}
                  >
                    <td className="py-2.5 ps-4" onClick={(e) => e.stopPropagation()}>
                      <SelectBox
                        checked={selection.isSelected(row)}
                        onChange={() => selection.toggle(row)}
                        label={t("Select {name}", { name: row.guest_name })}
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={row.guest_name} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-zinc-900">{row.guest_name}</div>
                          <div className="text-xs text-zinc-500">
                            {tn(row.adults, "{n} adult", "{n} adults")}
                            {row.children ? " + " + tn(row.children, "{n} child", "{n} children") : ""}
                            {tab === "arrivals" ? " · " + stayNights(row.nights, t, tn) : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {row.room ? roomNumber(row.room, snap?.rooms ?? []) : <span className="text-zinc-400">{t("Unassigned")}</span>}
                    </td>
                    {tab === "arrivals" ? (
                      <>
                        <td className="px-3 py-2.5"><ArrivalStatus row={row} /></td>
                        <td className="px-3 py-2.5 text-zinc-600">
                          {expected(row, date) || <span className="text-zinc-400">-</span>}
                        </td>
                      </>
                    ) : (
                      <td className="whitespace-nowrap px-3 py-2.5 text-zinc-600">
                        {stayDates(row.check_in_date, row.check_out_date)}
                        <span className="hidden text-zinc-400 @2xl:inline"> · {stayNights(row.nights, t, tn)}</span>
                      </td>
                    )}
                    <td className="hidden px-3 py-2.5 text-right @2xl:table-cell">
                      <Balance row={row} />
                    </td>
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      {rowActions(row)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {checkingIn && (
        <CheckInDialog
          reservation={checkingIn}
          onClose={() => setCheckingIn(null)}
          onDone={() => {
            setCheckingIn(null)
            load()
          }}
        />
      )}
      {checkingOut && (
        <CheckOutDialog
          reservation={checkingOut}
          onClose={() => setCheckingOut(null)}
          onDone={() => {
            setCheckingOut(null)
            load()
          }}
          onOpenReservation={(name) => setCheckingOut(name)}
        />
      )}
    </div>
  )
}
