/** Cash outlook: the money expected in and out over the next days
 *  (kamra.books.cash_forecast). Every figure is the server's. A draft
 *  supplier bill counts too, and says so. */
import { Fragment, useState, type FormEvent, type ReactNode } from "react"
import { AlertTriangle, ChevronRight, Clock } from "lucide-react"

import { InfoTip } from "../components/InfoTip"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { Figure } from "../components/ui/figure"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { SectionCard } from "../components/ui/section-card"
import { Stat } from "../components/ui/stat"
import { useBooks } from "../lib/books"
import { uiDateLocale, useT } from "../lib/i18n"
import { cur, fmtMoney, useLocale } from "../lib/money"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

const SPANS = [5, 15, 30] as const

/** what a day can hold: said of one, and of several */
const KINDS = [
  ["departures", "Guest leaving", "Guests leaving"],
  ["company_bills", "Company bill", "Company bills"],
  ["deposits", "Deposit due", "Deposits"],
  ["vendor_bills", "Supplier bill", "Supplier bills"],
] as const
type Kind = (typeof KINDS)[number][0]

type Item = { kind: Kind; label: string; amount: number; overdue: boolean; draft?: boolean }
type Sums = { money_in: number; money_out: number; closing: number }
type Day = Sums & Record<Kind, number> & { date: string; items: Item[] }
type Week = Sums & { from_date: string; to_date: string }
type Forecast = Sums & {
  opening: number
  opening_source: "tills" | "entered"
  days: Day[]
  /** seven days each, from today */
  weeks: Week[]
  overdue_in: number
  overdue_out: number
  draft_out: number
}

const cell = "px-2 py-2.5 align-top"
/** a column that a narrow page folds under the day */
const wide = "hidden @[44rem]:table-cell"
const folded = "text-xs font-normal @[44rem]:hidden"
const figure = "whitespace-nowrap text-end tabular-nums"

/** Money in is green with a plus, money out red with a minus. */
const In = ({ v }: { v: number }) => v ? <bdi dir="ltr" className="whitespace-nowrap text-emerald-700">+{fmtMoney(v)}</bdi> : <>-</>
const Out = ({ v }: { v: number }) => v ? <bdi dir="ltr" className="whitespace-nowrap text-rose-700">-{fmtMoney(v)}</bdi> : <>-</>
const Position = ({ v }: { v: number }) => <bdi className={cn(v < 0 && "text-rose-700")}>{fmtMoney(v)}</bdi>

const weekday = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString(uiDateLocale(undefined), { weekday: "short" })

