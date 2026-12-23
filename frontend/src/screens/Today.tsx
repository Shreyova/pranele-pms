import { useCallback, useEffect, useLayoutEffect, useState } from "react"
import { createPortal } from "react-dom"
import {
  BedDouble,
  Check,
  ChevronRight,
  LogIn,
  LogOut,
  Users,
  Wallet,
  ListChecks,
  Lock,
  PieChart,
  SlidersHorizontal,
  X,
  CalendarPlus,
  CalendarX,
  UserX,
  Ellipsis,
  Plus,
} from "lucide-react"
import { Link, useNavigate, useLocation, useOutletContext } from "react-router-dom"
import {
  call,
  getCurrentProperty,
  getSnapshot,
  setHousekeepingStatus,
  type ReservationRow,
  type RoomRow,
  type Snapshot,
} from "../lib/api"
import { PageTitle } from "../components/ui/page-title"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card"
import { StatCard } from "../components/ui/stat-card"
import { Avatar } from "../components/ui/avatar"
import { RoomMediaButton } from "../components/HkMedia"
import { cn } from "../lib/utils"
import type { ShellContext } from "../AppShell"
import CheckInDialog from "../components/CheckInDialog"
import NoShowDialog from "../components/NoShowDialog"
import NeedsYouNow from "../components/NeedsYouNow"
import LoadFailed from "../components/ui/load-failed"
import { PAGE_ACTION_SLOT } from "../components/ui/row-selection"
import { serverError } from "../lib/resource"
import { cur, fmtAmount } from "../lib/money"
import { useAuth } from "../lib/auth"
import { overstays } from "../lib/needsYou"
import { roomLabel } from "../lib/roomLabel"
import { stayNights } from "../lib/stayNights"
import { roomsReady } from "../lib/roomsReady"
import { arrivalTime } from "../lib/timeChoices"
import { useT, t as translate, uiDateLocale } from "../lib/i18n"
import CheckOutDialog from "../components/CheckOutDialog"
import RoomDrawer, { type RoomTab } from "../components/RoomDrawer"
import RoomChangeDialog from "../components/RoomChangeDialog"
import CustomizeToday from "../components/CustomizeToday"
import OccupancyCard from "../components/OccupancyCard"
import TodayChecks from "../components/TodayChecks"
import OpenTasksCard from "../components/OpenTasksCard"
import {
  cachedLayout,
  DEFAULT_TODAY_LAYOUT,
  getTodayLayout,
  type TodayLayout,
  type TodayLayoutInfo,
  type WidgetId,
} from "../lib/rooms"
import { HK_BADGE, HK_DOT, HK_HOVER, HK_TILE, HK_TONE } from "../lib/hkTone"

// the menu's status buttons, in the board's colours and workflow order
const HK_CHOICES: { status: RoomRow["housekeeping_status"]; label: string; tone: string }[] = [
  { status: "Dirty", label: "Dirty", tone: cn(HK_TONE.Dirty, HK_HOVER.Dirty) },
  { status: "Clean", label: "Clean", tone: cn(HK_TONE.Clean, HK_HOVER.Clean) },
  { status: "Inspected", label: "Inspected", tone: cn(HK_TONE.Inspected, HK_HOVER.Inspected) },
  { status: "Out of Order", label: "Out of order", tone: cn(HK_TONE["Out of Order"], HK_HOVER["Out of Order"]) },
]

const hkTone: Record<RoomRow["housekeeping_status"], string> = HK_TILE

const inr0 = (n: number) =>
  fmtAmount(n)

/** Paid / due / unpaid at a glance - the folio is the source of truth,
 * this chip just saves the trip to Billing. */
function PaymentChip({ row }: { row: ReservationRow }) {
  const { t } = useT()
  const paid = Number(row.paid_total ?? 0)
  const due = Number(row.balance_due ?? 0)
  if (due <= 0 && paid > 0) return <Badge tone="green">{t("Paid")}</Badge>
  if (paid > 0)
    return (
      <Badge tone="amber">
        {cur()}
        {inr0(due)} {t("due")}
      </Badge>
    )
  if (due > 0) return <Badge tone="zinc">{t("Unpaid")}</Badge>
  return null
}

/** Email the guest their self check-in link from the arrivals list. */
function EmailCheckinLink({ reservation }: { reservation: string }) {
  const { t } = useT()
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle")
  const [why, setWhy] = useState("")
  const reasons: Record<string, string> = {
    guest_has_no_email: t("This guest has no email address. Add one on the booking."),
    no_email_account: t("Email is not set up for this site yet."),
  }
  return (
    <button
      type="button"
      className={MENU_ITEM}
      disabled={state === "sending" || state === "sent"}
      title={why || t("Email the self check-in link to the guest")}
      onClick={async () => {
        setState("sending")
        try {
          const out = await call<{ sent: boolean; reason?: string | null }>(
            "kamra.api.send_precheckin_link",
            { reservation, channel: "Email" },
          )
          setState(out.sent ? "sent" : "failed")
          setWhy(out.sent ? "" : reasons[out.reason ?? ""] ?? t("The email could not be sent."))
        } catch (err) {
          setState("failed")
          setWhy(serverError(err))
        }
      }}
    >
      {state === "sending"
        ? t("Sending…")
        : state === "sent"
          ? t("check-in link emailed")
          : state === "failed"
            ? t("email failed")
            : t("email check-in link")}
    </button>
  )
}

function SourceBadge({ row }: { row: ReservationRow }) {
  const { t } = useT()
  if (row.source === "AI Agent") return <Badge tone="brand">{t("AI Agent")}</Badge>
  if (row.source === "OTA")
    return <Badge tone="indigo">{row.channel || t("OTA")}</Badge>
  return <Badge tone="zinc">{t(row.source)}</Badge>
}

/** One of the day's four numbers: the figure, a quiet line, and a chip for
 *  what still needs doing. */
function DayCard({ tint, icon, label, value, sub, chip, to }: {
  tint: string
  icon: React.ReactNode
  label: string
  value: React.ReactNode
  sub?: string
  chip?: string
  to: string
}) {
  return (
    <Link to={to} className={cn("flex min-w-0 flex-col gap-1 rounded-xl p-4 transition-shadow hover:shadow-md", tint)}>
      <span className="flex items-center gap-2 text-[13px] font-medium text-zinc-600">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className="truncate text-xl font-semibold tracking-tight tabular-nums @md:text-2xl @3xl:text-3xl text-zinc-900">{value}</span>
      {sub ? <span className="text-xs text-zinc-600">{sub}</span> : null}
      {chip ? (
        <span className="mt-auto self-start rounded-full bg-white/70 px-2 py-0.5 text-xs font-medium text-zinc-700">{chip}</span>
      ) : null}
    </Link>
  )
}

