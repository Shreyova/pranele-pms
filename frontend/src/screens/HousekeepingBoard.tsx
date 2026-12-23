/*  Housekeeping Board for the housekeeping supervisor (#99): every room at a
    glance - status, who is in it, who is on it - inside the Housekeeping
    module, not just on the front desk's Today. Status changes go through
    set_housekeeping_status, which checks role, property and DocPerm; a
    selection of rooms goes in one hk_bulk_update call, room by room under
    the same rules. A room opens in the same panel as on the Room board. */

import { useCallback, useEffect, useState } from "react"
import { BedDouble, CheckSquare, Lock, LogOut, RefreshCw, Square, User } from "lucide-react"
import { useSearchParams } from "react-router-dom"
import { call, getCurrentProperty, setHousekeepingStatus } from "../lib/api"
import { serverError } from "../lib/resource"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import CheckInDialog from "../components/CheckInDialog"
import CheckOutDialog from "../components/CheckOutDialog"
import NoRooms from "../components/NoRooms"
import RoomChangeDialog from "../components/RoomChangeDialog"
import RoomDrawer from "../components/RoomDrawer"
import { cn } from "../lib/utils"
import { sortFloors, type FloorOrder } from "../lib/floors"
import { useT, t as translate, uiDateLocale } from "../lib/i18n"
import { InspectionQuality, ROOM_CASES_ID, RoomStatusCases, useRoomCases, type RoomCases } from "../components/HkQuality"
import { HK_DOT, HK_TONE } from "../lib/hkTone"
import { pushDone } from "../lib/notifications"
import { subscribeRealtime } from "../lib/realtime"
import { numberLabel } from "../lib/roomLabel"

// Ready: passed its inspection when the turnover profile requires one
type HkStatus = "Clean" | "Dirty" | "Inspected" | "Ready" | "Out of Order"

interface BoardRoom {
  name: string
  room_number: string
  room_type: string
  floor: string | null
  housekeeping_status: HkStatus
  occupancy_status: "Vacant" | "Occupied"
  guest_name: string | null
  due_out: boolean
  /** a same-day (hourly) stay - the room turns today, at etd */
  day_use?: boolean
  etd?: string | null
  /** held out of service today (a Room Block), as the Room Board shows it */
  block?: { reason: string | null; to_date: string } | null
  task: {
    name: string
    type: string
    status: string
    priority: string
    assignee: string | null
  } | null
}

const STATUSES: HkStatus[] = ["Dirty", "Clean", "Inspected", "Ready", "Out of Order"]
// an attendant marks rooms Clean / Dirty; passing or blocking a room is the
// supervisor's call - the server enforces the same rule
const ATTENDANT: HkStatus[] = ["Dirty", "Clean"]

const tone = HK_TONE
const dot = HK_DOT

const NO_FLOOR = "__none__"
const floorOf = (r: BoardRoom) => (r.floor || "").trim() || NO_FLOOR

const controlCls = "h-9 min-w-0 rounded-lg border border-zinc-300 bg-white px-3 text-sm max-lg:h-11 max-lg:text-base"
const gridCls = "grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3 max-sm:grid-cols-2 max-sm:gap-2"

type Filter = "All" | HkStatus | "Out of service" | "Due out" | "Has task"

// a live Room Block marks the room, occupied or not, as the Room Board does
const isBlocked = (r: BoardRoom) => !!r.block

// a block's to_date is exclusive: the room is back in service that day
const backOn = (iso: string) =>
  new Date(iso.slice(0, 10) + "T00:00:00").toLocaleDateString(uiDateLocale("en-GB"), {
    day: "numeric",
    month: "short",
  })

