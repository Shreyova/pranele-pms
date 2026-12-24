import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ChefHat, Check, RefreshCw, Clock, X, Undo2, TriangleAlert, Flame, Lock,
  Martini, CookingPot, Utensils, Bell, BellOff, Play, Inbox, Maximize2, Minimize2, Menu,
  Focus, LogOut, Hourglass, MoreVertical, PackageCheck, type LucideIcon,
} from "lucide-react"
import { useNavigate } from "react-router-dom"
import { call, getCurrentProperty } from "../lib/api"
import { serverError } from "../lib/resource"
import { subscribeRealtime } from "../lib/realtime"
import { Button } from "../components/ui/button"
import { PageTitle } from "../components/ui/page-title"
import { cn } from "../lib/utils"
import { cur } from "../lib/money"
import { useFloorFullscreen } from "../lib/kiosk"
import { useT, t as translate, uiDateLocale } from "../lib/i18n"
import { usePref } from "../lib/notifications"
import { playAlarm, playAlert, previewSound, stopAlarm } from "../lib/sound"
import { usePrintStation, type StationPrinter } from "../lib/printStation"


type LineState = "cooking" | "held" | "cancelled" | "done"

interface KotItem {
  name: string
  item_name: string
  qty: number
  instructions: string | null
  /** the choices ticked for the dish (milk, ice, extras), by name */
  modifiers?: string[]
  kot_status: string
  state: LineState
  course: string
  is_veg: 0 | 1 | null
  is_alcohol: 0 | 1 | null
  prep_station: string | null
  allergens: string | null
  allergy_hits: string[]
  fired_at: string | null
  started_at: string | null
  prepared_at: string | null
  void_reason: string | null
}
interface KotOrder {
  name: string
  outlet_name: string
  room_no: string
  table_no: string | null
  creation: string
  notes: string | null
  allergy_note: string | null
  kot_no: number | null
  order_type: string | null
  guests: number | null
  captain: string | null
  /** the waiter on the bill, else the captain's name */
  served_by: string | null
  order_total: number | null
  accepted_at: string | null
  held_courses: string[]
  items: KotItem[]
}

// Defaults; Settings → F&B → Menu master lists overrides per property.
const DEFAULT_COURSES = ["Starter", "Main", "Dessert", "Drink"]
const DEFAULT_STATIONS = ["Kitchen", "Tandoor", "Grill", "Fryer", "Bar"]
// The kitchen's own thresholds, in minutes: fresh, working, needs eyes.
const AMBER_AT = 5
const LATE_AT = 10

const STATION_ICON: Record<string, typeof Flame> = {
  Kitchen: ChefHat, Tandoor: Flame, Grill: Flame, Fryer: CookingPot, Bar: Martini,
}

function parse(iso: string): number {
  return new Date(iso.replace(" ", "T")).getTime()
}
function clockOf(ms: number): string {
  return new Date(ms).toLocaleTimeString(uiDateLocale([]), { hour: "numeric", minute: "2-digit" })
}

/* The cook's clock starts when the course was FIRED, never when the captain
   opened the tab - a table that sat an hour over drinks must not hand the
   kitchen a ticket that is already red. Nothing cooking means no clock: a
   ticket waiting on the pass is the floor's problem, not the line's. */
function firedAgeSecs(o: KotOrder, now: number): number | null {
  const stamps = o.items
    .filter((i) => i.state === "cooking")
    .map((i) => parse(i.fired_at ?? o.creation))
  if (!stamps.length) return null
  return Math.max(0, Math.round((now - Math.min(...stamps)) / 1000))
}

function ageTone(secs: number | null) {
  if (secs === null) return { border: "border-zinc-200", text: "text-zinc-600", bar: "bg-zinc-200" }
  const m = secs / 60
  return m >= LATE_AT
    ? { border: "border-rose-400", text: "text-rose-700", bar: "bg-rose-500" }
    : m >= AMBER_AT
      ? { border: "border-amber-400", text: "text-amber-700 dark:text-amber-300", bar: "bg-amber-500" }
      : { border: "border-emerald-300", text: "text-emerald-700", bar: "bg-emerald-500" }
}

// The word the line uses for a ticket's age, alongside the number.
function statusWord(secs: number | null): string {
  if (secs === null) return "HELD"
  const m = secs / 60
  return m >= LATE_AT ? "LATE" : m >= AMBER_AT ? "COOKING" : "NEW"
}

/* Nothing left to make. The server keeps such a ticket for a few minutes, so a
   wrong tap can be undone from the screen. */
function isReady(o: KotOrder): boolean {
  return o.items.length > 0 && o.items.every((i) => i.state === "done")
}

/* Since the last dish was marked ready; never negative on a device whose clock
   runs behind the hotel's. */
function readySecs(o: KotOrder, now: number): number {
  const stamps = o.items.filter((i) => i.prepared_at).map((i) => parse(i.prepared_at!))
  return stamps.length ? Math.max(0, Math.round((now - Math.max(...stamps)) / 1000)) : 0
}

const READY_TONE = { border: "border-emerald-500", text: "text-emerald-700", bar: "bg-emerald-600" }

