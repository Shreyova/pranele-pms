/** F&B Dashboard: one outlet's day, or a range of days. Sales, covers, what is
 *  still open, how fast the kitchen is, and what a manager signs off
 *  (complimentary bills, voided lines, cancelled bills). Read only; today
 *  refreshes itself. kamra.pos.outlet_dashboard */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ChefHat, Clock, Gift, Receipt, RotateCcw, Users, UtensilsCrossed, Wallet } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { Figure } from "../components/ui/figure"
import { KpiTile } from "../components/ui/kpi-tile"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { call, getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { cur, moneyLocale } from "../lib/money"
import { subscribeRealtime } from "../lib/realtime"
import { serverError } from "../lib/resource"
import { todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"

const inr = (n: unknown) => Number(n ?? 0).toLocaleString(moneyLocale(), { maximumFractionDigits: 0 })
const money = (n: unknown) => `${cur()}${inr(n)}`

interface Bucket { label: string; bills: number; total: number }
interface OpenBill {
  name: string
  label: string
  status: string
  order_type: string | null
  order_total: number
  kot_no: number | null
  creation: string
}
interface Dash {
  gross_sales: number
  bills: number
  covers: number
  avg_bill: number
  by_order_type: Bucket[]
  by_tender: Bucket[]
  refunds: { count: number; amount: number }
  net_sales: number
  open_bills: OpenBill[]
  nc: {
    count: number
    value: number
    bills: { name: string; label: string; subtotal: number; authorized_by: string | null; note: string | null }[]
  }
  voids: { order: string; label: string; item_name: string; qty: number; amount: number; reason: string | null }[]
  cancellations: { name: string; label: string; order_total: number; reason: string | null }[]
  top_items: { item_name: string; qty: number; amount: number }[]
  avg_fire_to_ready_mins: number | null
}
interface Outlet { name: string; outlet_name: string }

/** "1h 5m", "12m" */
function hoursMinutes(mins: number) {
  const m = Math.max(0, Math.round(mins))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`
}
const minutesSince = (ts: string) => (Date.now() - new Date(ts.replace(" ", "T")).getTime()) / 60000
/** an open bill older than this stands out */
const LONG_OPEN_MINS = 90

const inputCls =
  "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

/** A list with its loading and empty states. */
function List({ ready, empty, children }: { ready: boolean; empty: string | null; children: ReactNode }) {
  if (!ready) return <div className="h-20 animate-pulse rounded-lg bg-zinc-100" aria-hidden />
  if (empty) return <p className="py-2 text-sm text-zinc-500">{empty}</p>
  return <ul className="divide-y divide-zinc-100">{children}</ul>
}

/** One line: what it is, a note under it, the amount at the end. */
function Line({ title, note, end }: { title: ReactNode; note?: ReactNode; end: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2 text-sm">
      <div className="min-w-0">
        <div className="font-medium text-zinc-900">{title}</div>
        {note ? <div className="text-xs text-zinc-500">{note}</div> : null}
      </div>
      <span className="shrink-0 whitespace-nowrap tabular-nums text-zinc-700">{end}</span>
    </li>
  )
}

function SalesBy({ title, rows }: { title: string; rows: Bucket[] | undefined }) {
  const { t, tn } = useT()
  const max = Math.max(1, ...(rows ?? []).map((r) => r.total))
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        <List ready={!!rows} empty={rows?.length ? null : t("Nothing settled yet.")}>
          {rows?.map((r) => (
            <li key={r.label} className="py-2 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium text-zinc-900">{t(r.label)}</span>
                <span className="tabular-nums text-zinc-700">
                  <span className="me-3 text-xs text-zinc-500">{tn(r.bills, "{n} bill settled", "{n} bills settled")}</span>
                  {money(r.total)}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(0, Math.round((r.total / max) * 100))}%` }} />
              </div>
            </li>
          ))}
        </List>
      </CardContent>
    </Card>
  )
}

/** One of the three lists a manager signs off. */
function Exceptions({ title, sum, ready, empty, children }: {
  title: string
  sum: string
  ready: boolean
  empty: string | null
  children: ReactNode
}) {
  return (
    <section className="min-w-0 px-5 py-4">
      <h2 className="mb-1 flex items-baseline justify-between gap-3 text-sm font-semibold tracking-wide text-zinc-700">
        {title}
        <span className="text-xs font-normal tabular-nums text-zinc-500"><Figure ready={ready} className="w-8">{sum}</Figure></span>
      </h2>
      <List ready={ready} empty={empty}>{children}</List>
    </section>
  )
}

