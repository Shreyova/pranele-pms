/** Management books: profit and loss for a period (/profit-and-loss) and what
 *  is owed on a date (/balance-sheet). Every figure, totals included, comes
 *  from kamra.books. Not statutory accounts: the page says so. */
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"

import { InfoTip } from "../components/InfoTip"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { SectionCard } from "../components/ui/section-card"
import { call, getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { fmtMoney, taxLabel, useLocale } from "../lib/money"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { isoDate, todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"

type Line = { key: string; amount: number | null }
type Spent = { category: string; amount: number }
type PnL = {
  revenue: Line[]
  revenue_total: number
  supplier_bills: Spent[]
  petty_cash: Spent[]
  paid_outs: { amount: number }
  expense_total: number
  net: number
  tax_collected: number
  tax_on_bills: number
}
type Balance = {
  assets: Line[]
  assets_total: number
  liabilities: Line[]
  liabilities_total: number
  net: number
  tax_month_from: string
  tax_collected_month: number
  tax_on_bills_month: number
}

const LABEL: Record<string, string> = {
  rooms: "Rooms",
  fnb: "Food and beverage",
  banquets: "Banquets",
  other: "Other income",
  allowances: "Allowances",
  cash_in_tills: "Cash in open tills",
  guest_ledger: "Owed by guests in house",
  city_ledger: "Owed by companies (city ledger)",
  advance_deposits: "Advance deposits held",
  payables: "Owed to suppliers",
}

type Period = readonly [from: string, to: string]

/** This month up to today, or a whole month before it. */
function month(offset: number): Period {
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)
  return [isoDate(first), offset === 0 ? todayPlus(0) : isoDate(last)]
}

const PERIODS: [label: string, period: () => Period][] = [
  ["Today", () => [todayPlus(0), todayPlus(0)]],
  ["This month", () => month(0)],
  ["Last month", () => month(-1)],
]

const box = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const choice = "inline-flex h-8 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium transition"
const chosen = "bg-white text-zinc-900 shadow-sm"
const other = "text-zinc-600 hover:text-zinc-900"

/** What the server answers for `args`; an answer that comes too late is dropped. */
function useBooks<T>(method: string, args: Record<string, string>) {
  const property = getCurrentProperty()
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asked, setAsked] = useState(0)
  const query = JSON.stringify({ property, ...args })
  // a date being typed is empty until it is whole
  const ready = Object.values(args).every(Boolean)
  useEffect(() => {
    if (!ready) return
    let live = true
    call<T>(method, JSON.parse(query)).then(
      (d) => {
        if (!live) return
        setData(d)
        setError(null)
      },
      (e) => {
        if (!live) return
        // the last figures are for other dates
        setData(null)
        setError(serverError(e))
      },
    )
    return () => { live = false }
  }, [method, query, ready, asked])
  const retry = useCallback(() => setAsked((n) => n + 1), [])
  return { data, error, retry }
}

export default function ManagementBooks({ view }: { view: "pnl" | "balance" }) {
  useLocale() // draws again once the currency is known
  return view === "pnl" ? <ProfitAndLoss /> : <BalanceSheet />
}