/* Ordered -> Fired -> Started -> Ready. Fired is the earliest line sent (a
   coursed table fires more than once); Started the first Start; Ready only
   lands once every live line is away. */
function timeline(o: KotOrder) {
  const firedStamps = o.items.filter((i) => i.fired_at).map((i) => parse(i.fired_at!))
  const startStamps = o.items.filter((i) => i.started_at).map((i) => parse(i.started_at!))
  const live = o.items.filter((i) => i.state === "cooking" || i.state === "done")
  const readyStamps = live.filter((i) => i.prepared_at).map((i) => parse(i.prepared_at!))
  const allAway = live.length > 0 && live.every((i) => i.state === "done")
  return {
    ordered: parse(o.creation),
    fired: firedStamps.length ? Math.min(...firedStamps) : null,
    started: startStamps.length ? Math.min(...startStamps) : o.accepted_at ? parse(o.accepted_at) : null,
    ready: allAway && readyStamps.length ? Math.max(...readyStamps) : null,
  }
}

/* Start is due while a fired line has no start: a new ticket, or a later
   round on one the kitchen already took. Auto KOT starts lines at fire. */
function needsStart(o: KotOrder) {
  return o.items.some((i) => i.state === "cooking" && !i.started_at)
}

/* A ticket fired this long ago with a line nobody has started rings for a
   few seconds, once. The key carries the oldest unstarted fire, so a later
   round on a ticket the kitchen already took can ring again. */
const START_ALARM_AT = LATE_AT
const START_ALARM_MS = 6000
function unstartedSince(o: KotOrder): { key: string; firedAt: number } | null {
  const stamps = o.items
    .filter((i) => i.state === "cooking" && !i.started_at)
    .map((i) => parse(i.fired_at ?? o.creation))
  if (!stamps.length) return null
  const firedAt = Math.min(...stamps)
  return { key: `${o.name}:${firedAt}`, firedAt }
}
function startOverdue(o: KotOrder, now: number): string | null {
  const u = unstartedSince(o)
  return u && now - u.firedAt >= START_ALARM_AT * 60_000 ? u.key : null
}

function progressOf(o: KotOrder) {
  const live = o.items.filter((i) => i.state === "cooking" || i.state === "done")
  return { done: live.filter((i) => i.state === "done").length, total: live.length }
}

/* Where the food goes, in the words the kitchen uses. Takeaway and delivery
   have no table or room, and the pass needs to know to pack them. */
function destination(o: KotOrder): string {
  if (o.order_type === "Takeaway") return translate("Takeaway")
  if (o.order_type === "Delivery") return translate("Delivery")
  if (o.room_no) return translate("Room {n}", { n: String(o.room_no) })
  if (o.table_no) return translate("Table {n}", { n: String(o.table_no) })
  return o.outlet_name
}

/* Tags for work the ticket implies but never lists: room service needs a tray
   laid up, takeaway needs packing. The chef would otherwise plate it wrong. */
function serviceTags(o: KotOrder): string[] {
  if (o.order_type === "Room Service") return ["TRAY SET-UP"]
  if (o.order_type === "Takeaway" || o.order_type === "Delivery") return ["PACK TO GO"]
  return []
}

function groupBy(items: KotItem[], key: (i: KotItem) => string, order: string[]): [string, KotItem[]][] {
  const seen = [...new Set(items.map(key))]
  const ranked = [...seen].sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
  })
  return ranked.map((k) => [k, items.filter((i) => key(i) === k)] as [string, KotItem[]])
}

// A ticking clock, so the board ages between refetches instead of jumping.
function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

function VegDot({ veg }: { veg: 0 | 1 | null }) {
  const { t } = useT()
  if (veg === null) return null
  // The Indian mark: green dot in a green square = veg, maroon triangle in a
  // maroon square = non-veg. Shape carries it, so it survives a colourblind
  // cook and a sun-washed screen.
  return (
    <span role="img"
      aria-label={(veg ? t("Veg") : t("Non-veg"))}
      className={cn("grid size-4 shrink-0 place-items-center rounded-[3px] border-2",
        veg ? "border-emerald-600" : "border-rose-700")}>
      {veg ? (
        <span className="size-1.5 rounded-full bg-emerald-600" />
      ) : (
        <span className="size-0 border-x-[3px] border-b-[5px] border-x-transparent border-b-rose-700" />
      )}
    </span>
  )
}

/* The allergen alarm. The match is a guard, not a guarantee, so the guest's
   own words always ride along with it. */
function AllergyBadge({ hits }: { hits: string[] }) {
  const { t } = useT()
  if (!hits.length) return null
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-1.5 text-base font-semibold text-white">
      <TriangleAlert className="size-4 shrink-0" aria-hidden />{hits.join(" · ")} {t("allergy")}
    </span>
  )
}

/* The word and sign for where a ticket stands. Waiting is amber until it is
   late; a ticket whose every line was cancelled has no word of its own. */
