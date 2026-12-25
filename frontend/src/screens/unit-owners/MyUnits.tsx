import { useState, type ReactNode } from "react"
import { Download, Lock, User } from "lucide-react"

import BookingStatus from "../../components/BookingStatus"
import { Badge } from "../../components/ui/badge"
import { Button } from "../../components/ui/button"
import { LoadFailedBanner } from "../../components/ui/load-failed"
import { Problem, SectionCard } from "../../components/ui/section-card"
import { call, getCurrentProperty, setCurrentProperty } from "../../lib/api"
import { downloadCsv } from "../../lib/csv"
import { uiDateLocale, useT } from "../../lib/i18n"
import { cur, fmtAmount } from "../../lib/money"
import { pushAlert } from "../../lib/notifications"
import { shortDay } from "../../lib/shortDay"
import { addDays, nightsBetween, todayPlus } from "../../lib/stay"
import { cn } from "../../lib/utils"
import { Field, FormSheet, Nothing, Segments, controlCls, inputCls, useCall, useRun } from "../recreation/shared"
import { Dates, Earned, FromTo, StatementFigures, thisMonth, useDates, type Portal, type Statement } from "./shared"

interface Overview {
  properties: {
    property: string
    property_name: string
    currency: string
    currency_symbol: string
    units: number
    occupancy_pct: number
    room_nights: number
    revenue: number
    statement?: Statement
  }[]
  totals: {
    room_nights: number
    occupancy_pct: number
    currency: string | null
    revenue: number | null
    statement?: { revenue: number | null; commission: number | null; costs: number | null; payout: number | null }
  }
}

/** An owner's login may not read the property's settings, so the money sign
 *  comes with the owner's own figures. */
const amount = (n: number | null | undefined, currency?: string | null, symbol = cur()) => {
  const text = symbol + fmtAmount(Math.abs(n ?? 0), currency)
  return (n ?? 0) < 0 ? <bdi dir="ltr" className="text-rose-700">-{text}</bdi> : <bdi>{text}</bdi>
}

const headRow = "border-b border-zinc-200 text-[13px] text-zinc-600 [&>th]:font-medium"
const cell = "px-2 py-2.5 align-top text-start"
const figure = "whitespace-nowrap !text-end tabular-nums"
const wide = "hidden @[44rem]:table-cell"
const folded = "font-normal text-zinc-600 @[44rem]:hidden"

/** The owner's side: one property's units, with "All my properties" beside
 *  it once they have units at more than one. */
export function MyUnits() {
  const { t } = useT()
  const [all, setAll] = useState(false)
  const property = getCurrentProperty()
  const { data } = useCall<Overview>("kamra.owners.my_overview", {})
  const here = data?.properties.find((p) => p.property === property)
  return (
    <>
      {data && data.properties.length > 1 ? (
        <div className="flex">
          <Segments value={all ? "all" : "one"} onChange={(v) => setAll(v === "all")}
            options={[["one", t("This property")], ["all", t("All my properties")]]} />
        </div>
      ) : null}
      {all ? (
        <AllMine onOpen={(p) => {
          setCurrentProperty(p)
          // the header switcher follows (AppShell listens)
          window.dispatchEvent(new CustomEvent("kamra:property", { detail: p }))
          setAll(false)
        }} />
      ) : <OneProperty key={property} property={property} money={(n) => amount(n, here?.currency, here?.currency_symbol)} symbol={here?.currency_symbol ?? cur()} />}
    </>
  )
}

