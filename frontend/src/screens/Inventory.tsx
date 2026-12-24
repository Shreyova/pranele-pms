import { useCallback, useEffect, useMemo, useState } from "react"
import {
  RefreshCw, TriangleAlert, ClipboardCheck, CircleCheck, CircleX, TrendingDown,
  Trash2, Ban, Plus, CookingPot, type LucideIcon,
} from "lucide-react"
import { call, frappeFetch, getCurrentProperty } from "../lib/api"
import { serverError } from "../lib/resource"
import { useAuth } from "../lib/auth"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { PrimaryAction } from "../components/ui/row-selection"
import { Sheet } from "../components/ui/sheet"
import StockFilters, { filterBox, matches, NO_FILTER, type StockFilter } from "../components/StockFilters"
import { cn } from "../lib/utils"
import { t as translate, useUILanguage, uiDateLocale } from "../lib/i18n"
import {
  defaultEntry, fmtUnitCost, receiveLine, receiveRow, type ReceiveEntry,
} from "../lib/stockCost"
import { enteredLater, postedAt } from "../lib/stockDates"
import { batchUse, type BatchLine } from "../lib/produce"
import StockSummary from "./StockSummary"

/* Kitchen stock. Two things here are deliberate and read as bugs if you don't
   know why:
    - Stock is PER OUTLET, so there is no merged "all outlets" total and this
       screen never offers one. There is no such number.
    - NEGATIVE is a valid state, not an error. It means the count is stale,
       and it is the loudest thing on the screen because it is the system
       admitting it doesn't know something. */

type Status = "OK" | "LOW" | "OUT" | "NEGATIVE"

interface StockRow {
  name: string | null
  /** 0 = this outlet has never moved it: offered in the pickers only. */
  stocked: 0 | 1
  ingredient: string
  ingredient_name: string
  uom: string
  buy_uom: string | null
  buy_size: number | null
  category: string | null
  cost_per_unit: number | null
  /** made in the kitchen from other ingredients: produced, never received */
  is_made: 0 | 1
  qty_on_hand: number
  par_level: number
  last_counted_at: string | null
  status: Status
}
interface LedgerRow {
  name: string
  creation: string
  qty_change: number
  balance_after: number
  reason: string
  reference_doctype: string | null
  reference_name: string | null
  note: string | null
  supplier: string | null
  invoice_no: string | null
  outlet: string
  outlet_name?: string | null
  cost_per_unit: number | null
  purchase_qty: number | null
  purchase_uom: string | null
  purchase_size: number | null
  purchase_price: number | null
  /** "" = a delivery recorded before prices were kept this way */
  price_entry: "" | "Entered" | "Not entered" | null
  cost_after: number | null
  posted_at: string | null
  owner: string
  /** every ingredient in this line's delivery or stock take */
  batch_ingredients: string[]
  cancelled: 0 | 1
  cancelled_by: string | null
  cancelled_at: string | null
  cancel_reason: string | null
  original_qty_change: number | null
}
interface LowRow {
  ingredient: string
  ingredient_name: string
  uom: string
  qty_on_hand: number
  status: Status
  dishes: { name: string; item_name: string; available: 0 | 1 }[]
  /** names of what is made from this ingredient */
  makes: string[]
}

const WRITE_ROLES = ["Finance", "F&B Manager", "Hotel Admin", "System Manager", "Administrator"]
const CANCEL_ROLES = ["Hotel Admin", "System Manager", "Administrator"]
/** What was typed by hand can be taken back; kitchen and banquet usage cannot. */
const CANCELLABLE = ["Received", "Count", "Wastage", "Production"]
function cancelWords(reason: string) {
  if (reason === "Production") return { ask: translate("Cancel this whole batch?"), yes: translate("Cancel batch") }
  if (reason === "Received") return { ask: translate("Cancel this whole delivery?"), yes: translate("Cancel delivery") }
  if (reason === "Count") return { ask: translate("Cancel this whole stock take?"), yes: translate("Cancel stock take") }
  return { ask: translate("Cancel this wastage?"), yes: translate("Cancel wastage") }
}
const STATUSES: Status[] = ["NEGATIVE", "OUT", "LOW", "OK"]

/** Read as words with a sign, so the colour is never the only clue. */
const LOOK: Record<Status, [LucideIcon, string, string]> = {
  NEGATIVE: [TriangleAlert, "Below zero", "text-rose-700"],
  OUT: [CircleX, "Out of stock", "text-rose-700"],
  LOW: [TrendingDown, "Low", "text-amber-700 dark:text-amber-300"],
  OK: [CircleCheck, "OK", "text-emerald-700"],
}

function daysSince(iso: string | null): string | null {
  if (!iso) return null
  const d = Math.floor((Date.now() - new Date(iso.replace(" ", "T")).getTime()) / 86_400_000)
  return d <= 0 ? translate("today") : d === 1 ? translate("yesterday") : translate("{n}d ago", { n: String(d) })
}
/** shown when the list has the room */
const WIDE = "hidden whitespace-nowrap @[44rem]:table-cell"
const fmt = (n: number) => (Math.round(n * 1000) / 1000).toString()

function StockStatus({ s }: { s: Status }) {
  useUILanguage()
  const [Icon, label, tone] = LOOK[s]
  return (
    <span className={cn("inline-flex align-middle items-center gap-1.5 whitespace-nowrap text-sm font-medium", tone)}>
      <Icon className="size-4 shrink-0" aria-hidden />{translate(label)}
    </span>
  )
}

const inputCls = "min-h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
const cellInput = "min-h-9 rounded-lg border border-zinc-300 bg-white px-2 py-1 tabular-nums"

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-zinc-700">{label}</span>
      {children}
    </label>
  )
}

/** When a stock entry happened. Left empty, it happens now. */
function DateField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  useUILanguage()
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  // the hotel may limit how far back an entry can be dated; the server decides
  const [earliest, setEarliest] = useState<string | null>(null)
  useEffect(() => {
    call<{ earliest: string | null }>("kamra.inventory.entry_limit", { property: getCurrentProperty() })
      .then((r) => setEarliest(r.earliest)).catch(() => {})
  }, [])
  return (
    <Field label={translate("Date and time")}>
      <input type="datetime-local" min={earliest ? `${earliest}T00:00` : undefined} max={now}
        value={value} onChange={(e) => onChange(e.target.value)}
        className={cn(inputCls, "tabular-nums")} />
      <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-zinc-500">
      {!value && <span>{translate("Leave empty for now.")}</span>}
      {earliest && (
        <span>
          {translate("Earliest: {date}", {
            date: new Date(`${earliest}T00:00`).toLocaleDateString(uiDateLocale([]), { dateStyle: "medium" }),
          })}
        </span>
      )}
      </span>
    </Field>
  )
}

