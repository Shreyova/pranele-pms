/** Currency Desk: today's buy and sell rates, a calculator that posts a
 *  guest's exchange, and the exchanges of the business date. */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { Plus, RefreshCw, TriangleAlert } from "lucide-react"

import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { Problem, SectionCard } from "../components/ui/section-card"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useCashierAuth } from "../lib/cashierAuth"
import { useT } from "../lib/i18n"
import { fmtMoney, useLocale } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { serverError } from "../lib/resource"
import { clock, shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

type Rate = {
  currency: string
  buy_rate: number
  sell_rate: number
  service_tax_pct: number
  max_exchange?: number
  rate_date: string
  source?: string
  set_by?: string
  market_rate?: number
  modified: string
}
type Exchange = {
  name: string
  direction: Direction
  currency: string
  fx_amount: number
  exchange_rate: number
  local_amount: number
  posted_by?: string
  service_tax?: number
  posted_at?: string
}
type Direction = "Buy" | "Sell"
type Quote = { exchange_rate: number; local_amount: number; service_tax: number; total: number }
type Loaded = { day: string; rates: Rate[]; exchanges: Exchange[] }

const SET_ROLES = ["Finance", "Hotel Admin", "System Manager", "Administrator"]
const box = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const cell = "px-2 py-2.5 align-top"
/** a column that a narrow page folds under the first one */
const wide = "hidden @[44rem]:table-cell"
const folded = "block text-xs font-normal text-zinc-500 @[44rem]:hidden"
const headRow = "border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium"
const figure = "whitespace-nowrap !text-end tabular-nums"

export default function CurrencyDesk() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const { allowed } = useAuth()
  const canSet = allowed("Exchange Rate", "set_rates", SET_ROLES)
  const canPost = allowed("Folio", "bill", ["Front Desk", ...SET_ROLES])
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fetching, setFetching] = useState(false)
  const [fetched, setFetched] = useState<string[]>([])
  const [fetchError, setFetchError] = useState<string | null>(null)
  // the currency whose rate is being typed; "" for one not in the list yet
  const [setting, setSetting] = useState<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  const load = useCallback(async () => {
    const property = getCurrentProperty()
    try {
      const [r, h] = await Promise.all([
        call<{ business_date: string; rates: Rate[] }>("kamra.ledger.list_exchange_rates", { property }),
        call<{ transactions: Exchange[] }>("kamra.ledger.exchange_history", { property }),
      ])
      setData({ day: r.business_date, rates: r.rates, exchanges: h.transactions })
      setError(null)
    } catch (e) {
      setError(serverError(e))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // the keyboard goes back to the button that opened the row
  useEffect(() => {
    if (setting !== null || !opener.current) return
    const id = opener.current.id
    opener.current = null
    document.getElementById(id)?.focus()
  }, [setting])
  const open = (currency: string, from: HTMLElement) => {
    opener.current = from
    setSetting(currency)
  }

  async function fetchRates() {
    setFetching(true)
    setFetchError(null)
    setFetched([])
    try {
      const out = await call<{ updated: string[]; kept_manual: string[]; not_offered: string[] }>(
        "kamra.ledger.fetch_exchange_rates", { property: getCurrentProperty() })
      setFetched([
        t("Updated: {v0}", { v0: out.updated.join(", ") || "-" }),
        ...(out.kept_manual.length ? [t("Kept typed-in rates: {v0}", { v0: out.kept_manual.join(", ") })] : []),
        ...(out.not_offered.length ? [t("Not offered online: {v0}", { v0: out.not_offered.join(", ") })] : []),
      ])
      await load()
    } catch (e) {
      setFetchError(serverError(e))
    } finally {
      setFetching(false)
    }
  }

  const rates = data?.rates ?? []
  const online = rates.filter((r) => r.source === "Online")
  const lastFetch = online.map((r) => r.modified).sort().at(-1)
  const taxed = rates.some((r) => Number(r.service_tax_pct) > 0)
  const saved = () => {
    setSetting(null)
    pushDone(t("Saved"))
    void load()
  }

  return (
    <>
      <PageTitle>{t("Currency Desk")}</PageTitle>
      <div className="space-y-4">
        <p className="text-sm text-zinc-500">
          {t("Business date")} <span className="font-medium text-zinc-900">{shortDay(data?.day) || "-"}</span>
        </p>

        {error ? <LoadFailedBanner error={error} onRetry={() => void load()} /> : null}
        {!data && !error ? (
          <div className="space-y-4" aria-busy="true" aria-label={t("Loading…")}>
            {["h-72", "h-32", "h-40"].map((h) => <div key={h} className={cn("animate-pulse rounded-xl bg-zinc-100", h)} />)}
          </div>
        ) : null}

        {data ? (
          <SectionCard title={t("Exchange rates")} tint="bg-brand-50"
            tip={t("Rates are hotel currency per 1 unit of the foreign currency, for today's business date. A guest paying a bill in foreign money is converted at today's Buy rate.")}
            action={canSet ? (
              <div className="flex flex-wrap gap-2">
                <Button id="rate-new" variant="outline" onClick={(e) => open("", e.currentTarget)}>
                  <Plus className="size-4" aria-hidden />
                  {t("Add currency")}
                </Button>
                <Button variant="outline" disabled={fetching} onClick={() => void fetchRates()}>
                  <RefreshCw className={cn("size-4", fetching && "animate-spin")} aria-hidden />
                  {fetching ? t("Fetching...") : t("Fetch today's rates")}
                </Button>
              </div>
            ) : null}>
            <Problem text={fetchError} />
            <div role="status">
              {fetched.length ? (
                <p className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{fetched.join(". ")}</p>
              ) : null}
            </div>
            {rates.length || setting === "" ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className={cell}>{t("Currency")}</th>
                    <th className={cn(cell, "!text-end")}>{t("Buy (guest sells FX)")}</th>
                    <th className={cn(cell, "!text-end")}>{t("Sell (guest buys FX)")}</th>
                    {taxed ? <th className={cn(cell, wide, "!text-end")}>{t("Tax %")}</th> : null}
                    <th className={cn(cell, wide)}>{t("Source")}</th>
                    <th className={cn(cell, wide)}>{t("Set on")}</th>
                    {canSet ? <th className={cn(cell, wide)}><span className="sr-only">{t("Set rate")}</span></th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {setting === "" ? <RateRow onClose={() => setSetting(null)} onSaved={saved} /> : null}
                  {rates.map((r) => {
                    if (setting === r.currency) {
                      return <RateRow key={r.currency} rate={r} onClose={() => setSetting(null)} onSaved={saved} />
                    }
                    const old = r.rate_date < data.day
                    const source = (
                      <>
                        <Badge tone={r.source === "Online" ? "sky" : "zinc"}>
                          {r.source === "Online" ? t("Online, market {v0}", { v0: String(r.market_rate ?? "") }) : t("Manual")}
                        </Badge>
                        {r.set_by ? <span className="break-words text-xs text-zinc-500"> · {r.set_by}</span> : null}
                      </>
                    )
                    // the calculator and payments take only a rate of the business date
                    const day = old ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-amber-700 dark:text-amber-300">
                        <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                        {shortDay(r.rate_date)}, {t("not today's rate")}
                      </span>
                    ) : shortDay(r.rate_date)
                    const button = (id: string) => (
                      <Button id={id} variant="outline" className="whitespace-nowrap" aria-label={`${t("Set rate")}: ${r.currency}`}
                        onClick={(e) => open(r.currency, e.currentTarget)}>
                        {t("Set rate")}
                      </Button>
                    )
                    return (
                      <tr key={r.currency}>
                        <td className={cn(cell, "font-medium text-zinc-900")}>
                          {r.currency}
                          <span className={cn(folded, "mt-1")}>{source}</span>
                          <span className={cn(folded, "mt-1")}>{day}</span>
                          {taxed ? <span className={folded}>{t("Tax %")}: {r.service_tax_pct}</span> : null}
                          {canSet ? <span className={cn(folded, "mt-2")}>{button(`rate-${r.currency}-phone`)}</span> : null}
                        </td>
                        <td className={cn(cell, figure, "text-zinc-900")}>{r.buy_rate}</td>
                        <td className={cn(cell, figure, "text-zinc-900")}>{r.sell_rate}</td>
                        {taxed ? <td className={cn(cell, wide, figure, "text-zinc-600")}>{r.service_tax_pct}</td> : null}
                        <td className={cn(cell, wide)}>{source}</td>
                        <td className={cn(cell, wide, "text-zinc-600")}>{day}</td>
                        {canSet ? <td className={cn(cell, wide, "w-px !py-1 text-end")}>{button(`rate-${r.currency}`)}</td> : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <p className="py-8 text-center text-sm text-zinc-500">{t("No rates yet.")}</p>
            )}
            {online.length ? (
              <p className="flex flex-wrap justify-between gap-x-4 px-2 pt-2 text-xs text-zinc-500">
                {/* the provider's terms ask for this credit, in these words */}
                <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className="hover:underline">
                  Rates By Exchange Rate API
                </a>
                <span>{t("Updated: {v0}", { v0: clock(lastFetch) })}</span>
              </p>
            ) : null}
          </SectionCard>
        ) : null}

        {data ? <Calculator rates={rates} canPost={canPost} onPosted={() => void load()} /> : null}

        {data ? (
          <SectionCard title={t("Today's exchanges")} tint="bg-zinc-50">
            {data.exchanges.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className={cell}>{t("Time")}</th>
                    <th className={cn(cell, wide)}>{t("Type")}</th>
                    <th className={cn(cell, "!text-end")}>{t("FX")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Exchange rate")}</th>
                    <th className={cn(cell, "!text-end")}>{t("Local")}</th>
                    <th className={cn(cell, wide)}>{t("Cashier")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.exchanges.map((x) => (
                    <tr key={x.name}>
                      <td className={cn(cell, "text-zinc-600")}>
                        <span className="whitespace-nowrap">{clock(x.posted_at)}</span>
                        <span className={folded}>{t(x.direction)}</span>
                        <span className={cn(folded, "break-all")}>{x.posted_by}</span>
                      </td>
                      <td className={cn(cell, wide, "text-zinc-900")}>{t(x.direction)}</td>
                      <td className={cn(cell, figure, "font-medium text-zinc-900")}>
                        <bdi>{x.fx_amount} {x.currency}</bdi>
                        <span className={folded}>× {x.exchange_rate}</span>
                      </td>
                      <td className={cn(cell, wide, figure, "text-zinc-600")}>{x.exchange_rate}</td>
                      <td className={cn(cell, figure, "font-medium text-zinc-900")}>
                        {fmtMoney(x.local_amount)}
                        {Number(x.service_tax) > 0 ? (
                          <span className="block text-xs font-normal text-zinc-600">{t("Tax")}: {fmtMoney(x.service_tax ?? 0)}</span>
                        ) : null}
                      </td>
                      <td className={cn(cell, wide, "break-words text-zinc-600")}>{x.posted_by || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-8 text-center text-sm text-zinc-500">{t("No exchanges yet today.")}</p>
            )}
          </SectionCard>
        ) : null}
      </div>
    </>
  )
}

/** The row where a rate is typed, in the place of the one it replaces. */
function RateRow({ rate, onClose, onSaved }: {
  /** left out for a currency that isn't in the list yet */
  rate?: Rate
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useT()
  const [currency, setCurrency] = useState(rate?.currency ?? "")
  const [buy, setBuy] = useState(rate ? String(rate.buy_rate) : "")
  const [sell, setSell] = useState(rate ? String(rate.sell_rate) : "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = !!currency.trim() && !!buy && !!sell

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError(null)
    try {
      await call("kamra.ledger.upsert_exchange_rate", {
        property: getCurrentProperty(),
        currency,
        buy_rate: Number(buy),
        sell_rate: Number(sell),
        // the tax and the limit aren't typed here: they stay as they are
        service_tax_pct: rate?.service_tax_pct ?? 0,
        ...(rate?.max_exchange ? { max_exchange: rate.max_exchange } : {}),
      })
      onSaved()
    } catch (err) {
      setError(serverError(err))
      setBusy(false)
    }
  }

  const number = (label: string, value: string, set: (v: string) => void, first = false) => (
    <label className="block">
      <span className="mb-1 block text-xs text-zinc-600">{label}</span>
      <input type="number" min="0" step="any" inputMode="decimal" autoFocus={first} value={value}
        onChange={(e) => set(e.target.value)} className={cn(box, "w-36 text-end tabular-nums")} />
    </label>
  )
  return (
    <tr className="bg-zinc-50">
      <td colSpan={7} className="px-2 py-3">
        <Problem text={error} />
        <form className="flex flex-wrap items-end gap-3 text-sm" onSubmit={(e) => void save(e)}
          onKeyDown={(e) => { if (e.key === "Escape") onClose() }}>
          {rate ? (
            <span className="w-16 self-center font-medium text-zinc-900">{rate.currency}</span>
          ) : (
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-600">{t("Currency")}</span>
              <input autoFocus maxLength={3} placeholder="CHF" value={currency} autoCapitalize="characters"
                onChange={(e) => setCurrency(e.target.value.toUpperCase())} className={cn(box, "w-20")} />
            </label>
          )}
          {number(t("Buy (guest sells FX)"), buy, setBuy, !!rate)}
          {number(t("Sell (guest buys FX)"), sell, setSell)}
          <div className="flex gap-2">
            <Button type="submit" variant="soft" disabled={busy || !ready}>{t("Save")}</Button>
            <Button type="button" variant="ghost" onClick={onClose}>{t("Cancel")}</Button>
          </div>
        </form>
      </td>
    </tr>
  )
}

function Calculator({ rates, canPost, onPosted }: { rates: Rate[]; canPost: boolean; onPosted: () => void }) {
  const { t } = useT()
  const { withPin } = useCashierAuth()
  const codes = rates.length ? rates.map((r) => r.currency) : ["USD", "EUR", "GBP"]
  const [picked, setPicked] = useState("USD")
  const currency = codes.includes(picked) ? picked : codes[0]
  const [direction, setDirection] = useState<Direction>("Buy")
  const [amount, setAmount] = useState("100")
  const [quote, setQuote] = useState<Quote | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = Number(amount) > 0
  // a result belongs to what was asked: another question clears it
  const ask = (change: () => void) => {
    change()
    setQuote(null)
    setError(null)
  }

  async function run(fn: () => Promise<void>) {
    if (busy || !ready) return
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }
  const asked = () => ({ property: getCurrentProperty(), currency, fx_amount: Number(amount), direction })
  const calculate = () => run(async () => setQuote(await call<Quote>("kamra.ledger.currency_calculator", asked())))
  const post = () => run(async () => {
    const done = await withPin((pin) => call<Quote>("kamra.ledger.post_exchange", { ...asked(), pin }))
    pushDone(t("Exchange posted: {amount}", { amount: `${amount} ${currency} = ${fmtMoney(done.total)}` }))
    setQuote(null)
    setAmount("")
    onPosted()
  })

  const result: [string, string][] = quote ? [
    [t("Exchange rate"), String(quote.exchange_rate)],
    [t("Local"), fmtMoney(quote.local_amount)],
    ...(Number(quote.service_tax) > 0
      ? [[t("Tax"), fmtMoney(direction === "Buy" ? -quote.service_tax : quote.service_tax)], [t("Total"), fmtMoney(quote.total)]] as [string, string][]
      : []),
  ] : []

  return (
    <SectionCard title={t("Calculator")} tint="bg-emerald-50">
      {error?.includes("NO_OPEN_SESSION") ? (
        <p role="alert" className="mb-2 flex flex-wrap gap-x-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t("Your till is closed")}
          <Link to="/cashier" className="font-semibold hover:underline">{t("Open my till")}</Link>
        </p>
      ) : <Problem text={error} />}
      <form className="flex flex-wrap items-end gap-3 px-2 pt-1 text-sm" onSubmit={(e) => {
        e.preventDefault()
        void calculate()
      }}>
        <label className="block">
          <span className="mb-1 block text-zinc-600">{t("Currency")}</span>
          <select className={cn(box, "w-24")} value={currency} onChange={(e) => ask(() => setPicked(e.target.value))}>
            {codes.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-zinc-600">{t("Type")}</span>
          <select className={cn(box, "w-52")} value={direction} onChange={(e) => ask(() => setDirection(e.target.value as Direction))}>
            <option value="Buy">{t("Buy (guest sells FX)")}</option>
            <option value="Sell">{t("Sell (guest buys FX)")}</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-zinc-600">{t("Amount")} ({currency})</span>
          <input type="number" min="0" step="any" inputMode="decimal" className={cn(box, "w-32 text-end tabular-nums")}
            value={amount} onChange={(e) => ask(() => setAmount(e.target.value))} />
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="outline" disabled={busy || !ready}>{t("Calculate")}</Button>
          {canPost ? <Button type="button" disabled={busy || !ready} onClick={() => void post()}>{t("Post exchange")}</Button> : null}
        </div>
      </form>
      <dl role="status" className="flex flex-wrap gap-x-10 gap-y-2 px-2">
        {result.map(([label, value]) => (
          <div key={label} className="pt-3">
            <dt className="text-[13px] text-zinc-600">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums text-zinc-900">{value}</dd>
          </div>
        ))}
      </dl>
    </SectionCard>
  )
}