export default function HousekeepingBoard() {
  const { t } = useT()
  const [rooms, setRooms] = useState<BoardRoom[] | null>(null)
  const [canSupervise, setCanSupervise] = useState(false)
  const [inspect, setInspect] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const open = params.get("room")
  const setOpen = (room: string | null) =>
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (room) n.set("room", room)
      else n.delete("room")
      return n
    }, { replace: !room })
  // dialogs the room hands off to (it hides while one is open)
  const [checkingOut, setCheckingOut] = useState<string | null>(null)
  const [checkingIn, setCheckingIn] = useState<string | null>(null)
  const [moving, setMoving] = useState<{ res: string; number: string } | null>(null)
  // counts the board's reloads: the figures and an open room follow it
  const [version, setVersion] = useState(0)
  const rc = useRoomCases()
  const loadCases = rc.load
  const [floor, setFloor] = useState("All")
  const [filter, setFilter] = useState<Filter>("All")
  const [floorOrder, setFloorOrder] = useState<FloorOrder[]>([])
  const [roomTypes, setRoomTypes] = useState<{ name: string; room_type_name: string }[]>([])
  const [type, setType] = useState("All")
  // housekeepers a supervisor can hand a task to (hk_assign_task)
  const [staff, setStaff] = useState<{ user: string; full_name: string }[]>([])
  // bulk actions: tap rooms to pick them, then act on all of them at once
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ room: string; error: string }[]>([])

  const load = useCallback(() => {
    call<{
      rooms: BoardRoom[]
      can_supervise: boolean
      floors?: FloorOrder[]
      room_types?: { name: string; room_type_name: string }[]
      requires_inspection?: boolean
    }>("kamra.api.room_board", {
      property: getCurrentProperty(),
    })
      .then((d) => {
        setRooms(d.rooms)
        setCanSupervise(d.can_supervise)
        setInspect(!!d.requires_inspection)
        setFloorOrder(d.floors ?? [])
        setRoomTypes(d.room_types ?? [])
        setError(null)
        setVersion((v) => v + 1)
      })
      .catch((e) => setError(serverError(e)))
    loadCases()
  }, [loadCases])

  useEffect(() => {
    load()
    // live: another board or phone changed a room or a task; 60s poll when
    // the socket is down
    return subscribeRealtime(load, {
      filter: (e) =>
        (e.doctype === "Room" || e.doctype === "Housekeeping Task") &&
        (!e.property || e.property === getCurrentProperty()),
      fallbackMs: 60_000,
    })
  }, [load])

  useEffect(() => {
    if (!canSupervise) return
    call<{ user: string; full_name: string }[]>("kamra.api.hk_staff", {
      property: getCurrentProperty(),
    })
      .then(setStaff)
      .catch(() => setStaff([]))
  }, [canSupervise])

  async function assign(room: string, task: string, user: string) {
    setBusy(room)
    try {
      await call("kamra.api.hk_assign_task", { task, user })
      pushDone(t("Assigned to {who}", { who: staff.find((u) => u.user === user)?.full_name ?? user }))
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  async function setStatus(r: BoardRoom, status: HkStatus) {
    setBusy(r.name)
    try {
      await setHousekeepingStatus(r.name, status)
      pushDone(t("{room} is now {status}", { room: numberLabel(r.room_number, t), status: t(status) }))
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  async function bulk(action: "status" | "assign" | "unassign", extra: { status?: string; user?: string } = {}) {
    setBusy("bulk")
    setNotice(null)
    setFailed([])
    try {
      const out = await call<{ done: string[]; failed: { room: string; error: string }[] }>(
        "kamra.api.hk_bulk_update",
        { rooms: JSON.stringify([...selected]), action, ...extra },
      )
      setNotice(t("{n} rooms updated.", { n: out.done.length }))
      setFailed(out.failed)
      // the refused rooms stay picked, to retry or deal with one by one
      setSelected(new Set(out.failed.map((f) => f.room)))
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  const pick = (names: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      names.forEach((n) => (on ? next.add(n) : next.delete(n)))
      return next
    })

  const all = rooms ?? []
  const names = Array.from(new Set(all.map(floorOf)))
  const floors = [
    ...sortFloors(names.filter((n) => n !== NO_FLOOR), floorOrder),
    ...names.filter((n) => n === NO_FLOOR),
  ]
  const floorLabel = (f: string) =>
    f === NO_FLOOR ? t("No floor set") : /floor/i.test(f) ? f : t("Floor {f}", { f })
  const matches = (r: BoardRoom, f: Filter) =>
    f === "All" ? true
      : f === "Due out" ? r.due_out
        : f === "Has task" ? !!r.task
          : f === "Out of service" ? isBlocked(r)
            : r.housekeeping_status === f
  const shown = all.filter(
    (r) => (floor === "All" || floorOf(r) === floor) && (type === "All" || r.room_type === type) && matches(r, filter),
  )
  const clearFilters = () => {
    setFilter("All")
    setFloor("All")
    setType("All")
  }
  // Ready and Inspected depend on whether checkout cleans are inspected, and
  // Out of service on a live block: no empty chip for those
  const chips = ([
    ["All", "bg-zinc-400"],
    ...STATUSES.map((s) => [s, dot[s]]),
    ["Due out", "bg-violet-500"],
    ["Has task", "bg-zinc-700"],
    ["Out of service", dot["Out of Order"]],
  ] as [Filter, string][])
    .map(([id, color]) => ({ id, color, n: all.filter((r) => matches(r, id)).length }))
    .filter((c) => c.n > 0 || c.id === filter || !["Ready", "Inspected", "Out of service"].includes(c.id))
  // inspections on: passing one gives Ready, so Inspected is not offered
  const choices = (canSupervise ? STATUSES : ATTENDANT).filter((s) => s !== "Inspected" || !inspect)
  const chipCls = (on: boolean) =>
    cn("inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium max-lg:h-10",
      on ? "border-brand-300 bg-brand-50 text-brand-700" : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400")
  const dialogDone = () => {
    setCheckingOut(null)
    setCheckingIn(null)
    setMoving(null)
    load()
  }

  return (
    <div className="min-w-0 space-y-4">
      <PageTitle>{t("Housekeeping board")}</PageTitle>

      {all.length > 0 && <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap gap-1.5 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:[scrollbar-width:none]" role="group" aria-label={t("Filter rooms")}>
            {chips.map((c) => (
              <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}
                className={chipCls(filter === c.id)}>
                <span className={cn("size-2 rounded-full", c.color)} aria-hidden />
                {t(c.id)}
                <span className="tabular-nums opacity-75">{c.n}</span>
              </button>
            ))}
          </div>
          <Button variant="outline" className="h-9 max-lg:h-11" onClick={load} aria-label={t("Refresh")}>
            <RefreshCw className="size-4" aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {roomTypes.length > 1 && (
            <select value={type} onChange={(e) => setType(e.target.value)} aria-label={t("Room type")} className={controlCls}>
              <option value="All">{t("All room types")}</option>
              {roomTypes.map((rt) => <option key={rt.name} value={rt.name}>{rt.room_type_name}</option>)}
            </select>
          )}
          {floors.length > 1 && (
            <div className="flex min-w-0 flex-wrap gap-1.5 max-sm:order-last max-sm:w-full max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:[scrollbar-width:none]" role="group" aria-label={t("Floor")}>
              {["All", ...floors].map((f) => (
                <button key={f} type="button" aria-pressed={floor === f} onClick={() => setFloor(f)}
                  className={chipCls(floor === f)}>
                  {f === "All" ? t("All Floors") : floorLabel(f)}
                </button>
              ))}
            </div>
          )}
          <Button variant="outline" className="ms-auto h-9 max-lg:h-11" aria-pressed={selecting}
            onClick={() => {
              setSelecting(!selecting)
              setSelected(new Set())
            }}>
            <CheckSquare className="size-4" aria-hidden />
            {selecting ? t("Done") : t("Select rooms")}
          </Button>
        </div>
      </div>}

      {error && <LoadFailedBanner error={error} onRetry={load} />}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800"
        >
          {notice}
          {failed.length > 0 && (
            <ul className="mt-1 list-disc ps-5 text-rose-700">
              {failed.map((f) => (
                <li key={f.room}>
                  {t("Room {room}: {error}", {
                    room: all.find((r) => r.name === f.room)?.room_number ?? f.room,
                    error: f.error,
                  })}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {selecting && (
        <div
          role="toolbar"
          aria-label={t("Select rooms")}
          className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm"
        >
          <span className="font-medium text-brand-900">{t("{n} selected", { n: selected.size })}</span>
          <Button variant="outline" onClick={() => pick(shown.map((r) => r.name), true)}>
            {t("Select all")}
          </Button>
          <Button variant="outline" disabled={!selected.size} onClick={() => setSelected(new Set())}>
            {t("Clear selection")}
          </Button>
          <span className="mx-1 h-5 w-px bg-brand-100" aria-hidden />
          {choices.map((s) => (
            <Button
              key={s}
              variant="outline"
              disabled={!selected.size || busy === "bulk"}
              onClick={() => bulk("status", { status: s })}
            >
              <span className={cn("size-2 rounded-full", dot[s])} aria-hidden />
              {t("Mark {status}", { status: t(s) })}
            </Button>
          ))}
          {canSupervise && (
            <>
              <select
                aria-label={t("Assign open tasks to…")}
                className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm"
                value=""
                disabled={!selected.size || busy === "bulk"}
                onChange={(e) => e.target.value && bulk("assign", { user: e.target.value })}
              >
                <option value="">{t("Assign open tasks to…")}</option>
                {staff.map((u) => (
                  <option key={u.user} value={u.user}>
                    {u.full_name}
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                disabled={!selected.size || busy === "bulk"}
                onClick={() => bulk("unassign")}
              >
                {t("Clear assignment")}
              </Button>
            </>
          )}
        </div>
      )}

      {!rooms ? (
        !error && (
          <div aria-busy="true" aria-label={t("Loading…")} className={gridCls}>
            {Array.from({ length: 12 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-xl bg-zinc-100" />)}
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
          {floors.map((f) => {
            const list = shown.filter((r) => floorOf(r) === f)
            if (!list.length) return null
            return (
              <section key={f} className="min-w-0">
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-zinc-600">{floorLabel(f)}</h2>
                  {selecting && (
                    <button type="button" onClick={() => pick(list.map((r) => r.name), true)}
                      className="rounded px-1.5 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-50">
                      {t("Select floor")}
                    </button>
                  )}
                </div>
                <div className={gridCls}>
                  {list.map((r) => (
                    <HkTile key={r.name} r={r} staff={staff} rc={rc}
                      canSupervise={canSupervise}
                      busy={busy === r.name || busy === "bulk"}
                      picked={selecting ? selected.has(r.name) : null}
                      onOpen={() => (selecting ? pick([r.name], !selected.has(r.name)) : setOpen(r.name))}
                      onStatus={(status) => void setStatus(r, status)}
                      onAssign={(user) => void assign(r.name, r.task!.name, user)} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {rooms && <RoomStatusCases rc={rc} staff={staff} />}
      {canSupervise && <InspectionQuality version={version} />}

      {open && !checkingOut && !checkingIn && !moving && (
        <RoomDrawer room={open} reloadKey={version} onClose={() => setOpen(null)} onChanged={load}
          onCheckOut={setCheckingOut} onCheckIn={setCheckingIn}
          onMove={(res, number) => setMoving({ res, number })} />
      )}
      {checkingOut && (
        <CheckOutDialog reservation={checkingOut} onClose={() => setCheckingOut(null)} onDone={dialogDone}
          onOpenReservation={setCheckingOut} />
      )}
      {checkingIn && (
        <CheckInDialog reservation={checkingIn} onClose={() => setCheckingIn(null)} onDone={dialogDone} />
      )}
      {moving && (
        <RoomChangeDialog reservation={moving.res} currentRoomNumber={moving.number}
          onClose={() => setMoving(null)} onMoved={dialogDone} />
      )}
    </div>
  )
}

function HkTile({ r, staff, rc, canSupervise, busy, picked, onOpen, onStatus, onAssign }: {
  r: BoardRoom
  staff: { user: string; full_name: string }[]
  rc: RoomCases
  canSupervise: boolean
  busy: boolean
  /** null when rooms are not being selected */
  picked: boolean | null
  onOpen: () => void
  onStatus: (status: HkStatus) => void
  onAssign: (user: string) => void
}) {
  const { t } = useT()
  const selecting = picked !== null
  const blocked = isBlocked(r)
  const disputed = rc.detected.find((d) => d.room_id === r.name)
  const openCase = rc.cases.find((c) => c.room === r.name)
  const occupied = r.occupancy_status === "Occupied"
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col rounded-xl border p-3 transition-shadow hover:shadow-md",
        blocked ? tone["Out of Order"] : tone[r.housekeeping_status],
        (disputed || openCase) && "outline-2 outline-amber-500",
        picked && "ring-2 ring-brand-600 ring-offset-1",
        busy && "opacity-60",
      )}
    >
      {/* the whole tile opens (or picks) the room; its controls sit on top */}
      <button type="button" onClick={onOpen} disabled={selecting && busy}
        aria-label={t("Room {n}", { n: r.room_number })} aria-pressed={picked ?? undefined}
        className="absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600" />
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-1.5 text-lg font-semibold leading-6 tabular-nums text-zinc-900">
          {selecting && (picked
            ? <CheckSquare className="size-4 text-brand-700" aria-hidden />
            : <Square className="size-4 text-zinc-400" aria-hidden />)}
          {r.room_number}
        </span>
        <span className="flex items-center gap-1 pt-1 text-xs font-semibold uppercase tracking-wide">
          {blocked && <Lock className="size-3" aria-hidden />}
          {blocked ? t("Out of service") : t(r.housekeeping_status)}
        </span>
      </div>
      <div className="mt-1 min-h-9 space-y-0.5 text-xs text-zinc-600">
        {(occupied || r.due_out) && (
          <div className="flex flex-wrap items-center gap-x-2.5">
            {occupied && (
              <span className="inline-flex items-center gap-1">
                <User className="size-3.5 text-violet-600 dark:text-violet-400" aria-hidden />
                {t("Occupied")}
              </span>
            )}
            {r.due_out && (
              <span className="inline-flex items-center gap-1">
                <LogOut className="size-3.5 text-violet-600 dark:text-violet-400" aria-hidden />
                {t("Due out")}
              </span>
            )}
          </div>
        )}
        {r.guest_name && <div className="truncate">{r.guest_name}</div>}
        {r.day_use && (
          <div className="flex items-center gap-1">
            <BedDouble className="size-3.5" aria-hidden />
            {r.etd ? t("Day use · out {time}", { time: r.etd }) : t("Day use")}
          </div>
        )}
        {r.block && (
          <>
            {r.block.reason && <div className="truncate">{t(r.block.reason)}</div>}
            <div>{t("Back on {date}", { date: backOn(r.block.to_date) })}</div>
          </>
        )}
      </div>
      {r.task && (
        <div className="mt-2 text-xs text-zinc-700">
          <div className="truncate font-medium">
            {t(r.task.type)}
            {(!canSupervise || selecting) && ` · ${r.task.assignee ?? t("Unassigned")}`}
          </div>
          {canSupervise && !selecting && (
            <select value="" disabled={busy} onChange={(e) => e.target.value && onAssign(e.target.value)}
              aria-label={`${t("Assign {task} to", { task: t(r.task.type) })} · ${t("Room {n}", { n: r.room_number })}`}
              className="relative mt-1 h-8 w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-2 text-xs max-lg:h-11">
              <option value="">
                {r.task.assignee ?? (staff.length ? t("Choose a housekeeper…") : t("No housekeeping staff"))}
              </option>
              {staff.filter((u) => u.full_name !== r.task!.assignee).map((u) => (
                <option key={u.user} value={u.user}>{u.full_name}</option>
              ))}
            </select>
          )}
        </div>
      )}
      {!selecting && (
        <div className="relative mt-auto space-y-1.5 pt-2">
          {disputed ? (
            <Button variant="outline" className="h-8 w-full justify-center max-lg:h-11" disabled={rc.busy}
              title={translate(disputed.issue)}
              aria-label={`${t("Open case")} · ${t("Room {n}", { n: r.room_number })}`}
              onClick={() => void rc.open(disputed)}>
              {t("Open case")}
            </Button>
          ) : openCase ? (
            <Button variant="outline" className="h-8 w-full justify-center max-lg:h-11" disabled={rc.busy}
              title={translate(openCase.issue)}
              aria-label={`${t("Close case")} · ${t("Room {n}", { n: r.room_number })}`}
              onClick={() => {
                rc.setClosing(openCase.name)
                document.getElementById(ROOM_CASES_ID)?.scrollIntoView({ behavior: "smooth" })
              }}>
              {t("Close case")}
            </Button>
          ) : null}
          <div role="group" aria-label={t("Room {n}", { n: r.room_number })}
            className="grid grid-cols-2 gap-0.5 rounded-lg border border-zinc-300 bg-white p-0.5">
            {(["Clean", "Dirty"] as const).map((s) => {
              const on = r.housekeeping_status === s
              return (
                <button key={s} type="button" aria-pressed={on} disabled={busy} onClick={() => !on && onStatus(s)}
                  className={cn("h-7 min-w-0 truncate rounded-md px-1 text-xs font-medium max-lg:h-10",
                    on ? tone[s] : "text-zinc-600 hover:bg-zinc-100")}>
                  {t(s)}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
