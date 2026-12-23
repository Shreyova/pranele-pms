/*  Room Board: every room today. Every room as a tile by floor, with what is
    happening in it today. Tap a room for its full story (RoomDrawer);
    Insights shows which rooms sell, earn and get cleaned, and how fast.
    For the desk and housekeeping supervisors; sized for a tablet. */

import { useCallback, useEffect, useMemo, useState } from "react"
import { useOutletContext, useSearchParams } from "react-router-dom"
import { Lock, LogIn, RefreshCw, Search, SprayCan } from "lucide-react"
import type { ShellContext } from "../AppShell"
import { getRoomsBoard, type BoardRoom, type HkStatus, type RoomPermissions, type RoomsBoard } from "../lib/rooms"
import { serverError } from "../lib/resource"
import { useT, t as translate, uiDateLocale } from "../lib/i18n"
import { pushDone } from "../lib/notifications"
import { numberLabel } from "../lib/roomLabel"
import { LoadFailedBanner } from "../components/ui/load-failed"
import NoRooms from "../components/NoRooms"
import { cn } from "../lib/utils"
import { Button } from "../components/ui/button"
import RoomDrawer from "../components/RoomDrawer"
import { Badge } from "../components/ui/badge"
import { PageTitle } from "../components/ui/page-title"
import { HK_BADGE } from "../lib/hkTone"
import { boardStatus, roomAction, type BoardStatus, type RoomAction } from "../lib/roomBoard"
import { setHousekeepingStatus } from "../lib/api"
import { moneyLocale } from "../lib/money"
import RoomInsights from "../components/RoomInsights"
import CheckOutDialog from "../components/CheckOutDialog"
import CheckInDialog from "../components/CheckInDialog"
import RoomChangeDialog from "../components/RoomChangeDialog"
import { sortFloors } from "../lib/floors"


const NO_FLOOR = "__none__"

const controlCls = "h-9 min-w-0 rounded-lg border border-zinc-300 bg-white text-sm max-lg:h-11 max-lg:text-base"

type StatusFilter =
  | "all"
  | "vacant_ready"
  | "dirty"
  | "occupied"
  | "arriving"
  | "departing"
  | "out"
  | "task"

/** A soft tint per state, so the desk still sees at a glance what it can
    sell. The badge says the housekeeping state in words. */
const BOARD_TONE: Record<BoardStatus, string> = {
  vacant: "border-emerald-200 bg-emerald-50",
  occupied: "border-brand-200 bg-brand-50/70",
  dirty: "border-rose-200 bg-rose-50",
  inspection: "border-amber-200 bg-amber-50",
  maintenance: "border-zinc-200 bg-zinc-100",
  arrival: "border-violet-200 bg-violet-50 dark:border-violet-400/40 dark:bg-violet-400/15",
}

/** What the tile says under the room; a dirty room's badge says Dirty. */
const BOARD_LABEL: Record<BoardStatus, string> = {
  vacant: "Vacant",
  occupied: "Occupied",
  dirty: "Vacant",
  inspection: "Awaiting inspection",
  maintenance: "Under maintenance",
  arrival: "Guest arrival",
}

const ACTION_LABEL: Record<RoomAction, string> = {
  check_out: "Check out",
  check_in: "Check in",
  mark_clean: "Mark clean",
  mark_ready: "Mark ready",
  mark_inspected: "Mark inspected",
  open: "Open",
}

const STATUS_OF: Partial<Record<RoomAction, HkStatus>> = {
  mark_clean: "Clean",
  mark_ready: "Ready",
  mark_inspected: "Inspected",
}

function matches(r: BoardRoom, f: StatusFilter, inspect = false) {
  switch (f) {
    case "vacant_ready":
      return boardStatus(r, inspect) === "vacant"
    case "dirty":
      return r.housekeeping_status === "Dirty"
    case "occupied":
      return r.occupancy_status === "Occupied"
    case "arriving":
      return !!r.arrival
    case "departing":
      return !!r.stay?.departing_today
    case "out":
      return !!r.block || r.housekeeping_status === "Out of Order"
    case "task":
      return !!r.task
    default:
      return true
  }
}

