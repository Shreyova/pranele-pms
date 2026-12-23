/*  Availability by room type for 14 days: how many are left each night and
    at what rate. A click on a night starts a booking there. */

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"
import { createPortal } from "react-dom"
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { Link } from "react-router-dom"
import { getCalendar, type CalendarData, type CalendarRow } from "../lib/api"
import { useAuth } from "../lib/auth"
import { level, nextSpot, type Level } from "../lib/availabilityGrid"
import { cur, fmtAmount, moneyLocale } from "../lib/money"
import { useRental } from "../lib/rental"
import { shiftDate, todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"
import { uiDateLocale, useT } from "../lib/i18n"
import { Button } from "./ui/button"
import { LoadFailedBanner } from "./ui/load-failed"
import { PageTitle } from "./ui/page-title"
import { PAGE_ACTION_SLOT } from "./ui/row-selection"

const DAYS = 14

const TONE: Record<Level, string> = {
  none: "bg-rose-50 text-rose-700",
  few: "bg-amber-50 text-amber-800",
  plenty: "bg-white text-zinc-700",
}
const LEGEND: { id: Level; label: string }[] = [
  { id: "plenty", label: "Plenty" },
  { id: "few", label: "Few left" },
  { id: "none", label: "Sold out" },
]

const at = (iso: string) => new Date(iso + "T00:00:00")
const isWeekend = (iso: string) => [0, 6].includes(at(iso).getDay())

/** A nightly rate short enough for a cell: no ".00". */
const rate = (n: number) =>
  Number.isInteger(n) ? n.toLocaleString(moneyLocale(), { maximumFractionDigits: 0 }) : fmtAmount(n)

function rangeLabel(dates: string[]) {
  if (!dates.length) return ""
  const from = at(dates[0]), to = at(dates[dates.length - 1])
  const year = from.getFullYear() !== to.getFullYear()
  const fmt = (d: Date) =>
    d.toLocaleDateString(uiDateLocale(moneyLocale()), {
      day: "numeric",
      month: "short",
      ...(year ? { year: "numeric" } : {}),
    })
  return `${fmt(from)} - ${fmt(to)}`
}

export function CalendarView(props: {
  onPick?: (roomType: string, date: string) => void
  onWalkIn?: () => void
  refreshKey: number
}) {
  const { t } = useT()
  const rental = useRental()
  const { allowed } = useAuth()
  const [data, setData] = useState<CalendarData | null>(null)
  const [start, setStart] = useState(() => todayPlus(0))
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setActionSlot(document.getElementById(PAGE_ACTION_SLOT)), [])
  const picker = useRef<HTMLInputElement>(null)
  const today = todayPlus(0)

  useEffect(() => {
    let current = true
    setLoading(true)
    getCalendar(DAYS, start)
      .then((d) => {
        if (!current) return
        setData(d)
        setFailed(false)
      })
      .catch(() => current && setFailed(true))
      .finally(() => current && setLoading(false))
    return () => {
      current = false
    }
  }, [props.refreshKey, start, retry])

  const move = (days: number) => setStart((s) => shiftDate(s, days) || today)
  const openPicker = () => {
    const el = picker.current
    if (!el) return
    try {
      el.showPicker()
    } catch {
      el.focus() // an older browser: type the date instead
    }
  }

  const walkIn = props.onWalkIn && !rental ? (
    <Button variant="soft" className="whitespace-nowrap" onClick={props.onWalkIn}>
      <Plus className="size-4" aria-hidden />
      {t("Walk-in")}
    </Button>
  ) : null

  return (
    <div className="min-w-0 space-y-4">
      <PageTitle>{t("Calendar")}</PageTitle>
      {actionSlot ? createPortal(<span className="hidden sm:contents">{walkIn}</span>, actionSlot) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" className="h-9 max-lg:h-11" onClick={() => move(-DAYS)}>
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
          {t("Previous 14 days")}
        </Button>
        <Button variant="outline" className="h-9 max-lg:h-11" disabled={start === today} onClick={() => setStart(today)}>
          {t("Today")}
        </Button>
        <span className="relative">
          <Button variant="outline" className="h-9 max-lg:h-11" onClick={openPicker}>
            <CalendarDays className="size-4" aria-hidden />
            {t("Jump to date")}
          </Button>
          {/* the browser's own date picker opens from here */}
          <input ref={picker} type="date" tabIndex={-1} aria-label={t("Jump to date")} value={start}
            onChange={(e) => e.target.value && setStart(e.target.value)}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-9 opacity-0 focus:pointer-events-auto focus:bg-white focus:opacity-100" />
        </span>
        <Button variant="outline" className="h-9 max-lg:h-11" onClick={() => move(DAYS)}>
          {t("Next 14 days")}
          <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
        </Button>
        {data && (
          <span className="ms-auto text-sm font-medium tabular-nums text-zinc-600 max-sm:ms-0"><bdi dir="ltr">{rangeLabel(data.dates)}</bdi></span>
        )}
        <span className="contents sm:hidden">{walkIn}</span>
      </div>

      {failed && <LoadFailedBanner error="Could not load availability." onRetry={() => setRetry((n) => n + 1)} />}

      {!data ? (
        !failed && (
          <div aria-busy="true" aria-label={t("Loading…")} className="space-y-2 rounded-xl border border-zinc-200 p-3">
            {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-zinc-100" />)}
          </div>
        )
      ) : data.room_types.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500">
          {rental ? t("No units yet") : t("No room types yet")}
          {allowed("Room Type", "create", ["Hotel Admin", "System Manager", "Administrator"]) ? (
            <>
              {" · "}
              <Link to={rental ? "/rooms" : "/room-types"} className="font-medium text-brand-700 hover:underline">
                {t("Set up in Settings")}
              </Link>
            </>
          ) : null}
        </p>
      ) : (
        <>
          <Grid data={data} today={today} rental={rental} loading={loading} onPick={props.onPick} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
            {LEGEND.map((l) => (
              <span key={l.id} className="inline-flex items-center gap-1.5">
                <span className={cn("size-3 rounded border border-zinc-300", TONE[l.id])} aria-hidden />
                {t(l.label)}
              </span>
            ))}
            <span>{t("Prices are for one night, 2 adults.")}</span>
            {props.onPick && <span className="ms-auto max-sm:ms-0">{t("Click a cell to start a booking")}</span>}
          </div>
        </>
      )}
    </div>
  )
}

function Grid({ data, today, rental, loading, onPick }: {
  data: CalendarData
  today: string
  rental: boolean
  loading: boolean
  onPick?: (roomType: string, date: string) => void
}) {
  const { t } = useT()
  const table = useRef<HTMLTableElement>(null)
  // one cell takes Tab; the arrow keys move between them
  const [spot, setSpot] = useState({ row: 0, col: 0 })
  const rows = data.room_types.length, cols = data.dates.length
  const tab = { row: Math.min(spot.row, rows - 1), col: Math.min(spot.col, cols - 1) }
  const wash = (d: string) => (d === today ? "bg-brand-50" : isWeekend(d) ? "bg-zinc-50" : "")

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const next = nextSpot(e.key, tab, rows, cols, document.documentElement.dir === "rtl")
    if (!next) return
    e.preventDefault()
    setSpot(next)
    table.current?.querySelector<HTMLElement>(`[data-spot="${next.row}-${next.col}"]`)?.focus()
  }

  const cell = (rt: CalendarRow, c: CalendarRow["cells"][number], row: number, col: number) => {
    const lv = level(c.available, rt.total_rooms)
    // a night already gone can't be booked, nor one with nothing left
    const pick = onPick && lv !== "none" && c.date >= today ? onPick : undefined
    const label = t("{v0} · {v1} · {v2} left · {v3}{v4}", {
      v0: rt.room_type_name,
      v1: at(c.date).toLocaleDateString(uiDateLocale(moneyLocale()), { weekday: "short", day: "numeric", month: "short" }),
      v2: String(c.available),
      v3: cur(),
      v4: fmtAmount(c.rate),
    })
    return (
      <td key={c.date} className={cn("p-0.5", wash(c.date))}>
        <button
          type="button"
          data-spot={`${row}-${col}`}
          tabIndex={row === tab.row && col === tab.col ? 0 : -1}
          aria-disabled={!pick}
          title={label}
          aria-label={label}
          onFocus={() => setSpot({ row, col })}
          onClick={() => pick?.(rt.room_type, c.date)}
          className={cn(
            "w-full rounded-lg border border-zinc-200 px-1 py-2 text-center transition-colors",
            "focus-visible:outline-2 focus-visible:outline-brand-600",
            pick ? "hover:border-brand-600" : "cursor-not-allowed",
            c.date < today && "opacity-50",
            TONE[lv],
          )}
        >
          <span className="block text-base font-semibold leading-none tabular-nums">{c.available}</span>
          <span className="mt-1 block whitespace-nowrap text-xs leading-none tabular-nums">{cur()}{rate(c.rate)}</span>
        </button>
      </td>
    )
  }

  return (
    <div aria-busy={loading}
      className={cn("overflow-x-auto rounded-xl border border-zinc-200 bg-white transition-opacity", loading && "opacity-60")}>
      <table ref={table} onKeyDown={onKeyDown} className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th scope="col" className="sticky start-0 z-10 bg-white px-3 text-start text-xs font-medium text-zinc-500">
              {rental ? t("Unit type") : t("Room type")}
            </th>
            {data.dates.map((d) => (
              <th key={d} scope="col" aria-current={d === today ? "date" : undefined}
                className={cn("min-w-14 px-1 py-2 text-center text-xs font-medium", wash(d),
                  d === today ? "text-brand-700" : "text-zinc-500")}>
                <div>{at(d).toLocaleDateString(uiDateLocale(moneyLocale()), { weekday: "short" })}</div>
                <div className="text-sm font-semibold">{at(d).getDate()}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.room_types.map((rt, row) => (
            <tr key={rt.room_type}>
              <th scope="row"
                className="sticky start-0 z-10 max-w-40 bg-white px-3 py-1 text-start font-medium text-zinc-900 max-sm:max-w-28">
                {rt.room_type_name}
                <span className="ms-1 whitespace-nowrap text-xs font-normal text-zinc-400">×{rt.total_rooms}</span>
              </th>
              {rt.cells.map((c, col) => cell(rt, c, row, col))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