/** A smaller figure: money, or the month so far. */
function MoneyTile({ label, value, to, tone }: { label: string; value: string; to: string; tone?: string }) {
  return (
    <Link
      to={to}
      className="rounded-lg border border-zinc-200 bg-white px-3 py-2 transition-colors hover:border-brand-300"
    >
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className={cn("text-sm font-semibold tabular-nums", tone ?? "text-zinc-900")}>{value}</div>
    </Link>
  )
}

const MENU_ITEM = "block w-full px-3 py-2 text-start text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"

/** What the desk does now and then for one stay, behind a "..." button. */
function RowMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])
  return (
    <div className="relative shrink-0">
      <button type="button" aria-label={label} title={label} aria-expanded={open}
        className="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
        onClick={() => setOpen((o) => !o)}>
        <Ellipsis className="size-4" aria-hidden />
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-30" aria-hidden onClick={() => setOpen(false)} />
          <div className="absolute end-0 top-full z-40 mt-1 w-60 overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-lg">
            {children}
          </div>
        </>
      ) : null}
    </div>
  )
}

/** Copy the guest's self check-in link, saying who to send it to. */
function CopyCheckinLink({ row }: { row: ReservationRow }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className={MENU_ITEM}
      onClick={() => {
        void navigator.clipboard.writeText(`${window.location.origin}/checkin/${row.precheckin_token}`)
          .then(() => setCopied(true))
      }}
      title={
        (row.contact_preference === "Booker" && row.booked_by_name
          ? t("Copy the self check-in link - send to the booker, {name}{phone}", {
              name: row.booked_by_name,
              phone: row.booked_by_phone ? ` (${row.booked_by_phone})` : "",
            })
          : row.contact_preference === "Both" && row.booked_by_name
            ? t("Copy the self check-in link - send to the guest and the booker ({name})", {
                name: row.booked_by_name,
              })
            : t("Copy the self check-in link - send to the guest"))
      }
    >
      {copied ? t("Copied") : t("copy check-in link")}
    </button>
  )
}

function ReservationList(props: {
  rows: ReservationRow[]
  rooms: RoomRow[]
  empty: string
  action: (row: ReservationRow) => React.ReactNode
  /** pick stays for a bulk action (BulkStays) */
  selected?: string[]
  onToggle?: (name: string) => void
  /** more for one stay, behind the "..." button */
  more?: (row: ReservationRow) => React.ReactNode
  onOpen: (row: ReservationRow) => void
}) {
  const { t, tn } = useT()
  if (props.rows.length === 0) {
    return <p className="px-1 py-3 text-sm text-zinc-400">{translate(props.empty)}</p>
  }
  return (
    <ul className="divide-y divide-zinc-100">
      {props.rows.map((row) => (
        <li key={row.name} className="flex items-center gap-3 py-2.5">
          {props.onToggle && (
            <input type="checkbox" className="size-4 shrink-0 accent-brand-600"
              checked={props.selected?.includes(row.name) ?? false}
              onChange={() => props.onToggle?.(row.name)}
              aria-label={t("Select {name}", { name: row.guest_name })} />
          )}
          <button type="button" className="group flex min-w-0 flex-1 items-center gap-3 text-start"
            onClick={() => props.onOpen(row)}>
            <Avatar name={row.guest_name} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate text-sm font-medium group-hover:text-brand-700">{row.guest_name}</span>
                {row.vip ? <Badge tone="indigo">{t("VIP")}</Badge> : null}
                {row.precheckin_status === "Submitted" && <Badge tone="green">{t("Pre-checked-in")}</Badge>}
                <PaymentChip row={row} />
              </span>
              <span className="mt-0.5 block text-xs text-zinc-500">
                {[
                  row.room ? roomLabel(row.room, props.rooms, t) : t("Unassigned"),
                  stayNights(row.nights, t, tn),
                  row.status === "Confirmed" && row.late_arrival ? t("Late") : "",
                  row.status === "Confirmed" && row.eta ? arrivalTime(row.eta, uiDateLocale(undefined)) : "",
                ].filter(Boolean).join(" · ")}
              </span>
            </span>
          </button>
          {props.more ? <RowMenu label={t("More for {name}", { name: row.guest_name })}>{props.more(row)}</RowMenu> : null}
          {props.action(row)}
        </li>
      ))}
    </ul>
  )
}

type BulkAction = "check_in" | "check_out" | "cancel"
type BulkResult = { reservation: string; done?: number; error?: string }

/** A ReservationList whose stays can be picked and checked in, checked out
 *  or cancelled together. Each stay goes through the same server call as
 *  one at a time (kamra.api.bulk_stays); one that fails is listed with why
 *  and the rest still go through. */
function BulkStays(props: Omit<React.ComponentProps<typeof ReservationList>, "selected" | "onToggle"> & {
  actions: { key: BulkAction; label: string; confirm?: string }[]
  onDone: () => void
  /** tick boxes are shown (the card's Select button) */
  picking: boolean
}) {
  const { t } = useT()
  const [picked, setPicked] = useState<string[]>([])
  const [confirming, setConfirming] = useState<BulkAction | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<(BulkResult & { guest: string })[] | null>(null)
  const live = (props.picking ? picked : []).filter((n) => props.rows.some((r) => r.name === n))
  const toggle = (n: string) =>
    setPicked((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]))

  async function run(action: BulkAction) {
    const guests = Object.fromEntries(props.rows.map((r) => [r.name, r.guest_name]))
    setBusy(true)
    setError(null)
    try {
      const out = await call<{ results: BulkResult[] }>("kamra.api.bulk_stays", {
        action, reservations: live,
      })
      setResults(out.results.map((r) => ({ ...r, guest: guests[r.reservation] ?? r.reservation })))
      setPicked([])
      props.onDone()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  return (
    <>
      {props.picking && (
        <label className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
          <input type="checkbox" className="size-4 accent-brand-600"
            checked={live.length === props.rows.length}
            onChange={() => setPicked(live.length === props.rows.length ? [] : props.rows.map((r) => r.name))} />
          {t("Select all")}
        </label>
      )}
      {live.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 px-2 py-1.5 text-sm">
          <span className="font-medium">{t("{n} selected", { n: live.length })}</span>
          {props.actions.map((a) => confirming === a.key ? (
            <span key={a.key} className="flex items-center gap-1.5">
              <span>{a.confirm}</span>
              <Button disabled={busy} onClick={() => void run(a.key)}>{busy ? t("Working…") : t("Yes")}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>{t("No")}</Button>
            </span>
          ) : (
            <Button key={a.key} variant="outline" disabled={busy}
              onClick={() => (a.confirm ? setConfirming(a.key) : void run(a.key))}>
              {busy ? t("Working…") : a.label}
            </Button>
          ))}
          <Button variant="ghost" disabled={busy} onClick={() => setPicked([])}>{t("Clear")}</Button>
        </div>
      )}
      {error && <p className="mb-2 text-sm text-rose-600">{translate(error)}</p>}
      {results && (
        <div className="mb-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm">
          <ul className="space-y-0.5">
            {results.map((r) => (
              <li key={r.reservation} className="flex gap-2">
                <span className="font-medium">{r.guest}</span>
                {r.error
                  ? <span className="text-rose-700">{translate(r.error)}</span>
                  : <span className="text-emerald-700">{t("Done")}</span>}
              </li>
            ))}
          </ul>
          <button className="mt-1 text-xs font-medium text-brand-700 hover:underline" onClick={() => setResults(null)}>
            {t("Dismiss")}
          </button>
        </div>
      )}
      <ReservationList {...props} selected={live} onToggle={props.picking ? toggle : undefined} />
    </>
  )
}

