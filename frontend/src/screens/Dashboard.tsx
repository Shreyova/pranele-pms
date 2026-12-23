import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Link, useOutletContext } from "react-router-dom"
import {
  Banknote, BedDouble, Brush, Building2, ConciergeBell, PieChart, Receipt, Wallet, type LucideIcon,
} from "lucide-react"
import type { ShellContext } from "../AppShell"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { KpiTile } from "../components/ui/kpi-tile"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { useAuth } from "../lib/auth"
import { call, getCurrentProperty, myProperties } from "../lib/api"
import { openGates } from "../lib/apps"
import { HK_TEXT } from "../lib/hkTone"
import { useT } from "../lib/i18n"
import { cur, moneyLocale } from "../lib/money"
import { useRealtime } from "../lib/realtime"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

/** What a figure shows when the server sent none. */
const NONE = "\u2014"
const inr = (n: unknown) => Number(n ?? 0).toLocaleString(moneyLocale(), { maximumFractionDigits: 0 })
const count = (n: number | null | undefined) => (n == null ? NONE : inr(n))
const money = (n: number | null | undefined) => (n == null ? NONE : `${cur()}${inr(n)}`)
const pct = (n: number | null | undefined) => (n == null ? NONE : `${n}%`)

interface PropDash {
  property_name: string
  date: string
  total_rooms: number
  occupancy_pct: number
  arrivals: number
  departures: number
  in_house: number
  no_shows: number
  revenue_today: number
  collections_today: number
  statistics: {
    mtd_occupancy_pct: number
    mtd_revenue: number
    adr: number
    revpar: number
    rooms_sold_mtd: number
  }
  housekeeping: {
    room_status: Record<string, number>
    occupied: number
    vacant: number
    open_tasks: number
    overdue_tasks: number
  }
  finance: {
    collections_today: number
    outstanding: number
    open_folios: number
  }
  comparison?: {
    financial_year_start: string
    periods: Period[]
  }
}

type Metric = "occupancy_pct" | "rooms_sold" | "room_revenue" | "total_revenue" | "adr" | "revpar"
interface Period {
  id: "today" | "mtd" | "ytd" | "on_the_books"
  from_date: string
  to_date: string
  ly_from_date: string
  ly_to_date: string
  this_year: Partial<Record<Metric, number>>
  last_year: Partial<Record<Metric, number>>
  change_pct: Partial<Record<Metric, number | null>>
}

interface Portfolio {
  date: string
  totals: {
    properties: number
    total_rooms: number
    occupancy_pct: number
    arrivals: number
    departures: number
    in_house: number
    revenue_today: number
    collections_today: number
    outstanding: number
  }
  properties: {
    property: string
    property_name: string
    total_rooms: number
    occupancy_pct: number
    arrivals: number
    departures: number
    in_house: number
    revenue_today: number
    collections_today: number
    outstanding: number
  }[]
}