export default function CashForecast() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const [span, setSpan] = useState<number>(5)
  const [typed, setTyped] = useState("")
  // the amount counts on Update, or when the days change
  const [opening, setOpening] = useState("")
  const { data, error, retry } = useBooks<Forecast>("kamra.books.cash_forecast", {
    days: String(span), ...(opening ? { opening } : {}),
  })

  return (
    <>
      <PageTitle>{t("Cash outlook")}</PageTitle>
      <div className="@container space-y-4">
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-zinc-100 p-1" role="group" aria-label={t("Days ahead")}>
            {SPANS.map((n) => (
              <button key={n} type="button" aria-pressed={span === n} onClick={() => { setSpan(n); setOpening(typed) }}
                className={cn("h-8 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition",
                  span === n ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
                {t("{v0} days", { v0: n })}
              </button>
            ))}
          </div>
          <InfoTip>{t("Money expected in and out, day by day. Overdue items are counted today.")}</InfoTip>
        </div>

        {error ? <LoadFailedBanner error={error} onRetry={retry} /> : null}

        <div className="grid grid-cols-2 gap-3 @[56rem]:grid-cols-5">
          <Start data={data} typed={typed} onType={setTyped} onUpdate={() => setOpening(typed)} />
          <Stat tint="bg-emerald-50" label={t("Money in")}>
            <Figure ready={!!data}>{data ? <In v={data.money_in} /> : null}</Figure>
          </Stat>
          <Stat tint="bg-rose-50" label={t("Money out")}>
            <Figure ready={!!data}>{data ? <Out v={data.money_out} /> : null}</Figure>
            {data?.draft_out ? (
              <span className="block text-xs font-normal text-zinc-600">
                {t("Money out includes {v0} in draft supplier bills still awaiting approval.", { v0: fmtMoney(data.draft_out) })}
              </span>
            ) : null}
          </Stat>
          <div className="col-span-2 grid @[56rem]:col-span-1">
            <Stat tint="bg-zinc-100" label={t("Position after {v0} days", { v0: data?.days.length ?? span })}>
              <Figure ready={!!data}>{data ? <Position v={data.closing} /> : null}</Figure>
            </Stat>
          </div>
        </div>

        {data ? <Days data={data} /> : error ? null : (
          <div className="h-72 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        )}
        <p className="text-xs text-zinc-500">
          {t("Not included: payroll, rent and other costs that are not entered as supplier bills, and extras guests may still spend.")}
        </p>
      </div>
    </>
  )
}

/** What the outlook starts from: the open tills, or the amount typed here. */
function Start({ data, typed, onType, onUpdate }: {
  data: Forecast | null
  typed: string
  onType: (v: string) => void
  onUpdate: () => void
}) {
  const { t } = useT()
  return (
    <form className="col-span-2 rounded-xl bg-sky-50 px-4 py-3 text-sm" onSubmit={(e: FormEvent) => {
      e.preventDefault()
      onUpdate()
    }}>
      <p className="font-medium text-zinc-900">{t("Cash and bank today")}</p>
      <div className="mt-1 flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-[13px] text-zinc-600">{t("Starting position")}</span>
          <span className="flex items-center gap-1.5">
            <span className="text-zinc-500">{cur()}</span>
            <input type="number" step="any" inputMode="decimal" value={typed} onChange={(e) => onType(e.target.value)}
              placeholder={data ? String(data.opening) : ""}
              className="w-36 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-end text-sm tabular-nums focus:outline-2 focus:outline-offset-1 focus:outline-brand-600" />
          </span>
        </label>
        <Button type="submit" variant="outline">{t("Update")}</Button>
      </div>
      {data ? (
        <p className="mt-2 text-xs text-zinc-600">
          {data.opening_source === "tills"
            ? t("Starting from the cash in open tills. Kamra does not know your bank balance, so type it in for a full picture.")
            : t("Starting from the amount you entered.")}
        </p>
      ) : null}
    </form>
  )
}

function Days({ data }: { data: Forecast }) {
  const { t } = useT()
  const [open, setOpen] = useState<string | null>(null)
  // one short week needs no subtotal of its own
  const weekly = data.weeks.length > 1
  const today = data.days[0]?.date

  const dates = (w: Week) => w.from_date === w.to_date ? shortDay(w.from_date) : `${shortDay(w.from_date)} - ${shortDay(w.to_date)}`
  const figures = (x: Sums) => (
    <>
      <td className={cn(cell, wide, figure)}><In v={x.money_in} /></td>
      <td className={cn(cell, wide, figure)}><Out v={x.money_out} /></td>
      <td className={cn(cell, figure, "font-semibold text-zinc-900")}><Position v={x.closing} /></td>
    </>
  )

  const dayRows = (d: Day) => {
    const shown = open === d.date
    const id = `day-${d.date}`
    const overdue = d.date === today && (data.overdue_in || data.overdue_out)
      ? t("Today includes {v0} overdue to come in and {v1} overdue to pay.", { v0: fmtMoney(data.overdue_in), v1: fmtMoney(data.overdue_out) })
      : null
    const expected = (signed: boolean): ReactNode => d.items.length ? KINDS.map(([kind, one, many]) => {
      const n = d.items.filter((x) => x.kind === kind).length
      return n ? (
        <span key={kind} className="me-4 inline-block">
          {t(n === 1 ? one : many)}{" "}
          <span className="tabular-nums text-zinc-900">
            {!signed ? <bdi>{fmtMoney(d[kind])}</bdi> : kind === "vendor_bills" ? <Out v={d[kind]} /> : <In v={d[kind]} />}
          </span>
        </span>
      ) : null
    }) : <span className="text-zinc-500">{t("Nothing expected this day.")}</span>
    return (
      <Fragment key={d.date}>
        {/* the button's click, by mouse or keyboard, reaches the row */}
        <tr className={cn("border-t border-zinc-100", d.items.length > 0 && "cursor-pointer hover:bg-zinc-50")}
          onClick={d.items.length ? () => setOpen(shown ? null : d.date) : undefined}>
          <th scope="row" className={cn(cell, "text-start font-medium text-zinc-900")}>
            {d.items.length ? (
              <button type="button" aria-expanded={shown} aria-controls={shown ? id : undefined} className="inline-flex items-center gap-1 whitespace-nowrap">
                <ChevronRight className={cn("size-4 text-zinc-500 transition-transform rtl:rotate-180", shown && "rotate-90 rtl:rotate-90")} aria-hidden />
                {d.date === today ? t("Today") : `${weekday(d.date)} ${shortDay(d.date)}`}
              </button>
            ) : <span className="whitespace-nowrap ps-5">{d.date === today ? t("Today") : `${weekday(d.date)} ${shortDay(d.date)}`}</span>}
            <span className="block ps-5">
              <span className={cn(folded, "block text-zinc-600")}>{expected(true)}</span>
              {overdue ? <span className={cn(folded, "block text-zinc-600")}>{overdue}</span> : null}
            </span>
          </th>
          <td className={cn(cell, wide, "text-zinc-600")}>
            {expected(false)}
            {overdue ? <span className="mt-0.5 block text-xs">{overdue}</span> : null}
          </td>
          {figures(d)}
        </tr>
        {shown ? (
          <tr id={id} className="bg-zinc-50">
            <td colSpan={5} className="px-2 py-1 ps-7">
              <ul className="divide-y divide-zinc-200">
                {d.items.map((x, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 py-2">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-zinc-500">{t(KINDS.find(([kind]) => kind === x.kind)?.[1] ?? x.kind)}</span>
                      <bdi className="break-words text-zinc-900">{x.label}</bdi>
                      {x.overdue ? <Badge tone="rose" className="gap-1"><AlertTriangle className="size-3" aria-hidden />{t("Overdue")}</Badge> : null}
                      {x.draft ? <Badge tone="amber" className="gap-1"><Clock className="size-3" aria-hidden />{t("draft, awaiting approval")}</Badge> : null}
                    </span>
                    <span className={figure}>{x.kind === "vendor_bills" ? <Out v={x.amount} /> : <In v={x.amount} />}</span>
                  </li>
                ))}
              </ul>
            </td>
          </tr>
        ) : null}
      </Fragment>
    )
  }

  return (
    <SectionCard title={t("{v0} days", { v0: data.days.length })} tint="bg-brand-50">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium">
            <th className={cell}>{t("Day")}</th>
            <th className={cn(cell, wide)}>{t("Expected")}</th>
            <th className={cn(cell, wide, "!text-end")}>{t("Money in")}</th>
            <th className={cn(cell, wide, "!text-end")}>{t("Money out")}</th>
            <th className={cn(cell, "!text-end")}>{t("Position")}</th>
          </tr>
        </thead>
        {data.weeks.map((w, i) => (
          <tbody key={w.from_date}>
            {weekly ? (
              <tr className="border-t border-zinc-200 bg-zinc-100 font-medium">
                <th scope="rowgroup" className={cn(cell, "text-start font-medium text-zinc-900 @[44rem]:whitespace-nowrap")}>
                  {t("Week {v0}", { v0: i + 1 })}
                  <span className={cn(folded, "block text-zinc-600")}>{dates(w)}</span>
                  {w.money_in ? <span className={cn(folded, "block tabular-nums")}>{t("Money in")}: <In v={w.money_in} /></span> : null}
                  {w.money_out ? <span className={cn(folded, "block tabular-nums")}>{t("Money out")}: <Out v={w.money_out} /></span> : null}
                </th>
                <td className={cn(cell, wide, "font-normal text-zinc-600")}>{dates(w)}</td>
                {figures(w)}
              </tr>
            ) : null}
            {data.days.filter((d) => d.date >= w.from_date && d.date <= w.to_date).map(dayRows)}
          </tbody>
        ))}
      </table>
    </SectionCard>
  )
}