// Rooms saved without a floor still need a row on the board, or they
// silently vanish from Today. They group under this key.
const NO_FLOOR = "__none__"

function ordinalFloor(
  f: string,
  t: (s: string, vars?: Record<string, string | number>) => string,
  lang: string,
) {
  if (f === NO_FLOOR) return t("Unassigned floor")
  const n = Number(f)
  // a named floor ("Garden wing", "Mezzanine") shows as the hotel wrote it
  if (Number.isNaN(n)) return f
  // English ordinals ("1st") only read right in English
  if (!lang.startsWith("en")) return t("{n} Floor", { n })
  const s = ["th", "st", "nd", "rd"]
  const v = n % 100
  return t("{n}{ord} Floor", { n, ord: s[(v - 20) % 10] || s[v] || s[0] })
}

function relDay(
  dateStr: string,
  t: (s: string, vars?: Record<string, string | number>) => string,
  today?: string,
) {
  const base = today ? new Date(today + "T00:00:00") : new Date()
  const d = Math.round(
    (new Date(dateStr + "T00:00:00").getTime() - base.getTime()) / 86_400_000,
  )
  if (d <= 0) return t("Today")
  if (d === 1) return t("Tomorrow")
  return t("In {n} days", { n: d })
}

function InHouseTable({
  rows,
  rooms,
  today,
}: {
  rows: ReservationRow[]
  rooms: RoomRow[]
  today?: string
}) {
  const { t, tn } = useT()
  const navigate = useNavigate()
  if (!rows.length) {
    return (
      <p className="px-1 py-3 text-sm text-zinc-400">
        {t("Nobody is checked in right now.")}
      </p>
    )
  }
  return (
    <>
    {/* phones: one card per guest, nothing to scroll sideways */}
    <ul className="divide-y divide-zinc-100 sm:hidden">
      {rows.map((row) => {
        const due = Number(row.balance_due ?? 0)
        return (
          <li key={row.name}>
            <button
              type="button"
              onClick={() => navigate(`/grc/${row.name}`)}
              className="flex w-full items-center gap-3 py-3 text-start"
            >
              <Avatar name={row.guest_name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-zinc-800">{row.guest_name}</span>
                <span className="block text-xs text-zinc-500">
                  {row.room ? roomLabel(row.room, rooms, t) : t("No room yet")}
                  {" · "}
                  {t("Leaves {when}", { when: relDay(row.check_out_date, t, today) })}
                </span>
              </span>
              {due > 0 ? (
                <span className="shrink-0 tabular-nums text-sm text-amber-700">
                  {cur()}
                  {inr0(due)} {t("Due")}
                </span>
              ) : (
                <span className="shrink-0 tabular-nums text-sm text-zinc-400">{cur()}0</span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-start text-xs font-medium uppercase tracking-wider text-zinc-400">
            <th className="pb-2 ps-1 font-medium">{t("Guest")}</th>
            <th className="pb-2 font-medium">{t("Room")}</th>
            <th className="pb-2 font-medium">{t("Source")}</th>
            <th className="pb-2 font-medium">{t("Balance")}</th>
            <th className="pb-2 font-medium">{t("Stay")}</th>
            <th className="pb-2 pe-1 text-end font-medium">{t("Check-out")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((row) => {
            const due = Number(row.balance_due ?? 0)
            return (
              <tr
                key={row.name}
                onClick={() => navigate(`/grc/${row.name}`)}
                className="cursor-pointer hover:bg-zinc-50/70"
              >
                <td className="py-2.5 ps-1">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={row.guest_name} />
                    <span className="font-medium text-zinc-800">
                      {row.guest_name}
                    </span>
                  </div>
                </td>
                <td className="py-2.5 tabular-nums text-zinc-600">
                  {row.room ? roomLabel(row.room, rooms, t) : t("No room yet")}
                </td>
                <td className="py-2.5">
                  <SourceBadge row={row} />
                </td>
                <td className="py-2.5">
                  {due > 0 ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums text-zinc-700">
                      {cur()}
                      {inr0(due)}
                      <Badge tone="amber">{t("Due")}</Badge>
                    </span>
                  ) : (
                    <span className="tabular-nums text-zinc-400">{cur()}0</span>
                  )}
                </td>
                <td className="py-2.5 text-zinc-500">
                  {stayNights(row.nights, t, tn)} ·{" "}
                  {tn(row.adults, "{n} adult", "{n} adults")}
                </td>
                <td className="py-2.5 pe-1 text-end">
                  <div className="tabular-nums text-zinc-600">
                    {row.check_out_date}
                  </div>
                  <div className="text-xs text-zinc-400">
                    {relDay(row.check_out_date, t, today)}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    </>
  )
}

export default function Today() {
  const { t, tn, lang } = useT()
  const { refreshKey, openDetails, openBooking, canBook, mode } = useOutletContext<ShellContext>()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setActionSlot(document.getElementById(PAGE_ACTION_SLOT)), [])
  const [picking, setPicking] = useState<"arrivals" | "departures" | null>(null)
  const [snap, setSnap] = useState<Snapshot | null>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [kpi, setKpi] = useState<any>(null)
  const [kpiFailed, setKpiFailed] = useState(false)
  // revenue and occupancy only when the server sent them (it leaves them
  // out for the front desk: kamra.dashboards.FIGURE_ROLES)
  const figures = !!kpi && !kpi.figures_hidden
  const [busy, setBusy] = useState<string | null>(null)
  const [checkingIn, setCheckingIn] = useState<string | null>(null)
  const [markingNoShow, setMarkingNoShow] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [floor, setFloor] = useState("All")
  // the widget layout: last one seen paints first, the server copy wins
  const [layout, setLayout] = useState<TodayLayout>(
    () => cachedLayout() ?? DEFAULT_TODAY_LAYOUT,
  )
  const [layoutInfo, setLayoutInfo] = useState<TodayLayoutInfo | null>(null)
  const [customizing, setCustomizing] = useState(false)
  useEffect(() => {
    getTodayLayout()
      .then((info) => {
        if (info && info.layout) {
          setLayoutInfo(info)
          setLayout(info.layout)
        }
      })
      .catch(() => {
        /* keep the cached / built-in layout */
      })
  }, [])

  const refresh = useCallback(async () => {
    try {
      const [s, k] = await Promise.all([
        getSnapshot(),
        call("kamra.dashboards.property_dashboard", {
          property: getCurrentProperty(),
        }).catch(() => null),
      ])
      setSnap(s)
      setKpi(k)
      setKpiFailed(!k)
      setError(null)
    } catch (e) {
      setError(serverError(e))
    }
  }, [])

  useEffect(() => {
    refresh()
    // 60s when the tab is visible; pause entirely when hidden so hotel
    // Wi‑Fi is not burned by background polls (was 30s always-on).
    let id: ReturnType<typeof setInterval> | null = null
    const arm = () => {
      if (id) clearInterval(id)
      id = null
      if (document.visibilityState === "hidden") return
      id = setInterval(refresh, 60_000)
    }
    const onVis = () => {
      arm()
      if (document.visibilityState === "visible") void refresh()
    }
    arm()
    document.addEventListener("visibilitychange", onVis)
    return () => {
      if (id) clearInterval(id)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [refresh, refreshKey])

  // other screens (tape chart, command palette, a group companion) open
  // the check-out sheet here with navigate("/", { state: { checkout } })
  const location = useLocation()
  const [checkingOut, setCheckingOut] = useState<string | null>(null)
  const [roomMenu, setRoomMenu] = useState<string | null>(null)
  // Out of order takes a room off sale: the first tap asks, the second sets it
  const [confirmOoo, setConfirmOoo] = useState(false)
  useEffect(() => {
    setConfirmOoo(false)
    if (!roomMenu) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setRoomMenu(null) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [roomMenu])
  // the room panel from the Rooms screen, opened over Today
  const [roomPanel, setRoomPanel] = useState<{ room: string; tab?: RoomTab } | null>(null)
  // number is null for a booking that has no room yet
  const [moving, setMoving] = useState<{ res: string; number: string | null } | null>(null)
  const [panelKey, setPanelKey] = useState(0)
  useEffect(() => {
    const res = (location.state as { checkout?: string } | null)?.checkout
    if (res) {
      setCheckingOut(res)
      // a reload must not reopen it
      navigate(".", { replace: true, state: null })
    }
  }, [location.state, navigate])

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key)
    try {
      await fn()
      await refresh()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  // occupied over sellable rooms (out of order left out), from the server;
  // the room snapshot until it answers
  const occNow = kpi?.occupancy_now
  const occupied = occNow
    ? Number(occNow.occupied)
    : snap?.rooms.filter((r) => r.occupancy_status === "Occupied").length
  const sellableN = occNow ? Number(occNow.sellable) : (snap?.rooms.length ?? 0)
  const occupancyPct = sellableN ? Math.round(((occupied ?? 0) / sellableN) * 100) : 0
  const arrivalsN = snap?.arrivals.length ?? 0
  const departuresN = snap?.departures.length ?? 0
  const overdue = snap ? overstays(snap).length : 0
  const inhouseN = snap?.in_house.length ?? 0
  const revenue = Number(kpi?.revenue_today ?? 0)
  // Today's RevPAR (room revenue / rooms). MTD lives on statistics.revpar.
  const revpar = Number(kpi?.revpar ?? kpi?.statistics?.revpar ?? 0)
  const roomRevenueToday = Number(kpi?.room_revenue_today ?? 0)
  const tasksN = Number(kpi?.housekeeping?.open_tasks ?? 0)
  const overdueN = Number(kpi?.housekeeping?.overdue_tasks ?? 0)
  const allRooms = snap?.rooms ?? []
  const floorOf = (r: RoomRow) => (r.floor || "").trim() || NO_FLOOR
  const floors = Array.from(new Set(allRooms.map(floorOf))).sort((a, b) =>
    a === NO_FLOOR ? 1 : b === NO_FLOOR ? -1 : a.localeCompare(b, undefined, { numeric: true }),
  )
  const shownFloors = floor === "All" ? floors : [floor]
  const renderRoom = (room: RoomRow) => {
    const occupied = room.occupancy_status === "Occupied"
    const stay = occupied
      ? (snap?.in_house ?? []).find((r) => r.room === room.name)
      : undefined
    // a guest due in today who already has this room: the tile checks them in
    const arriving = !occupied
      ? (snap?.arrivals ?? []).find((r) => r.room === room.name)
      : undefined
    // held out of service today (Room Blocks): shown as on the full board
    const blocked = !occupied && !!room.block
    const item = "flex w-full items-center px-3 py-2.5 text-start hover:bg-zinc-50"
    const openRoom = (tab?: RoomTab) => {
      setRoomMenu(null)
      setRoomPanel({ room: room.name, tab })
    }
    return (
      <div key={room.name} className="relative">
        <button
          title={
            (stay
              ? t("{guest} · check out or open registration", { guest: stay.guest_name })
              : arriving
                ? t("{guest} arrives today · check in", { guest: arriving.guest_name })
                : blocked
                  ? t("Out of service")
                  : t("Housekeeping: {status} · click to change", {
                    status: t(room.housekeeping_status),
                  }))
          }
          disabled={busy === room.name}
          aria-haspopup="menu"
          aria-expanded={roomMenu === room.name}
          // a click opens the menu, never changes a status by itself: one
          // stray tap used to mark a room Clean or Out of Order
          onClick={() => setRoomMenu((m) => (m === room.name ? null : room.name))}
          className={cn(
            "w-full cursor-pointer rounded-lg border px-2 pb-1.5 pt-2 text-start transition-transform",
            "hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
            occupied
              ? "border-brand-700 bg-brand-700 dark:bg-blue-700 text-white"
              : blocked
                ? hkTone["Out of Order"]
                : hkTone[room.housekeeping_status],
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">{room.room_number}</span>
            {occupied && <BedDouble className="size-3.5" aria-hidden />}
            {arriving && <LogIn className="size-3.5" aria-hidden />}
            {blocked && !arriving && <Lock className="size-3.5" aria-hidden />}
          </div>
          {/* room on the end side for the photo button, so it never covers the label */}
          <div className="mt-0.5 truncate pe-6 text-xs font-medium uppercase tracking-wide opacity-80">
            {occupied
              ? t("Occupied")
              : arriving
                ? t("Arriving")
                : blocked
                  ? t("Out of service")
                  : t(room.housekeeping_status)}
          </div>
          {/* ponytail: glance balance; drawer still has full money */}
          {stay?.balance_due != null && Number(stay.balance_due) > 0 && (
            <div className="mt-0.5 truncate pe-6 text-xs font-semibold tabular-nums">
              {cur()}
              {inr0(stay.balance_due)} {t("due")}
            </div>
          )}
        </button>
        {(occupied || (!blocked && room.housekeeping_status === "Clean")) && (
          <RoomMediaButton room={room.name} />
        )}
        {roomMenu === room.name && (
          <>
            {/* a click anywhere outside closes it; dimmed on a phone */}
            <div className="fixed inset-0 z-30 bg-zinc-900/30 sm:z-10 sm:bg-transparent"
              aria-hidden onClick={() => setRoomMenu(null)} />
            <div
              role="menu"
              aria-label={t("Room {n}", { n: room.room_number })}
              className="fixed inset-x-4 bottom-4 z-40 overflow-hidden rounded-xl border border-zinc-200 bg-white text-base shadow-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:start-0 sm:top-full sm:z-20 sm:mt-1 sm:w-64 sm:rounded-lg sm:text-sm sm:shadow-lg"
            >
              <div className="flex items-start gap-2 border-b border-zinc-100 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-zinc-900">{t("Room {n}", { n: room.room_number })}</span>
                    <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium",
                      occupied ? "border-brand-700 bg-brand-700 dark:bg-blue-700 text-white"
                        : blocked ? hkTone["Out of Order"] : hkTone[room.housekeeping_status])}>
                      {occupied ? t("Occupied") : blocked ? t("Out of service") : t(room.housekeeping_status)}
                    </span>
                  </div>
                  {(stay ?? arriving) && (
                    <p className="mt-0.5 truncate text-xs text-zinc-500">{(stay ?? arriving)!.guest_name}</p>
                  )}
                </div>
                <button className="-me-1 rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                  aria-label={t("Close")} onClick={() => setRoomMenu(null)}>
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              {stay && (
                <div className="py-1">
                  <button role="menuitem" className={cn(item, "font-medium text-zinc-800")}
                    onClick={() => { setRoomMenu(null); setCheckingOut(stay.name) }}>
                    {t("Check out")}
                  </button>
                  <button role="menuitem" className={cn(item, "text-zinc-700")}
                    onClick={() => { setRoomMenu(null); navigate(`/reservations?open=${encodeURIComponent(stay.name)}`) }}>
                    {t("Extend stay")}
                  </button>
                  <button role="menuitem" className={cn(item, "text-zinc-700")} onClick={() => openRoom("billing")}>
                    {t("Bill and payments")}
                  </button>
                  <button role="menuitem" className={cn(item, "text-zinc-700")} onClick={() => openRoom("requests")}>
                    {t("Guest requests")}
                  </button>
                  <button role="menuitem" className={cn(item, "text-zinc-700")} onClick={() => navigate(`/grc/${stay.name}`)}>
                    {t("Registration card")}
                  </button>
                </div>
              )}
              {arriving && (
                <div className="py-1">
                  <button role="menuitem" className={cn(item, "font-medium text-zinc-800")}
                    onClick={() => { setRoomMenu(null); setCheckingIn(arriving.name) }}>
                    {t("Check in")}
                  </button>
                </div>
              )}
              {!occupied && (
                <div className={cn("px-3 pb-3 pt-2", arriving && "border-t border-zinc-100")}>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
                    {t("Housekeeping status")}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {HK_CHOICES.map((c) => {
                      const current = c.status === room.housekeeping_status
                      const asking = c.status === "Out of Order" && confirmOoo
                      return (
                        <button key={c.status} role="menuitemradio" aria-checked={current}
                          disabled={current}
                          className={cn("flex min-h-10 items-center justify-center gap-1 rounded-lg border px-2 text-sm font-medium",
                            c.tone, current && "cursor-default ring-2 ring-zinc-900/70 ring-offset-1",
                            asking && "bg-rose-600 text-white hover:bg-rose-700")}
                          onClick={() => {
                            if (c.status === "Out of Order" && !confirmOoo) {
                              setConfirmOoo(true)
                              return
                            }
                            setRoomMenu(null)
                            void act(room.name, () => setHousekeepingStatus(room.name, c.status))
                          }}>
                          {current && <Check className="size-3.5" aria-hidden />}
                          {asking ? t("Tap again to confirm") : t(c.label)}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              <button role="menuitem" className={cn(item, "justify-between border-t border-zinc-100 text-zinc-700")}
                onClick={() => openRoom()}>
                {t("Room details")}
                <ChevronRight className="size-4 text-zinc-400 rtl:rotate-180" aria-hidden />
              </button>
            </div>
          </>
        )}
      </div>
    )
  }
  // the old Front Desk dashboard's money row, folded into Today
  const outstanding = Number(kpi?.finance?.outstanding ?? 0)
  const moneyTiles: { label: string; value: string; to: string; tone?: string }[] = [
    { label: t("Collected today"), value: `${cur()}${inr0(Number(kpi?.collections_today ?? 0))}`, to: "/cashier/board" },
    { label: t("Outstanding"), value: `${cur()}${inr0(outstanding)}`, to: "/ledgers", tone: outstanding ? "text-amber-700" : undefined },
    { label: t("Open bills"), value: String(kpi?.finance?.open_folios ?? 0), to: "/billing" },
    { label: t("ADR, month to date"), value: `${cur()}${inr0(Number(kpi?.statistics?.adr ?? 0))}`, to: "/dashboard" },
    { label: t("RevPAR, month to date"), value: `${cur()}${inr0(Number(kpi?.statistics?.revpar ?? 0))}`, to: "/dashboard" },
    { label: t("Occupancy, month to date"), value: `${kpi?.statistics?.mtd_occupancy_pct ?? 0}%`, to: "/reports/flash" },
  ]
  const ready = roomsReady(allRooms, snap?.arrivals ?? [])
  const arrived = Math.max(0, Number(kpi?.front_desk?.arrivals ?? 0) - arrivalsN)
  const gone = Math.max(0, Number(kpi?.front_desk?.departures ?? 0) - departuresN)
  const hkRoom = kpi?.housekeeping?.room_status ?? {}
  const hkStats = [
    { label: t("Clean"), value: hkRoom.Clean ?? 0, dot: HK_DOT.Clean },
    { label: t("Dirty"), value: hkRoom.Dirty ?? 0, dot: HK_DOT.Dirty },
    { label: t("Inspected"), value: hkRoom.Inspected ?? 0, dot: HK_DOT.Inspected },
    {
      label: t("Out of Order"),
      value: hkRoom["Out of Order"] ?? 0,
      dot: HK_DOT["Out of Order"],
    },
  ]
  const hh = new Date().getHours()
  const greeting = [
    hh < 12 ? t("Good morning") : hh < 17 ? t("Good afternoon") : t("Good evening"),
    (user ?? "").split(/[\s@]/)[0],
  ].filter(Boolean).join(", ")
  const prettyDate = snap?.date
    ? new Date(snap.date + "T00:00:00").toLocaleDateString(uiDateLocale(undefined), {
        weekday: "long",
        day: "numeric",
        month: "long",
      })
    : ""

  // Today is a set of widgets; each person picks which show and in what
  // order (Customize).
  const widgets: Record<WidgetId, React.ReactNode> = {
    kpis: (
      <div className="@container mb-4">
        <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
          <DayCard
            tint="bg-brand-50"
            icon={<LogIn className="size-4" />}
            label={t("Arriving today")}
            value={arrivalsN + arrived}
            sub={arrived ? t("{n} already checked in", { n: arrived }) : ""}
            chip={ready.arrivalsWaiting
              ? mode === "rental"
                ? tn(ready.arrivalsWaiting, "{n} unit not ready", "{n} units not ready")
                : tn(ready.arrivalsWaiting, "{n} room not ready", "{n} rooms not ready") : ""}
            to="/in-house?tab=arrivals"
          />
          <DayCard
            tint="bg-amber-50"
            icon={<LogOut className="size-4" />}
            label={t("Leaving today")}
            value={departuresN + gone}
            sub={departuresN ? t(mode === "rental" ? "{n} still in the unit" : "{n} still in the room", { n: departuresN }) : gone ? t("{n} already left", { n: gone }) : ""}
            chip={overdue ? t("{n} should have left already", { n: overdue }) : ""}
            to="/in-house?tab=departures"
          />
          {mode === "rental" && figures ? (
            <DayCard
              tint="bg-emerald-50"
              icon={<PieChart className="size-4" />}
              label={t("Occupancy, month to date")}
              value={`${kpi?.statistics?.mtd_occupancy_pct ?? 0}%`}
              to="/reports/flash"
            />
          ) : (
            <DayCard
              tint="bg-emerald-50"
              icon={<BedDouble className="size-4" />}
              label={t("Rooms ready")}
              value={`${ready.ready}/${ready.total}`}
              sub={[
                ready.occupied ? t("{n} occupied", { n: ready.occupied }) : "",
                ready.outOfOrder ? t("{n} out of order", { n: ready.outOfOrder }) : "",
              ].filter(Boolean).join(" · ")}
              chip={ready.dirty ? t("{n} to clean", { n: ready.dirty }) : ""}
              to="/room-board"
            />
          )}
          {figures ? (
            <DayCard
              tint="bg-sky-50"
              icon={<Wallet className="size-4" />}
              label={t("Collected today")}
              value={`${cur()}${inr0(Number(kpi?.collections_today ?? 0))}`}
              sub={(kpi?.finance?.collections_by_mode ?? [])
                .slice(0, 2)
                .map((m: { mode: string; total: number }) => `${t(m.mode)} ${cur()}${inr0(m.total)}`)
                .join(" · ")}
              chip={outstanding ? t("{amount} still due", { amount: `${cur()}${inr0(outstanding)}` }) : ""}
              to="/cashier/board"
            />
          ) : (
            <DayCard
              tint="bg-sky-50"
              icon={<PieChart className="size-4" />}
              label={t("Occupancy")}
              value={`${occupancyPct}%`}
              sub={t("{occupied} of {total} rooms", { occupied: occupied ?? 0, total: sellableN })}
              to="/room-board"
            />
          )}
        </div>
        {/* the month so far, unless More numbers already shows it */}
        {mode === "resort" && kpi && figures && (layout ?? DEFAULT_TODAY_LAYOUT).hidden.includes("more_numbers") ? (
          <div className="mt-3 grid grid-cols-3 gap-3">
            {moneyTiles.slice(3).map((m) => <MoneyTile key={m.label} {...m} />)}
          </div>
        ) : null}
      </div>
    ),
    more_numbers: (
      <div className="@container mb-4 space-y-3">
      <div className={cn("grid grid-cols-2 gap-3", figures ? "@3xl:grid-cols-4" : "@3xl:grid-cols-3")}>
        <StatCard
          icon={<Users className="size-4" />}
          label={t("In-house")}
          value={inhouseN}
          to="/in-house?tab=in-house"
        />
        <StatCard
          icon={<PieChart className="size-4" />}
          label={t("Occupancy")}
          to="/room-board"
          value={`${occupancyPct}%`}
          progress={occupancyPct}
          progressLabel={t("{occupied} of {total} rooms", {
            occupied: occupied ?? 0,
            total: sellableN,
          })}
        />
        {figures && <StatCard
          icon={<Wallet className="size-4" />}
          label={t("Revenue")}
          value={`${cur()}${inr0(revenue)}`}
          sub={
            (roomRevenueToday > 0 || revpar > 0
              ? t("RevPAR {amount} · room {room}", {
                  amount: `${cur()}${inr0(revpar)}`,
                  room: `${cur()}${inr0(roomRevenueToday)}`,
                  // keep "room ₹18,480" together if the line has to wrap
                }).replace(/ (\S+)$/, "\u00a0$1")
              : t("RevPAR {amount} · no room charges posted today", {
                  amount: `${cur()}${inr0(revpar)}`,
                }))
          }
          to="/dashboard"
        />}
        <StatCard
          icon={<ListChecks className="size-4" />}
          label={t("Open tasks")}
          value={tasksN}
          sub={
            (overdueN
              ? t("{n} overdue · Housekeeping", { n: overdueN })
              : t("Housekeeping"))
          }
          to={"/housekeeping"}
        />
      </div>
      {kpi?.date && (
        <div className="grid grid-cols-3 gap-3">
          <StatCard
            icon={<CalendarPlus className="size-4" />}
            label={t("New bookings")}
            value={Number(kpi.new_bookings ?? 0)}
            sub={t("booked today")}
            to={`/reservations?on=creation:${kpi.date}`}
          />
          <StatCard
            icon={<CalendarX className="size-4" />}
            label={t("Cancellations")}
            value={Number(kpi.cancellations ?? 0)}
            sub={t("cancelled today")}
            to={`/reservations?status=Cancelled&on=cancelled_on:${kpi.date}`}
          />
          <StatCard
            icon={<UserX className="size-4" />}
            label={t("No-shows")}
            value={Number(kpi.no_shows ?? 0)}
            sub={t("due today")}
            to={`/reservations?status=${encodeURIComponent("No Show")}&from=${kpi.date}&to=${kpi.date}`}
          />
        </div>
      )}
      {kpi && figures && (
        <div className="grid grid-cols-2 gap-2 @xl:grid-cols-3 @5xl:grid-cols-6">
          {moneyTiles.map((m) => <MoneyTile key={m.label} {...m} />)}
        </div>
      )}
      </div>
    ),
    occupancy: kpi?.forecast?.length > 0 ? <OccupancyCard days={kpi.forecast} /> : kpiFailed ? (
      <Card>
        <CardHeader><CardTitle>{t("Occupancy")}</CardTitle></CardHeader>
        <CardContent className="pt-0"><LoadFailed onRetry={() => void refresh()} /></CardContent>
      </Card>
    ) : null,
    checks: <TodayChecks refreshKey={refreshKey} />,
    booking_requests: (
      <NeedsYouNow
        snap={snap}
        refreshKey={refreshKey}
        onChanged={refresh}
        onOpen={openDetails}
        onAssign={(res) => setMoving({ res, number: null })}
        onOpenRoom={(room) => setRoomPanel({ room })}
        onCheckOut={setCheckingOut}
      />
    ),
    arrivals: (
      <Card>
        <CardHeader>
          <CardTitle>{t("Arrivals")}</CardTitle>
          <span className="flex items-center gap-3 text-xs font-medium text-brand-700">
            {(snap?.arrivals.length ?? 0) > 1 ? (
              <button type="button" className="hover:underline" aria-pressed={picking === "arrivals"}
                onClick={() => setPicking((p) => (p === "arrivals" ? null : "arrivals"))}>
                {picking === "arrivals" ? t("Done") : t("Select")}
              </button>
            ) : null}
            <Link to="/in-house?tab=arrivals" className="hover:underline">{t("View all")}</Link>
          </span>
        </CardHeader>
        <CardContent className="pt-1">
          <BulkStays
            rows={snap?.arrivals ?? []}
            rooms={allRooms}
            picking={picking === "arrivals"}
            onOpen={(row) => openDetails(row.name)}
            empty={t("No arrivals expected today.")}
            onDone={() => void refresh()}
            actions={[
              { key: "check_in", label: t("Check in") },
              { key: "cancel", label: t("Cancel"), confirm: t("Cancel these bookings under the cancellation policy?") },
            ]}
            more={(row) => (
              <>
                <Link to={`/grc/${encodeURIComponent(row.name)}`} className={MENU_ITEM}>
                  {t("Registration card")}
                </Link>
                {row.precheckin_status !== "Submitted" && row.precheckin_token ? (
                  <>
                    <CopyCheckinLink row={row} />
                    <EmailCheckinLink reservation={row.name} />
                  </>
                ) : null}
                {snap?.business_date && row.check_in_date <= snap.business_date ? (
                  <button type="button" className={cn(MENU_ITEM, "text-rose-700")}
                    onClick={() => setMarkingNoShow(row.name)}>
                    {t("No-show")}
                  </button>
                ) : null}
              </>
            )}
            action={(row) => (
              <Button
                disabled={busy === row.name}
                onClick={() => setCheckingIn(row.name)}
              >
                {t("Check in")}
              </Button>
            )}
          />
        </CardContent>
      </Card>
    ),
    departures: (
      <Card>
        <CardHeader>
          <CardTitle>{t("Departures")}</CardTitle>
          <span className="flex items-center gap-3 text-xs font-medium text-brand-700">
            {(snap?.departures.length ?? 0) > 1 ? (
              <button type="button" className="hover:underline" aria-pressed={picking === "departures"}
                onClick={() => setPicking((p) => (p === "departures" ? null : "departures"))}>
                {picking === "departures" ? t("Done") : t("Select")}
              </button>
            ) : null}
            <Link to="/in-house?tab=departures" className="hover:underline">{t("View all")}</Link>
          </span>
        </CardHeader>
        <CardContent className="pt-1">
          <BulkStays
            rows={snap?.departures ?? []}
            rooms={allRooms}
            picking={picking === "departures"}
            onOpen={(row) => openDetails(row.name)}
            empty={t("No departures due today.")}
            onDone={() => void refresh()}
            actions={[{ key: "check_out", label: t("Check out") }]}
            action={(row) => (
              <Button
                variant="outline"
                disabled={busy === row.name}
                onClick={() => setCheckingOut(row.name)}
              >
                {t("Check out")}
              </Button>
            )}
          />
        </CardContent>
      </Card>
    ),
    room_board: (
      <Card>
        <CardHeader>
          <CardTitle>{t("Room board")}</CardTitle>
          <span className="flex min-w-0 items-center gap-3">
            <span className="hidden truncate text-xs text-zinc-400 sm:inline">
              {t("Click a room to change its status or open it")}
            </span>
            <Link
              to="/room-board"
              className="shrink-0 text-sm font-medium text-brand-700 hover:underline"
            >
              {t("Open full view")}
            </Link>
          </span>
        </CardHeader>
        <CardContent>
          <div className="mb-3 flex flex-wrap gap-1 border-b border-zinc-100">
            {["All", ...floors].map((f) => (
              <button
                key={f}
                onClick={() => setFloor(f)}
                className={cn(
                  "relative px-3 py-1.5 text-sm font-medium",
                  floor === f
                    ? "text-brand-700"
                    : "text-zinc-500 hover:text-zinc-700",
                )}
              >
                {f === "All" ? t("All Floors") : ordinalFloor(f, t, lang)}
                {floor === f && (
                  <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600" />
                )}
              </button>
            ))}
          </div>
          <div className="space-y-3">
            {shownFloors.map((fl) => (
              <div key={fl} className="flex items-start gap-3">
                <div className="w-16 shrink-0 pt-2 text-xs font-medium text-zinc-500">
                  {ordinalFloor(fl, t, lang)}
                </div>
                <div className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-2">
                  {allRooms
                    .filter((r) => floorOf(r) === fl)
                    .map((room) => renderRoom(room))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-500">
            <Badge tone={HK_BADGE.Clean}>{t("Clean")}</Badge>
            <Badge tone={HK_BADGE.Inspected}>{t("Inspected")}</Badge>
            <Badge tone={HK_BADGE.Dirty}>{t("Dirty")}</Badge>
            <Badge tone={HK_BADGE["Out of Order"]}>{t("Out of Order")}</Badge>
            <span className="inline-flex items-center gap-1">
              <BedDouble className="size-3.5" aria-hidden /> {t("occupied")}
            </span>
          </div>
        </CardContent>
      </Card>
    ),
    in_house: (
      <Card>
        <CardHeader>
          <CardTitle>{t("In-house guests")}</CardTitle>
          <Link to="/in-house?tab=in-house" className="text-xs font-medium text-brand-700 hover:underline">
            {t("{n} staying", { n: inhouseN })}
          </Link>
        </CardHeader>
        <CardContent className="pt-1">
          <InHouseTable rows={snap?.in_house ?? []} rooms={allRooms} today={snap?.date} />
        </CardContent>
      </Card>
    ),
    housekeeping: (
      <Card>
        <CardHeader>
          <CardTitle>{t("Housekeeping")}</CardTitle>
          <span className="text-xs text-zinc-400">
            {t("{pct}% occupied · {occupied} of {total}", {
              pct: occupancyPct,
              occupied: occupied ?? 0,
              total: sellableN,
            })}
          </span>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {hkStats.map((s) => (
              <Link
                to="/housekeeping-board"
                key={s.label}
                className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 hover:border-brand-300"
              >
                <span className={cn("size-2 rounded-full", s.dot)} />
                <span className="text-lg font-semibold tabular-nums">
                  {s.value}
                </span>
                <span className="text-xs text-zinc-500">{translate(s.label)}</span>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    ),
    open_tasks: <OpenTasksCard refreshKey={refreshKey} />,
  }
  const activeLayout = layout ?? DEFAULT_TODAY_LAYOUT
  const visible = (ids?: WidgetId[]) => (ids ?? []).filter((id) => !activeLayout.hidden?.includes(id))
  const top = visible(activeLayout.top)
  const left = visible(activeLayout.left)
  const right = visible(activeLayout.right)

  const walkIn = canBook ? (
    <Button variant="soft" className="whitespace-nowrap" onClick={() => openBooking({ walkIn: true })}>
      <Plus className="size-4" aria-hidden />
      {t("Walk-in")}
    </Button>
  ) : null

  return (
    <div>
      <PageTitle>{greeting}</PageTitle>
      {/* beside New booking; on a phone the top bar has no room for both */}
      {actionSlot ? createPortal(<span className="hidden sm:contents">{walkIn}</span>, actionSlot) : null}
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">{prettyDate}</p>
        <span className="flex items-center gap-2">
          <Button
            variant="ghost"
            disabled={!layoutInfo}
            onClick={() => setCustomizing(true)}
            title={t("Choose what Today shows")}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            {t("Customize")}
          </Button>
          <span className="contents sm:hidden">{walkIn}</span>
        </span>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
          {translate(error)}
        </div>
      )}

      {top.map((id) => (
        <div key={id}>{widgets[id]}</div>
      ))}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {left.length > 0 && (
          <div className={cn("flex min-w-0 flex-col gap-4", !right.length && "lg:col-span-2")}>
            {left.map((id) => (
              <div key={id} className="min-w-0 empty:hidden">
                {widgets[id]}
              </div>
            ))}
          </div>
        )}
        {right.length > 0 && (
          <div className={cn("flex min-w-0 flex-col gap-4", !left.length && "lg:col-span-2")}>
            {right.map((id) => (
              <div key={id} className="min-w-0 empty:hidden">
                {widgets[id]}
              </div>
            ))}
          </div>
        )}
      </div>
      {customizing && layoutInfo && (
        <CustomizeToday
          info={layoutInfo}
          current={layout}
          onClose={() => setCustomizing(false)}
          onSaved={(info) => {
            setLayoutInfo(info)
            setLayout(info.layout)
          }}
        />
      )}
      {checkingOut && (
        <CheckOutDialog
          reservation={checkingOut}
          onClose={() => setCheckingOut(null)}
          onDone={() => {
            setCheckingOut(null)
            setPanelKey((k) => k + 1)
            void refresh()
          }}
          onOpenReservation={(name) => setCheckingOut(name)}
        />
      )}
      {roomPanel && !checkingOut && !checkingIn && !moving && (
        <RoomDrawer
          room={roomPanel.room}
          initialTab={roomPanel.tab}
          reloadKey={panelKey}
          onClose={() => setRoomPanel(null)}
          onChanged={() => void refresh()}
          onCheckOut={setCheckingOut}
          onCheckIn={setCheckingIn}
          onMove={(res, number) => setMoving({ res, number })}
        />
      )}
      {moving && (
        <RoomChangeDialog
          reservation={moving.res}
          currentRoomNumber={moving.number}
          onClose={() => setMoving(null)}
          onMoved={() => {
            setMoving(null)
            setPanelKey((k) => k + 1)
            void refresh()
          }}
        />
      )}
      {checkingIn && (
        <CheckInDialog
          reservation={checkingIn}
          onClose={() => setCheckingIn(null)}
          onDone={() => {
            setCheckingIn(null)
            setPanelKey((k) => k + 1)
            refresh()
          }}
        />
      )}
      {markingNoShow && (
        <NoShowDialog
          reservation={markingNoShow}
          onClose={() => setMarkingNoShow(null)}
          onDone={() => {
            setMarkingNoShow(null)
            setPanelKey((k) => k + 1)
            refresh()
          }}
        />
      )}
    </div>
  )
}