function OneProperty({ property, money, symbol }: {
  property: string; money: (n: number | null | undefined) => ReactNode; symbol: string
}) {
  const { t } = useT()
  const dates = useDates()
  const { data, error, reload } = useCall<Portal>(dates.whole ? "kamra.owners.my_portal" : null,
    { property, from_date: dates.from, to_date: dates.to })
  const [sheet, setSheet] = useState<"hold" | "book" | "rate" | null>(null)
  const release = useRun(reload)
  const manage = data?.access === "Manage"
  const holds = data?.blocks.filter((b) => b.mine) ?? []
  const close = () => setSheet(null)
  const saved = () => { close(); pushAlert(t("Saved")); reload() }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Dates {...dates} />
        {manage ? (
          <div className="ms-auto flex flex-wrap gap-2">
            {data.priceable_types?.length ? <Button variant="outline" onClick={() => setSheet("rate")}>{t("Set a rate")}</Button> : null}
            <Button variant="outline" onClick={() => setSheet("hold")}>{t("Hold a unit")}</Button>
            <Button onClick={() => setSheet("book")}>{t("Book a unit")}</Button>
          </div>
        ) : null}
      </div>
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
      {error ? null : (
        <>
          {data ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-zinc-700">
              <span className="font-medium text-zinc-900">{data.owner_name}</span>
              <Badge tone={manage ? "brand" : undefined}>{t(data.access)}</Badge>
              {data.show_guest_contact ? null : <span className="text-zinc-600">{t("Guest names are hidden")}</span>}
            </p>
          ) : null}
          <Earned data={data} revenue={money(data?.revenue)} />
          <SectionCard title={t("Calendar")} tint="bg-sky-50" action={<Key />}>
            {data ? <UnitCalendar data={data} from={dates.from} to={dates.to} /> : <Waiting />}
          </SectionCard>
          <SectionCard title={`${t("Bookings")}${data ? ` (${data.bookings.length})` : ""}`} tint="bg-brand-50">
            {!data ? <Waiting /> : data.bookings.length ? <Bookings rows={data.bookings} /> : <Nothing>{t("No bookings.")}</Nothing>}
          </SectionCard>
          {manage && holds.length ? (
            <SectionCard title={`${t("Held")} (${holds.length})`} tint="bg-amber-50">
              <Problem text={release.error} />
              <ul className="divide-y divide-zinc-100 text-sm">
                {holds.map((b) => (
                  <li key={b.name} className="flex min-h-11 items-center justify-between gap-3">
                    <span><span className="font-medium text-zinc-900">{b.room_number}</span> <span className="text-zinc-600">{shortDay(b.from_date)} - {shortDay(b.to_date)}</span></span>
                    <button type="button" disabled={release.busy} aria-label={`${t("Release")}: ${b.room_number}`}
                      className="min-h-9 font-medium text-brand-700 hover:underline disabled:opacity-50"
                      onClick={() => void release.run(() => call("kamra.owners.release_block", { name: b.name }))}>
                      {t("Release")}
                    </button>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ) : null}
          <MonthStatement property={property} money={money} />
        </>
      )}
      {sheet === "hold" && data ? <HoldForm property={property} units={data.units} onClose={close} onSaved={saved} /> : null}
      {sheet === "book" && data ? <BookForm property={property} units={data.units} onClose={close} onSaved={saved} /> : null}
      {sheet === "rate" && data ? <RateForm property={property} types={data.priceable_types ?? []} symbol={symbol} onClose={close} onSaved={saved} /> : null}
    </>
  )
}

const Waiting = () => <div className="h-24 animate-pulse rounded-lg bg-zinc-100" aria-hidden />

/* ── the calendar: a row for each unit, a column for each day ─────────── */

const MOST_DAYS = 92
const DAY = {
  booked: { icon: User, cls: "bg-brand-600 text-white", label: "Booked" },
  held: { icon: Lock, cls: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/30", label: "Held" },
} as const

function Key() {
  const { t } = useT()
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-zinc-700">
      {Object.values(DAY).map(({ icon: Icon, cls, label }) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          <span className={cn("grid size-5 place-items-center rounded", cls)}><Icon className="size-3" aria-hidden /></span>{t(label)}
        </span>
      ))}
    </span>
  )
}

