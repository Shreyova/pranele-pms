/** Owner view: one hotel's figures for today, yesterday or the month, on a
 *  phone or a desk (kamra.dashboards.owner_snapshot), or every hotel today
 *  (portfolio_dashboard). The figures are the manager flash's; the server
 *  counts the period from the business date and decides who sees them. */
import { useEffect, useState, type ReactNode } from "react"
import { Link, useOutletContext } from "react-router-dom"
import { AlertTriangle, ChevronRight, FileText } from "lucide-react"

import type { ShellContext } from "../AppShell"
import { Figure } from "../components/ui/figure"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { SectionCard } from "../components/ui/section-card"
import { Stat } from "../components/ui/stat"
import { getCurrentProperty, myProperties, setCurrentProperty, type PropertyRow } from "../lib/api"
import { openGates } from "../lib/apps"
import { useAuth } from "../lib/auth"
import { useBooks } from "../lib/books"
import { uiDateLocale, useT } from "../lib/i18n"
import { cur, moneyLocale, useLocale } from "../lib/money"
import { useRealtime } from "../lib/realtime"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

interface Day {
  rooms_sold: number
  occupancy_pct: number
  adr: number
  revpar: number
  room_revenue: number
  fnb_revenue: number
  other_revenue: number
  allowances: number
  total_revenue: number
}

interface Snapshot {
  property_name: string
  date: string
  total_rooms: number
  today: Day
  movement: { arrivals: number; departures: number; in_house: number; no_shows: number }
  collections: { grand_total: number; modes: { mode: string; total: number }[] }
  outlook: { date: string; booked: number; occupancy_pct: number }[]
  guest_balances: number
  open_folios: number
  city_ledger: number
  city_ledger_overdue: number
  audits: { name: string; business_date: string; status: string; has_pack: boolean }[] | null
}

interface PortfolioRow {
  property: string
  property_name: string
  occupancy_pct: number
  revenue_today: number
  collections_today: number
  outstanding: number
}

type Period = "today" | "yesterday" | "month"

/** Whole amounts. One below zero has a minus and a colour. */
function Money({ v }: { v: number | undefined }) {
  const n = Math.round(Number(v ?? 0))
  const text = cur() + Math.abs(n).toLocaleString(moneyLocale())
  return n < 0 ? <bdi dir="ltr" className="text-rose-700">-{text}</bdi> : <bdi>{text}</bdi>
}

const day = (d: string) =>
  `${new Date(`${d}T00:00:00`).toLocaleDateString(uiDateLocale(undefined), { weekday: "short" })} ${shortDay(d)}`

function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
      <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}

function Line({ label, value, to }: { label: ReactNode; value?: ReactNode; to?: string }) {
  const body = (
    <>
      <span className="text-zinc-600">{label}</span>
      <span className="ms-auto whitespace-nowrap font-semibold tabular-nums text-zinc-900">{value}</span>
      {to && <ChevronRight className="size-4 shrink-0 text-zinc-500 rtl:rotate-180" aria-hidden />}
    </>
  )
  const cls = "flex min-h-11 items-center gap-2 text-sm"
  return to ? <Link to={to} className={cn(cls, "-mx-2 rounded-lg px-2 hover:bg-zinc-50")}>{body}</Link> : <div className={cls}>{body}</div>
}

/** The parts of the app this user may open. */
function useApps() {
  const { roles } = useAuth()
  const shell = useOutletContext<ShellContext | undefined>()
  return openGates(roles, shell?.modules)
}