function TicketState({ order, now }: { order: KotOrder; now: number }) {
  const { t } = useT()
  const secs = firedAgeSecs(order, now)
  const word = statusWord(secs)
  const [Icon, label, tone]: [LucideIcon, string, string] = isReady(order)
    ? [Check, t("READY"), READY_TONE.text]
    : word === "LATE" ? [TriangleAlert, t("LATE"), ageTone(secs).text]
      : needsStart(order) ? [Hourglass, t("WAITING"), "text-amber-700 dark:text-amber-300"]
        : word === "HELD" ? [Lock, t("HELD"), "text-zinc-600"]
          : word === "COOKING" ? [Flame, t("COOKING"), ageTone(secs).text]
            : [Inbox, t("NEW"), ageTone(secs).text]
  if (word === "HELD" && !isReady(order) && !order.held_courses.length) return null
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 text-base font-semibold", tone,
      startOverdue(order, now) && "animate-pulse motion-reduce:animate-none")}>
      <Icon className="size-4" aria-hidden />{label}
    </span>
  )
}

function StationHead({ station, count }: { station: string; count: number }) {
  const { t, tn } = useT()
  const Icon = STATION_ICON[station] ?? Utensils
  return (
    <div className="flex items-center gap-2 pt-3 text-base text-zinc-600">
      <Icon className="size-4" aria-hidden />
      <span className="font-semibold">{t(station)}</span>
      <span>{tn(count, "{n} item", "{n} items")}</span>
    </div>
  )
}

function Timeline({ order, now }: { order: KotOrder; now: number }) {
  const { t } = useT()
  const tl = timeline(order)
  const p = progressOf(order)
  const steps: [typeof Inbox, string, number | null][] = [
    [Inbox, t("Ordered"), tl.ordered], [Flame, t("Fired"), tl.fired],
    [Play, t("Started"), tl.started], [Check, t("Ready"), tl.ready],
  ]
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-y border-zinc-200 px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {steps.map(([Icon, label, at]) => (
          <div key={label} className="flex items-center gap-1.5 text-base">
            <Icon className={cn("size-4", at ? "text-brand-600" : "text-zinc-400")} aria-hidden />
            <span className={at ? "font-semibold text-zinc-800" : "text-zinc-500"}>{translate(label)}</span>
            <span className={cn("tabular-nums", at ? "text-zinc-600" : "text-zinc-500")}>
              {at ? clockOf(at) : "-"}
            </span>
          </div>
        ))}
      </div>
      {p.total > 0 && (
        <span className="text-base font-semibold tabular-nums text-zinc-700">{p.done} / {p.total} {t("ready")}</span>
      )}
      <span className="sr-only">{now}</span>
    </div>
  )
}

function Line({ it, order, busy, onAction, big }: {
  it: KotItem; order: KotOrder; busy: string | null
  onAction: (fn: string, params: Record<string, unknown>) => void
  big?: boolean
}) {
  const { t } = useT()
  const done = it.state === "done"
  const size = big ? "text-lg" : "text-base"
  return (
    <li className={cn("flex items-center gap-2", big ? "py-3" : "py-2")}>
      <span className={cn("shrink-0 font-bold tabular-nums", big ? "w-9 text-xl" : "w-6 text-lg/6",
        done ? "text-zinc-500" : "text-zinc-900")}>
        {Math.round(it.qty)}
      </span>
      <VegDot veg={it.is_veg} />
      <div className={cn("min-w-0 flex-1", size)}>
        <span className={cn("font-semibold", done ? "text-zinc-500 line-through" : "text-zinc-900")}>
          {it.item_name}
        </span>
        {!done && !!it.allergy_hits.length && <div><AllergyBadge hits={it.allergy_hits} /></div>}
        {!!it.modifiers?.length && (
          <div className={cn("flex flex-wrap gap-x-2", done ? "text-zinc-500" : "text-zinc-700")}>
            {it.modifiers.map((m) => <span key={m}>+ {m}</span>)}
          </div>
        )}
        {it.instructions && (
          <div className={cn("font-bold", done ? "text-zinc-500" : "text-rose-700")}>
            {done ? it.instructions : `! ${it.instructions}`}
          </div>
        )}
      </div>
      {done ? (
        <Button variant="ghost" disabled={busy === order.name + it.name}
          onClick={() => onAction("recall_prepared", { item_row: it.name })}
          title={t("Undo - put it back on the board")}
          className={cn("min-h-11 shrink-0 text-emerald-700!", big ? "px-5 text-lg!" : "px-2 text-base!")}>
          <Check className="size-4" aria-hidden />{t("Ready")}
        </Button>
      ) : order.accepted_at ? (
        <Button variant="outline" disabled={busy === order.name + it.name}
          onClick={() => onAction("mark_prepared", { item_row: it.name })}
          className={cn("min-h-11 shrink-0", big ? "px-5 text-lg!" : "px-2.5 text-base!")}>
          {t("Mark ready")}
        </Button>
      ) : null}
    </li>
  )
}

/* One ticket on the board. Its head opens the whole ticket; the dishes and
   the ticket's next step are worked from the card itself. */