export default function Rooms() {
  const { t } = useT()
  const { refreshKey } = useOutletContext<ShellContext>()
  const [params, setParams] = useSearchParams()
  const view = params.get("view") === "insights" ? "insights" : "board"
  const open = params.get("room")
  const [board, setBoard] = useState<RoomsBoard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState("")
  const [floor, setFloor] = useState("all")
  const [type, setType] = useState("all")
  const [status, setStatus] = useState<StatusFilter>("all")
  // dialogs the drawer hands off to (the drawer hides while one is open)
  const [checkingOut, setCheckingOut] = useState<string | null>(null)
  const [checkingIn, setCheckingIn] = useState<string | null>(null)
  const [moving, setMoving] = useState<{ res: string; number: string } | null>(null)
  const [drawerKey, setDrawerKey] = useState(0)
  // the tile whose status is being saved
  const [saving, setSaving] = useState<string | null>(null)

  const load = useCallback(() => {
    getRoomsBoard()
      .then((b) => {
        setBoard(b)
        setError(null)
      })
      .catch((e) => setError(serverError(e)))
  }, [])

  useEffect(() => {
    load()
    let id: ReturnType<typeof setInterval> | null = null
    const arm = () => {
      if (id) clearInterval(id)
      id = null
      if (document.visibilityState === "hidden") return
      id = setInterval(load, 60_000)
    }
    const onVis = () => {
      arm()
      if (document.visibilityState === "visible") load()
    }
    arm()
    document.addEventListener("visibilitychange", onVis)
    return () => {
      if (id) clearInterval(id)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [load, refreshKey])

  /** The button on a room's tile: one housekeeping step in place, or the
   *  same sheet the room itself would open. */
  async function act(r: BoardRoom, action: RoomAction) {
    if (action === "check_out" && r.stay) return setCheckingOut(r.stay.reservation)
    if (action === "check_in" && r.arrival) return setCheckingIn(r.arrival.reservation)
    const status = STATUS_OF[action]
    if (!status) return setParam("room", r.name)
    setSaving(r.name)
    try {
      await setHousekeepingStatus(r.name, status)
      setError(null)
      pushDone(t("{room} is now {status}", { room: numberLabel(r.room_number, t), status: t(status) }))
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setSaving(null)
    }
  }

  const setParam = (k: string, v: string | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        if (v === null) n.delete(k)
        else n.set(k, v)
        return n
      },
      { replace: k !== "room" },
    )

  const rooms = board?.rooms ?? []
  const inspect = !!board?.requires_inspection
  const floorOf = (r: BoardRoom) => (r.floor || "").trim() || NO_FLOOR
  const floors = useMemo(() => {
    const names = Array.from(new Set(rooms.map(floorOf)))
    return [
      ...sortFloors(names.filter((n) => n !== NO_FLOOR), board?.floors),
      ...names.filter((n) => n === NO_FLOOR),
    ]
  }, [rooms, board?.floors])
  const shown = rooms.filter(
    (r) =>
      (floor === "all" || floorOf(r) === floor) &&
      (type === "all" || r.room_type === type) &&
      matches(r, status, inspect) &&
      (!q.trim() ||
        r.room_number.toLowerCase().includes(q.trim().toLowerCase()) ||
        (r.stay?.guest_name ?? "").toLowerCase().includes(q.trim().toLowerCase()) ||
        (r.arrival?.guest_name ?? "").toLowerCase().includes(q.trim().toLowerCase())),
  )
  const clearFilters = () => {
    setQ("")
    setFloor("all")
    setType("all")
    setStatus("all")
  }
  const count = (f: StatusFilter) => rooms.filter((r) => matches(r, f, inspect)).length
  const chips: { id: StatusFilter; label: string }[] = [
    { id: "all", label: t("All rooms") },
    { id: "vacant_ready", label: t("Ready to sell") },
    { id: "dirty", label: t("Dirty") },
    { id: "occupied", label: t("Occupied") },
    { id: "arriving", label: t("Arriving today") },
    { id: "departing", label: t("Departing today") },
    { id: "out", label: t("Out of service") },
    { id: "task", label: t("Open task") },
  ]
  const floorLabel = (f: string) =>
    f === NO_FLOOR ? t("No floor set") : /floor/i.test(f) ? f : t("Floor {f}", { f })
  const dialogOpen = !!(checkingOut || checkingIn || moving)

  return (
    <div className="min-w-0">
      <PageTitle>
        {t("Room board")}
        {board && (
          <span className="ms-2 text-sm font-normal text-zinc-500">{t("{n} rooms", { n: rooms.length })}</span>
        )}
      </PageTitle>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex rounded-lg border border-zinc-200 bg-white p-0.5">
          {(["board", "insights"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setParam("view", v === "board" ? null : v)}
              className={cn(
                "h-8 rounded-md px-3 text-sm font-medium max-lg:h-10",
                view === v ? "bg-brand-50 text-brand-700" : "text-zinc-600 hover:bg-zinc-50",
              )}
            >
              {v === "board" ? t("Board") : t("Insights")}
            </button>
          ))}
        </div>
        {view === "board" && (
          <>
            <label className="relative block w-full min-w-0 sm:w-56">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Room number or guest")}
                aria-label={t("Room number or guest")}
                className={cn(controlCls, "w-full ps-9 pe-3")}
              />
            </label>
            <select value={floor} onChange={(e) => setFloor(e.target.value)} aria-label={t("Floor")}
              className={cn(controlCls, "px-3")}>
              <option value="all">{t("All floors")}</option>
              {floors.map((f) => (
                <option key={f} value={f}>
                  {floorLabel(f)}
                </option>
              ))}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} aria-label={t("Room type")}
              className={cn(controlCls, "px-3")}>
              <option value="all">{t("All room types")}</option>
              {(board?.room_types ?? []).map((rt) => (
                <option key={rt.name} value={rt.name}>
                  {rt.room_type_name}
                </option>
              ))}
            </select>
          </>
        )}
        <Button variant="outline" className="ms-auto h-9 max-lg:h-11" onClick={load} aria-label={t("Refresh")}>
          <RefreshCw className="size-4" />
        </Button>
      </div>

      {error && <LoadFailedBanner error={error} onRetry={load} />}

      {view === "insights" ? (
        <RoomInsights onOpenRoom={(r) => setParam("room", r)} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c.id}
                onClick={() => setStatus(c.id)}
                aria-pressed={status === c.id}
                className={cn(
                  "h-8 rounded-full border px-3 text-sm font-medium max-lg:h-10",
                  status === c.id
                    ? "border-brand-300 bg-brand-50 text-brand-700"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400",
                )}
              >
                {translate(c.label)}
                <span className="ms-1.5 tabular-nums opacity-75">{count(c.id)}</span>
              </button>
            ))}
          </div>

          {!board ? (
            !error && (
              <div aria-busy="true" aria-label={t("Loading…")}
                className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3 max-sm:grid-cols-2 max-sm:gap-2">
                {Array.from({ length: 12 }, (_, i) => (
                  <div key={i} className="h-32 animate-pulse rounded-xl bg-zinc-100" />
                ))}
              </div>
            )
          ) : rooms.length === 0 ? (
            <NoRooms />
          ) : shown.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500">
              {t("No room matches these filters.")}{" "}
              <button type="button" onClick={clearFilters} className="font-medium text-brand-700 hover:underline">
                {t("Clear filters")}
              </button>
            </p>
          ) : (
            <div className="space-y-5">
              {floors
                .filter((f) => shown.some((r) => floorOf(r) === f))
                .map((f) => (
                  <section key={f} className="min-w-0">
                    <h2 className="mb-2 text-sm font-semibold text-zinc-600">{floorLabel(f)}</h2>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3 max-sm:grid-cols-2 max-sm:gap-2">
                      {shown
                        .filter((r) => floorOf(r) === f)
                        .map((r) => (
                          <RoomTile
                            key={r.name}
                            r={r}
                            today={board.date}
                            can={board.can}
                            inspect={inspect}
                            busy={saving === r.name}
                            onOpen={() => setParam("room", r.name)}
                            onAct={(a) => void act(r, a)}
                          />
                        ))}
                    </div>
                  </section>
                ))}
            </div>
          )}
        </>
      )}

      {open && !dialogOpen && (
        <RoomDrawer
          room={open}
          reloadKey={drawerKey}
          onClose={() => setParam("room", null)}
          onChanged={load}
          onCheckOut={setCheckingOut}
          onCheckIn={setCheckingIn}
          onMove={(res, number) => setMoving({ res, number })}
        />
      )}
      {checkingOut && (
        <CheckOutDialog
          reservation={checkingOut}
          onClose={() => setCheckingOut(null)}
          onDone={() => {
            setCheckingOut(null)
            setDrawerKey((k) => k + 1)
            load()
          }}
          onOpenReservation={(name) => setCheckingOut(name)}
        />
      )}
      {checkingIn && (
        <CheckInDialog
          reservation={checkingIn}
          onClose={() => setCheckingIn(null)}
          onDone={() => {
            setCheckingIn(null)
            setDrawerKey((k) => k + 1)
            load()
          }}
        />
      )}
      {moving && (
        <RoomChangeDialog
          reservation={moving.res}
          currentRoomNumber={moving.number}
          onClose={() => setMoving(null)}
          onMoved={() => {
            setMoving(null)
            setDrawerKey((k) => k + 1)
            load()
          }}
        />
      )}
    </div>
  )
}

