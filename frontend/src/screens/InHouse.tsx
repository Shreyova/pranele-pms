import { useCallback, useEffect, useLayoutEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom"
import { ChevronLeft, ChevronRight, LogIn, LogOut, Plus, Printer, Receipt, Users } from "lucide-react"

import { call, getSnapshot, reservationDetail, type ReservationRow, type Snapshot } from "../lib/api"
import { useAuth } from "../lib/auth"
import { PageTitle } from "../components/ui/page-title"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { Avatar } from "../components/ui/avatar"
import LoadFailed from "../components/ui/load-failed"
import StayStatus from "../components/StayStatus"
import { columnLabel, DisplayButton, FilterButton, ViewSwitch } from "../components/DeskToolbar"
import CheckInDialog from "../components/CheckInDialog"
import CheckOutDialog from "../components/CheckOutDialog"
import type { ShellContext } from "../AppShell"
import { cn } from "../lib/utils"
import {
  arrivalsOf, COLUMNS, deskCountsOf, filterRows, readHidden, sourceOf, stepRow, VIEW_LABEL,
  type ColumnKey, type DeskFilters, type DeskTab as Tab, type DeskView,
} from "../lib/deskList"
import { roomLabel, roomNumber } from "../lib/roomLabel"
import { shiftDate } from "../lib/stay"
import { stayNights } from "../lib/stayNights"
import { arrivalTime } from "../lib/timeChoices"
import { cur, fmtAmount } from "../lib/money"
import { serverError } from "../lib/resource"
import { useT, t as translate, uiDateLocale } from "../lib/i18n"
import { downloadCsv } from "../lib/csv"
import {
  PAGE_ACTION_SLOT,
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
const dayMonth = (day: string) =>
  new Date(day + "T00:00:00").toLocaleDateString(uiDateLocale(undefined), { day: "numeric", month: "short" })

/** When they are due: the time they gave, marked when flagged late, with the
 *  day when the list covers several. "" when there is nothing to say. */
const expected = (row: ReservationRow, date: string) =>
  [
    row.check_in_date !== date ? dayMonth(row.check_in_date) : "",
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

/** The columns that go when the list is narrow: Details shows them. */
const GIVES_WAY: Partial<Record<ColumnKey, string>> = {
  nights: "hidden @3xl:table-cell",
  due: "hidden @xl:table-cell",
}

/** Who may check stays in and out (kamra.api.bulk_stays checks the same). */
const STAY_ROLES = ["Front Desk", "Night Auditor", "Hotel Admin", "System Manager", "Administrator"]

export default function InHouse() {
  const { t, tn } = useT()
  const navigate = useNavigate()
  const {
    refreshKey, refresh, openDetails, closeDetails, detailsFor, showDeskCounts, menuCollapsed, canBook, openBooking, mode,
  } = useOutletContext<ShellContext>()
  const rental = mode === "rental"
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some((x) => x.id === params.get("tab")) ? params.get("tab") : "arrivals") as Tab
  const today = iso(new Date())
  const date = params.get("date") || today
  // expected arrivals over a range: date..until (one day when not set)
  const until = tab === "arrivals" && (params.get("until") ?? "") > date ? params.get("until")! : ""
  const view = tab === "arrivals" && (params.get("view") ?? "") in VIEW_LABEL ? (params.get("view") as DeskView) : null
  // the day's lists, with the day they are for: another day's guests never
  // stand in while the new ones load
  const [loaded, setLoaded] = useState<{ date: string; snap: Snapshot } | null>(null)
  const snap = loaded?.date === date ? loaded.snap : null
  const [loadError, setLoadError] = useState(false)
  const [rangeArrivals, setRangeArrivals] = useState<ReservationRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checkingIn, setCheckingIn] = useState<string | null>(null)
  const [checkingOut, setCheckingOut] = useState<string | null>(null)

  const load = useCallback(() => {
    getSnapshot(date === today ? undefined : date)
      .then((s) => {
        setLoaded({ date, snap: s })
        setLoadError(false)
        setError(null)
      })
      .catch(() => setLoadError(true))
  }, [date, today])
  useEffect(load, [load, refreshKey])
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setActionSlot(document.getElementById(PAGE_ACTION_SLOT)), [])

  // how this person likes the lists, kept on this device
  const { roles, userId } = useAuth()
  const prefKey = (what: string) => `kamra:desk-${what}:${userId ?? ""}`
  const [cards, setCards] = useState(() => localStorage.getItem(prefKey("view")) === "cards")
  const [hidden, setHidden] = useState<ColumnKey[]>(() => readHidden(localStorage.getItem(prefKey("hidden"))))
  const showCards = (on: boolean) => {
    setCards(on)
    localStorage.setItem(prefKey("view"), on ? "cards" : "list")
  }
  const hideColumns = (keys: ColumnKey[]) => {
    setHidden(keys)
    localStorage.setItem(prefKey("hidden"), JSON.stringify(keys))
  }
  const [filters, setFilters] = useState<DeskFilters>({})
  useEffect(() => setFilters({}), [tab, view])

  // ponytail: one snapshot per day, capped at 14 days; add a range endpoint
  // if desks want longer lists
  useEffect(() => {
    if (!until) { setRangeArrivals(null); return }
    const days: string[] = []
    for (let d = shift(date, 1); d && d <= until && days.length < 13; d = shift(d, 1)) days.push(d)
    let live = true
    Promise.all(days.map((d) => getSnapshot(d)))
      .then((snaps) => { if (live) setRangeArrivals(snaps.flatMap((s) => s.arrivals ?? [])) })
      .catch(() => { if (live) setLoadError(true) })
    return () => { live = false }
  }, [date, until, refreshKey])

  const setQuery = (next: { tab?: Tab; date?: string; until?: string }) => {
    const p = new URLSearchParams(params)
    if (next.tab) {
      p.set("tab", next.tab)
      p.delete("view")
    }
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
  const listed = tab === "arrivals"
    ? arrivalsOf(rows.arrivals, rows["in-house"], date, until, view)
    : rows[tab]
  const shown = filterRows(listed, filters)
  const counts = TABS.map((x) => rows[x.id].length).join()
  useEffect(() => {
    if (snap)
      showDeskCounts(deskCountsOf(rows.arrivals, rows["in-house"], rows.departures))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, counts])
  const selection = useRowSelection<ReservationRow>(shown, resKey, [tab, date, until, view, filters])
  const headState = selection.state(shown)

  // the ticked guests: what the list shows, one column per fact
  const asTable = (list: ReservationRow[]) => ({
    header: [t("Reservation"), t("Guest"), t("Room"), t("Check-in"), t("Check-out"), t("Nights"),
      t("Adults"), t("Children"), t("Source"), t("Due")],
    rows: list.map((r) => [
      r.name, r.guest_name, r.room ? roomNumber(r.room, snap?.rooms ?? []) : "", r.check_in_date, r.check_out_date,
      r.nights, r.adults, r.children ?? 0, sourceOf(r),
      Number(r.balance_due ?? 0),
    ]),
  })
  function exportRows(list: ReservationRow[]) {
    const { header, rows } = asTable(list)
    downloadCsv(`${tab}-${date}`, header, rows)
  }

  // the desk's bulk actions: print the cards, and check in / out together
  // through the same call as one at a time (kamra.api.bulk_stays)
  const mayHandle = STAY_ROLES.some((r) => roles.includes(r))
  const guestOf = (list: ReservationRow[]) => Object.fromEntries(list.map((r) => [r.name, r.guest_name]))
  const bulkStays = async (action: "check_in" | "check_out", list: ReservationRow[]): Promise<BulkOutcome[]> => {
    const guests = guestOf(list)
    const out = await call<{ results: { reservation: string; error?: string }[] }>("kamra.api.bulk_stays", {
      action, reservations: list.map((r) => r.name),
    })
    refresh()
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
      hidden: !mayHandle || tab !== "arrivals" || date !== today || selection.selected.some((r) => r.status !== "Confirmed"),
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

  // Up and Down go through the list, Enter does what the row's main button
  // does, Escape closes Details
  const primary = (row: ReservationRow) => {
    if (tab === "in-house") void openFolio(row.name)
    else if (tab === "departures") setCheckingOut(row.name)
    else if (date === today && row.status === "Confirmed") setCheckingIn(row.name)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || document.querySelector('[role="dialog"]')) return
      if (el?.isContentEditable || (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const next = stepRow(shown.map(resKey), detailsFor, e.key === "ArrowDown" ? 1 : -1)
        if (!next) return
        e.preventDefault()
        openDetails(next)
        document.querySelectorAll(`[data-stay="${CSS.escape(next)}"]`).forEach((row) => row.scrollIntoView({ block: "nearest" }))
      } else if (e.key === "Enter" && !el?.closest("button, a")) {
        const row = shown.find((r) => r.name === detailsFor)
        if (row) primary(row)
      } else if (e.key === "Escape" && detailsFor) closeDetails()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  // the desk's buttons for one row, shared by the cards and the table
  const rowActions = (row: ReservationRow) => (
    <div className="flex justify-end gap-1.5">
      {tab === "arrivals" && date === today && row.status === "Confirmed" && (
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
          title={t("action|Open bill")}
          aria-label={t("action|Open bill")}
          onClick={() => void openFolio(row.name)}
        >
          <Receipt className="size-3.5" aria-hidden />
        </Button>
      )}
    </div>
  )

  // "Deluxe King · 2 nights · Booking.com"
  const about = (row: ReservationRow) => {
    const from = row.company || sourceOf(row)
    return [row.room_type_name, stayNights(row.nights, t, tn), from && t(from)].filter(Boolean).join(" · ")
  }
  /** One fact about a stay, as the table and the cards both show it. */
  const fact = (key: ColumnKey, row: ReservationRow): React.ReactNode => {
    switch (key) {
      case "room":
        return row.room ? roomNumber(row.room, snap?.rooms ?? []) : <span className="text-zinc-400">{t("Unassigned")}</span>
      case "status":
        return <StayStatus status={row.status} vip={!!row.vip} group={!!row.group_booking} />
      case "expected":
        return expected(row, date) || <span className="text-zinc-400">-</span>
      case "out":
        return dayMonth(row.check_out_date)
      case "out_time":
        return row.planned_check_out_time
          ? arrivalTime(row.planned_check_out_time, uiDateLocale(undefined))
          : <span className="text-zinc-400">-</span>
      case "nights":
        return row.nights
      case "due":
        return <Balance row={row} />
    }
  }
  const columns = COLUMNS[tab].filter((k) => !hidden.includes(k))
  const walkIn = canBook ? (
    <Button variant="soft" className="whitespace-nowrap" onClick={() => openBooking({ walkIn: true })}>
      <Plus className="size-4" aria-hidden />
      {t("Walk-in")}
    </Button>
  ) : null
  const filtered = Object.values(filters).some(Boolean)

  return (
    <div className="space-y-4">
      <PageTitle>{t(view ? VIEW_LABEL[view] : TABS.find((x) => x.id === tab)!.label)}</PageTitle>
      {/* beside New booking; on a phone the top bar has no room for both */}
      {actionSlot ? createPortal(<span className="hidden sm:contents">{walkIn}</span>, actionSlot) : null}
      <div className="flex flex-wrap items-center gap-2">
        <ViewSwitch cards={cards} onChange={showCards} />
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
        <FilterButton rows={listed} value={filters} onChange={setFilters} />
        <span className="ms-auto flex items-center gap-2">
          {cards ? null : <DisplayButton tab={tab} rental={rental} hidden={hidden} onChange={hideColumns} iconOnly={!!detailsFor} />}
          <span className="contents sm:hidden">{walkIn}</span>
        </span>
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

      {!snap || (until && !rangeArrivals) ? (
        <div className="rounded-xl border border-zinc-200 bg-white px-4 shadow-sm">
          {loadError ? (
            <LoadFailed onRetry={refresh} />
          ) : (
            <div role="status" aria-label={t("Loading…")} className="divide-y divide-zinc-100">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex items-center gap-3 py-3">
                  <span className="size-8 animate-pulse rounded-full bg-zinc-100" />
                  <span className="h-4 w-1/3 animate-pulse rounded bg-zinc-100" />
                  <span className="ms-auto h-4 w-1/5 animate-pulse rounded bg-zinc-100" />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : shown.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-zinc-200 bg-white px-4 py-10 text-center text-sm text-zinc-500 shadow-sm">
          <p>
            {filtered
              ? t("No guests match these filters.")
              : view === "vip"
                ? t("No VIP arrivals on this day.")
                : view === "late"
                  ? t("No late arrivals on this day.")
                  : tab === "arrivals"
                    ? t("No arrivals on this day.")
                    : tab === "departures"
                      ? t("No departures on this day.")
                      : t("Nobody is in house.")}
          </p>
          {tab === "arrivals" && !filtered && canBook ? (
            <Button variant="outline" onClick={() => openBooking({ date })}>
              <Plus className="size-4" aria-hidden />
              {t("New booking")}
            </Button>
          ) : null}
        </div>
      ) : (
      <>
      {loadError ? <LoadFailed onRetry={refresh} /> : null}
      {cards ? (
        <div className="@container hidden sm:block">
          <ul className="grid gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
            {shown.map((row) => (
              <li
                key={row.name}
                data-stay={row.name}
                className={cn(
                  "flex cursor-pointer flex-col gap-3 rounded-xl border bg-white p-4 text-sm shadow-sm",
                  detailsFor === row.name ? "border-brand-600 ring-1 ring-brand-600" : "border-zinc-200 hover:border-zinc-300",
                )}
                onClick={() => openDetails(row.name)}
              >
                <div className="flex items-start gap-3">
                  <Avatar name={row.guest_name} className="size-10" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-zinc-900">{row.guest_name}</div>
                    <div className="truncate text-xs text-zinc-500">{about(row)}</div>
                  </div>
                  <span onClick={(e) => e.stopPropagation()}>
                    <SelectBox
                      checked={selection.isSelected(row)}
                      onChange={() => selection.toggle(row)}
                      label={t("Select {name}", { name: row.guest_name })}
                    />
                  </span>
                </div>
                <StayStatus status={row.status} vip={!!row.vip} group={!!row.group_booking} />
                <dl className="grid grid-cols-[auto_1fr_auto] gap-4">
                  {COLUMNS[tab].filter((k) => k !== "status" && k !== "nights").map((k) => (
                    <div key={k} className="min-w-0">
                      <dt className="truncate text-xs text-zinc-500">{t(columnLabel(k, rental))}</dt>
                      <dd className="mt-0.5 truncate tabular-nums text-zinc-800">{fact(k, row)}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-auto" onClick={(e) => e.stopPropagation()}>{rowActions(row)}</div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={cn("overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm", cards && "sm:hidden")}>
          {/* phones: one card per guest, so the actions never hide behind a sideways scroll */}
          <ul className="divide-y divide-zinc-100 sm:hidden">
            {shown.map((row) => (
              <li
                key={row.name}
                data-stay={row.name}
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
                    {tab === "arrivals" ? <StayStatus status={row.status} vip={!!row.vip} group={!!row.group_booking} /> : null}
                    <Balance row={row} quiet />
                  </div>
                </div>
                <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                  {rowActions(row)}
                </div>
              </li>
            ))}
          </ul>
          {/* with Details open its buttons take over from the last column; with
              little room GIVES_WAY goes too */}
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
                  <th className="px-3 py-2.5 text-start @xl:px-4">{t("Guest")}</th>
                  {columns.map((k) => (
                    <th key={k} className={cn("px-2 py-2.5 @xl:px-3", k === "due" ? "text-end" : "text-start", GIVES_WAY[k])}>
                      {t(columnLabel(k, rental))}
                    </th>
                  ))}
                  {detailsFor ? null : <th className="px-4 py-2.5 text-end">{t("Actions")}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {shown.map((row) => (
                  <tr
                    key={row.name}
                    data-stay={row.name}
                    aria-selected={detailsFor === row.name}
                    className={cn("cursor-pointer", detailsFor === row.name ? "bg-brand-50" : "hover:bg-zinc-50")}
                    onClick={() => openDetails(row.name)}
                  >
                    <td
                      className={cn("border-s-2 py-2.5 ps-3.5", detailsFor === row.name ? "border-brand-600" : "border-transparent")}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <SelectBox
                        checked={selection.isSelected(row)}
                        onChange={() => selection.toggle(row)}
                        label={t("Select {name}", { name: row.guest_name })}
                      />
                    </td>
                    {/* takes the room the other columns leave, and cuts its text there */}
                    <td className="w-full max-w-0 min-w-40 px-3 py-2.5 @xl:px-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={row.guest_name} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-zinc-900">{row.guest_name}</div>
                          <div className="truncate text-xs text-zinc-500" title={about(row)}>{about(row)}</div>
                        </div>
                      </div>
                    </td>
                    {columns.map((k) => (
                      <td
                        key={k}
                        className={cn("whitespace-nowrap px-2 py-2.5 tabular-nums text-zinc-600 @xl:px-3",
                          k === "due" && "text-end", GIVES_WAY[k])}
                      >
                        {fact(k, row)}
                      </td>
                    ))}
                    {detailsFor ? null : (
                      <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                        {rowActions(row)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      </div>
      </>
      )}

      {checkingIn && (
        <CheckInDialog
          reservation={checkingIn}
          onClose={() => {
            setCheckingIn(null)
            refresh()
          }}
          onDone={() => {
            setCheckingIn(null)
            refresh()
          }}
        />
      )}
      {checkingOut && (
        <CheckOutDialog
          reservation={checkingOut}
          onClose={() => {
            setCheckingOut(null)
            refresh()
          }}
          onDone={() => {
            setCheckingOut(null)
            refresh()
          }}
          onOpenReservation={(name) => setCheckingOut(name)}
        />
      )}
    </div>
  )
}