function TicketCard({ order: o, now, busy, courses, opened, onOpen, onAction }: {
  order: KotOrder
  now: number
  busy: string | null
  courses: string[]
  opened: boolean
  onOpen: () => void
  onAction: (fn: string, params: Record<string, unknown>) => void
}) {
  const { t } = useT()
  const secs = firedAgeSecs(o, now)
  const ready = isReady(o)
  const tone = ready ? READY_TONE : ageTone(secs)
  const live = o.items.filter((i) => i.state === "cooking" || i.state === "done")
  const held = o.items.filter((i) => i.state === "held")
  const cancelled = o.items.filter((i) => i.state === "cancelled")
  const p = progressOf(o)
  const tl = timeline(o)
  const stations = [...new Set(live.map((i) => i.prep_station).filter((x): x is string => !!x))]
  const anyCooking = live.some((i) => i.state === "cooking")
  // not started in time: the card is ringed, as the alarm sounds
  const overdue = !ready && !!startOverdue(o, now)
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-xl border bg-white",
      cancelled.length ? "border-rose-500" : tone.border,
      opened ? "ring-2 ring-brand-600" : overdue && "ring-2 ring-rose-300")}>
      <div className={cn("h-1.5 w-full shrink-0", tone.bar)} />
      <button type="button" data-ticket={o.name} onClick={onOpen} aria-expanded={opened}
        className="w-full px-3 py-2 text-start text-base text-zinc-600 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 text-xl font-semibold text-zinc-900">{destination(o)}</span>
          <span className={cn("inline-flex shrink-0 items-center gap-1 text-xl font-bold tabular-nums", tone.text)}>
            {ready ? <Check className="size-4" aria-hidden /> : <Clock className="size-4" aria-hidden />}
            {ready ? translate("{v0}m ago", { v0: String(Math.floor(readySecs(o, now) / 60)) })
              : secs === null ? "-" : translate("{v0}m", { v0: String(Math.floor(secs / 60)) })}
          </span>
        </span>
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            {[o.kot_no ? translate("KOT {v0}", { v0: String(o.kot_no) }) : null,
              // takeaway and delivery are the title already
              o.order_type && (o.room_no || o.table_no) ? translate(o.order_type) : null].filter(Boolean).join(" · ")}
          </span>
          <TicketState order={o} now={now} />
        </span>
        <span className="block">
          {[o.guests ? translate("{diners} guests", { diners: String(o.guests) }) : null,
            o.served_by, ...stations.map((x) => translate(x))].filter(Boolean).join(" · ")}
        </span>
        <span className="flex flex-wrap gap-x-3 tabular-nums">
          {tl.fired && (
            <span className="inline-flex items-center gap-1">
              <Flame className="size-4" aria-hidden />{translate("Fired {time}", { time: clockOf(tl.fired) })}
            </span>
          )}
          {tl.started && (
            <span className="inline-flex items-center gap-1">
              <Play className="size-4" aria-hidden />{translate("Started {time}", { time: clockOf(tl.started) })}
            </span>
          )}
        </span>
        {serviceTags(o).map((x) => (
          <span key={x} className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2 font-semibold text-brand-800">
            <PackageCheck className="size-4" aria-hidden />{translate(x)}
          </span>
        ))}
      </button>

      {o.allergy_note && (
        <div className="flex items-start gap-1.5 bg-rose-600 px-3 py-1.5 text-base font-semibold text-white">
          <TriangleAlert className="mt-1 size-4 shrink-0" aria-hidden />
          <span className="min-w-0">{t("Guest allergy")}: {o.allergy_note}</span>
        </div>
      )}

      {cancelled.length > 0 && (
        <button type="button" onClick={onOpen}
          className="min-h-11 bg-rose-50 px-3 py-1.5 text-start text-base text-rose-700">
          <span className="flex items-center gap-1.5 font-semibold">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />{cancelled.length} {t("CANCELLED - STOP")}
          </span>
          {cancelled.map((it) => (
            <span key={it.name} className="block line-through">{Math.round(it.qty)}× {it.item_name}</span>
          ))}
        </button>
      )}

      <div className="flex-1 border-t border-zinc-200 px-3 pb-2">
        {groupBy(live, (i) => i.course, courses).map(([course, items]) => (
          <div key={course}>
            <div className="pt-2 text-base text-zinc-600">{t(course)}</div>
            <ul className="divide-y divide-zinc-200">
              {items.map((it) => <Line key={it.name} it={it} order={o} busy={busy} onAction={onAction} />)}
            </ul>
          </div>
        ))}
        {o.notes && (
          <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-base text-amber-900">{o.notes}</p>
        )}
      </div>

      {o.held_courses.map((course) => (
        <div key={course} className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-1.5 ps-2.5">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-base font-semibold text-amber-800">
            <Lock className="size-4 shrink-0" aria-hidden />{t("{course} held · {n}", {
              course: translate(course),
              n: held.filter((i) => i.course === course).length,
            })}
          </span>
          <Button variant="outline" disabled={busy === o.name + course}
            onClick={() => onAction("fire_kot", { course })}
            className="min-h-11 shrink-0 text-base!">
            <Flame className="size-4" aria-hidden />{t("Fire")}
          </Button>
        </div>
      ))}

      {p.total > 0 && (
        <div className="flex items-center justify-between gap-3 px-3 pb-3">
          <span className="shrink-0 text-base tabular-nums text-zinc-600">
            {p.done} {t("of")} {p.total} {t("ready")}
          </span>
          {!anyCooking ? null : needsStart(o) ? (
            <Button disabled={busy === o.name} onClick={() => onAction("accept_ticket", {})}
              className="min-h-11 flex-1 justify-center text-base! dark:text-zinc-950">
              <Play className="size-4" aria-hidden />{t("Start")}
            </Button>
          ) : (
            <Button disabled={busy === o.name} onClick={() => onAction("mark_prepared", {})}
              className="min-h-11 flex-1 justify-center text-base! dark:text-zinc-950">
              <Check className="size-4" aria-hidden />{t("All ready")}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/* The ticket opens as a drawer over the right half, never full screen: the
   board is what the line works from and it stays readable and tappable, so
   tapping another card swaps this panel rather than needing a close first.
   The board reflows into the free half (see the grid below) so no card ends
   up hidden underneath. Targets stay large - gloved, wet, greasy hands. */
function TicketDetail({ order, onClose, onAction, busy, now, stations }: {
  order: KotOrder
  onClose: () => void
  onAction: (fn: string, params: Record<string, unknown>) => void
  busy: string | null
  now: number
  stations: string[]
}) {
  const { t } = useT()
  const secs = firedAgeSecs(order, now)
  const ready = isReady(order)
  const tone = ready ? READY_TONE : ageTone(secs)
  const live = order.items.filter((i) => i.state === "cooking" || i.state === "done")
  const held = order.items.filter((i) => i.state === "held")
  const cancelled = order.items.filter((i) => i.state === "cancelled")
  const anyDone = live.some((i) => i.state === "done")
  const anyCooking = live.some((i) => i.state === "cooking")

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", esc)
    return () => window.removeEventListener("keydown", esc)
  }, [onClose])
  // a keyboard lands in the ticket it opened, not behind it
  const panel = useRef<HTMLElement>(null)
  useEffect(() => { panel.current?.focus() }, [order.name])

  return (
    <aside ref={panel} tabIndex={-1}
      aria-label={t("Ticket {kot} {dest}", {
        kot: order.kot_no ?? "",
        dest: destination(order),
      })}
      className="fixed inset-y-0 end-0 z-50 flex w-full flex-col border-s border-zinc-200 bg-white shadow-2xl outline-none sm:w-1/2 sm:max-w-[40rem]">
      <div className={cn("h-1.5 w-full shrink-0", tone.bar)} />
      <header className="flex shrink-0 items-start justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold text-zinc-900">{destination(order)}</h2>
          <div className="mt-1 text-base text-zinc-600">
            {[order.kot_no ? translate("KOT {v0}", { v0: String(order.kot_no) }) : null,
              order.order_type && (order.room_no || order.table_no) ? translate(order.order_type) : null,
              order.guests ? translate("{diners} guests", { diners: String(order.guests) }) : null,
              order.served_by ? translate("Served by: {name}", { name: order.served_by }) : null,
              order.outlet_name,
              order.order_total ? translate("Order {amount}", { amount: String(`${cur()}${Math.round(order.order_total)}`) }) : null]
              .filter(Boolean).join(" · ")}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex flex-col items-end">
            <span className={cn("text-2xl font-bold tabular-nums", tone.text)}>
              {ready ? translate("{v0}m ago", { v0: String(Math.floor(readySecs(order, now) / 60)) })
                : secs === null ? "-" : translate("{v0}m", { v0: String(Math.floor(secs / 60)) })}
            </span>
            <TicketState order={order} now={now} />
          </div>
          <button type="button" onClick={onClose} aria-label={t("Back to board")} title={t("Back to board")}
            className="grid size-12 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100">
            <X className="size-6" aria-hidden />
          </button>
        </div>
      </header>

      <Timeline order={order} now={now} />

      <div className="flex-1 overflow-y-auto px-5 py-3">
        {order.allergy_note && (
          <div className="mb-3 flex items-start gap-2 rounded-xl bg-rose-600 px-4 py-3 text-white">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p className="text-lg font-semibold">{t("Guest allergy")}: {order.allergy_note}</p>
          </div>
        )}

        {cancelled.map((it) => (
          <div key={it.name} className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-base font-semibold text-rose-700">
                <TriangleAlert className="size-4 shrink-0" aria-hidden />{t("CANCELLED - STOP COOKING")}
              </div>
              <div className="text-lg font-semibold text-rose-900 line-through">
                {Math.round(it.qty)}× {it.item_name}
              </div>
              {it.void_reason && <div className="text-base text-rose-700">{it.void_reason}</div>}
            </div>
            <Button variant="outline" disabled={busy === order.name + it.name}
              onClick={() => onAction("acknowledge_void", { item_row: it.name })}
              className="min-h-12 shrink-0 px-5 text-lg!">
              {t("Got it")}
            </Button>
          </div>
        ))}

        {groupBy(live, (i) => i.prep_station ?? "Kitchen", stations).map(([station, items]) => (
          <div key={station}>
            <StationHead station={station} count={items.length} />
            <ul className="divide-y divide-zinc-200">
              {items.map((it) => (
                <Line key={it.name} it={it} order={order} busy={busy} onAction={onAction} big />
              ))}
            </ul>
          </div>
        ))}

        {order.held_courses.map((course) => {
          const items = held.filter((i) => i.course === course)
          if (!items.length) return null
          return (
            <div key={course} className="mt-4 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-base font-semibold text-amber-800">
                  <Lock className="size-4" aria-hidden />{translate(course)} · {t("held")}
                </span>
                <Button variant="outline" disabled={busy === order.name + course}
                  onClick={() => onAction("fire_kot", { course })}
                  className="min-h-12 px-5 text-lg!">
                  <Flame className="size-5" aria-hidden />{t("Fire {course}", { course: translate(course).toLowerCase() })}
                </Button>
              </div>
              <ul className="space-y-1.5">
                {items.map((it) => (
                  <li key={it.name} className="flex items-center gap-2 text-lg text-zinc-700">
                    <span className="w-6 shrink-0 font-semibold tabular-nums">
                      {Math.round(it.qty)}
                    </span>
                    <VegDot veg={it.is_veg} />
                    <span>{it.item_name}</span>
                    <AllergyBadge hits={it.allergy_hits} />
                  </li>
                ))}
              </ul>
            </div>
          )
        })}

        {order.notes && (
          <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900">
            <span className="font-semibold">{t("Table note")}: </span>{order.notes}
          </p>
        )}
      </div>

      <footer className="flex shrink-0 items-center gap-3 border-t border-zinc-200 p-4 empty:hidden">
        {anyDone && (
          <Button variant="outline" disabled={busy === order.name}
            onClick={() => onAction("recall_prepared", {})}
            className="min-h-14 shrink-0 px-6 text-lg!">
            <Undo2 className="size-5" aria-hidden />{t("Recall")}
          </Button>
        )}
        {needsStart(order) ? (
          <Button disabled={busy === order.name} onClick={() => onAction("accept_ticket", {})}
            className="min-h-14 flex-1 justify-center text-lg! dark:text-zinc-950">
            <Play className="size-5" aria-hidden />{t("Start")}
          </Button>
        ) : anyCooking ? (
          <Button disabled={busy === order.name} onClick={() => onAction("mark_prepared", {})}
            className="min-h-14 flex-1 justify-center text-lg! dark:text-zinc-950">
            <Check className="size-5" aria-hidden />{t("All ready - send to pass")}
          </Button>
        ) : null}
      </footer>
    </aside>
  )
}

export default function Kitchen() {
  const { t } = useT()
  const [station, setStation] = useState("")
  const [outlet, setOutlet] = useState("")
  const [outlets, setOutlets] = useState<{ name: string; outlet_name: string }[]>([])
  const [stations, setStations] = useState<string[]>(DEFAULT_STATIONS)
  const [courses, setCourses] = useState<string[]>(DEFAULT_COURSES)
  const [orders, setOrders] = useState<KotOrder[]>([])
  // the outlet and station the queue on screen was fetched for: a new one is a
  // first look, so the start alarm does not ring for tickets already late
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null) // the last action the server refused
  const [openOrder, setOpenOrder] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  // the POS and kitchen sound has its own switch (also in the sidebar)
  const [sound, setSoundPref] = usePref("pos")
  const rootRef = useRef<HTMLDivElement>(null)
  const openOrderRef = useRef<string | null>(null)
  openOrderRef.current = openOrder
  const { floorOn, kioskOn, browserFs, toggleBrowserFs, toggleFocus, exitFloor } = useFloorFullscreen(rootRef, {
    blockEscape: () => !!openOrderRef.current,
  })
  const navigate = useNavigate()
  const now = useNow()

  useEffect(() => {
    call<{ name: string; outlet_name: string }[]>("kamra.pos.outlets", { property: getCurrentProperty() })
      .then(setOutlets).catch(() => {})
    call<{ prep_stations: string[]; courses: string[] }>("kamra.settings.menu_masters", {
      property: getCurrentProperty(),
    }).then((m) => {
      if (m.prep_stations?.length) setStations(m.prep_stations)
      if (m.courses?.length) setCourses(m.courses)
    }).catch(() => {})
  }, [])

  // Print station: this screen prints a kitchen printer's tickets on the
  // printer attached to this device.
  const [stationPrinters, setStationPrinters] = useState<StationPrinter[]>([])
  const printStation = usePrintStation()
  useEffect(() => {
    call<StationPrinter[]>("kamra.printing.printers", { property: getCurrentProperty() })
      .then((ps) => setStationPrinters(ps.filter((p) => p.connection === "Print station" && !p.disabled)))
      .catch(() => {})
  }, [])

  const load = useCallback(() => {
    call<KotOrder[]>("kamra.pos.kitchen_queue", {
      property: getCurrentProperty(),
      outlet: outlet || null,
      station: station || null,
    }).then((rows) => { setOrders(rows); setLoadedFor(`${outlet}|${station}`) }).catch(() => {})
  }, [station, outlet])

  useEffect(() => {
    load()
    // live: re-fetch the moment an order fires or a line is marked ready
    // (socket via subscribeRealtime, with its own polling fallback)
    const unsub = subscribeRealtime(load, {
      filter: (e) => e.doctype === "POS Order" && (!outlet || !e.outlet || e.outlet === outlet),
      fallbackMs: 5000,
    })
    const t = setInterval(load, 15_000) // safety net
    return () => { unsub(); clearInterval(t) }
  }, [load, outlet])

  // Chime only for work that arrives after this screen has settled, so a
  // reload or a filter change does not sound like a rush: a ticket that was not
  // cooking and now has a dish the screen did not have. A finished ticket given
  // another round counts; an undo does not.
  const seen = useRef<{ cooking: Set<string>; dishes: Set<string> } | null>(null)
  useEffect(() => {
    const before = seen.current
    seen.current = {
      cooking: new Set(orders.filter((o) => !isReady(o)).map((o) => o.name)),
      dishes: new Set(orders.flatMap((o) => o.items.map((i) => i.name))),
    }
    const fresh = !!before && orders.some((o) => !isReady(o) && !before.cooking.has(o.name)
      && o.items.some((i) => !before.dishes.has(i.name)))
    if (fresh && sound) playAlert("pos")
  }, [orders, sound])

  // Nobody has started a ticket for START_ALARM_AT minutes: one alarm, however
  // many tickets cross the line together. Tickets already late on a first look
  // (opening the screen, a reload, another outlet or station) are taken as
  // known and stay quiet. With Sound off nothing is recorded, so a ticket that
  // went late meanwhile rings once Sound is back on.
  const alarmed = useRef<Set<string>>(new Set())
  const primedFor = useRef<string | null>(null)
  useEffect(() => {
    if (loadedFor === null) return
    const due = orders.map((o) => startOverdue(o, now))
      .filter((k): k is string => !!k && !alarmed.current.has(k))
    if (primedFor.current !== loadedFor) {
      primedFor.current = loadedFor
      due.forEach((k) => alarmed.current.add(k))
      return
    }
    if (!due.length || !sound) return
    due.forEach((k) => alarmed.current.add(k))
    playAlarm("pos", START_ALARM_MS)
  }, [orders, now, sound, loadedFor])
  // Sound off silences an alarm already sounding; so does leaving the screen.
  useEffect(() => { if (!sound) stopAlarm() }, [sound])
  useEffect(() => () => stopAlarm(), [])

  const toggleSound = useCallback(() => {
    setSoundPref(!sound)
    if (!sound) previewSound() // confirm it works, and unlock audio on this tap
  }, [sound, setSoundPref])

  const act = useCallback(async (order: string, fn: string, params: Record<string, unknown>) => {
    setBusy(order + (params.item_row ?? params.course ?? ""))
    setError(null)
    try {
      await call(`kamra.pos.${fn}`, { order, ...params })
    } catch (e) {
      // e.g. an undo on a ticket whose ready minutes have just run out
      setError(serverError(e))
    } finally {
      setBusy(null)
      load()
    }
  }, [load])

  // Oldest fired ticket first: the board reads top-left to bottom-right, and
  // the thing closest to being late should be the first thing a cook sees.
  const sorted = useMemo(() => {
    return [...orders].sort((a, b) => {
      if (isReady(a) !== isReady(b)) return isReady(a) ? 1 : -1
      const sa = firedAgeSecs(a, now), sb = firedAgeSecs(b, now)
      if (sa === null) return sb === null ? 0 : 1
      if (sb === null) return -1
      return sb - sa
    })
  }, [orders, now])

  // The open ticket is re-read from the live list, so it stays in step with
  // the board; once it leaves (its ready minutes run out, or it is cancelled
  // and acknowledged) we fall back to the board rather than stranding the chef
  // on a dead ticket.
  const open = openOrder ? orders.find((o) => o.name === openOrder) : undefined
  useEffect(() => {
    // Clear even when the queue empties - requiring orders.length left a stale
    // openOrder that blocked Escape from exiting kiosk with no drawer visible.
    if (openOrder && !open) setOpenOrder(null)
  }, [openOrder, orders, open])

  const closeTicket = useCallback(() => {
    // back to the card it was opened from, for a keyboard
    const card = rootRef.current?.querySelector<HTMLElement>(`[data-ticket="${openOrderRef.current}"]`)
    setOpenOrder(null)
    card?.focus({ preventScroll: true })
  }, [])

  const waitingTickets = t("{n} tickets", { n: orders.filter((o) => !isReady(o)).length })
  const menuItem = "flex w-full items-center gap-2.5 px-3 py-3 text-start text-sm text-zinc-700 hover:bg-zinc-50"

  return (
    <div ref={rootRef} className={cn("flex h-full min-h-0 flex-col gap-3 overflow-hidden",
      floorOn && "bg-zinc-50 p-3",
      open && "sm:pe-[calc(min(50vw,40rem)+0.75rem)]")}>
      {/* the title sits in the shell's top bar; focus mode and full screen hide that bar */}
      {!floorOn && <PageTitle>{t("Kitchen pass")}</PageTitle>}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {floorOn && <h1 className="text-xl font-semibold text-zinc-900">{t("Kitchen pass")}</h1>}
        <select aria-label={t("Outlet")}
          className="h-11 min-w-0 max-w-[14rem] rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium"
          value={outlet} onChange={(e) => setOutlet(e.target.value)}>
          <option value="">{t("All outlets")}</option>
          {outlets.map((o) => <option key={o.name} value={o.name}>{o.outlet_name}</option>)}
        </select>
        <div role="group" aria-label={t("Station")} className="flex max-w-full overflow-x-auto rounded-xl bg-zinc-100 p-1">
          {["", ...stations].map((s) => (
            <button key={s} type="button" onClick={() => setStation(s)} aria-pressed={station === s}
              className={cn("h-11 shrink-0 rounded-lg px-3 text-sm font-medium transition",
                station === s ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
              {s ? t(s) : t("All")}
            </button>
          ))}
        </div>
        <span className="text-sm tabular-nums text-zinc-600">{waitingTickets}</span>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {(stationPrinters.length > 0 || printStation.printer) && (
            <label className="inline-flex items-center gap-1.5"
              title={(printStation.error
                ? printStation.error
                : printStation.last
                  ? t("Last printed {n} ticket(s) at {time}", {
                    n: printStation.last.count,
                    time: printStation.last.at.toLocaleTimeString(uiDateLocale([]), { hour: "2-digit", minute: "2-digit" }),
                  })
                  : t("Tickets for this printer print on this device's default printer."))}>
              {printStation.printer && (
                <span aria-hidden className={cn("size-2 rounded-full", printStation.error ? "bg-rose-600" : "bg-emerald-600")} />
              )}
              <select aria-label={t("Print station")}
                className="h-11 min-w-0 max-w-[14rem] rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium"
                value={printStation.printer} onChange={(e) => printStation.choose(e.target.value)}>
                <option value="">{t("Don't print here")}</option>
                {stationPrinters.map((p) => (
                  <option key={p.name} value={p.name}>{t("Print for {printer}", { printer: p.printer_name })}</option>
                ))}
              </select>
            </label>
          )}
          <Button variant="outline" onClick={toggleSound} aria-pressed={sound} className="h-11">
            {sound ? <Bell className="size-4" aria-hidden /> : <BellOff className="size-4" aria-hidden />}
            {t("Sound {state}", { state: sound ? t("on") : t("off") })}
          </Button>
          {kioskOn && (
            <Button variant="outline" onClick={exitFloor} className="h-11" title={translate("Show the app menu (Esc)")}>
              <Menu className="size-4" aria-hidden />{translate("Menu")}
            </Button>
          )}
          <div className="relative">
            <button type="button" onClick={() => setMoreOpen((v) => !v)}
              className="grid size-11 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100"
              title={t("More")} aria-label={t("More")} aria-expanded={moreOpen}>
              <MoreVertical className="size-5" aria-hidden />
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMoreOpen(false)} aria-hidden />
                <div className="absolute end-0 top-full z-30 mt-1 w-72 rounded-xl border border-zinc-200 bg-white py-1 shadow-lg">
                  <button type="button" className={menuItem} onClick={() => { toggleFocus(); setMoreOpen(false) }}>
                    <Focus className="size-4 text-zinc-500" aria-hidden />
                    {kioskOn ? t("Show PMS menus (Esc)") : t("Focus mode - hide PMS menus")}
                  </button>
                  <button type="button" className={menuItem} onClick={() => { toggleBrowserFs(); setMoreOpen(false) }}>
                    {browserFs ? <Minimize2 className="size-4 text-zinc-500" aria-hidden /> : <Maximize2 className="size-4 text-zinc-500" aria-hidden />}
                    {browserFs ? t("Exit full screen (Esc)") : t("Browser full screen")}
                  </button>
                  <button type="button" className={menuItem} onClick={() => { load(); setMoreOpen(false) }}>
                    <RefreshCw className="size-4 text-zinc-500" aria-hidden />{t("Refresh")}
                  </button>
                  <button type="button" className={menuItem} onClick={() => { setMoreOpen(false); exitFloor(); navigate("/") }}>
                    <LogOut className="size-4 text-zinc-500" aria-hidden />{t("Exit the kitchen pass - back to the PMS")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {printStation.error && (
        <p role="alert" className="shrink-0 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">
          {printStation.error}
        </p>
      )}
      {error && (
        <div role="alert" className="flex shrink-0 items-center justify-between gap-3 rounded-lg border border-rose-300 bg-rose-50 px-3 text-sm font-medium text-rose-800">
          <span className="py-2">{error}</span>
          <button type="button" className="min-h-11 shrink-0 px-2 underline" onClick={() => setError(null)}>{t("Dismiss")}</button>
        </div>
      )}

      {orders.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-zinc-300 p-12 text-center text-base text-zinc-600">
          {t("No open tickets. The kitchen is clear.")}
        </div>
      ) : (
        // one to four cards a row, by the room there is; auto-rows-max keeps
        // every dish in view on a full board, where rows were squeezed before
        <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(min(100%,max(17rem,calc((100%-2.25rem)/4))),1fr))] content-start gap-3 overflow-y-auto p-1">
          {sorted.map((o) => (
            <TicketCard key={o.name} order={o} now={now} busy={busy} courses={courses} opened={open?.name === o.name}
              onOpen={() => setOpenOrder(o.name)} onAction={(fn, params) => act(o.name, fn, params)} />
          ))}
        </div>
      )}

      {open && (
        <TicketDetail order={open} busy={busy} now={now} stations={stations}
          onClose={closeTicket}
          onAction={(fn, params) => act(open.name, fn, params)} />
      )}
    </div>
  )
}