function Refusal({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <div role="alert" className="mb-4 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
      {error}
    </div>
  )
}

/** One stock entry, in the shared drawer: what the server refused on top, the
 *  one button at the bottom. Closing asks first when something was typed. */
function EntrySheet({ title, description, error, typed, onClose, size, action, children }: {
  title: string
  /** the outlet it is for, on every entry: stock is per outlet */
  description?: string
  error?: string | null
  typed: boolean
  onClose: () => void
  size?: "medium" | "wide"
  action: React.ReactNode
  children: React.ReactNode
}) {
  useUILanguage()
  return (
    <Sheet title={title} description={description} medium={size === "medium"} wide={size === "wide"}
      onClose={() => { if (!typed || window.confirm(translate("Discard changes?"))) onClose() }}
      footer={<div className="flex justify-end">{action}</div>}>
      <Refusal error={error ?? null} />
      {children}
    </Sheet>
  )
}

export default function Inventory() {
  useUILanguage()
  const { allowed } = useAuth()
  const canWrite = allowed("Ingredient", "manage_stock", WRITE_ROLES)
  const canCancel = allowed("Ingredient", "cancel_stock", CANCEL_ROLES)

  const [outlets, setOutlets] = useState<{ name: string; outlet_name: string }[]>([])
  const [outlet, setOutlet] = useState("")
  const [noOutlet, setNoOutlet] = useState(false)
  // Every active ingredient, so Receive can take a new one in. The table,
  // stock take and wastage start from what this outlet holds.
  const [loaded, setLoaded] = useState<{ outlet: string; rows: StockRow[] } | null>(null)
  const shelf = useMemo(() => loaded?.outlet === outlet ? loaded.rows : [], [loaded, outlet])
  const rows = useMemo(() => shelf.filter((r) => r.stocked), [shelf])
  const [low, setLow] = useState<LowRow[]>([])
  const [filter, setFilter] = useState<Status | "">("")
  const [find, setFind] = useState<StockFilter>(NO_FILTER)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [modal, setModal] = useState<"receive" | "count" | "waste" | null>(null)
  // the Produce window: "" to pick what was made, or the ingredient chosen
  const [producing, setProducing] = useState<string | null>(null)
  const makesHere = shelf.some((r) => r.is_made)
  // the history window: one ingredient at one outlet, maybe for one period
  const [ledgerOf, setLedgerOf] = useState<History | null>(null)
  const [view, setView] = useState<"stock" | "summary">("stock")
  const [parOf, setParOf] = useState<StockRow | null>(null)

  const loadOutlets = useCallback(() => {
    call<{ name: string; outlet_name: string }[]>("kamra.pos.outlets", { property: getCurrentProperty() })
      .then((o) => {
        setOutlets(o); setNoOutlet(!o.length); setLoadError(null)
        setOutlet((now) => now || (o[0]?.name ?? ""))
      })
      .catch((e) => setLoadError(serverError(e)))
  }, [])
  useEffect(() => { loadOutlets() }, [loadOutlets])

  const load = useCallback(() => {
    if (!outlet) return
    const property = getCurrentProperty()
    call<StockRow[]>("kamra.inventory.stock_list", { property, outlet, include_unstocked: 1 })
      .then((r) => { setLoaded({ outlet, rows: r }); setLoadError(null) })
      .catch((e) => setLoadError(serverError(e)))
    call<LowRow[]>("kamra.inventory.low_stock", { property, outlet })
      .then(setLow).catch(() => {})
  }, [outlet])

  useEffect(() => { load() }, [load])

  const act = useCallback(async (method: string, params: Record<string, unknown>) => {
    setBusy(true); setErr(null)
    try {
      await call(`kamra.inventory.${method}`, { property: getCurrentProperty(), outlet, ...params })
      setModal(null)
      setProducing(null)
      setParOf(null)
      load()
    } catch (e) {
      setErr(e instanceof Error ? translate(e.message) : String(e))
    } finally {
      setBusy(false)
    }
  }, [outlet, load])

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [rows])

  const shown = rows.filter((r) => (!filter || r.status === filter) && matches(r, find))
  const waiting = !loadError && !noOutlet && loaded?.outlet !== outlet
  const outletName = outlets.find((o) => o.name === outlet)?.outlet_name ?? outlet

  const stopSelling = async (dish: string) => {
    try {
      await call("kamra.inventory.set_menu_availability", { menu_item: dish, available: 0 })
      load()
    } catch (e) { setErr(serverError(e)) }
  }

  return (
    <div className="space-y-4">
      <PageTitle>{translate("Kitchen inventory")}</PageTitle>
      {canWrite && !!outlet && (
        // reloaded on opening: a delivery is refused when a buying unit changed since
        <PrimaryAction selected={[]} onClear={() => {}} actions={[]} topBar
          add={{ label: translate("Receive"), onClick: () => { setErr(null); load(); setModal("receive") } }} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-zinc-100 p-1">
          {(["stock", "summary"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}
              className={cn("h-8 rounded-lg px-3 text-sm font-medium transition",
                view === k ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
              {k === "stock" ? translate("Stock") : translate("Summary")}
            </button>
          ))}
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {canWrite && !!outlet && (
            <>
              <Button variant="outline" className="min-h-9" onClick={() => { setErr(null); load(); setModal("count") }}>
                <ClipboardCheck className="size-4" aria-hidden />{translate("Stock take")}</Button>
              <Button variant="outline" className="min-h-9" onClick={() => { setErr(null); setModal("waste") }}>
                <Trash2 className="size-4" aria-hidden />{translate("Record wastage")}</Button>
              {makesHere && (
                <Button variant="outline" className="min-h-9" onClick={() => { setErr(null); load(); setProducing("") }}>
                  <CookingPot className="size-4" aria-hidden />{translate("Produce")}</Button>
              )}
            </>
          )}
          <Button variant="ghost" className="size-9 justify-center px-0!" onClick={load}
            aria-label={translate("Refresh")} title={translate("Refresh")}>
            <RefreshCw className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      {loadError && <LoadFailedBanner error={loadError} onRetry={outlet ? load : loadOutlets} />}
      {err && !modal && producing === null && !parOf && <Refusal error={translate(err)} />}

      {view === "summary" ? (
        <StockSummary key={getCurrentProperty()} outlets={outlets} outlet={outlet} onOutlet={setOutlet}
          onOpen={(r, from, to) => setLedgerOf({ row: r, outlet: r.outlet, period: { from, to } })} />
      ) : (<>
      {/* What's out, and the dishes it takes down with it. The system flags
          and offers; a human decides. No dish is ever taken off by itself. */}
      {low.length > 0 && !waiting && (
        <section className="rounded-xl border border-amber-300 px-4 py-3">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
            <TriangleAlert className="size-4 text-amber-700 dark:text-amber-300" aria-hidden />
            {translate("Needs attention")} <span className="tabular-nums text-zinc-500">{low.length}</span>
          </h2>
          <ul className="mt-1 divide-y divide-zinc-100">
            {low.map((l) => {
              const live = l.dishes.filter((d) => d.available)
              return (
                <li key={l.ingredient} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-sm">
                  <span className="font-medium text-zinc-900">{l.ingredient_name}</span>
                  <span className="tabular-nums text-zinc-600">{fmt(l.qty_on_hand)} {l.uom}</span>
                  <StockStatus s={l.status} />
                  {l.makes.length > 0 && (
                    <span className="text-zinc-600">{translate("Used to make: {names}", { names: l.makes.join(", ") })}</span>
                  )}
                  {l.dishes.length > 0 && !live.length && <span className="text-zinc-600">{translate("no live dishes")}</span>}
                  {live.length > 0 && !canWrite && <span className="text-zinc-600">{live.map((d) => d.item_name).join(", ")}</span>}
                  {canWrite && live.length > 0 && (
                    <span className="flex flex-wrap gap-1 sm:ms-auto">
                      {live.map((d) => (
                        <Button key={d.name} variant="ghost" className="min-h-9" onClick={() => stopSelling(d.name)}>
                          <Ban className="size-4" aria-hidden />{translate("Stop selling {name}", { name: d.item_name })}
                        </Button>
                      ))}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {/* Stock is per outlet. There is no "all outlets" option because
            there is no such quantity - the bar's limes are not the
            kitchen's limes. */}
        <select className={filterBox} aria-label={translate("Outlet")}
          value={outlet} onChange={(e) => { setErr(null); setOutlet(e.target.value) }}>
          {outlets.map((o) => <option key={o.name} value={o.name}>{o.outlet_name}</option>)}
        </select>
        <StockFilters rows={rows} value={find} onChange={setFind} />
        <select className={filterBox} aria-label={translate("Status")}
          value={filter} onChange={(e) => setFilter(e.target.value as Status | "")}>
          <option value="">{translate("All statuses")} · {rows.length}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{translate(LOOK[s][1])} · {counts[s] ?? 0}</option>)}
        </select>
      </div>

      {waiting ? (
        <div className="space-y-2" aria-hidden>
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-zinc-100" />)}
        </div>
      ) : shown.length === 0 ? (!loadError && (
        <p className="py-10 text-center text-sm text-zinc-500">
          {rows.length === 0
            ? translate("No ingredients stocked at this outlet yet. Add them under Ingredients, then Receive here.")
            : translate("Nothing matches.")}
        </p>
      )) : (
        <div className="@container overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs text-zinc-500 [&>th]:px-2 [&>th]:py-2.5 [&>th]:text-start [&>th]:font-medium">
                <th>{translate("Ingredient")}</th>
                <th className={WIDE}>{translate("Category")}</th>
                <th className="text-end!">{translate("On hand")}</th>
                <th className="ps-6!">{translate("Status")}</th>
                <th className="text-end!">{translate("Par")}</th>
                <th className={cn("ps-6!", WIDE)}>{translate("Counted")}</th>
                {makesHere && canWrite && <th className={WIDE}><span className="sr-only">{translate("Produce")}</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {shown.map((r) => (
                <tr key={r.name} onClick={() => setLedgerOf({ row: r, outlet })}
                  className="cursor-pointer hover:bg-zinc-50 [&>td]:px-2 [&>td]:py-1.5">
                  <td>
                    <button type="button" className="min-h-9 text-start font-medium text-zinc-900"
                      onClick={(e) => { e.stopPropagation(); setLedgerOf({ row: r, outlet }) }}>
                      {r.ingredient_name}
                    </button>
                  </td>
                  <td className={cn("text-zinc-600", WIDE)}>{translate(r.category) || "-"}</td>
                  <td className={cn("whitespace-nowrap text-end font-medium tabular-nums",
                    r.status === "NEGATIVE" ? "text-rose-700" : "text-zinc-900")}>
                    {fmt(r.qty_on_hand)} <span className="font-normal text-zinc-500">{r.uom}</span>
                  </td>
                  <td className="ps-6!"><StockStatus s={r.status} /></td>
                  <td className="text-end tabular-nums text-zinc-600" onClick={(e) => { if (canWrite) e.stopPropagation() }}>
                    {canWrite ? (
                      <Button type="button" variant="ghost" onClick={() => { setErr(null); setParOf(r) }}
                        aria-label={translate("Low-stock level for {v0}", { v0: String(r.ingredient_name) })}
                        className="min-h-9 justify-end px-2! underline decoration-dotted underline-offset-4">
                        {r.par_level ? fmt(r.par_level) : translate("Set")}
                      </Button>
                    ) : r.par_level ? fmt(r.par_level) : "-"}
                  </td>
                  <td className={cn("ps-6! text-zinc-600", WIDE)}>
                    {r.status === "NEGATIVE"
                      ? <span className="font-medium text-rose-700">{translate("recount")}{daysSince(r.last_counted_at) ? translate(" · last {v0}", { v0: String(daysSince(r.last_counted_at)) }) : translate(" · never counted")}</span>
                      : daysSince(r.last_counted_at) ?? translate("never")}
                  </td>
                  {makesHere && canWrite && (
                    <td className={cn("text-end", WIDE)}>
                      {!!r.is_made && (
                        <Button variant="ghost" className="min-h-9"
                          onClick={(e) => { e.stopPropagation(); setErr(null); load(); setProducing(r.ingredient) }}>
                          <CookingPot className="size-4" aria-hidden />{translate("Produce")}</Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </>)}

      {modal === "receive" && (
        <ReceiveSheet rows={shelf.filter((r) => !r.is_made)} outletName={outletName} busy={busy} error={err}
          onClose={() => { setErr(null); setModal(null) }}
          onSubmit={(p) => act("receive_stock", p)} />
      )}
      {modal === "count" && (
        <CountSheet rows={shelf} outlet={outlet} outletName={outletName} busy={busy} error={err}
          onClose={() => { setErr(null); setModal(null) }} onSubmit={(p) => act("adjust_stock", p)} />
      )}
      {modal === "waste" && (
        <WasteSheet rows={shelf} outletName={outletName} busy={busy} error={err}
          onClose={() => { setErr(null); setModal(null) }} onSubmit={(p) => act("record_wastage", p)} />
      )}
      {producing !== null && (
        <ProduceSheet rows={shelf} outlet={outlet} initial={producing} busy={busy} error={err}
          outletName={outletName}
          onClose={() => { setErr(null); setProducing(null) }}
          onSubmit={(p) => act("produce", p)} />
      )}
      {parOf && (
        <ParSheet row={parOf} busy={busy} error={err}
          onClose={() => { setErr(null); setParOf(null) }} onSubmit={(p) => act("set_par_level", p)} />
      )}
      {ledgerOf && (
        <LedgerSheet {...ledgerOf} canCancel={canCancel} onChanged={load}
          onClose={() => setLedgerOf(null)} />
      )}
    </div>
  )
}

function ReceiveSheet({ rows, outletName, busy, error, onClose, onSubmit }: {
  rows: StockRow[]; outletName: string; busy: boolean; error: string | null
  onClose: () => void; onSubmit: (p: Record<string, unknown>) => void
}) {
  useUILanguage()
  const [typed, setTyped] = useState<Record<string, ReceiveEntry>>({})
  const [supplier, setSupplier] = useState("")
  const [invoice, setInvoice] = useState("")
  const [when, setWhen] = useState("")
  const entryOf = (r: StockRow) => typed[r.ingredient] ?? defaultEntry(r)
  const edit = (r: StockRow, change: Partial<ReceiveEntry>) =>
    setTyped({ ...typed, [r.ingredient]: { ...entryOf(r), ...change } })
  const lines = rows.map((r) => receiveRow(r, entryOf(r))).filter((l) => l !== null)
  // a quantity typed against an empty pack size must not be dropped unnoticed
  const incomplete = rows.some((r) => Number(entryOf(r).qty) > 0 && !receiveLine(r, entryOf(r)))
  const box = `w-24 ${cellInput}`
  return (
    <EntrySheet title={translate("Receive stock")} description={outletName} size="wide" error={error}
      typed={!!(supplier || invoice) || rows.some((r) => Number(entryOf(r).qty) > 0)} onClose={onClose}
      action={
        <Button className="min-h-10" disabled={busy || !lines.length || incomplete}
          onClick={() => onSubmit({ rows: lines, supplier: supplier || null, invoice_no: invoice || null, posted_at: postedAt(when) })}>
          {translate("Receive")}{lines.length ? ` · ${lines.length}` : ""}
        </Button>
      }>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Field label={translate("Supplier")}>
          <input className={inputCls} value={supplier} onChange={(e) => setSupplier(e.target.value)} /></Field>
        <Field label={translate("Invoice no")}>
          <input className={inputCls} value={invoice} onChange={(e) => setInvoice(e.target.value)} /></Field>
        <DateField value={when} onChange={setWhen} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 text-start text-xs text-zinc-500 [&_th]:font-medium [&_th:not(.text-end)]:text-start">
            <tr>
              <th className="pb-1 pe-2">{translate("Ingredient")}</th>
              <th className="pb-1 pe-2">{translate("Qty in")}</th>
              <th className="pb-1 pe-2">{translate("Unit")}</th>
              <th className="pb-1 pe-2">{translate("Holds")}</th>
              <th className="pb-1 pe-2">{translate("Price per unit")}</th>
              <th className="pb-1">{translate("Goes into stock")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r) => {
              const e = entryOf(r)
              const line = receiveLine(r, e)
              const size = e.unit === "buy" ? Number(e.size) || 0 : 1
              const current = r.cost_per_unit && size
                ? String(Math.round(r.cost_per_unit * size * 10000) / 10000) : "-"
              const vars = line ? { qty: fmt(line.stockQty), uom: r.uom } : null
              return (
                <tr key={r.ingredient}>
                  <td className="py-1.5 pe-2 font-medium">{r.ingredient_name}</td>
                  <td className="py-1.5 pe-2"><input type="number" min="0" step="any" inputMode="decimal"
                    aria-label={`${r.ingredient_name} · ${translate("Qty in")}`}
                    className={box} value={e.qty} onChange={(ev) => edit(r, { qty: ev.target.value })} /></td>
                  <td className="py-1.5 pe-2">
                    {r.buy_uom && Number(r.buy_size) > 0 ? (
                      <select className={cellInput}
                        aria-label={`${r.ingredient_name} · ${translate("Unit")}`}
                        value={e.unit}
                        onChange={(ev) => edit(r, ev.target.value === "buy"
                          ? { unit: "buy", size: String(r.buy_size) } : { unit: "stock" })}>
                        <option value="buy">{r.buy_uom} ({fmt(Number(r.buy_size))} {r.uom})</option>
                        <option value="stock">{r.uom}</option>
                      </select>
                    ) : <span className="text-zinc-500">{r.uom}</span>}
                  </td>
                  <td className="py-1.5 pe-2 whitespace-nowrap">
                    {e.unit === "buy" && (
                      <>
                        <input type="number" min="0" step="any" inputMode="decimal"
                          aria-label={`${r.ingredient_name} · ${translate("Holds")}`}
                          className={`w-20 ${cellInput}`}
                          value={e.size} onChange={(ev) => edit(r, { size: ev.target.value })} />
                        <span className="ms-1 text-xs text-zinc-500">{r.uom}</span>
                      </>
                    )}
                  </td>
                  <td className="py-1.5 pe-2"><input type="number" min="0" step="any" inputMode="decimal"
                    aria-label={`${r.ingredient_name} · ${translate("Price per unit")}`}
                    className={box} placeholder={current}
                    value={e.price} onChange={(ev) => edit(r, { price: ev.target.value })} /></td>
                  <td className="py-1.5 tabular-nums text-zinc-600">
                    {line && vars
                      ? line.perUnit === null
                        ? translate("+{qty} {uom}, no price", vars)
                        : translate("+{qty} {uom} at {price} each, {total} in all", {
                            ...vars, price: fmtUnitCost(line.perUnit), total: fmtUnitCost(line.total),
                          })
                      : Number(e.qty) > 0 && (
                        <span className="font-medium text-rose-700">{translate("Holds must be above zero.")}</span>
                      )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-zinc-500">{translate("A price updates the ingredient's cost as Settings, F&B says: the last price paid, or the average of purchases. Leave it empty to keep the cost.")}</p>
    </EntrySheet>
  )
}

function CountSheet({ rows, outlet, outletName, busy, error, onClose, onSubmit }: {
  rows: StockRow[]; outlet: string; outletName: string; busy: boolean; error: string | null; onClose: () => void
  onSubmit: (p: Record<string, unknown>) => void
}) {
  useUILanguage()
  const [counted, setCounted] = useState<Record<string, string>>({})
  const [note, setNote] = useState("")
  const [added, setAdded] = useState<string[]>([])
  const [query, setQuery] = useState("")
  const [when, setWhen] = useState("")
  // a count dated in the past is compared with what the shelf held then
  const at = postedAt(when)
  const [past, setPast] = useState<{ at: string; held: Record<string, number> } | null>(null)
  useEffect(() => {
    if (!at) return
    let live = true
    call<Record<string, number>>("kamra.inventory.stock_at", { property: getCurrentProperty(), outlet, at })
      .then((held) => { if (live) setPast({ at, held }) })
      .catch(() => {})
    return () => { live = false }
  }, [at, outlet])
  const expected = (r: StockRow) =>
    !at ? r.qty_on_hand : past?.at === at ? past.held[r.ingredient] ?? 0 : null
  const shown = heldMatching(rows, added, query)
  const lines = Object.entries(counted)
    .filter(([, v]) => v !== "")
    .map(([ingredient, v]) => ({ ingredient, counted_qty: Number(v) }))
  return (
    <EntrySheet title={translate("Stock take")} description={outletName} size="medium" error={error}
      typed={!!lines.length || !!note} onClose={onClose}
      action={
        <Button className="min-h-10" disabled={busy || !lines.length || !note.trim()}
          onClick={() => onSubmit({ rows: lines, note, posted_at: at })}>
          {translate("Apply count · ")}{lines.length}
        </Button>
      }>
      <p className="mb-4 text-sm text-zinc-600">{translate("Count what's physically on the shelf. Leave a row blank to skip it.")}</p>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <DateField value={when} onChange={setWhen} />
        <Field label={translate("What did you count, and why does it differ? (required)")}>
          <textarea rows={1} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
      </div>
      <ShelfTools rows={rows} query={query} onQuery={setQuery} added={added}
        onAdd={(id) => { setAdded((prev) => prev.includes(id) ? prev : [...prev, id]); setQuery("") }} />
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">
          {query.trim() ? translate("No matches.") : translate("Nothing stocked at this outlet yet.")}
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 text-start text-xs text-zinc-500 [&_th]:font-medium [&_th:not(.text-end)]:text-start">
            <tr><th className="pb-1">{translate("Ingredient")}</th><th className="pb-1 pe-6 text-end">{translate("System")}</th>
              <th className="pb-1">{translate("Counted")}</th><th className="pb-1 text-end">{translate("Variance")}</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {shown.map((r) => {
              const v = counted[r.ingredient]
              const system = expected(r)
              const delta = v === "" || v === undefined || system === null ? null : Number(v) - system
              return (
                <tr key={r.ingredient}>
                  <td className="py-1.5 font-medium">{r.ingredient_name}
                    <span className="ms-1 text-xs text-zinc-500">{r.uom}</span></td>
                  <td className="py-1.5 pe-6 text-end tabular-nums text-zinc-500">{system === null ? "…" : fmt(system)}</td>
                  <td className="py-1.5">
                    {/* Deliberately blank, never pre-filled with the system qty:
                        pre-filling invites blind confirmation, which is exactly
                        how a count rots into fiction. */}
                    <input type="number" step="any" inputMode="decimal" placeholder={translate("count…")}
                      className={`w-24 ${cellInput}`}
                      aria-label={`${r.ingredient_name} · ${translate("Counted")}`}
                      value={v ?? ""}
                      onChange={(e) => setCounted({ ...counted, [r.ingredient]: e.target.value })} />
                  </td>
                  <td className={cn("py-1.5 text-end font-bold tabular-nums",
                    delta === null ? "text-zinc-500"
                      : Math.abs(delta) < 1e-9 ? "text-zinc-500"
                        : delta < 0 ? "text-rose-700" : "text-emerald-700")}>
                    {delta === null ? "-" : `${delta > 0 ? "+" : ""}${fmt(delta)}`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </EntrySheet>
  )
}

function WasteSheet({ rows, outletName, busy, error, onClose, onSubmit }: {
  rows: StockRow[]; outletName: string; busy: boolean; error: string | null; onClose: () => void
  onSubmit: (p: Record<string, unknown>) => void
}) {
  useUILanguage()
  const [ingredient, setIngredient] = useState("")
  const [qty, setQty] = useState("")
  const [note, setNote] = useState("")
  const [added, setAdded] = useState<string[]>([])
  const [query, setQuery] = useState("")
  const [when, setWhen] = useState("")
  const shown = heldMatching(rows, added, query)
  const row = rows.find((r) => r.ingredient === ingredient)
  // Keep a chosen row in the list even while a search hides its name.
  const options = row && !shown.some((r) => r.ingredient === row.ingredient)
    ? [row, ...shown] : shown
  return (
    <EntrySheet title={translate("Record wastage")} description={outletName} error={error}
      typed={!!(qty || note)} onClose={onClose}
      action={
        <Button className="min-h-10" disabled={busy || !ingredient || Number(qty) <= 0 || !note.trim()}
          onClick={() => onSubmit({ ingredient, qty: Number(qty), reason_note: note, posted_at: postedAt(when) })}>{translate("Write it off")}</Button>
      }>
      <p className="mb-4 text-sm text-zinc-600">{translate("Stock destroyed outside a sale - spoiled, broken, dropped. Food that was cooked and then voided is already accounted for; it shows in the wastage report on its own.")}</p>
      <ShelfTools rows={rows} query={query} onQuery={setQuery} added={added}
        onAdd={(id) => {
          setAdded((prev) => prev.includes(id) ? prev : [...prev, id])
          setIngredient(id)
          setQuery("")
        }} />
      <div className="space-y-3">
        {options.length === 0 ? (
          <p className="text-sm text-zinc-500">
            {query.trim() ? translate("No matches.") : translate("Nothing stocked at this outlet yet.")}
          </p>
        ) : (
          <select className={inputCls} aria-label={translate("Ingredient")}
            value={ingredient} onChange={(e) => setIngredient(e.target.value)}>
            <option value="">{translate("Pick an ingredient…")}</option>
            {options.map((r) => (
              <option key={r.ingredient} value={r.ingredient}>
                {r.ingredient_name} - {fmt(r.qty_on_hand)} {r.uom}{translate(" on hand")}</option>
            ))}
          </select>
        )}
        {row && row.stocked === 0 && (
          <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {translate("This outlet has never held this ingredient. Writing it off will take the balance below zero.")}
          </div>
        )}
        <Field label={row ? translate("Qty wasted ({v0})", { v0: String(row.uom) }) : translate("Qty wasted")}>
          <input type="number" min="0" step="any" inputMode="decimal" value={qty}
            onChange={(e) => setQty(e.target.value)} className={cn(inputCls, "tabular-nums")} /></Field>
        <Field label={translate("What happened? (required)")}>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
        <DateField value={when} onChange={setWhen} />
      </div>
    </EntrySheet>
  )
}

/** A batch made: what goes into stock, and what that takes off the shelf. Too
 *  little of something is warned about by name and can still be saved. */
function ProduceSheet({ rows, outlet, outletName, initial, busy, error, onClose, onSubmit }: {
  rows: StockRow[]; outlet: string; outletName: string; initial: string
  busy: boolean; error: string | null; onClose: () => void
  onSubmit: (p: Record<string, unknown>) => void
}) {
  useUILanguage()
  const made = rows.filter((r) => r.is_made)
  const [picked, setPicked] = useState(initial)
  const ingredient = picked || (made.length === 1 ? made[0].ingredient : "")
  const row = rows.find((r) => r.ingredient === ingredient)
  const [qty, setQty] = useState("")
  const [note, setNote] = useState("")
  const [when, setWhen] = useState("")
  const [recipe, setRecipe] = useState<{ of: string; batch: number; lines: BatchLine[] } | null>(null)
  const [names, setNames] = useState<Record<string, { ingredient_name: string; uom: string }>>({})
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => {
    call<{ name: string; ingredient_name: string; uom: string }[]>(
      "kamra.inventory.ingredients", { property: getCurrentProperty(), active_only: 0 })
      .then((list) => setNames(Object.fromEntries(list.map((i) => [i.name, i]))))
      .catch((e) => setFailed(serverError(e)))
  }, [])
  useEffect(() => {
    if (!ingredient) return
    let live = true
    frappeFetch<{ data: { batch_qty: number; recipe: BatchLine[] } }>(
      `/api/resource/Ingredient/${encodeURIComponent(ingredient)}`)
      .then((r) => { if (live) setRecipe({ of: ingredient, batch: r.data.batch_qty, lines: r.data.recipe }) })
      .catch((e) => { if (live) setFailed(serverError(e)) })
    return () => { live = false }
  }, [ingredient])
  // a batch dated in the past is set against what the shelf held then
  const at = postedAt(when)
  const [past, setPast] = useState<{ at: string; held: Record<string, number> } | null>(null)
  useEffect(() => {
    if (!at) return
    let live = true
    call<Record<string, number>>("kamra.inventory.stock_at", { property: getCurrentProperty(), outlet, at })
      .then((held) => { if (live) setPast({ at, held }) })
      .catch(() => {})
    return () => { live = false }
  }, [at, outlet])
  const uses = recipe && recipe.of === ingredient ? batchUse(recipe.lines, recipe.batch, Number(qty)) : []
  const onShelf = (id: string) =>
    !at ? rows.find((r) => r.ingredient === id)?.qty_on_hand ?? 0
      : past?.at === at ? past.held[id] ?? 0 : null

  return (
    <EntrySheet title={translate("Produce")} description={outletName} error={error ?? (failed && translate(failed))}
      typed={!!(qty || note)} onClose={onClose}
      action={
        <Button className="min-h-10" disabled={busy || !uses.length}
          onClick={() => onSubmit({ ingredient, qty: Number(qty), note: note.trim() || null, posted_at: at })}>
          {translate("Produce")}</Button>
      }>
      <p className="mb-4 text-sm text-zinc-600">
        {translate("Record a batch made at {outlet}. It goes into stock, and what it is made from comes out.", { outlet: outletName })}
      </p>
      <div className="space-y-3">
        <Field label={translate("Made here (semi-finished)")}>
        <select className={inputCls} value={ingredient}
          onChange={(e) => setPicked(e.target.value)}>
          <option value="">{translate("Pick an ingredient…")}</option>
          {made.map((r) => (
            <option key={r.ingredient} value={r.ingredient}>
              {r.ingredient_name} - {fmt(r.qty_on_hand)} {r.uom}{translate(" on hand")}</option>
          ))}
        </select></Field>
        <Field label={translate("Make") + (row ? ` (${row.uom})` : "")}>
          <input type="number" min="0" step="any" inputMode="decimal" value={qty}
            onChange={(e) => setQty(e.target.value)} className={cn(inputCls, "tabular-nums")} /></Field>
        <DateField value={when} onChange={setWhen} />
        {uses.length > 0 && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm">
            <div className="mb-1 font-medium text-zinc-600">{translate("This uses:")}</div>
            <ul className="space-y-1">
              {uses.map((u) => {
                const have = onShelf(u.ingredient)
                const short = have !== null && have - u.qty < -1e-9
                const uom = names[u.ingredient]?.uom ?? ""
                return (
                  <li key={u.ingredient} className="flex flex-wrap items-center justify-between gap-2">
                    <span>{names[u.ingredient]?.ingredient_name ?? u.ingredient}</span>
                    <span className="tabular-nums">
                      <b>{fmt(u.qty)}</b> {uom}
                      {short && (
                        <span className="ms-2 text-xs font-bold text-rose-700">
                          {translate("{qty} {uom} there: goes below zero", { qty: fmt(have), uom })}
                        </span>
                      )}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        <Field label={translate("Note")}>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
      </div>
    </EntrySheet>
  )
}

/** Stock take and wastage start from what this outlet holds. Search narrows
 *  that list; Add ingredient pulls in one the outlet has never moved. */
function heldMatching(rows: StockRow[], added: string[], query: string): StockRow[] {
  const q = query.trim().toLowerCase()
  const working = rows.filter((r) => r.stocked || added.includes(r.ingredient))
  if (!q) return working
  return working.filter((r) => (r.ingredient_name || "").toLowerCase().includes(q))
}

function ShelfTools({ rows, query, onQuery, added, onAdd }: {
  rows: StockRow[]
  query: string
  onQuery: (q: string) => void
  added: string[]
  onAdd: (ingredient: string) => void
}) {
  useUILanguage()
  const [adding, setAdding] = useState(false)
  const [addQuery, setAddQuery] = useState("")
  const q = addQuery.trim().toLowerCase()
  // Don't list every active ingredient: matches appear only after a search.
  const matches = q
    ? rows.filter((r) => !r.stocked && !added.includes(r.ingredient)
      && (r.ingredient_name || "").toLowerCase().includes(q)).slice(0, 8)
    : []
  return (
    <div className="mb-3 space-y-2">
      <input
        className="min-h-11 w-full rounded-lg border border-zinc-300 px-3 text-sm"
        placeholder={translate("Search…")}
        aria-label={translate("Search…")}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
      />
      {adding ? (
        <div className="space-y-2">
          <input
            autoFocus
            className="min-h-11 w-full rounded-lg border border-zinc-300 px-3 text-sm"
            placeholder={translate("Add ingredient")}
            aria-label={translate("Add ingredient")}
            value={addQuery}
            onChange={(e) => setAddQuery(e.target.value)}
          />
          {q && matches.length === 0 && (
            <p className="text-sm text-zinc-500">{translate("No matches.")}</p>
          )}
          {matches.length > 0 && (
            <ul className="overflow-hidden rounded-lg border border-zinc-200">
              {matches.map((r) => (
                <li key={r.ingredient} className="border-b border-zinc-100 last:border-b-0">
                  <button type="button"
                    className="flex min-h-11 w-full items-center justify-between px-3 text-start text-sm hover:bg-zinc-50"
                    onClick={() => { onAdd(r.ingredient); setAddQuery(""); setAdding(false) }}>
                    <span className="font-medium text-zinc-800">{r.ingredient_name}</span>
                    <span className="text-xs text-zinc-500">{r.uom}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setAdding(true)}>
          <Plus className="size-4" />{translate("Add ingredient")}
        </Button>
      )}
    </div>
  )
}

function ParSheet({ row, busy, error, onClose, onSubmit }: {
  row: StockRow; busy: boolean; error: string | null; onClose: () => void
  onSubmit: (p: Record<string, unknown>) => void
}) {
  useUILanguage()
  const [level, setLevel] = useState(row.par_level ? String(row.par_level) : "")
  const valid = level !== "" && Number(level) >= 0
  return (
    <EntrySheet title={translate("{v0} · low-stock level", { v0: String(row.ingredient_name) })}
      error={error} typed={false} onClose={onClose}
      action={
        <Button className="min-h-10" disabled={busy || !valid}
          onClick={() => onSubmit({ ingredient: row.ingredient, par_level: Number(level) })}>{translate("Save level")}</Button>
      }>
      <p className="mb-4 text-sm text-zinc-600">{translate("This ingredient shows as LOW when the stock on hand is at or below this level. Enter 0 for no warning.")}</p>
      <Field label={translate("Level ({v0})", { v0: String(row.uom) })}>
        <input type="number" min="0" step="any" inputMode="decimal" autoFocus value={level}
          onChange={(e) => setLevel(e.target.value)} className={cn(inputCls, "tabular-nums")} /></Field>
    </EntrySheet>
  )
}

/** What a delivery cost per stock unit, when it was given a price (or, on an
 *  older line, the price it stored). */
function pricedAt(e: LedgerRow): number | null {
  if (e.reason !== "Received" || e.price_entry === "Not entered") return null
  const cost = Number(e.cost_per_unit ?? 0)
  return e.price_entry === "Entered" || cost > 0 ? cost : null
}

interface History {
  row: Pick<StockRow, "ingredient" | "ingredient_name" | "uom">
  outlet: string
  period?: { from: string; to: string }
}

function LedgerSheet({ row, outlet, period, canCancel, onChanged, onClose }: History & {
  canCancel: boolean; onChanged: () => void; onClose: () => void
}) {
  useUILanguage()
  const [tab, setTab] = useState<"all" | "purchases">("all")
  const [loaded, setLoaded] = useState<{ tab: string; entries: LedgerRow[] } | null>(null)
  const [asking, setAsking] = useState<LedgerRow | null>(null)
  const [version, setVersion] = useState(0)
  const [kept, setKept] = useState<string[]>([])
  useEffect(() => {
    let live = true
    call<LedgerRow[]>("kamra.inventory.ingredient_ledger", {
      property: getCurrentProperty(), outlet, ingredient: row.ingredient, limit: period ? 500 : 50,
      purchases_only: tab === "purchases" ? 1 : 0,
      from_date: period?.from, to_date: period?.to,
    }).then((entries) => { if (live) setLoaded({ tab, entries }) })
      .catch(() => { if (live) setLoaded({ tab, entries: [] }) })
    return () => { live = false }
  }, [row.ingredient, outlet, tab, version, period?.from, period?.to])
  const entries = loaded && loaded.tab === tab ? loaded.entries : null
  // a cancelled line moves nothing now: show what it had moved
  const change = (e: LedgerRow) => Number(e.cancelled ? e.original_qty_change ?? 0 : e.qty_change)
  const when = (iso: string) => new Date(iso.replace(" ", "T")).toLocaleString(uiDateLocale([]), {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  })
  return (
    // Escape and the X close the question first, then the history
    <Sheet title={translate("{v0} · where it went", { v0: String(row.ingredient_name) })} wide
      description={period && translate("{from} to {to}", period)}
      onClose={() => asking ? setAsking(null) : onClose()}>
      <div className="mb-4 flex w-fit rounded-xl bg-zinc-100 p-1">
        {(["all", "purchases"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
            className={cn("h-8 rounded-lg px-3 text-sm font-medium transition",
              tab === k ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
            {k === "all" ? translate("All movements") : translate("Purchases")}
          </button>
        ))}
      </div>
      {asking && (
        <CancelAsk entry={asking} onKeep={() => setAsking(null)}
          onDone={(unchanged) => { setAsking(null); setKept(unchanged); setVersion((v) => v + 1); onChanged() }} />
      )}
      {kept.length > 0 && (
        <div role="status" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {translate("Cost not changed: it has moved since. Check it on the ingredient.")} ({kept.join(", ")})
        </div>
      )}
      {entries === null ? (
        <p className="text-sm text-zinc-500">{translate("Loading…")}</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-zinc-500">
          {tab === "all" ? translate("No movements yet.") : translate("No deliveries yet.")}
        </p>
      ) : tab === "purchases" ? (
        <Purchases entries={entries} uom={row.uom} when={when} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 text-start text-xs text-zinc-500 [&_th]:font-medium [&_th:not(.text-end)]:text-start">
              <tr><th className="pb-1">{translate("When")}</th><th className="pb-1">{translate("Reason")}</th>
                <th className="pb-1 text-end">{translate("Change")}</th><th className="pb-1 text-end">{translate("Balance")}</th>
                <th className="pb-1 ps-3">{translate("Detail")}</th><th className="pb-1"></th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {entries.map((e) => {
                const price = pricedAt(e)
                return (
                  <tr key={e.name} className={cn(!!e.cancelled && "text-zinc-500 [&_td:not(.keep)]:line-through")}>
                    <td className="py-1.5 whitespace-nowrap text-zinc-500">{when(e.posted_at || e.creation)}</td>
                    <td className="py-1.5">{translate(e.reason)}</td>
                    <td className={cn("py-1.5 text-end font-bold tabular-nums",
                      e.cancelled ? "text-zinc-500" : e.qty_change < 0 ? "text-rose-700" : "text-emerald-700")}>
                      {change(e) > 0 ? "+" : ""}{fmt(change(e))}
                    </td>
                    <td className={cn("py-1.5 text-end tabular-nums",
                      e.balance_after < 0 ? "font-bold text-rose-700" : "text-zinc-500")}>
                      {e.cancelled ? "" : fmt(e.balance_after)}
                    </td>
                    <td className="keep py-1.5 ps-3 text-zinc-500">
                      {/* the old line is struck through; the note that says why stays readable */}
                      <div className={cn(!!e.cancelled && "line-through")}>
                      {price !== null && (
                        <span className="me-2 whitespace-nowrap font-medium tabular-nums text-zinc-600">
                          {fmtUnitCost(price)} / {row.uom}</span>
                      )}
                      {e.note || e.supplier || e.reference_name || (price === null ? "-" : "")}
                      {enteredLater(e) && (
                        <div className="text-xs">{translate("entered {when} by {who}", { when: when(e.creation), who: e.owner })}</div>
                      )}
                      </div>
                      {e.cancelled ? (
                        <div className="text-xs font-medium text-rose-700">{translate("Cancelled {when} by {who}: {why}", {
                          when: when(e.cancelled_at || e.creation), who: e.cancelled_by ?? "", why: e.cancel_reason ?? "",
                        })}</div>
                      ) : null}
                    </td>
                    <td className="py-1.5 text-end">
                      {canCancel && !e.cancelled && CANCELLABLE.includes(e.reason) && (
                        <Button variant="ghost" className="min-h-9 text-rose-700!"
                          onClick={() => { setKept([]); setAsking(e) }}>{translate("Cancel")}</Button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Sheet>
  )
}

/** Asks once, with a reason, before a whole entry is taken back. */
function CancelAsk({ entry, onKeep, onDone }: {
  entry: LedgerRow; onKeep: () => void; onDone: (costKept: string[]) => void
}) {
  useUILanguage()
  const [why, setWhy] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const words = cancelWords(entry.reason)
  const what = [
    [entry.supplier, entry.invoice_no].filter(Boolean).join(" "),
    (entry.batch_ingredients ?? []).join(", "),
  ].filter(Boolean).join(": ")
  const go = async () => {
    setBusy(true); setError(null)
    try {
      const r = await call<{ cost_unchanged: string[] }>("kamra.inventory.cancel_stock_entry", {
        property: getCurrentProperty(), entry: entry.name, reason: why,
      })
      onDone(r.cost_unchanged)
    } catch (e) {
      setError(e instanceof Error ? translate(e.message) : String(e))
      setBusy(false)
    }
  }
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4">
      <div role="alertdialog" aria-modal="true" aria-label={words.ask} className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
        <h3 className="text-lg font-semibold text-zinc-900">{words.ask}</h3>
        {what && <p className="mt-1 text-sm text-zinc-600">{what}</p>}
        <div className="mt-4">
          <Refusal error={error} />
          <Field label={translate("Reason (required)")}>
            <input autoFocus value={why} onChange={(e) => setWhy(e.target.value)} className={inputCls} /></Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" className="min-h-10" onClick={onKeep}>{translate("Keep it")}</Button>
          <Button className="min-h-10 bg-rose-600! hover:bg-rose-700!" disabled={busy || !why.trim()} onClick={go}>{words.yes}</Button>
        </div>
      </div>
    </div>
  )
}

/** Deliveries only, from every outlet: what was bought, for how much, from whom. */
function Purchases({ entries, uom, when }: {
  entries: LedgerRow[]; uom: string; when: (iso: string) => string
}) {
  useUILanguage()
  const older = entries.some((e) => !e.price_entry)
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 text-start text-xs text-zinc-500 [&_th]:font-medium [&_th:not(.text-end)]:text-start">
            <tr>
              <th className="pb-1 pe-3">{translate("Date")}</th>
              <th className="pb-1 pe-3">{translate("Outlet")}</th>
              <th className="pb-1 pe-3">{translate("Bought")}</th>
              <th className="pb-1 pe-3 text-end">{translate("Price")}</th>
              <th className="pb-1 pe-3 text-end">{translate("Per unit")}</th>
              <th className="pb-1 pe-3">{translate("Supplier, invoice")}</th>
              <th className="pb-1 text-end">{translate("Cost after")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {entries.map((e) => {
              const price = pricedAt(e)
              const packed = !!e.price_entry && !!e.purchase_uom && e.purchase_uom !== uom
              return (
                <tr key={e.name} className={cn(!!e.cancelled && "text-zinc-500 [&_td:not(:first-child)]:line-through")}>
                  <td className="py-1.5 pe-3 whitespace-nowrap text-zinc-500">
                    {when(e.posted_at || e.creation)}
                    {e.cancelled ? <span className="ms-1 text-xs font-bold text-rose-700">{translate("Cancelled")}</span> : null}
                  </td>
                  <td className="py-1.5 pe-3">{e.outlet_name || e.outlet}</td>
                  <td className="py-1.5 pe-3 whitespace-nowrap tabular-nums">
                    {packed
                      ? `${fmt(Number(e.purchase_qty))} ${e.purchase_uom} x ${fmt(Number(e.purchase_size))} = ${fmt(Number(e.cancelled ? e.original_qty_change : e.qty_change))} ${uom}`
                      : `${fmt(Number(e.cancelled ? e.original_qty_change : e.qty_change))} ${uom}`}
                  </td>
                  <td className="py-1.5 pe-3 whitespace-nowrap text-end tabular-nums">
                    {price === null ? "-"
                      : e.price_entry
                        ? `${fmtUnitCost(e.purchase_price)} / ${e.purchase_uom}`
                        : `${fmtUnitCost(price)} / ${uom}`}
                  </td>
                  <td className="py-1.5 pe-3 text-end tabular-nums">{price === null ? "-" : fmtUnitCost(price)}</td>
                  <td className="py-1.5 pe-3 text-zinc-500">
                    {[e.supplier, e.invoice_no].filter(Boolean).join(", ") || "-"}
                  </td>
                  <td className="py-1.5 text-end tabular-nums">
                    {e.price_entry ? fmtUnitCost(e.cost_after) : ""}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {older && (
        <p className="mt-3 text-xs text-zinc-500">{translate("Older deliveries may show a price copied from an earlier one.")}</p>
      )}
    </>
  )
}