export default function PosDashboard() {
  const { t, tn } = useT()
  const [outlets, setOutlets] = useState<Outlet[] | null>(null)
  const [outlet, setOutlet] = useState("")
  const [from, setFrom] = useState(() => todayPlus(0))
  const [to, setTo] = useState(() => todayPlus(0))
  const [data, setData] = useState<Dash | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadOutlets = useCallback(() => {
    setError(null)
    call<Outlet[]>("kamra.pos.outlets", { property: getCurrentProperty() })
      .then((o) => { setOutlets(o); setOutlet(o[0]?.name ?? "") })
      .catch((e) => setError(serverError(e)))
  }, [])
  useEffect(loadOutlets, [loadOutlets])

  const newest = useRef(0)
  const load = useCallback(() => {
    if (!outlet) return
    // an older answer that arrives late never replaces a newer one
    const mine = ++newest.current
    call<Dash>("kamra.pos.outlet_dashboard", { outlet, date: from, to_date: to === from ? undefined : to })
      .then((d) => { if (mine === newest.current) { setData(d); setError(null) } })
      .catch((e) => { if (mine === newest.current) setError(serverError(e)) })
  }, [outlet, from, to])

  useEffect(() => {
    setData(null)
    load()
    if (to !== todayPlus(0)) return // the past doesn't move
    const unsub = subscribeRealtime(load)
    const timer = setInterval(load, 30_000)
    return () => { unsub(); clearInterval(timer) }
  }, [load, to])

  const ready = data != null
  const fig = (value: ReactNode) => <Figure ready={ready}>{value}</Figure>
  const d = data
  const unsettled = d?.open_bills.reduce((sum, b) => sum + Number(b.order_total || 0), 0)
  const refunded = (d?.refunds.count ?? 0) > 0
  const today = todayPlus(0)

  return (
    <div className="space-y-5">
      <PageTitle>{t("F&B Dashboard")}</PageTitle>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <select aria-label={t("Outlet")} className={cn(inputCls, "max-sm:w-full")} value={outlet} disabled={!outlets?.length}
          onChange={(e) => setOutlet(e.target.value)}>
          {outlets?.length === 0 && <option value="">{t("No outlet")}</option>}
          {outlets?.map((o) => <option key={o.name} value={o.name}>{o.outlet_name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          {t("From")}
          <input type="date" className={inputCls} value={from} max={today}
            onChange={(e) => {
              const day = e.target.value || today
              setFrom(day)
              // one day stays one day; a range keeps its end
              if (to === from || to < day) setTo(day)
            }} />
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          {t("To")}
          <input type="date" className={inputCls} value={to} min={from} max={today}
            onChange={(e) => setTo(e.target.value || from)} />
        </label>
        <Link to="/pos"
          className="ms-auto inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400">
          <UtensilsCrossed className="size-4" aria-hidden />{t("Open POS")}
        </Link>
      </div>

      {error && <LoadFailedBanner error={error} onRetry={outlets ? load : loadOutlets} />}

      {outlets?.length !== 0 && !(error && !d) && (
        <div aria-busy={!ready} className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-12">
            <KpiTile className="max-lg:col-span-2 lg:col-span-3" icon={<Wallet className="size-4" />} label={t("Net sales")} value={fig(money(d?.net_sales))}
              note={fig(<>
                {tn(d?.bills ?? 0, "{n} bill settled", "{n} bills settled")}
                {refunded ? ` · ${t("Gross sales")} ${money(d?.gross_sales)}` : ""}
              </>)} />
            <KpiTile className="lg:col-span-3" icon={<Receipt className="size-4" />} label={t("Avg bill")} value={fig(money(d?.avg_bill))} />
            <KpiTile className="lg:col-span-3" icon={<Users className="size-4" />} label={t("Covers")} value={fig(inr(d?.covers))} />
            <KpiTile className="lg:col-span-3" icon={<Clock className="size-4" />} label={t("Open bills")} value={fig(inr(d?.open_bills.length))}
              note={fig(t("{v0}{v1} unsettled", { v0: cur(), v1: inr(unsettled) }))} />
            <KpiTile className="lg:col-span-4" icon={<RotateCcw className="size-4" />} label={t("Refunds")}
              value={fig(<bdi dir="ltr">{refunded ? "-" : ""}{money(d?.refunds.amount)}</bdi>)}
              note={fig(tn(d?.refunds.count ?? 0, "{n} refund", "{n} refunds"))} />
            <KpiTile className="lg:col-span-4" icon={<Gift className="size-4" />} label={t("Complimentary")} value={fig(inr(d?.nc.count))}
              note={fig(t("{v0}{v1} given away", { v0: cur(), v1: inr(d?.nc.value) }))} />
            <KpiTile className="lg:col-span-4" icon={<ChefHat className="size-4" />} label={t("Fire → ready")}
              value={fig(d?.avg_fire_to_ready_mins == null ? "\u2014" : hoursMinutes(d.avg_fire_to_ready_mins))}
              note={t("kitchen average")} />
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>{t("Top items")}</CardTitle></CardHeader>
              <CardContent>
                <List ready={ready} empty={d?.top_items.length ? null : t("Nothing sold yet.")}>
                  {d?.top_items.map((item, i) => (
                    <Line key={item.item_name}
                      title={<><span className="me-2 inline-block w-5 text-end font-normal tabular-nums text-zinc-500">{i + 1}</span>{item.item_name}</>}
                      end={<><span className="me-3 text-zinc-500">{Math.round(item.qty)}×</span>{money(item.amount)}</>} />
                  ))}
                </List>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>{t("Open bills")}</CardTitle></CardHeader>
              <CardContent>
                <List ready={ready} empty={d?.open_bills.length ? null : t("Every bill is settled. Clean floor.")}>
                  {d?.open_bills.map((b) => {
                    const mins = minutesSince(b.creation)
                    return (
                      <Line key={b.name} title={t(b.label)}
                        note={[b.order_type && t(b.order_type), b.kot_no && t("KOT {v0}", { v0: String(b.kot_no) }), t(b.status)].filter(Boolean).join(" · ")}
                        end={<>
                          <span className={cn("me-3 inline-flex items-center gap-1", mins > LONG_OPEN_MINS ? "font-medium text-rose-700" : "text-zinc-500")}>
                            {mins > LONG_OPEN_MINS && <Clock className="size-3.5" aria-hidden />}
                            {hoursMinutes(mins)}
                          </span>
                          {money(b.order_total)}
                        </>} />
                    )
                  })}
                </List>
              </CardContent>
            </Card>
            <SalesBy title={t("Sales by order type")} rows={d?.by_order_type} />
            <SalesBy title={t("Sales by tender")} rows={d?.by_tender} />
          </div>

          <Card className="grid divide-zinc-100 max-lg:divide-y lg:grid-cols-3 lg:divide-x rtl:lg:divide-x-reverse">
            <Exceptions title={t("Complimentary")} ready={ready} sum={`${inr(d?.nc.count)} · ${money(d?.nc.value)}`}
              empty={d?.nc.bills.length ? null : t("No NC bills.")}>
              {d?.nc.bills.map((b) => (
                <Line key={b.name} title={t(b.label)} note={[b.authorized_by, b.note].filter(Boolean).join(" · ")} end={money(b.subtotal)} />
              ))}
            </Exceptions>
            <Exceptions title={t("Voided lines")} ready={ready} sum={inr(d?.voids.length)}
              empty={d?.voids.length ? null : t("No voids.")}>
              {d?.voids.map((v, i) => (
                <Line key={`${v.order}-${i}`} title={`${Math.round(v.qty)}× ${v.item_name}`}
                  note={`${t(v.label)} · ${v.reason || t("no reason")}`} end={money(v.amount)} />
              ))}
            </Exceptions>
            <Exceptions title={t("Cancelled bills")} ready={ready} sum={inr(d?.cancellations.length)}
              empty={d?.cancellations.length ? null : t("No cancellations.")}>
              {d?.cancellations.map((c) => (
                <Line key={c.name} title={t(c.label)} note={c.reason || t("no reason recorded")} end={money(c.order_total)} />
              ))}
            </Exceptions>
          </Card>
        </div>
      )}
    </div>
  )
}
