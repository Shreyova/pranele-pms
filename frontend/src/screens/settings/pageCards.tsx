import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import {
  CalendarClock,
  CheckCircle2,
  CircleMinus,
  CirclePause,
  CircleX,
  Gauge,
  ListChecks,
  Printer,
  Shirt,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"

import { Button } from "../../components/ui/button"
import { Problem } from "../../components/ui/section-card"
import { call } from "../../lib/api"
import { useAuth } from "../../lib/auth"
import { downloadCsv } from "../../lib/csv"
import { useT } from "../../lib/i18n"
import { cur, fmtMoney } from "../../lib/money"
import { probeSocket } from "../../lib/realtime"
import { listResource, serverError } from "../../lib/resource"
import { dayTime, shortDay } from "../../lib/shortDay"
import { todayPlus } from "../../lib/stay"
import { cn } from "../../lib/utils"
import PriceMenu from "../laundry/PriceMenu"
import type { Rate } from "../laundry/shared"
import { SettingsCard } from "./SettingsCard"

/** The cards a module page shows below its own settings: lists and checks
 *  that save on their own, not with the page's Save bar. */
interface CardProps {
  property: string
  /** its place on the page: the colours take turns */
  tone: number
}

const inputCls =
  "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const linkCls = "rounded text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
const goCls =
  "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 " +
  "focus-visible:outline-2 focus-visible:outline-brand-600"
const th = "py-2 pe-3 font-medium"
const td = "py-2 pe-3"
const headRow = "border-b border-zinc-200 text-xs text-zinc-600"
const decimal = (v: string) => v.replace(/[^\d.]/g, "")

interface SopStepRow {
  step_key: string
  step_type: string
  title: string
  instruction: string
  prompt_to_guest: string
  is_blocking: 0 | 1
  sequence: number
}

const inOrder = (steps: SopStepRow[]) => [...steps].sort((a, b) => a.sequence - b.sequence)

/** Which check-in steps are soft-required at this property. Soft-required
 *  steps nudge the desk and stay on a backfill list, but only Room blocks
 *  check-in. */
export function CheckInStepsCard({ property, tone }: CardProps) {
  const { t } = useT()
  const [name, setName] = useState<string | null>(null)
  const [steps, setSteps] = useState<SopStepRow[] | null>(null)
  const [saved, setSaved] = useState<SopStepRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const rows = await call<{ name: string; key: string }[]>("kamra.sop.list_sops", { property })
      const row = rows.find((r) => r.key === "checkin")
      if (!row) return
      const doc = await call<{ name: string; steps: SopStepRow[] }>("kamra.sop.get_sop_template", { name: row.name })
      setName(doc.name)
      setSteps(inOrder(doc.steps))
      setSaved(inOrder(doc.steps))
    } catch {
      // only Hotel Admin / IT may edit SOPs: everyone else does not see this card
    }
  }, [property])
  useEffect(() => { void load() }, [load])

  if (!steps) return null
  const dirty = JSON.stringify(steps) !== JSON.stringify(saved)

  async function save() {
    setBusy(true)
    setDone(false)
    setError(null)
    try {
      const out = await call<{ steps: SopStepRow[] }>("kamra.sop.save_sop_template", { name, steps })
      setSteps(inOrder(out.steps))
      setSaved(inOrder(out.steps))
      setDone(true)
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsCard id="card-check-in-steps" icon={ListChecks} tone={tone} title="Check-in steps"
      tip="The guided check-in follows these steps. Only Room must be done before check-in. Other required steps can finish after the guest is in; the desk sees a warning to backfill.">
      <ol className="divide-y divide-zinc-100">
        {steps.map((s, i) => {
          const locked = s.step_key === "assign_room"
          return (
            <li key={s.step_key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
              <span className="w-5 text-xs tabular-nums text-zinc-600">{i + 1}</span>
              <span className="min-w-32 flex-1 font-medium text-zinc-800">{t(s.title)}</span>
              <label className="flex items-center gap-2 text-zinc-700">
                <input
                  type="checkbox"
                  className="size-4"
                  aria-label={`${t(s.title)}: ${locked ? t("Must have room") : t("Do now or later")}`}
                  checked={!!s.is_blocking}
                  disabled={locked || busy}
                  onChange={(e) => {
                    setDone(false)
                    setSteps(steps.map((x) => (x === s ? { ...x, is_blocking: e.target.checked ? 1 : 0 } : x)))
                  }}
                />
                {locked ? t("Must have room") : t("Do now or later")}
              </label>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3">
        <Button variant="outline" disabled={busy || !dirty} onClick={() => void save()}>
          {busy ? t("Saving…") : t("Save")}
        </Button>
        {done ? <span role="status" className="text-sm text-emerald-700">{t("Saved")}</span> : null}
        {error ? <div className="w-full [&>p]:mb-0"><Problem text={error} /></div> : null}
      </div>
    </SettingsCard>
  )
}

interface AuditLogRow {
  business_date: string | null
  status: "Closed" | "Held" | "Skipped" | "Failed"
  run_trigger: "Scheduled" | "Manual"
  user: string | null
  started_at: string | null
  message: string | null
}

interface AuditSchedule {
  timezone: string
  business_date: string
  next_run: string | null
  runs: AuditLogRow[]
}

const RUN_LOOK: Record<AuditLogRow["status"], { tone: string; icon: LucideIcon }> = {
  Closed: { tone: "text-emerald-700", icon: CheckCircle2 },
  Held: { tone: "text-amber-700 dark:text-amber-300", icon: CirclePause },
  Skipped: { tone: "text-zinc-600", icon: CircleMinus },
  Failed: { tone: "text-rose-700", icon: CircleX },
}

/** The automatic night audit at a glance: next run and the last 30 runs. */
export function NightAuditScheduleCard({ property, tone }: CardProps) {
  const { t } = useT()
  const [data, setData] = useState<AuditSchedule | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    call<AuditSchedule>("kamra.night_audit.night_audit_schedule", { property })
      .then(setData)
      .catch((e) => setError(serverError(e)))
  }, [property])

  return (
    <SettingsCard id="card-night-audit-runs" icon={CalendarClock} tone={tone} title="Night audit runs"
      action={<Link to={`/end-of-day/${encodeURIComponent(property)}`} className={goCls}>{t("Run night audit now")}</Link>}>
      {error ? <div className="px-5 py-3 [&>p]:mb-0"><Problem text={error} /></div> : null}
      {data ? (
        <p className="px-5 py-2.5 text-sm text-zinc-700">
          {t("Business date {bd}", { bd: shortDay(data.business_date) })}
          {" · "}
          {data.next_run
            ? t("Next automatic run {at} ({tz})", { at: dayTime(data.next_run), tz: data.timezone })
            : t("Manual only")}
        </p>
      ) : null}
      {data && !data.runs.length ? <p className="px-5 py-3 text-sm text-zinc-600">{t("No runs yet.")}</p> : null}
      {data?.runs.length ? (
        <div className="max-h-80 overflow-auto px-5 pb-2" tabIndex={0} role="region" aria-labelledby="card-night-audit-runs">
          <table className="w-full text-sm text-zinc-700">
            <thead>
              <tr className={headRow}>
                <th className={`${th} text-start`}>{t("Started")}</th>
                <th className={`${th} text-start`}>{t("Business date")}</th>
                <th className={`${th} text-start`}>{t("Result")}</th>
                <th className={`${th} text-start`}>{t("Details")}</th>
              </tr>
            </thead>
            <tbody>
              {data.runs.map((r, i) => {
                const { tone: color, icon: Icon } = RUN_LOOK[r.status]
                return (
                  <tr key={i} className="border-b border-zinc-100 align-top last:border-0">
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{dayTime(r.started_at)}</td>
                    <td className={`${td} whitespace-nowrap tabular-nums`}>{shortDay(r.business_date)}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      <span className={cn("inline-flex items-center gap-1 font-medium", color)}>
                        <Icon className="size-4" aria-hidden />
                        {t(r.status)}
                      </span>
                      <span className="block text-xs text-zinc-600">{r.run_trigger === "Scheduled" ? t("Scheduler") : r.user}</span>
                    </td>
                    <td className={`${td} min-w-48`}>{r.message}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </SettingsCard>
  )
}

/** The laundry rate card - what the floor team quotes and bills from. The
 *  same list as on the Laundry page, with a file in and out. */
export function LaundryRatesCard({ property, tone }: CardProps) {
  const { t } = useT()
  const canDelete = useAuth().allowed("Laundry Order", "delete_rates", ["Finance", "Hotel Admin", "System Manager", "Administrator"])
  const [rates, setRates] = useState<Rate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [imported, setImported] = useState<string | null>(null)

  const load = useCallback(() => {
    call<Rate[]>("kamra.laundry.laundry_rates", { property }).then(setRates).catch((e) => setError(serverError(e)))
  }, [property])
  useEffect(load, [load])

  function exportCsv() {
    downloadCsv("laundry-rates.csv", ["item", "service", "rate", "express rate"],
      (rates ?? []).map((r) => [r.item_name, r.service_type, r.rate, r.express_rate]))
  }

  async function importCsv(file: File) {
    setError(null)
    setImported(null)
    try {
      const res = await call<{ created: number; updated: number; issues: { row: number; item: string; error: string }[] }>(
        "kamra.laundry.import_laundry_rates",
        { property, csv_text: await file.text() },
      )
      setImported(
        t("{added} added, {updated} updated", { added: String(res.created), updated: String(res.updated) }) +
        (res.issues.length
          ? t(" - {n} row(s) skipped: ", { n: String(res.issues.length) }) +
            res.issues.slice(0, 3).map((i) => t("row {n} ({error})", { n: String(i.row), error: t(i.error) })).join("; ")
          : ""))
      load()
    } catch (e) {
      setError(serverError(e))
    }
  }

  return (
    <PriceMenu rates={rates ?? []} property={property} canEdit canDelete={canDelete} onChanged={load}
      card={(add, list) => (
        <SettingsCard id="card-laundry-rates" icon={Shirt} tone={tone} title="Laundry rate card"
          tip="Per-item prices the housekeeping app quotes and bills from. A blank express price uses the express multiplier above."
          action={
            <>
              <Button variant="outline" disabled={!rates?.length} onClick={exportCsv}>{t("Export CSV")}</Button>
              <label className={cn(goCls, "inline-flex cursor-pointer items-center focus-within:outline-2 focus-within:outline-brand-600")}>
                {t("Import CSV")}
                <input type="file" accept=".csv,text/csv" className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void importCsv(f)
                    e.target.value = ""
                  }} />
              </label>
              {add}
            </>
          }>
          <div className="@container overflow-x-auto px-5 py-2">
            <Problem text={error} />
            {imported ? <p role="status" className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{imported}</p> : null}
            {rates ? list : null}
          </div>
        </SettingsCard>
      )} />
  )
}

interface HurdleTier {
  name: string
  room_type: string | null
  room_type_name?: string | null
  occupancy_from: number
  premium_pct: number
  min_rate: number
}
interface TierForm { name?: string; from: string; premium: string; min: string; room_type: string }
interface RoomTypeRow { name: string; room_type_name: string }

/** Demand tiers: at each occupancy threshold, quotes carry a premium and
 * manual rates can't undercut the hurdle (the minimum sell rate). */
export function HurdleRatesCard({ property, tone }: CardProps) {
  const { t } = useT()
  const [tiers, setTiers] = useState<HurdleTier[] | null>(null)
  const [form, setForm] = useState<TierForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // a tier can target one room type; blank = every room type
  const [roomTypes, setRoomTypes] = useState<RoomTypeRow[]>([])

  const load = useCallback(() => {
    call<HurdleTier[]>("kamra.api.hurdle_rates", { property }).then(setTiers).catch((e) => setError(serverError(e)))
  }, [property])
  useEffect(load, [load])
  useEffect(() => {
    listResource("Room Type", {
      fields: ["name", "room_type_name"],
      filters: [["property", "=", property], ["disabled", "=", 0]],
      orderBy: "base_price asc",
      limit: 200,
    })
      .then((rows) => setRoomTypes(rows as unknown as RoomTypeRow[]))
      .catch(() => setRoomTypes([]))
  }, [property])

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }
  const save = (f: TierForm) => run(async () => {
    await call("kamra.api.save_hurdle_rate", {
      property, name: f.name || null, occupancy_from: f.from,
      premium_pct: f.premium || 0, min_rate: f.min || 0,
      room_type: f.room_type || null,
    })
    setForm(null)
  })
  const typeName = (x: HurdleTier) => (x.room_type ? x.room_type_name || x.room_type : t("All room types"))
  const remove = (x: HurdleTier) => {
    if (window.confirm(t("Delete {name}?", { name: `${x.occupancy_from}%, ${typeName(x)}` })))
      void run(() => call("kamra.api.delete_hurdle_rate", { name: x.name }))
  }

  const fields = (f: TierForm) => (
    <form className="flex flex-wrap items-end gap-2 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-700"
      onSubmit={(e) => { e.preventDefault(); void save(f) }}>
      <label>
        <span className="mb-1 block font-medium">{t("When occupancy ≥")}</span>
        <input className={`${inputCls} w-20`} placeholder="80" inputMode="decimal" autoFocus value={f.from}
          onChange={(e) => setForm({ ...f, from: decimal(e.target.value) })} /> %
      </label>
      <label>
        <span className="mb-1 block font-medium">{t("Premium")}</span>
        + <input className={`${inputCls} w-20`} placeholder="15" inputMode="decimal" value={f.premium}
          onChange={(e) => setForm({ ...f, premium: decimal(e.target.value) })} /> %
      </label>
      <label>
        <span className="mb-1 block font-medium">{t("Hurdle (min rate)")}</span>
        {cur()} <input className={`${inputCls} w-28`} inputMode="decimal" value={f.min}
          onChange={(e) => setForm({ ...f, min: decimal(e.target.value) })} />
      </label>
      <label>
        <span className="mb-1 block font-medium">{t("Room type")}</span>
        <select className={`${inputCls} max-w-full`} value={f.room_type} onChange={(e) => setForm({ ...f, room_type: e.target.value })}>
          <option value="">{t("All room types")}</option>
          {roomTypes.map((rt) => <option key={rt.name} value={rt.name}>{rt.room_type_name}</option>)}
          {f.room_type && !roomTypes.some((rt) => rt.name === f.room_type) ? <option value={f.room_type}>{f.room_type}</option> : null}
        </select>
      </label>
      <Button type="submit" disabled={busy || !f.from}>{t("Save")}</Button>
      <Button type="button" variant="outline" onClick={() => { setForm(null); setError(null) }}>{t("Cancel")}</Button>
      {error ? <div className="w-full [&>p]:mb-0"><Problem text={error} /></div> : null}
    </form>
  )

  return (
    <SettingsCard id="card-hurdle-rates" icon={TrendingUp} tone={tone} title="Demand pricing (hurdle rates)"
      tip="When forecast occupancy for a date crosses a threshold, quotes carry the premium automatically and no rate may sell below the hurdle. A room-type tier beats the all-types tier. Guardrails (floor and ceiling) only bound rates set through set_room_rate - Pranele Agent, MCP or the API - not these premiums, staff seasons or quotes."
      action={
        <Button variant="outline" onClick={() => { setError(null); setForm({ from: "", premium: "", min: "", room_type: "" }) }}>
          {t("Add tier")}
        </Button>
      }>
      <div className="@container px-5 py-2">
        {form ? null : <Problem text={error} />}
        {form && !form.name ? fields(form) : null}
        {tiers && !tiers.length && !form ? (
          <p className="py-2 text-sm text-zinc-600">
            {t("No tiers yet. For example: from 80% occupancy, +15% premium and a minimum of {amount}.", { amount: fmtMoney(6000) })}
          </p>
        ) : null}
        {tiers?.length ? (
          <table className="w-full text-sm text-zinc-700">
            <thead>
              <tr className={headRow}>
                <th className={`${th} text-start`}>{t("When occupancy ≥")}</th>
                <th className={`${th} text-start @max-[30rem]:hidden`}>{t("Room type")}</th>
                <th className={`${th} text-end`}>{t("Premium")}</th>
                <th className={`${th} text-end`}>{t("Hurdle (min rate)")}</th>
                <th><span className="sr-only">{t("Edit")}</span></th>
              </tr>
            </thead>
            <tbody>
              {tiers.map((x) => form?.name === x.name ? (
                <tr key={x.name}><td colSpan={5} className="py-2">{fields(form)}</td></tr>
              ) : (
                <tr key={x.name} className="border-b border-zinc-100 last:border-0">
                  <td className={`${td} font-medium text-zinc-900`}>
                    {x.occupancy_from}%
                    <span className="block text-xs font-normal text-zinc-600 @[30rem]:hidden">{typeName(x)}</span>
                  </td>
                  <td className={`${td} @max-[30rem]:hidden`}>{typeName(x)}</td>
                  <td className={`${td} text-end tabular-nums`}>{x.premium_pct ? `+${x.premium_pct}%` : "-"}</td>
                  <td className={`${td} text-end tabular-nums`}>{x.min_rate ? fmtMoney(x.min_rate) : "-"}</td>
                  <td className="py-2 text-end">
                    <span className="inline-flex flex-wrap justify-end gap-x-3">
                      <button type="button" disabled={busy} className={`${linkCls} text-brand-700`}
                        onClick={() => {
                          setError(null)
                          setForm({
                            name: x.name, from: String(x.occupancy_from), premium: String(x.premium_pct || ""),
                            min: String(x.min_rate || ""), room_type: x.room_type || "",
                          })
                        }}>{t("Edit")}</button>
                      <button type="button" disabled={busy} className={`${linkCls} text-rose-700`} onClick={() => remove(x)}>{t("Delete")}</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
      {tiers?.length ? <DemandSimulator property={property} roomTypes={roomTypes} /> : null}
    </SettingsCard>
  )
}

interface Simulation {
  levels: number[]
  days: { date: string; base: number; typed_price: boolean; occupancy: number; price: number; prices: number[] }[]
}

/** Try the saved tiers on a room type and dates: nothing is saved. */
function DemandSimulator({ property, roomTypes }: { property: string; roomTypes: RoomTypeRow[] }) {
  const { t } = useT()
  const [picked, setPicked] = useState("")
  const [from, setFrom] = useState(todayPlus(0))
  const [to, setTo] = useState(todayPlus(6))
  const [sim, setSim] = useState<Simulation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const roomType = picked || roomTypes[0]?.name || ""

  async function run() {
    setError(null)
    setSim(null)
    try {
      setSim(await call<Simulation>("kamra.rates.simulate_demand", {
        property, room_type: roomType, from_date: from, to_date: to,
      }))
    } catch (e) {
      setError(serverError(e))
    }
  }

  const label = "mb-1 block font-medium"
  return (
    <div className="px-5 py-3">
      <h3 className="text-sm font-semibold text-zinc-900">{t("Try the tiers")}</h3>
      <p className="mb-3 text-xs text-zinc-600">{t("See the price each tier gives on these dates, and the price at the occupancy on the books now. Nothing is saved.")}</p>
      <form className="mb-2 flex flex-wrap items-end gap-2 text-sm text-zinc-700" onSubmit={(e) => { e.preventDefault(); void run() }}>
        <label className="min-w-0">
          <span className={label}>{t("Room type")}</span>
          <select className={`${inputCls} max-w-full`} value={roomType} onChange={(e) => setPicked(e.target.value)}>
            {roomTypes.map((rt) => <option key={rt.name} value={rt.name}>{rt.room_type_name}</option>)}
          </select>
        </label>
        <label>
          <span className={label}>{t("From")}</span>
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          <span className={label}>{t("To")}</span>
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <Button type="submit" variant="outline" disabled={!roomTypes.length}>{t("Show prices")}</Button>
      </form>
      <Problem text={error} />
      {sim ? (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("Try the tiers")}>
          <table className="w-full text-sm text-zinc-700">
            <thead>
              <tr className={headRow}>
                <th className={`${th} text-start`}>{t("Date")}</th>
                <th className={`${th} text-end`}>{t("Before tiers")}</th>
                {sim.levels.map((l) => <th key={l} className={`${th} text-end`}>{t("At {n}%", { n: String(l) })}</th>)}
                <th className="py-2 text-end font-medium">{t("On the books now")}</th>
              </tr>
            </thead>
            <tbody>
              {sim.days.map((d) => (
                <tr key={d.date} className="border-b border-zinc-100 last:border-0">
                  <td className={`${td} whitespace-nowrap`}>{shortDay(d.date)}{d.typed_price ? " *" : ""}</td>
                  <td className={`${td} text-end tabular-nums`}>{fmtMoney(d.base)}</td>
                  {d.prices.map((p, i) => <td key={sim.levels[i]} className={`${td} text-end tabular-nums`}>{fmtMoney(p)}</td>)}
                  <td className="whitespace-nowrap py-2 text-end font-medium tabular-nums text-zinc-900">
                    {fmtMoney(d.price)} <span className="text-xs font-normal text-zinc-600">({d.occupancy}%)</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sim.days.some((d) => d.typed_price) ? (
            <p className="mt-1 text-xs text-zinc-600">{t("* A price typed in the Rate calendar: the tiers leave it alone.")}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

interface PrinterRow {
  name: string
  printer_name: string
  connection: string
  disabled: 0 | 1
  online: boolean | null
  queued: number
  failed_today: number
  last_error: string | null
}

/** The property's kitchen printers and whether they work right now: a print
 *  station is alive while a kitchen screen asks for its tickets, and the last
 *  error and the waiting tickets come from the print queue. Editing lives on
 *  the Printers screen. */
export function KitchenPrintersCard({ property, tone }: CardProps) {
  const { t } = useT()
  const [rows, setRows] = useState<PrinterRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = () =>
      call<PrinterRow[]>("kamra.printing.printers", { property })
        .then((r) => { setRows(r); setError(null) })
        .catch((e) => setError(serverError(e)))
    void load()
    const timer = setInterval(load, 15_000)
    return () => clearInterval(timer)
  }, [property])

  const status = (p: PrinterRow): { tone: string; icon: LucideIcon; text: string } => {
    if (p.disabled) return { tone: "text-zinc-600", icon: CircleMinus, text: t("Disabled") }
    if (p.last_error && p.failed_today) return { tone: "text-rose-700", icon: CircleX, text: t(p.last_error) }
    if (p.connection === "Print station") {
      return p.online
        ? { tone: "text-emerald-700", icon: CheckCircle2, text: t("A kitchen screen is printing for it") }
        : { tone: "text-amber-700 dark:text-amber-300", icon: TriangleAlert, text: t("No kitchen screen is printing for it right now") }
    }
    return { tone: "text-zinc-600", icon: Printer, text: t("Direct IP") }
  }

  return (
    <SettingsCard id="card-kitchen-printers" icon={Printer} tone={tone} title="Kitchen printers"
      tip="Status of each printer. Add or edit under F&B → Printers."
      action={<Link to="/printers" className={goCls}>{t("Manage printers")}</Link>}>
      {error ? <div className="px-5 py-3 [&>p]:mb-0"><Problem text={error} /></div> : null}
      {!error && rows?.length === 0 ? <p className="px-5 py-3 text-sm text-zinc-600">{t("No kitchen printers yet.")}</p> : null}
      {(rows ?? []).map((p) => {
        const { tone: color, icon: Icon, text } = status(p)
        return (
          <div key={p.name} className="grid gap-x-4 gap-y-0.5 px-5 py-2.5 text-sm sm:grid-cols-2">
            <p className="font-medium text-zinc-900">{p.printer_name}</p>
            <div>
              <p className={cn("flex items-start gap-1.5", color)}>
                <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                {text}
              </p>
              {p.queued || p.failed_today ? (
                <p className="text-xs text-zinc-600">
                  {[
                    p.queued ? t("{n} waiting", { n: p.queued }) : "",
                    p.failed_today ? t("{n} failed today", { n: p.failed_today }) : "",
                  ].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
          </div>
        )
      })}
    </SettingsCard>
  )
}

interface SpeedResult {
  rtt: number
  server: { database_ms?: number; open_bills_ms?: number; kitchen_display_ms?: number }
  setup: { background_workers: number | null; developer_mode: boolean; socketio_configured: boolean }
  socketMs: number | null
}

/** "Why is the POS slow here?" - one button that separates our code from
 *  the network and the hosting. Read-only. */
export function SpeedCheckCard({ property, tone }: CardProps) {
  const { t } = useT()
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<SpeedResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setError(null)
    setRes(null)
    try {
      type R = Pick<SpeedResult, "server" | "setup">
      const rtts: number[] = []
      let last: R | null = null
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now()
        last = await call<R>("kamra.pos.speed_check", { property })
        rtts.push(performance.now() - t0)
      }
      rtts.sort((a, b) => a - b)
      const socketMs = await probeSocket(() => call("kamra.pos.speed_check", { property, echo: 1 }))
      setRes({ rtt: Math.round(rtts[2]), server: last!.server, setup: last!.setup, socketMs })
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const verdicts: { ok: boolean; text: string }[] = []
  if (res) {
    const srv = Math.max(res.server.open_bills_ms ?? 0, res.server.kitchen_display_ms ?? 0)
    verdicts.push(res.rtt <= 300
      ? { ok: true, text: t("Network round trip {ms} ms - fine.", { ms: res.rtt }) }
      : { ok: false, text: t("Network round trip {ms} ms - slow. The server is far from the hotel or the connection is weak; every POS action waits this long.", { ms: res.rtt }) })
    verdicts.push(srv <= 300
      ? { ok: true, text: t("Server work {ms} ms - fine.", { ms: Math.round(srv) }) }
      : { ok: false, text: t("Server work {ms} ms - slow. The server is busy or under-sized.", { ms: Math.round(srv) }) })
    verdicts.push(res.socketMs !== null
      ? { ok: true, text: t("Live updates arrive in {ms} ms.", { ms: res.socketMs }) }
      : { ok: false, text: t("Live updates are not reaching this browser, so the kitchen display only refreshes every few seconds. Check that socket.io is running and proxied by the web server.") })
    if (res.setup.background_workers === 0) verdicts.push({ ok: false, text: t("No background workers are running.") })
    if (res.setup.developer_mode) verdicts.push({ ok: false, text: t("Developer mode is on - turn it off in production.") })
  }

  return (
    <SettingsCard id="card-speed-check" icon={Gauge} tone={tone} title="POS speed check"
      action={<Button variant="outline" disabled={busy} onClick={() => void run()}>{busy ? t("Checking…") : t("Check speed")}</Button>}>
      <div className="px-5 py-3 text-sm" aria-live="polite">
        {error ? <Problem text={error} /> : null}
        {res ? (
          <ul className="space-y-1.5">
            {verdicts.map((v) => {
              const Icon = v.ok ? CheckCircle2 : TriangleAlert
              return (
                <li key={v.text} className={cn("flex items-start gap-1.5", v.ok ? "text-emerald-700" : "text-amber-800")}>
                  <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {v.text}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-zinc-600">{t("Run this on a till when service feels slow. It tells you whether the network, the server or live updates are the cause.")}</p>
        )}
      </div>
    </SettingsCard>
  )
}