/** One choice out of a few, side by side. */
function Segments<T extends string>({ label, options, value, onChange }: {
  label: string
  options: [T, string][]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-lg bg-zinc-100 p-0.5 text-sm">
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "rounded-md px-3 py-1.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 max-lg:py-2.5",
            value === id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

/** A figure, or its place while it loads. */
function Figure({ ready, children, className }: { ready: boolean; children: ReactNode; className?: string }) {
  return ready ? <>{children}</> : (
    <span aria-hidden className={cn("inline-block h-[0.9em] w-16 animate-pulse rounded bg-zinc-100 align-middle", className)} />
  )
}

export default function Dashboard() {
  const { t } = useT()
  const [scope, setScope] = useState<"property" | "portfolio">("property")
  const [multi, setMulti] = useState(false)
  const { roles } = useAuth()
  // kamra.dashboards.portfolio_dashboard's roles: a night auditor gets one hotel at a time
  const chainWide = ["Finance", "Revenue Manager", "Hotel Admin", "System Manager", "Administrator"]
    .some((r) => roles.includes(r))
  const [prop, setProp] = useState<PropDash | null>(null)
  const [port, setPort] = useState<Portfolio | null>(null)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    myProperties().then((p) => setMulti(p.length > 1)).catch(() => setMulti(false))
  }, [])

  const load = useCallback(() => {
    setError(null)
    if (scope === "property") {
      call<PropDash & { figures_hidden?: boolean }>("kamra.dashboards.property_dashboard", {
        property: getCurrentProperty(),
        with_comparison: 1,
      }).then((d) => (d.figures_hidden ? setDenied(true) : setProp(d)))
        // housekeeping and the like may not open the dashboard at all
        .catch((e) => ((e as { status?: number }).status === 403 ? setDenied(true) : setError(serverError(e))))
    } else {
      call<Portfolio>("kamra.dashboards.portfolio_dashboard", {})
        .then(setPort).catch((e) => setError(serverError(e)))
    }
  }, [scope])
  useEffect(load, [load])
  useRealtime(load)

  const shown = scope === "property" ? prop : port
  return (
    <div className="space-y-5">
      <PageTitle>{t("Revenue Dashboard")}</PageTitle>
      {denied ? (
        <Card>
          <p className="px-5 py-8 text-center text-sm text-zinc-600">
            {t("The revenue dashboard is for Finance, Revenue and managers.")}
          </p>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {multi && chainWide ? (
              <Segments
                label={t("Property")}
                options={[["property", t("This property")], ["portfolio", t("All properties")]]}
                value={scope}
                onChange={setScope}
              />
            ) : <span />}
            <Link to="/owner" className="inline-flex items-center text-sm font-medium text-brand-700 hover:underline max-lg:min-h-11">
              {t("Owner view")}
            </Link>
          </div>
          {error && <LoadFailedBanner error={error} onRetry={load} />}
          {error && !shown ? null : (
            <div aria-busy={!shown} className="space-y-5">
              {scope === "property" ? <PropertyView data={prop} /> : <PortfolioView data={port} />}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/* ── this property ────────────────────────────────────────────────────── */

function PropertyView({ data }: { data: PropDash | null }) {
  const { t } = useT()
  const { roles } = useAuth()
  const shell = useOutletContext<ShellContext | undefined>()
  const gates = openGates(roles, shell?.modules)
  const ready = data != null
  const rooms = data?.housekeeping.room_status
  const stats = data?.statistics
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile icon={<PieChart className="size-4" />} label={t("Occupancy")}
          value={<Figure ready={ready}>{pct(data?.occupancy_pct)}</Figure>}
          note={<Figure ready={ready}>{t("{n} rooms", { n: count(data?.total_rooms) })}</Figure>} />
        <KpiTile icon={<Banknote className="size-4" />} label={t("Revenue")}
          value={<Figure ready={ready}>{money(data?.revenue_today)}</Figure>} note={t("today")} />
        <KpiTile icon={<Wallet className="size-4" />} label={t("Collections")}
          value={<Figure ready={ready}>{money(data?.collections_today)}</Figure>} note={t("today")} />
        <KpiTile icon={<Receipt className="size-4" />} label={t("Outstanding")}
          value={<Figure ready={ready}>{money(data?.finance.outstanding)}</Figure>} note={t("receivable")} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Department icon={Brush} tone="bg-sky-50 text-sky-700" title={t("Housekeeping")} ready={ready}
          to={gates.has("housekeeping") ? "/housekeeping" : undefined}
          rows={[
            [t("Clean"), count(rooms?.Clean)],
            [t("Dirty"), count(rooms?.Dirty), rooms?.Dirty ? HK_TEXT.Dirty : undefined],
            [t("Inspected"), count(rooms?.Inspected)],
            [t("Out of order"), count(rooms?.["Out of Order"])],
            [t("Open tasks"), count(data?.housekeeping.open_tasks)],
            [t("Overdue"), count(data?.housekeeping.overdue_tasks), data?.housekeeping.overdue_tasks ? "text-rose-700" : undefined],
          ]} />
        <Department icon={Receipt} tone="bg-emerald-50 text-emerald-700" title={t("Finance")} ready={ready}
          to={gates.has("finance") ? "/billing" : undefined}
          rows={[
            [t("Collected today"), money(data?.finance.collections_today)],
            [t("Open folios"), count(data?.finance.open_folios)],
          ]} />
        <Department icon={ConciergeBell} tone="bg-amber-50 text-amber-800" title={t("Front desk")} ready={ready}
          to={gates.has("front-desk") ? "/in-house" : undefined}
          rows={[
            [t("Arrivals"), count(data?.arrivals)],
            [t("In house"), count(data?.in_house)],
          ]} />
      </div>

      <Card>
        <CardHeader><CardTitle>{t("Statistics (month to date)")}</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {[
              [t("Rooms sold"), count(stats?.rooms_sold_mtd)],
              [t("Occupancy"), pct(stats?.mtd_occupancy_pct)],
              [t("Revenue"), money(stats?.mtd_revenue)],
              [t("ADR"), money(stats?.adr)],
              [t("RevPAR"), money(stats?.revpar)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-zinc-500">{label}</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900"><Figure ready={ready}>{value}</Figure></dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <PeriodTable periods={data?.comparison?.periods} ready={ready} />
      <Comparison data={data?.comparison} ready={ready} />
    </>
  )
}

/** One department's counts today; the title opens its page. */
function Department({ icon: Icon, tone, title, to, rows, ready }: {
  icon: LucideIcon
  tone: string
  title: string
  to?: string
  rows: [label: string, value: string, tone?: string][]
  ready: boolean
}) {
  return (
    <Card>
      <div className="flex items-center gap-2.5 px-4 pt-3">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tone)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <h2 className="truncate text-sm font-semibold text-zinc-900">
          {to ? <Link to={to} className="hover:text-brand-700 hover:underline">{title}</Link> : title}
        </h2>
      </div>
      <dl className="space-y-1.5 px-4 py-3 text-sm">
        {rows.map(([label, value, valueTone]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <dt className="text-zinc-600">{label}</dt>
            <dd className={cn("font-semibold tabular-nums", valueTone ?? "text-zinc-900")}>
              <Figure ready={ready} className="w-10">{value}</Figure>
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

const HEAD_ROW = "border-b border-zinc-200 text-xs font-medium text-zinc-500"
const HEAD = "whitespace-nowrap py-2 ps-2 text-end font-medium sm:ps-4"
const CELL = "whitespace-nowrap py-2 ps-2 text-end tabular-nums sm:ps-4"

function usePeriodNames(): Record<Period["id"], string> {
  const { t } = useT()
  return {
    today: t("Today"),
    mtd: t("Month to date"),
    ytd: t("Year to date"),
    on_the_books: t("Next 90 days"),
  }
}
const PERIODS: Period["id"][] = ["today", "mtd", "ytd", "on_the_books"]

/** Rooms and revenue, one column per period. Revenue ahead is not known yet:
 *  it posts night by night, so the server sends none for the next 90 days. */
function PeriodTable({ periods, ready }: { periods?: Period[]; ready: boolean }) {
  const { t } = useT()
  const names = usePeriodNames()
  const rows: [Metric, string, typeof money][] = [
    ["rooms_sold", t("Rooms sold"), count],
    ["room_revenue", t("Room revenue"), money],
    ["total_revenue", t("Total revenue"), money],
  ]
  return (
    <Card>
      <CardHeader><CardTitle>{t("Revenue")}</CardTitle></CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className={HEAD_ROW}>
              <td />
              {PERIODS.map((id) => <th key={id} scope="col" className={HEAD}>{names[id]}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map(([metric, label, show]) => (
              <tr key={metric}>
                <th scope="row" className="py-2 text-start font-normal text-zinc-600 sm:whitespace-nowrap">{label}</th>
                {PERIODS.map((id) => (
                  <td key={id} className={cn(CELL, "font-medium text-zinc-900")}>
                    <Figure ready={ready}>{show(periods?.find((p) => p.id === id)?.this_year[metric])}</Figure>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}

const changeTone = (ch: number | null | undefined) =>
  !ch ? "text-zinc-500" : ch > 0 ? "text-emerald-700" : "text-rose-700"
/** Sign, arrow and figure stay in that order in Arabic too. */
const changeText = (ch: number | null | undefined) =>
  ch == null ? NONE : <bdi dir="ltr">{`${ch > 0 ? "▲ +" : ch < 0 ? "▼ " : ""}${ch}%`}</bdi>

const METRICS: [Metric, typeof money][] = [
  ["occupancy_pct", pct],
  ["rooms_sold", count],
  ["room_revenue", money],
  ["total_revenue", money],
  ["adr", money],
  ["revpar", money],
]

/** This year against the same dates last year: today, month to date, year
 * to date (from the country's financial year) and the next 90 days on the
 * books against what last year sold. kamra.dashboards.comparison */
function Comparison({ data, ready }: { data: PropDash["comparison"]; ready: boolean }) {
  const { t } = useT()
  const names = usePeriodNames()
  const [pid, setPid] = useState<Period["id"]>("mtd")
  const p = data?.periods.find((x) => x.id === pid) ?? data?.periods[0]
  if (ready && !p) return null
  const label: Record<Metric, string> = {
    occupancy_pct: t("Occupancy"),
    rooms_sold: t("Rooms sold"),
    room_revenue: t("Room revenue"),
    total_revenue: t("Total revenue"),
    adr: t("ADR"),
    revpar: t("RevPAR"),
  }
  const range = (a: string, b: string) =>
    a === b ? shortDay(a) : t("{from} to {to}", { from: shortDay(a), to: shortDay(b) })
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{t("This year against last year")}</CardTitle>
        <Segments
          label={t("Period")}
          options={(data?.periods.map((x) => x.id) ?? PERIODS).map((id) => [id, names[id]])}
          value={p?.id ?? pid}
          onChange={setPid}
        />
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={HEAD_ROW}>
                <td />
                <th scope="col" className={HEAD}>{p?.id === "on_the_books" ? t("On the books") : t("This year")}</th>
                <th scope="col" className={HEAD}>{t("Last year")}</th>
                <th scope="col" className={HEAD}>{t("Change %")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {METRICS.filter(([m]) => !p || p.this_year[m] != null).map(([m, show]) => (
                <tr key={m}>
                  <th scope="row" className="py-2 text-start font-normal text-zinc-600 sm:whitespace-nowrap">{label[m]}</th>
                  <td className={cn(CELL, "font-medium text-zinc-900")}><Figure ready={ready}>{show(p?.this_year[m])}</Figure></td>
                  <td className={cn(CELL, "text-zinc-600")}><Figure ready={ready}>{show(p?.last_year[m])}</Figure></td>
                  <td className={cn(CELL, changeTone(p?.change_pct[m]))}>
                    <Figure ready={ready}>{changeText(p?.change_pct[m])}</Figure>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {p && data ? (
          <p className="mt-2 text-xs text-zinc-500">
            {t("{this} against {last}. Year to date starts {fy}.", {
              this: range(p.from_date, p.to_date),
              last: range(p.ly_from_date, p.ly_to_date),
              fy: shortDay(data.financial_year_start),
            })}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

/* ── all properties ───────────────────────────────────────────────────── */

function PortfolioView({ data }: { data: Portfolio | null }) {
  const { t } = useT()
  const ready = data != null
  const totals = data?.totals
  const cells = (r: Partial<Omit<Portfolio["totals"], "properties">>) => [
    pct(r.occupancy_pct), count(r.arrivals), count(r.departures), count(r.in_house),
    money(r.revenue_today), money(r.collections_today), money(r.outstanding),
  ].map((v, i) => <td key={i} className={CELL}><Figure ready={ready} className="w-10">{v}</Figure></td>)
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiTile icon={<Building2 className="size-4" />} label={t("Properties")} className="max-lg:col-span-2"
          value={<Figure ready={ready}>{count(totals?.properties)}</Figure>}
          note={<Figure ready={ready}>{t("{n} rooms", { n: count(totals?.total_rooms) })}</Figure>} />
        <KpiTile icon={<BedDouble className="size-4" />} label={t("Occupancy")}
          value={<Figure ready={ready}>{pct(totals?.occupancy_pct)}</Figure>} note={t("today")} />
        <KpiTile icon={<Banknote className="size-4" />} label={t("Revenue")}
          value={<Figure ready={ready}>{money(totals?.revenue_today)}</Figure>} note={t("today")} />
        <KpiTile icon={<Wallet className="size-4" />} label={t("Collections")}
          value={<Figure ready={ready}>{money(totals?.collections_today)}</Figure>} note={t("today")} />
        <KpiTile icon={<Receipt className="size-4" />} label={t("Outstanding")}
          value={<Figure ready={ready}>{money(totals?.outstanding)}</Figure>} note={t("receivable")} />
      </div>

      <Card>
        <CardHeader><CardTitle>{t("By property")}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={HEAD_ROW}>
                <th scope="col" className="py-2 text-start font-medium">{t("Property")}</th>
                {[t("Occ %"), t("Arrivals"), t("Departures"), t("In house"), t("Revenue"), t("Collected"), t("Outstanding")]
                  .map((h) => <th key={h} scope="col" className={HEAD}>{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-700">
              {(data?.properties ?? []).map((p) => (
                <tr key={p.property}>
                  <th scope="row" className="py-2 text-start font-medium text-zinc-900 max-sm:min-w-32">{p.property_name}</th>
                  {cells(p)}
                </tr>
              ))}
              <tr className="font-semibold text-zinc-900">
                <th scope="row" className="py-2 text-start">{t("Total")}</th>
                {cells(totals ?? {})}
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>
      {data ? <GroupPerformance today={data.date} /> : null}
    </>
  )
}

type GroupMetric = "occupancy_pct" | "adr" | "revpar" | "room_revenue"
type GroupFigures = Record<GroupMetric, number | null>
interface GroupRow {
  this_year: GroupFigures
  last_year: GroupFigures
  change_pct: Record<GroupMetric, number | null>
}
interface Group {
  from_date: string
  to_date: string
  ly_from_date: string
  ly_to_date: string
  properties: (GroupRow & { property: string; property_name: string; currency_symbol: string })[]
  total: GroupRow
}

/** Occupancy, ADR, RevPAR and room revenue per property and for the group,
 * against the same dates last year. kamra.dashboards.portfolio_performance */
function GroupPerformance({ today }: { today: string }) {
  const { t } = useT()
  const [from, setFrom] = useState(today.slice(0, 8) + "01")
  const [to, setTo] = useState(today)
  const [data, setData] = useState<Group | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setError(null)
    call<Group>("kamra.dashboards.portfolio_performance", { from_date: from, to_date: to })
      .then(setData).catch((e) => setError(serverError(e)))
  }, [from, to])

  const cols: [GroupMetric, string][] = [
    ["occupancy_pct", t("Occupancy")], ["adr", t("ADR")], ["revpar", t("RevPAR")], ["room_revenue", t("Room revenue")],
  ]
  const cell = (r: GroupRow, m: GroupMetric, sym: string) => {
    const show = (v: number | null) =>
      v == null ? t("Mixed currencies") : m === "occupancy_pct" ? pct(v) : `${sym}${inr(v)}`
    const ch = r.change_pct[m]
    return (
      <td key={m} className={CELL}>
        {show(r.this_year[m])}
        <span className="block text-xs font-normal text-zinc-500">
          {t("LY {v}", { v: show(r.last_year[m]) })}
          {ch ? (
            <span className={changeTone(ch)}>{" "}{changeText(ch)}</span>
          ) : null}
        </span>
      </td>
    )
  }
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{t("Group performance")}</CardTitle>
        <div className="flex flex-wrap items-center gap-1.5">
          <input type="date" aria-label={t("From")} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
            value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" aria-label={t("To")} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
            value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </CardHeader>
      <CardContent>
        {error && <p className="text-sm text-rose-700">{t(error)}</p>}
        {data && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className={HEAD_ROW}>
                  <th scope="col" className="py-2 text-start font-medium">{t("Property")}</th>
                  {cols.map(([m, label]) => <th key={m} scope="col" className={HEAD}>{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {data.properties.map((p) => (
                  <tr key={p.property}>
                    <th scope="row" className="py-2 text-start font-medium text-zinc-900 max-sm:min-w-32">{p.property_name}</th>
                    {cols.map(([m]) => cell(p, m, p.currency_symbol))}
                  </tr>
                ))}
                <tr className="font-semibold text-zinc-900">
                  <th scope="row" className="py-2 text-start">{t("Total")}</th>
                  {cols.map(([m]) => cell(data.total, m, data.properties[0]?.currency_symbol ?? cur()))}
                </tr>
              </tbody>
            </table>
            <p className="mt-2 text-xs text-zinc-500">
              {t("LY is the same dates a year earlier ({from} to {to}). Room nights and room revenue posted by the night audit.", { from: shortDay(data.ly_from_date), to: shortDay(data.ly_to_date) })}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