export default function Owner() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const { roles } = useAuth()
  const apps = useApps()
  // kamra.dashboards.portfolio_dashboard's roles: a night auditor gets one hotel at a time
  const chainWide = ["Finance", "Revenue Manager", "Hotel Admin", "System Manager", "Administrator"]
    .some((r) => roles.includes(r))
  const [period, setPeriod] = useState<Period>("today")
  const [all, setAll] = useState(false)
  const [props, setProps] = useState<PropertyRow[]>([])

  useEffect(() => {
    myProperties().then(setProps).catch(() => setProps([]))
  }, [])

  const periods: [Period, string][] = [
    ["today", t("Today")],
    ["yesterday", t("Yesterday")],
    ["month", t("Month to date")],
  ]

  return (
    <>
      <PageTitle>{t("Owner view")}</PageTitle>
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          {props.length > 1 ? (
            <select
              aria-label={t("Property")}
              value={all ? "" : getCurrentProperty()}
              onChange={(e) => {
                const p = e.target.value
                setAll(!p)
                if (!p) return
                setCurrentProperty(p)
                // the header switcher follows (AppShell listens), which remounts this screen
                window.dispatchEvent(new CustomEvent("kamra:property", { detail: p }))
              }}
              className="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600 max-lg:h-11 @[40rem]:w-auto"
            >
              {props.map((p) => <option key={p.name} value={p.name}>{p.property_name}</option>)}
              {chainWide && <option value="">{t("All properties, today")}</option>}
            </select>
          ) : props.length ? <span className="text-sm font-medium text-zinc-900">{props[0].property_name}</span> : null}
          {all ? null : (
            <div className="flex rounded-xl bg-zinc-100 p-1" role="group" aria-label={t("Period")}>
              {periods.map(([p, label]) => (
                <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                  className={cn("h-8 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition max-lg:h-10",
                    period === p ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {apps.has("revenue") ? (
            <Link to="/dashboard" className="ms-auto inline-flex items-center text-sm font-medium text-brand-700 hover:underline max-lg:min-h-11">
              {t("Revenue dashboard")}
            </Link>
          ) : null}
        </div>
        {all ? <AllProperties /> : <OneProperty period={period} />}
      </div>
    </>
  )
}

function OneProperty({ period }: { period: Period }) {
  const { t } = useT()
  const apps = useApps()
  const { data, current, error, retry } = useBooks<Snapshot>("kamra.dashboards.owner_snapshot", { period })
  useRealtime(retry)
  if (error) return <LoadFailedBanner error={error} onRetry={retry} />

  // the last period's figures never show under this one's name
  const snap = current ? data : null
  const d = snap?.today
  const ready = !!snap
  const depts: [string, number][] = [
    [t("Rooms"), d?.room_revenue ?? 0],
    [t("Food and beverage"), d?.fnb_revenue ?? 0],
    [t("Other"), d?.other_revenue ?? 0],
    [t("Allowances"), d?.allowances ?? 0],
  ]
  const top = Math.max(1, ...depts.map(([, v]) => v))
  const guests: [string, number | undefined, string?][] = [
    [t("Arrivals"), snap?.movement.arrivals, "/in-house?tab=arrivals"],
    [t("Departures"), snap?.movement.departures, "/in-house?tab=departures"],
    [t("In house"), snap?.movement.in_house, "/in-house?tab=in-house"],
    [t("No-shows"), snap?.movement.no_shows],
  ]
  const waiting = <div className="h-24 animate-pulse rounded-lg bg-zinc-100" aria-hidden />

  return (
    <div aria-busy={!ready} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 @[40rem]:grid-cols-3 @[60rem]:grid-cols-6">
        <Stat tint="bg-emerald-50" label={t("Revenue")}><Figure ready={ready}><Money v={d?.total_revenue} /></Figure></Stat>
        <Stat tint="bg-emerald-50" label={t("Collected")}><Figure ready={ready}><Money v={snap?.collections.grand_total} /></Figure></Stat>
        <Stat tint="bg-sky-50" label={t("Occupancy")}><Figure ready={ready}>{d?.occupancy_pct}%</Figure></Stat>
        <Stat tint="bg-sky-50" label={t("Rooms sold")}>
          <Figure ready={ready}>{period === "month" ? d?.rooms_sold : <bdi dir="ltr">{d?.rooms_sold} / {snap?.total_rooms}</bdi>}</Figure>
        </Stat>
        <Stat tint="bg-zinc-100" label={t("ADR")}><Figure ready={ready}><Money v={d?.adr} /></Figure></Stat>
        <Stat tint="bg-zinc-100" label={t("RevPAR")}><Figure ready={ready}><Money v={d?.revpar} /></Figure></Stat>
      </div>

      <div className="grid items-start gap-4 @[56rem]:grid-cols-2">
        <div className="space-y-4">
          <SectionCard title={t("Revenue")} tint="bg-emerald-50">
            <ul>
              {depts.map(([label, v]) => (
                <li key={label} className="flex min-h-9 items-center gap-3 text-sm">
                  <span className="w-32 shrink-0 text-zinc-600">{label}</span>
                  <Bar pct={(100 * v) / top} />
                  <span className="min-w-20 shrink-0 text-end font-medium tabular-nums text-zinc-900"><Figure ready={ready}><Money v={v} /></Figure></span>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title={t("Guests")} tint="bg-sky-50">
            <div className="grid grid-cols-2 gap-2 text-center @[22rem]:grid-cols-4">
              {guests.map(([label, n, to]) => {
                const inner = (
                  <>
                    <span className="block text-xl font-semibold tabular-nums text-zinc-900"><Figure ready={ready} className="w-8">{n}</Figure></span>
                    <span className="block text-xs text-zinc-600">{label}</span>
                  </>
                )
                const cls = "rounded-xl bg-zinc-50 px-1 py-2"
                return to && apps.has("front-desk")
                  ? <Link key={label} to={to} className={cn(cls, "hover:bg-zinc-100")}>{inner}</Link>
                  : <div key={label} className={cls}>{inner}</div>
              })}
            </div>
          </SectionCard>

          <SectionCard title={t("Next 7 days")} tint="bg-brand-50">
            {snap ? (
              <ul>
                {snap.outlook.map((o) => (
                  <li key={o.date} className="flex min-h-9 items-center gap-3 text-sm">
                    <span className="w-24 shrink-0 text-zinc-600">{day(o.date)}</span>
                    <Bar pct={o.occupancy_pct} />
                    <span className="min-w-20 shrink-0 text-end tabular-nums text-zinc-900">
                      {o.occupancy_pct}% <span className="text-xs text-zinc-500">({o.booked})</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : waiting}
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title={t("Money")} tint="bg-amber-50">
            {snap ? (
              <>
                <Line label={t("Collected")} value={<Money v={snap.collections.grand_total} />} />
                {snap.collections.modes.length ? (
                  <ul className="pb-2 ps-3 text-[13px] text-zinc-600">
                    {snap.collections.modes.map((m) => (
                      <li key={m.mode} className="flex justify-between gap-3 py-0.5">
                        <span>{t(m.mode)}</span>
                        <span className="tabular-nums"><Money v={m.total} /></span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <h3 className="border-t border-zinc-100 pt-3 text-[13px] font-medium text-zinc-900">{t("Balances as of now")}</h3>
                <Line
                  label={t("Guest balances ({n} open bills)", { n: snap.open_folios })}
                  value={<Money v={snap.guest_balances} />}
                  to={apps.has("finance") ? "/billing" : undefined}
                />
                <Line
                  label={t("Company accounts (city ledger)")}
                  value={<Money v={snap.city_ledger} />}
                  to={apps.has("finance") ? "/ledgers" : undefined}
                />
                {snap.city_ledger_overdue > 0 ? (
                  <Line
                    label={<span className="inline-flex items-center gap-1.5 text-rose-700"><AlertTriangle className="size-4" aria-hidden />{t("Overdue")}</span>}
                    value={<span className="text-rose-700"><Money v={snap.city_ledger_overdue} /></span>}
                  />
                ) : null}
              </>
            ) : waiting}
          </SectionCard>

          {snap && !snap.audits ? null : (
            <SectionCard title={t("Night audits")} tint="bg-zinc-100">
              {!snap?.audits ? waiting : snap.audits.length ? snap.audits.map((a) => (
                <Line
                  key={a.name}
                  label={day(a.business_date)}
                  value={a.has_pack
                    ? <span className="inline-flex items-center gap-1 text-brand-700"><FileText className="size-4" aria-hidden />{t("Audit pack")}</span>
                    : t(a.status)}
                  to={a.has_pack ? `/end-of-day/pack/${encodeURIComponent(a.name)}` : undefined}
                />
              )) : <p className="py-3 text-sm text-zinc-500">{t("No night audits yet.")}</p>}
            </SectionCard>
          )}

          <SectionCard title={t("More reports")} tint="bg-brand-50">
            {apps.has("finance") && <Line label={t("Manager flash")} to="/reports/flash" />}
            <Line label={t("All reports")} to="/reports" />
          </SectionCard>
        </div>
      </div>
    </div>
  )
}

/** Every hotel today, the highest revenue first, as the server sends them. */
function AllProperties() {
  const { t } = useT()
  const { data, error, retry } = useBooks<{ properties: PortfolioRow[] }>("kamra.dashboards.portfolio_dashboard", {})
  useRealtime(retry)
  if (error) return <LoadFailedBanner error={error} onRetry={retry} />

  const figures = (p: PortfolioRow): [string, ReactNode][] => [
    [t("Occupancy"), `${p.occupancy_pct}%`],
    [t("Revenue"), <Money v={p.revenue_today} />],
    [t("Collected"), <Money v={p.collections_today} />],
    [t("Outstanding"), <Money v={p.outstanding} />],
  ]
  return (
    <SectionCard title={t("By property")} tint="bg-brand-50">
      {data ? (
        <>
          <table className="hidden w-full text-sm @[40rem]:table">
            <thead>
              <tr className="border-b border-zinc-200 text-[13px] text-zinc-600">
                <th scope="col" className="py-2 text-start font-medium">{t("Property")}</th>
                {[t("Occupancy"), t("Revenue"), t("Collected"), t("Outstanding")].map((h) => (
                  <th key={h} scope="col" className="py-2 ps-4 text-end font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {data.properties.map((p) => (
                <tr key={p.property}>
                  <th scope="row" className="py-2.5 text-start font-medium text-zinc-900">{p.property_name}</th>
                  {figures(p).map(([label, v]) => (
                    <td key={label} className="whitespace-nowrap py-2.5 ps-4 text-end tabular-nums text-zinc-900">{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="divide-y divide-zinc-100 @[40rem]:hidden">
            {data.properties.map((p) => (
              <li key={p.property} className="py-3">
                <p className="text-sm font-medium text-zinc-900">{p.property_name}</p>
                <dl className="mt-2 grid grid-cols-2 gap-2">
                  {figures(p).map(([label, v]) => (
                    <div key={label}>
                      <dt className="text-xs text-zinc-600">{label}</dt>
                      <dd className="text-base font-semibold tabular-nums text-zinc-900">{v}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </>
      ) : <div className="h-40 animate-pulse rounded-lg bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />}
    </SectionCard>
  )
}