function RoomTile({ r, today, can, inspect, busy, onOpen, onAct }: {
  r: BoardRoom
  today: string
  can: RoomPermissions
  inspect: boolean
  busy: boolean
  onOpen: () => void
  onAct: (a: RoomAction) => void
}) {
  const { t } = useT()
  const st = boardStatus(r, inspect)
  const action = roomAction(r, can, inspect)
  const day = (d: string) =>
    new Date(d + "T00:00:00").toLocaleDateString(uiDateLocale(moneyLocale()), { day: "numeric", month: "short" })
  const out = r.stay?.check_out_date
  const leaves = !out ? null
    : out === today ? t("Leaves today")
      : out < today ? t("Due out {date}", { date: day(out) })
        : t("Leaves {date}", { date: day(out) })
  // who it is about, then when: the guest in it, the hold on it or who comes next
  const [who, when] =
    r.stay ? [r.stay.guest_name, leaves]
      : r.block ? [r.block.note || t(r.block.reason), t("Back on {date}", { date: day(r.block.to_date) })]
        : r.arrival ? [r.arrival.guest_name, r.arrival.eta ? t("Expected {time}", { time: r.arrival.eta }) : null]
          : [null, null]
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col rounded-xl border p-3 transition-shadow hover:shadow-md",
        BOARD_TONE[st],
      )}
    >
      {/* the whole tile opens the room; its button sits on top */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={t("Room {n}", { n: r.room_number })}
        className="absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      />
      <div className="flex items-start justify-between gap-1">
        <span className="text-lg font-semibold leading-6 tabular-nums text-zinc-900">{r.room_number}</span>
        <Badge tone={HK_BADGE[r.housekeeping_status]} className="shrink-0 bg-white/70 dark:bg-white/5">
          {r.block && <Lock className="me-1 size-3" aria-hidden />}
          {r.block ? t("Out of service") : t(r.housekeeping_status)}
        </Badge>
      </div>
      <div className="truncate text-xs text-zinc-500">{r.room_type_name}</div>
      <div className="mt-2 text-sm font-medium text-zinc-900">{translate(BOARD_LABEL[st])}</div>
      <div className="min-h-9 text-xs text-zinc-600">
        {who && <div className="truncate">{who}</div>}
        {when && (
          <div className={cn("truncate", out && out < today && "font-medium text-rose-700")}>{when}</div>
        )}
      </div>
      <div className="mt-1 flex min-h-4 items-center gap-1.5 text-xs text-zinc-600">
        {r.task ? (
          <>
            <SprayCan className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              {r.task.assignee ?? t("Not assigned")} · {t(r.task.status)}
            </span>
          </>
        ) : r.stay && r.arrival ? (
          <>
            <LogIn className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{t("Next: {name}", { name: r.arrival.guest_name })}</span>
          </>
        ) : null}
      </div>
      <Button
        variant="outline"
        className="relative mt-2 h-8 w-full justify-center max-lg:h-11"
        disabled={busy}
        aria-label={`${t(ACTION_LABEL[action])} · ${t("Room {n}", { n: r.room_number })}`}
        onClick={() => onAct(action)}
      >
        {busy ? t("Saving…") : t(ACTION_LABEL[action])}
      </Button>
    </div>
  )
}