/** The title, the way to the other page, and the dates. */
function Page({ view, about, dates, error, onRetry, children }: {
  view: "pnl" | "balance"
  about: string
  dates: ReactNode
  error: string | null
  onRetry: () => void
  /** nothing yet while it loads */
  children: ReactNode
}) {
  const { t } = useT()
  return (
    <>
      <PageTitle>{t(view === "pnl" ? "Profit and loss" : "Balance sheet")}</PageTitle>
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex items-center gap-2">
            <nav className="flex rounded-xl bg-zinc-100 p-1" aria-label={t("Books")}>
              {([["pnl", "/profit-and-loss", "Profit and loss"], ["balance", "/balance-sheet", "Balance sheet"]] as const).map(([id, to, label]) => (
                <Link key={id} to={to} aria-current={view === id ? "page" : undefined}
                  className={cn(choice, view === id ? chosen : other)}>
                  {t(label)}
                </Link>
              ))}
            </nav>
            <InfoTip>{about}</InfoTip>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-600 @[56rem]:ms-auto">{dates}</div>
        </div>
        {error ? <LoadFailedBanner error={error} onRetry={onRetry} /> : null}
        {children || error ? children : (
          <div className="h-72 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        )}
      </div>
    </>
  )
}

function Statement({ label, children }: { label: string; children: ReactNode }) {
  return (
    <table className="w-full text-sm" aria-label={label}>
      <tbody>{children}</tbody>
    </table>
  )
}

function Row({ label, amount, none, total, indent }: {
  label: string
  amount?: number | null
  /** said in place of a figure */
  none?: string
  total?: boolean
  indent?: boolean
}) {
  return (
    <tr className={total ? "border-t border-zinc-300 font-semibold text-zinc-900" : "text-zinc-700"}>
      <th scope="row" className={cn("py-1.5 pe-3 text-start align-top", total ? "font-semibold" : "font-normal", indent && "ps-4")}>{label}</th>
      <td className={cn("whitespace-nowrap py-1.5 text-end align-top tabular-nums", none && "text-zinc-500", !none && Number(amount) < 0 && "text-rose-700")}>
        {/* || 0: the server's -0 is nothing */}
        {none ?? <bdi>{fmtMoney(amount || 0)}</bdi>}
      </td>
    </tr>
  )
}

/** The result, last, with the tax beside it for reference. */
function Result({ label, amount, tax, children }: { label: string; amount: number; tax: [string, number][]; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-brand-50 px-4 py-3">
      <dl>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 font-semibold text-zinc-900">
          <dt>{label}</dt>
          <dd className={cn("text-xl tabular-nums", amount < 0 && "text-rose-700")}><bdi>{fmtMoney(amount)}</bdi></dd>
        </div>
        {tax.map(([name, value]) => (
          <div key={name} className="mt-1 flex justify-between gap-4 text-sm text-zinc-600">
            <dt>{name}</dt>
            <dd className="whitespace-nowrap tabular-nums"><bdi>{fmtMoney(value)}</bdi></dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 border-t border-zinc-300 pt-2 text-xs text-zinc-600">{children}</p>
    </section>
  )
}

function ProfitAndLoss() {
  const { t } = useT()
  const [period, setPeriod] = useState<Period>(() => month(0))
  const [from, to] = period
  const { data, error, retry } = useBooks<PnL>("kamra.books.profit_and_loss", { from_date: from, to_date: to })
  const nothing = t("None in this period.")
  const spent = (title: string, lines: Spent[]) => lines.length ? (
    <>
      <tr>
        <th scope="rowgroup" colSpan={2} className="pb-0.5 pt-2 text-start text-xs font-medium text-zinc-500">{title}</th>
      </tr>
      {lines.map((x) => <Row key={x.category} label={t(x.category)} amount={x.amount} indent />)}
    </>
  ) : <Row label={title} none={nothing} />

  return (
    <Page view="pnl" error={error} onRetry={retry}
      about={`${t("Management view from what Kamra records. Not statutory accounts.")} ${t("This is a management P&L. It counts what Kamra records: guest and company bills, restaurant bills, banquets, supplier bills and petty cash. Payroll, depreciation, loans and anything paid outside Kamra are not in it. Your accountant keeps the statutory books from the Accounting Export.")}`}
      dates={
        <>
          <div className="flex rounded-xl bg-zinc-100 p-1">
            {PERIODS.map(([label, get]) => {
              const on = get().join() === period.join()
              return (
                <button key={label} type="button" aria-pressed={on} onClick={() => setPeriod(get())}
                  className={cn(choice, on ? chosen : other)}>
                  {t(label)}
                </button>
              )
            })}
          </div>
          <div className="flex items-center gap-2">
            <input type="date" className={box} aria-label={t("From")} value={from} onChange={(e) => setPeriod([e.target.value, to])} />
            {t("to")}
            <input type="date" className={box} aria-label={t("To")} value={to} onChange={(e) => setPeriod([from, e.target.value])} />
          </div>
        </>
      }>
      {data ? (
        <>
          <div className="grid gap-4 @[48rem]:grid-cols-2">
            <SectionCard title={t("Revenue")} tint="bg-emerald-50">
              <Statement label={t("Revenue")}>
                {data.revenue.map((x) => (
                  <Row key={x.key} label={t(LABEL[x.key] ?? x.key)} amount={x.amount} none={x.amount ? undefined : nothing} />
                ))}
                <Row label={t("Total revenue")} amount={data.revenue_total} total />
              </Statement>
            </SectionCard>
            <SectionCard title={t("Expenses")} tint="bg-amber-50">
              <Statement label={t("Expenses")}>
                {spent(t("Supplier bills"), data.supplier_bills)}
                {spent(t("Petty cash"), data.petty_cash)}
                <Row label={t("Paid outs")} amount={data.paid_outs.amount} none={data.paid_outs.amount ? undefined : nothing} />
                <Row label={t("Total expenses")} amount={data.expense_total} total />
              </Statement>
            </SectionCard>
          </div>
          <Result label={t("Profit for the period")} amount={data.net} tax={[
            [t("{v0} collected on bills (owed to the government)", { v0: taxLabel() }), data.tax_collected],
            [t("{v0} paid on supplier bills", { v0: taxLabel() }), data.tax_on_bills],
          ]}>
            {t("Before tax. Room levy and go-live balances are not revenue.")}
          </Result>
        </>
      ) : null}
    </Page>
  )
}

function BalanceSheet() {
  const { t } = useT()
  const [asOf, setAsOf] = useState(() => todayPlus(0))
  const { data, error, retry } = useBooks<Balance>("kamra.books.balance_sheet", { as_of: asOf })
  const side = (title: string, tint: string, lines: Line[], total: number) => (
    <SectionCard title={title} tint={tint}>
      <Statement label={title}>
        {lines.map((x) => (
          // the tills hold cash now; what they held on another day isn't kept
          <Row key={x.key} label={t(LABEL[x.key] ?? x.key)} amount={x.amount} none={x.amount === null ? t("Today only") : undefined} />
        ))}
        <Row label={t("Total")} amount={total} total />
      </Statement>
    </SectionCard>
  )

  return (
    <Page view="balance" error={error} onRetry={retry}
      about={t("Management view from what Kamra records. Not statutory accounts.")}
      dates={
        <label className="flex items-center gap-2">
          {t("As of")}
          <input type="date" className={box} value={asOf} max={todayPlus(0)} onChange={(e) => setAsOf(e.target.value)} />
        </label>
      }>
      {data ? (
        <>
          <div className="grid gap-4 @[48rem]:grid-cols-2">
            {side(t("Owed to the hotel"), "bg-emerald-50", data.assets, data.assets_total)}
            {side(t("Owed by the hotel"), "bg-amber-50", data.liabilities, data.liabilities_total)}
          </div>
          <Result label={t("Owed to the hotel, less owed by it")} amount={data.net} tax={[
            [t("{v0} collected since {v1}", { v0: taxLabel(), v1: shortDay(data.tax_month_from) }), data.tax_collected_month],
            [t("{v0} paid on supplier bills since {v1}", { v0: taxLabel(), v1: shortDay(data.tax_month_from) }), data.tax_on_bills_month],
          ]}>
            {t("Only what Kamra can see. Your bank balance, fixed assets, loans and equity are not in Kamra, so this is not a full balance sheet. Tax is shown for reference: Kamra does not record what you have paid to the government.")}
          </Result>
        </>
      ) : null}
    </Page>
  )
}