function UnitCalendar({ data, from, to }: { data: Portal; from: string; to: string }) {
  const { t } = useT()
  const first = from <= to ? from : to
  const count = Math.abs(nightsBetween(from, to)) + 1
  const days = Array.from({ length: Math.min(count, MOST_DAYS) }, (_, i) => addDays(first, i))
  const part = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00`).toLocaleDateString(uiDateLocale(undefined), opts)
  const stateOf = (unit: Portal["units"][number], d: string) =>
    data.bookings.some((b) => b.room_number === unit.room_number && b.check_in <= d && d < b.check_out) ? DAY.booked
      : data.blocks.some((b) => b.room === unit.room && b.from_date <= d && d < b.to_date) ? DAY.held : null
  return (
    <>
      <div className="relative overflow-x-auto pb-1" tabIndex={0} role="group" aria-label={t("Calendar")}>
        <table className="text-xs">
          <thead>
            <tr className="text-zinc-600">
              <th scope="col" className="sticky start-0 z-10 min-w-28 bg-white pe-3 text-start text-[13px] font-medium">{t("Unit")}</th>
              {days.map((d, i) => (
                <th key={d} scope="col" className="min-w-8 px-0.5 pb-1 text-center font-normal">
                  <span className="block h-4 whitespace-nowrap font-medium text-zinc-900">{i === 0 || d.endsWith("-01") ? part(d, { month: "short" }) : ""}</span>
                  <span className="block">{part(d, { weekday: "narrow" })}</span>
                  <span className="block tabular-nums text-zinc-900">{Number(d.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.units.map((unit) => (
              <tr key={unit.room}>
                <th scope="row" className="sticky start-0 z-10 bg-white py-0.5 pe-3 text-start text-sm font-medium text-zinc-900">
                  {unit.room_number}
                  <span className="block text-xs font-normal text-zinc-600">{t(unit.occupancy_status)}</span>
                </th>
                {days.map((d) => {
                  const state = stateOf(unit, d)
                  const Icon = state?.icon
                  return (
                    <td key={d} className="p-0.5">
                      <span title={`${shortDay(d)}${state ? `: ${t(state.label)}` : ""}`}
                        className={cn("grid h-8 place-items-center rounded", state?.cls ?? "bg-zinc-100")}>
                        {state && Icon ? <><Icon className="size-3.5" aria-hidden /><span className="sr-only">{t(state.label)}</span></> : null}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {count > MOST_DAYS ? <p className="mt-2 text-xs text-zinc-600">{t("The calendar shows the first {n} days.", { n: MOST_DAYS })}</p> : null}
    </>
  )
}

function Bookings({ rows }: { rows: Portal["bookings"] }) {
  const { t } = useT()
  const phones = rows.some((b) => b.phone)
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className={headRow}>
          <th className={cell}>{t("Unit")}</th>
          <th className={cell}>{t("Guest")}</th>
          <th className={cn(cell, wide)}>{t("Arrival")}</th>
          <th className={cn(cell, wide)}>{t("Departure")}</th>
          {phones ? <th className={cn(cell, wide)}>{t("Phone")}</th> : null}
          <th className={cell}>{t("Status")}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {rows.map((b) => (
          <tr key={b.reservation}>
            <td className={cn(cell, "font-medium text-zinc-900")}>{b.room_number}</td>
            <td className={cn(cell, "break-words text-zinc-900")}>
              {/* the server's word for a guest who is not named */}
              {b.guest === "Guest" ? t("Guest") : b.guest}
              <span className={cn(folded, "block")}>{shortDay(b.check_in)} - {shortDay(b.check_out)}</span>
              {b.phone ? <span className={cn(folded, "block")}><bdi>{b.phone}</bdi></span> : null}
            </td>
            <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{shortDay(b.check_in)}</td>
            <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{shortDay(b.check_out)}</td>
            {phones ? <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}><bdi>{b.phone || "-"}</bdi></td> : null}
            <td className={cell}><BookingStatus status={b.status} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/* ── what a Manage owner may do ───────────────────────────────────────── */

type Form = { property: string; onClose: () => void; onSaved: () => void }
const Note = ({ children }: { children: ReactNode }) => <p className="text-sm text-zinc-600">{children}</p>

function UnitSelect({ units, value, onChange }: { units: Portal["units"]; value: string; onChange: (v: string) => void }) {
  const { t } = useT()
  return (
    <Field label={t("Unit")}>
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {units.map((u) => <option key={u.room} value={u.room}>{u.room_number}</option>)}
      </select>
    </Field>
  )
}

function HoldForm({ property, units, onClose, onSaved }: Form & { units: Portal["units"] }) {
  const { t } = useT()
  const [room, setRoom] = useState(units[0]?.room ?? "")
  const [from, setFrom] = useState(todayPlus(1))
  const [to, setTo] = useState(todayPlus(3))
  const { busy, error, run } = useRun(onSaved)
  return (
    <FormSheet title={t("Hold a unit")} changed={false} error={error} busy={busy} submit={t("Hold these dates")}
      ready={!!room && !!from && !!to} onClose={onClose}
      onSubmit={() => void run(() => call("kamra.owners.block_unit", { property, room, from_date: from, to_date: to }))}>
      <Note>{t("This takes one of your units off sale. It does not create a guest booking or change a price.")}</Note>
      <UnitSelect units={units} value={room} onChange={setRoom} />
      <FromTo from={from} to={to} onFrom={setFrom} onTo={setTo} />
    </FormSheet>
  )
}

function BookForm({ property, units, onClose, onSaved }: Form & { units: Portal["units"] }) {
  const { t } = useT()
  const [room, setRoom] = useState(units[0]?.room ?? "")
  const [from, setFrom] = useState(todayPlus(1))
  const [to, setTo] = useState(todayPlus(3))
  const [guest, setGuest] = useState("")
  const [adults, setAdults] = useState("1")
  const { busy, error, run } = useRun(onSaved)
  return (
    <FormSheet title={t("Book a unit")} changed={!!guest} error={error} busy={busy} submit={t("Book")}
      ready={!!room && !!from && !!to && !!guest.trim()} onClose={onClose}
      onSubmit={() => void run(() => call("kamra.owners.book_unit", {
        property, room, check_in_date: from, check_out_date: to, guest_name: guest.trim(), adults: Number(adults) || 1,
      }))}>
      <Note>{t("A stay in one of your units, priced and checked like a booking at the desk.")}</Note>
      <UnitSelect units={units} value={room} onChange={setRoom} />
      <FromTo from={from} to={to} onFrom={setFrom} onTo={setTo} />
      <Field label={t("Guest name")}><input className={inputCls} value={guest} onChange={(e) => setGuest(e.target.value)} /></Field>
      <Field label={t("Adults")}>
        <input type="number" min={1} inputMode="numeric" className={inputCls} value={adults} onChange={(e) => setAdults(e.target.value)} />
      </Field>
    </FormSheet>
  )
}

function RateForm({ property, types, symbol, onClose, onSaved }: Form & {
  types: { room_type: string; name: string }[]; symbol: string
}) {
  const { t } = useT()
  const [type, setType] = useState(types[0]?.room_type ?? "")
  const [from, setFrom] = useState(todayPlus(1))
  const [to, setTo] = useState(todayPlus(7))
  const [rate, setRate] = useState("")
  const { busy, error, run } = useRun(onSaved)
  return (
    <FormSheet title={t("Set a rate")} changed={!!rate} error={error} busy={busy} submit={t("Set rate")}
      ready={!!type && !!from && !!to && Number(rate) > 0} onClose={onClose}
      onSubmit={() => void run(() => call("kamra.owners.set_unit_rate", {
        property, room_type: type, start_date: from, end_date: to, rate: Number(rate),
      }))}>
      <Note>{t("For a unit type whose units are all yours. The property's floor and ceiling still apply.")}</Note>
      <Field label={t("Unit type")}>
        <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
          {types.map((r) => <option key={r.room_type} value={r.room_type}>{r.name}</option>)}
        </select>
      </Field>
      <FromTo from={from} to={to} onFrom={setFrom} onTo={setTo} />
      <Field label={`${t("Nightly rate")} (${symbol})`}>
        <input type="number" min={0} step="any" inputMode="decimal" className={inputCls} value={rate} onChange={(e) => setRate(e.target.value)} />
      </Field>
    </FormSheet>
  )
}

/* ── statements ───────────────────────────────────────────────────────── */

const STATEMENT_TIP = "Room revenue per unit, minus commission and your costs that month. Guest names are not on this file."

function MonthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT()
  return <input type="month" aria-label={t("Month")} className={controlCls} value={value} onChange={(e) => onChange(e.target.value)} />
}

function DownloadStatement({ onClick }: { onClick: () => void }) {
  const { t } = useT()
  return <Button variant="outline" onClick={onClick}><Download className="size-4" aria-hidden />{t("Download statement")}</Button>
}

function MonthStatement({ property, money }: { property: string; money: (n: number | null | undefined) => ReactNode }) {
  const { t } = useT()
  const [month, setMonth] = useState(thisMonth)
  const [asked, setAsked] = useState("")
  // another month's figures never stay under the month picked
  const { data, error, reload } = useCall<Statement>(asked && asked === month ? "kamra.owners.my_statement" : null, { property, month })
  return (
    <SectionCard title={t("Statement")} tint="bg-emerald-50" tip={t(STATEMENT_TIP)}>
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <MonthPicker value={month} onChange={setMonth} />
        <Button variant="outline" disabled={!month} onClick={() => (asked === month ? reload() : setAsked(month))}>{t("Show statement")}</Button>
        {data ? <span className="ms-auto"><DownloadStatement onClick={() => downloadOne(data)} /></span> : null}
      </div>
      <Problem text={error} />
      {data ? (
        <div className="space-y-2">
          <p className="text-sm text-zinc-600">{shortDay(data.from_date)} - {shortDay(data.to_date)}</p>
          <StatementFigures of={data} money={money} />
        </div>
      ) : null}
    </SectionCard>
  )
}

function downloadOne(row: Statement) {
  downloadCsv(`owner-statement-${row.from_date}.csv`, ["from", row.from_date], [
    ["to", row.to_date],
    [],
    ["unit", "room_nights", "revenue", "commission_percent", "commission"],
    ...(row.lines ?? []).map((l) => [l.room_number, String(l.room_nights), String(l.revenue),
      String(l.commission_percent), String(l.commission)]),
    [],
    ["cost_date", "description", "amount"],
    ...(row.cost_lines ?? []).map((c) => [c.date, c.description, String(c.amount)]),
    [],
    ["room_nights", String(row.room_nights)],
    ["revenue", String(row.revenue)],
    ["commission", String(row.commission)],
    ["costs", String(row.costs)],
    ["payout", String(row.payout)],
  ])
}

/** #713: every property the owner has units at, side by side, and one
 *  month's statement for all of them. Totals only when the currencies match. */
function AllMine({ onOpen }: { onOpen: (property: string) => void }) {
  const { t } = useT()
  const dates = useDates()
  const [month, setMonth] = useState(thisMonth)
  const { data, error, reload } = useCall<Overview>(dates.whole && month ? "kamra.owners.my_overview" : null,
    { from_date: dates.from, to_date: dates.to, month })
  const symbol = data?.properties.find((p) => p.currency === data.totals.currency)?.currency_symbol
  const total = (n: number | null | undefined) => n == null ? t("Mixed currencies") : amount(n, data?.totals.currency, symbol)

  return (
    <>
      <Dates {...dates} />
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
      {error ? null : (
        <>
          <Earned data={data?.totals} revenue={total(data?.totals.revenue)} />
          <SectionCard title={t("Properties")} tint="bg-brand-50">
            {data ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className={cell}>{t("Property")}</th>
                    <th className={cn(cell, wide, figure)}>{t("Units")}</th>
                    <th className={cn(cell, wide, figure)}>{t("Occupancy")}</th>
                    <th className={cn(cell, wide, figure)}>{t("Room nights")}</th>
                    <th className={cn(cell, figure)}>{t("Room revenue")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.properties.map((p) => (
                    <tr key={p.property}>
                      <td className={cell}>
                        <button type="button" onClick={() => onOpen(p.property)} className="text-start font-medium text-brand-700 hover:underline">{p.property_name}</button>
                        <span className={cn(folded, "block")}>{t("Units")}: {p.units}</span>
                        <span className={cn(folded, "block")}>{t("Occupancy")}: {p.occupancy_pct}%</span>
                        <span className={cn(folded, "block")}>{t("Room nights")}: {p.room_nights}</span>
                      </td>
                      <td className={cn(cell, wide, figure)}>{p.units}</td>
                      <td className={cn(cell, wide, figure)}>{p.occupancy_pct}%</td>
                      <td className={cn(cell, wide, figure)}>{p.room_nights}</td>
                      <td className={cn(cell, figure, "font-medium text-zinc-900")}>{amount(p.revenue, p.currency, p.currency_symbol)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Waiting />}
          </SectionCard>
        </>
      )}
      <SectionCard title={t("Statement for all properties")} tint="bg-emerald-50" tip={t(STATEMENT_TIP)}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <MonthPicker value={month} onChange={setMonth} />
          {data ? <DownloadStatement onClick={() => downloadAll(data, month)} /> : null}
        </div>
        {error || !month ? null : (
          <>
            <StatementFigures of={data?.totals.statement} money={total} />
            <ul className="mt-2 divide-y divide-zinc-100 text-sm">
              {data?.properties.map((p) => (
                <li key={p.property} className="flex justify-between gap-3 py-2">
                  <span className="text-zinc-700">{p.property_name}</span>
                  <span className="whitespace-nowrap tabular-nums text-zinc-900">{t("Payout")}: {amount(p.statement?.payout, p.currency, p.currency_symbol)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </SectionCard>
    </>
  )
}

function downloadAll(o: Overview, month: string) {
  downloadCsv(`owner-statement-all-${month}.csv`,
    ["property", "currency", "unit", "room_nights", "revenue", "commission_percent", "commission"], [
      ...o.properties.flatMap((p) => (p.statement?.lines ?? []).map((l) => [
        p.property_name, p.currency, l.room_number, String(l.room_nights),
        String(l.revenue), String(l.commission_percent), String(l.commission)])),
      [],
      ["property", "currency", "cost_date", "description", "amount"],
      ...o.properties.flatMap((p) => (p.statement?.cost_lines ?? []).map((c) => [
        p.property_name, p.currency, c.date, c.description, String(c.amount)])),
      [],
      ["property", "currency", "revenue", "commission", "costs", "payout"],
      ...o.properties.map((p) => [p.property_name, p.currency,
        String(p.statement?.revenue ?? 0), String(p.statement?.commission ?? 0),
        String(p.statement?.costs ?? 0), String(p.statement?.payout ?? 0)]),
    ])
}
