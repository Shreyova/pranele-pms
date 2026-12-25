import { useCallback, useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react"
import {
  Ban, CalendarCheck, CircleAlert, CircleCheck, Clock, LogIn, Moon, Snowflake, UserX, UsersRound, type LucideIcon,
} from "lucide-react"

import { Button } from "../../components/ui/button"
import { Problem } from "../../components/ui/section-card"
import { Sheet } from "../../components/ui/sheet"
import { call, serverError } from "../../lib/api"
import { useT } from "../../lib/i18n"
import { locale } from "../../lib/money"
import { shortDay } from "../../lib/shortDay"
import { cn } from "../../lib/utils"

/** What the parts of the Recreation screen share. */

export interface Facility {
  name: string
  facility_name: string
  category: string
  capacity: number
  access: string
  price: number
  status: string
  inside: number
  opens: string | null
  closes: string | null
  state: "Open" | "Near capacity" | "Full" | "Closed"
  slot_minutes?: number | null
}
export interface Visit { name: string; facility_name: string; who: string; payment_mode: string; amount: number }
export interface Plan {
  name: string; plan_name: string; period: string; price: number; visit_limit: number; facilities: string[]
  members_allowed?: number
}
export interface Customer { name: string; full_name: string; phone: string | null }
export interface Desk { facilities: Facility[]; visits: Visit[]; plans: Plan[]; customers: Customer[] }
export interface Expiring { name: string; customer: string; customer_name: string; plan_name: string; ends_on: string }
export interface MembershipRow {
  name: string; plan_name: string; status: string; starts_on: string; ends_on: string
  frozen_on: string | null; visits_left: number | null; facilities: string[]; opens_here: boolean | null
  holder?: string | null; members?: string[]; member_ids?: string[]; company?: string | null
}
export interface HourRow {
  kind: "Work" | "Break" | "Day off"; weekday: string | null; on_date: string | null
  starts: string | null; ends: string | null
}
export interface Treatment {
  name: string; treatment_name: string; duration: number; price: number; facility: string | null
  category: string | null; kind: string | null; includes: string[]
}
export interface Therapist { name: string; therapist_name: string; skills: string[]; hours: HourRow[] }
export interface Spa { treatments: Treatment[]; therapists: Therapist[] }

export const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
/** An input in a page's row of controls: as wide as it needs. */
export const controlCls = inputCls.replace("w-full", "max-w-full")

export const payModes = () => ["Cash", "Card", ...locale().instant_payment_modes]
export const hm = (at: string) => at.slice(11, 16)

/** A read from the server. An answer to an earlier question is dropped, so
 *  a slow one never lands under another day, facility or customer. */
export function useCall<T>(method: string | null, args: Record<string, unknown>) {
  const key = JSON.stringify([method, args])
  const [got, setGot] = useState<{ key: string; data: T | null; error: string } | null>(null)
  const turn = useRef(0)
  const reload = useCallback(() => {
    const [ask, withArgs] = JSON.parse(key) as [string | null, Record<string, unknown>]
    const mine = ++turn.current
    if (!ask) return
    call<T>(ask, withArgs)
      .then((data) => { if (mine === turn.current) setGot({ key, data, error: "" }) })
      .catch((e) => { if (mine === turn.current) setGot({ key, data: null, error: serverError(e) }) })
  }, [key])
  useEffect(() => {
    reload()
    return () => { turn.current++ }
  }, [reload])
  const now = got?.key === key ? got : null
  return { data: now?.data ?? null, error: now?.error ?? "", reload }
}

/** Runs a change: one at a time, what the server refused, the receipt it
 *  returns, and a reload. */
export function useRun(after?: () => void, onReceipt?: (name: string) => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError("")
    try {
      const out = await fn() as { receipt?: string | null } | undefined
      after?.()
      if (out && typeof out === "object" && out.receipt) onReceipt?.(out.receipt)
      return true
    } catch (e) {
      setError(serverError(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run, clear: () => setError("") }
}
export type Run = ReturnType<typeof useRun>["run"]

export function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-sm font-medium text-zinc-700">{label}</span>
      {children}
    </label>
  )
}

/** Tick boxes for a set of records, under one heading. */
export function Ticks({ label, options, value, onChange }: {
  label: string; options: { name: string; label: ReactNode }[]; value: string[]; onChange: (v: string[]) => void
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-zinc-700">{label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-zinc-700">
        {options.map((o) => (
          <label key={o.name} className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-brand-600" checked={value.includes(o.name)}
              onChange={(e) => onChange(e.target.checked ? [...value, o.name] : value.filter((n) => n !== o.name))} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** A form at the side. It asks before it drops what was typed. */
export function FormSheet({ title, changed, error, busy, submit, ready, onSubmit, onClose, children }: {
  title: string; changed: boolean; error: string; busy: boolean
  /** the button's words; leave out where the form has buttons of its own */
  submit?: string
  ready?: boolean
  onSubmit?: () => void
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useT()
  const close = () => { if (!changed || window.confirm(t("Discard changes?"))) onClose() }
  return (
    <Sheet title={title} onClose={close} footer={
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={close}>{t("Cancel")}</Button>
        {submit ? <Button disabled={busy || !ready} onClick={onSubmit}>{submit}</Button> : null}
      </div>
    }>
      <div className="space-y-4">
        <Problem text={error} />
        {children}
      </div>
    </Sheet>
  )
}

/** Two or more ways to look at the same thing. */
export function Segments<V extends string>({ value, onChange, options, tabs }: {
  value: V; onChange: (v: V) => void; options: [V, string][]; tabs?: string
}) {
  return (
    <div className="flex max-w-full overflow-x-auto rounded-xl bg-zinc-100 p-1" role={tabs ? "tablist" : "group"} aria-label={tabs}>
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          {...(tabs ? { role: "tab", "aria-selected": value === v } : { "aria-pressed": value === v })}
          className={cn("h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
            value === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** A guest who is checked in, or an outside customer. */
export interface Found { kind: "guest" | "customer"; reservation?: string; customer?: string; label: string; detail: string | null }
export const asFound = (c: Customer): Found => ({ kind: "customer", customer: c.name, label: c.full_name, detail: c.phone })
const idOf = (f: Found) => f.reservation ?? f.customer ?? ""

/** Finds a person as you type: guests by name or room, customers by name or
 *  phone. Before that it offers the ones you were given. */
export function PersonPicker({ property, label, placeholder, recent, onlyCustomers, without = [], onPick, onCode }: {
  property: string; label: string; placeholder: string; recent: Found[]
  onlyCustomers?: boolean
  /** customers who can't be picked again */
  without?: string[]
  onPick: (f: Found) => void
  /** a scanned pass */
  onCode?: (code: string) => void
}) {
  const { t } = useT()
  const [q, setQ] = useState("")
  const [asked, setAsked] = useState("")
  const [open, setOpen] = useState(false)
  const typed = q.trim()
  const scanned = !!onCode && typed.startsWith("KRP-")
  useEffect(() => {
    const id = setTimeout(() => setAsked(typed.length < 2 || scanned ? "" : typed), 250)
    return () => clearTimeout(id)
  }, [typed, scanned])
  const { data, error } = useCall<Found[]>(asked ? "kamra.recreation.find" : null, { property, q: asked })
  const usable = (f: Found) => (!onlyCustomers || f.kind === "customer") && !without.includes(idOf(f))
  const list = (typed ? (asked === typed ? data : null) : recent.slice(0, 8))?.filter(usable)
  const pick = (f: Found) => { setQ(""); setOpen(false); onPick(f) }
  return (
    <div className="relative" onFocus={() => setOpen(true)}
      onBlur={(e: FocusEvent<HTMLDivElement>) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <input className={inputCls} value={q} placeholder={placeholder} aria-label={label}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !scanned) return
          setQ("")
          setOpen(false)
          onCode?.(typed)
        }} />
      {error ? <p role="alert" className="mt-1 text-sm text-rose-700">{t(error)}</p> : null}
      {/* over the page, so closing it never moves what is being clicked */}
      {!open || scanned ? null : list?.length ? (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white text-sm shadow-lg">
          {list.map((f) => (
            <li key={f.kind + idOf(f)}>
              {/* the list must not close before the click lands */}
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(f)}
                className="flex w-full flex-wrap justify-between gap-x-3 px-3 py-2 text-start hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600">
                <span className="font-medium text-zinc-900">{f.label}<Detail f={f} /></span>
                {onlyCustomers ? null : <span className="text-zinc-600">{f.kind === "guest" ? t("Hotel guest") : t("Customer")}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : typed.length > 1 && list ? <p className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-600 shadow-lg">{t("Nothing matches.")}</p> : null}
    </div>
  )
}

function Detail({ f }: { f: Found }) {
  const { t } = useT()
  // "Kamra Palace-204" is room 204
  const detail = f.kind === "guest" && f.detail ? t("Room {n}", { n: f.detail.split("-").pop() ?? "" }) : f.detail
  return detail ? <span className="font-normal text-zinc-600"> · {detail}</span> : null
}

/** The person picked, with the way to pick another. */
export function Picked({ label, person, onChange }: { label: string; person: Found; onChange: () => void }) {
  const { t } = useT()
  return (
    <div>
      <span className="mb-1 block text-sm font-medium text-zinc-700">{label}</span>
      <p className="flex items-center justify-between gap-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm font-medium text-zinc-900">
        <span>{person.label}<Detail f={person} /></span>
        <button type="button" className="text-brand-700 hover:underline" onClick={onChange}>{t("Change")}</button>
      </p>
    </div>
  )
}

const GLYPHS: Record<string, [LucideIcon, string]> = {
  Pending: [Clock, "text-amber-600"],
  Confirmed: [CalendarCheck, "text-sky-600"],
  "Checked In": [LogIn, "text-emerald-600"],
  Completed: [CircleCheck, "text-zinc-500"],
  Cancelled: [Ban, "text-zinc-500"],
  "No Show": [UserX, "text-rose-600"],
  Active: [CircleCheck, "text-emerald-600"],
  Frozen: [Snowflake, "text-sky-600"],
  Expired: [CircleAlert, "text-amber-600"],
  Open: [CircleCheck, "text-emerald-600"],
  "Near capacity": [UsersRound, "text-amber-600"],
  Full: [Ban, "text-rose-600"],
  Closed: [Moon, "text-zinc-500"],
}

/** A booking's, a membership's or a facility's status: a sign and its word. */
export function Status({ value }: { value: string }) {
  const { t } = useT()
  const [Icon, tint] = GLYPHS[value] ?? [CircleAlert, "text-zinc-500"]
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-sm text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", tint)} aria-hidden />
      {t(value)}
    </span>
  )
}

export const Nothing = ({ children }: { children: ReactNode }) =>
  <p className="py-6 text-center text-sm text-zinc-600">{children}</p>

/** A membership in one line: its plan and status, then its dates, visits and facilities. */
export function MembershipLine({ m }: { m: MembershipRow }) {
  const { t } = useT()
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium text-zinc-900">{m.plan_name}</span>
        <Status value={m.status} />
      </div>
      <p className="mt-0.5 text-zinc-600">
        {shortDay(m.starts_on)} - {shortDay(m.ends_on)}
        {" · "}<span className={m.visits_left === 0 ? "font-medium text-amber-700" : ""}>
          {m.visits_left != null ? t("{n} visits left", { n: m.visits_left }) : t("Unlimited visits")}
        </span>
        {" · "}{m.facilities.length ? m.facilities.join(", ") : t("Every facility")}
      </p>
      {m.opens_here === false ? <p className="font-medium text-amber-700">{t("Not for this facility")}</p> : null}
    </div>
  )
}

export function ExpiringRows({ rows, onPick }: { rows: Expiring[]; onPick?: (customer: string, name: string) => void }) {
  const { t } = useT()
  return (
    <ul className="divide-y divide-zinc-100 text-sm">
      {rows.map((m) => (
        <li key={m.name} className="flex items-center justify-between gap-3 py-2">
          <span><b className="font-medium text-zinc-900">{m.customer_name}</b> <span className="text-zinc-600">· {m.plan_name} · {shortDay(m.ends_on)}</span></span>
          {onPick ? (
            <button type="button" className="font-medium text-brand-700 hover:underline"
              aria-label={`${t("Open")}: ${m.customer_name}`} onClick={() => onPick(m.customer, m.customer_name)}>{t("Open")}</button>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

/** Something to look at in a sheet and to print on its own. */
export function PrintSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useT()
  return (
    <>
      <div className="print:hidden">
        <Sheet title={title} onClose={onClose} footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>{t("Close")}</Button>
            <Button onClick={() => window.print()}>{t("Print")}</Button>
          </div>
        }>{children}</Sheet>
      </div>
      <div className="hidden print:block">{children}</div>
    </>
  )
}
