/*  The function diary - halls down the side, days across the top.

    What a banquet manager looks at when the phone rings and someone asks
    "do you have the 14th of December?". Confirmed functions own their
    cell; tentative holds are drawn softly, because they're meant to be
    pushed off by real business. A function is one bar over all its days,
    so a three-day wedding reads as one thing. */

import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { CalendarSearch, ChevronLeft, ChevronRight, Search } from "lucide-react"

import {
  banquet,
  type AvailabilityVenue,
  type BanquetCalendarCell,
  type BanquetCalendarData,
  type FunctionStatus,
} from "../lib/api"
import { serverError } from "../lib/resource"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { Sheet } from "../components/ui/sheet"
import {
  dayName,
  Empty,
  ErrorNote,
  Field,
  inputCls,
  inr,
  shiftDate,
  STATUS_TONE,
  StatusGlyph,
  StatusPill,
  STATUSES,
  today,
} from "./banquet/shared"
import { functionBars, type Bar } from "../lib/functionList"
import { t as translate, useUILanguage } from "../lib/i18n"
import { shortDay } from "../lib/shortDay"

const SPAN = 14

export default function BanquetDiary() {
  useUILanguage()
  const navigate = useNavigate()
  const [start, setStart] = useState(today())
  const [data, setData] = useState<BanquetCalendarData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [check, setCheck] = useState(false)

  const load = useCallback(() => {
    setError(null)
    banquet
      .calendar(start, SPAN)
      .then(setData)
      .catch((e) => setError(serverError(e)))
  }, [start])
  useEffect(load, [load])

  const shows = (b: BanquetCalendarCell) =>
    (!statusFilter || b.status === statusFilter) &&
    (!query ||
      b.customer_name?.toLowerCase().includes(query.toLowerCase()) ||
      (b.company ?? "").toLowerCase().includes(query.toLowerCase()) ||
      b.name.toLowerCase().includes(query.toLowerCase()))

  const days = data?.dates ?? []
  // every row is a grid of its own, so the columns must not follow their content
  const grid = {
    gridTemplateColumns: `9.5rem repeat(${days.length}, minmax(0, 1fr))`,
    minWidth: `${9.5 + days.length * 5}rem`,
  }

  return (
    <div className="space-y-4">
      <PageTitle>{translate("Function diary")}</PageTitle>
      {error && <LoadFailedBanner error={error} onRetry={load} />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <Button variant="outline" onClick={() => setStart(shiftDate(start, -SPAN))}>
            <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden />{translate("Earlier")}</Button>
          <Button variant="outline" onClick={() => setStart(today())}>{translate("Today")}</Button>
          <Button variant="outline" onClick={() => setStart(shiftDate(start, SPAN))}>
            {translate("Later")}<ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden /></Button>
        </div>
        {days.length > 0 && (
          <span className="text-sm font-medium text-zinc-700">{shortDay(days[0])} - {shortDay(days[days.length - 1])}</span>
        )}
        <span className="flex-1" />
        <div className="relative max-sm:w-full">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" aria-hidden />
          <input
            type="search"
            className={inputCls + " ps-8 sm:!w-44"}
            aria-label={translate("Customer…")}
            placeholder={translate("Customer…")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          className={inputCls + " !w-auto"}
          aria-label={translate("Status")}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">{translate("All statuses")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{translate(s)}</option>
          ))}
        </select>
        <Button variant="soft" onClick={() => setCheck(true)}>
          <CalendarSearch className="size-4" aria-hidden />{translate("Check a date")}</Button>
      </div>

      {!data && !error && <Empty>{translate("Loading…")}</Empty>}
      {data && data.venues.length === 0 && (
        <Empty>{translate("No halls yet - add them under Venues.")}</Empty>
      )}
      {data && data.venues.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white text-sm">
          <div className="grid border-b border-zinc-200" style={grid}>
            <div className={HALL + " flex items-end text-xs font-medium text-zinc-500"}>{translate("Hall")}</div>
            {days.map((d) => (
              <div key={d} aria-current={d === today() ? "date" : undefined}
                className={"border-s border-zinc-100 p-1.5 text-center text-xs " +
                  (d === today() ? "bg-brand-50 font-semibold text-brand-700" : "text-zinc-500")}>
                {dayName(d)}
                <div className={"text-sm font-semibold " + (d === today() ? "" : "text-zinc-800")}>{Number(d.slice(8))}</div>
              </div>
            ))}
          </div>
          {data.venues.map((v) => {
            // by_date repeats a function on each of its days: one bar is enough
            const all = [...new Map(Object.values(v.by_date ?? {}).flat().map((b) => [b.name, b])).values()]
            const bars = functionBars(all.filter(shows), days)
            const lanes = Math.max(1, ...bars.map((b) => b.lane + 1))
            return (
              <div key={v.name} role="group" aria-label={v.venue_name}
                className="grid border-b border-zinc-100 last:border-b-0"
                style={{ ...grid, gridTemplateRows: `repeat(${lanes}, minmax(4rem, auto))` }}>
                <div className={HALL} style={{ gridColumn: 1, gridRow: "1 / -1" }}>
                  <div className="font-medium text-zinc-900">{v.venue_name}</div>
                  <div className="text-xs text-zinc-500">
                    {v.capacity ? translate("{v0} pax · ", { v0: String(v.capacity) }) : ""}
                    {inr(v.base_price)}
                  </div>
                </div>
                {days.map((d, i) => (
                  <div key={d} style={{ gridColumn: i + 2, gridRow: "1 / -1" }}
                    className={"group border-s border-zinc-100 p-1 " + (d === today() ? "bg-brand-50/40" : "")}>
                    {/* free only when nothing is on it, also when a filter hides what is */}
                    {!v.by_date?.[d]?.length && (
                      <button
                        type="button"
                        onClick={() => navigate(`/banquet?venue=${encodeURIComponent(v.name)}&date=${d}`)}
                        aria-label={`${translate("Open - start an enquiry")}: ${v.venue_name}, ${shortDay(d)}`}
                        className="grid size-full place-items-center rounded-md text-base text-brand-700 opacity-0 transition-opacity hover:bg-brand-50 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-brand-600 group-hover:opacity-100"
                      >
                        +
                      </button>
                    )}
                  </div>
                ))}
                {bars.map((b) => (
                  <FunctionBar key={b.item.name} bar={b}
                    onOpen={() => navigate(`/banquet/${encodeURIComponent(b.item.name)}`)} />
                ))}
              </div>
            )
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-600">
        {(["Enquiry", "Tentative", "Confirmed", "Completed"] as FunctionStatus[]).map((s) => (
          <StatusPill key={s} status={s} className="!text-xs" />
        ))}
      </div>

      {check && <AvailabilitySheet onClose={() => setCheck(false)} />}
    </div>
  )
}

const HALL = "sticky start-0 z-10 border-e border-zinc-200 bg-white p-2.5"

function FunctionBar({ bar, onOpen }: { bar: Bar<BanquetCalendarCell>; onOpen: () => void }) {
  useUILanguage()
  const b = bar.item
  const about = translate("{v0} · {v1} · {v2} pax · {v3}{v4}", {
    v0: translate(b.event_type), v1: String(b.customer_name), v2: String(b.pax), v3: inr(b.grand_total),
    v4: b.balance_due > 0 ? ` (${inr(b.balance_due)} ${translate("due")})` : "",
  })
  return (
    <button
      type="button"
      onClick={onOpen}
      title={about}
      aria-label={`${translate(b.status)}: ${about}, ${shortDay(b.event_date)}${b.end_date && b.end_date !== b.event_date ? ` - ${shortDay(b.end_date)}` : ""}`}
      style={{ gridColumn: `${bar.start + 2} / ${bar.end + 3}`, gridRow: bar.lane + 1 }}
      className={
        "z-[1] m-0.5 min-w-0 self-start px-1.5 py-1.5 text-start text-xs leading-tight ring-1 ring-inset hover:brightness-95 " +
        "focus-visible:outline-2 focus-visible:outline-brand-600 " +
        STATUS_TONE[b.status] +
        (bar.before ? "" : " rounded-s-md") + (bar.after ? "" : " rounded-e-md")
      }
    >
      <span className="flex items-start gap-1 font-semibold">
        <StatusGlyph status={b.status} />
        <bdi className="line-clamp-2 min-w-0 break-words">{b.customer_name}</bdi>
      </span>
      <span className="mt-0.5 block truncate">{b.event_name || translate(b.event_type)}</span>
      <span className="block">
        {clock(b.start_time)}
        {b.pax ? translate(" · {v0}p", { v0: String(b.pax) }) : ""}
      </span>
    </button>
  )
}

/** "7:00:" from the server is 07:00. */
const clock = (v: string | null | undefined) => {
  const [h, m] = String(v ?? "").split(":")
  return h ? `${h.padStart(2, "0")}:${m || "00"}` : "-"
}

/* ── "do you have the 14th?" ──────────────────────────────────────────── */

function AvailabilitySheet({ onClose }: { onClose: () => void }) {
  useUILanguage()
  const [form, setForm] = useState({
    event_date: today(),
    end_date: "",
    start_time: "19:00",
    end_time: "23:00",
    pax: "",
  })
  const [venues, setVenues] = useState<AvailabilityVenue[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    banquet
      .availability({
        event_date: form.event_date,
        end_date: form.end_date || null,
        start_time: form.start_time || null,
        end_time: form.end_time || null,
        pax: Number(form.pax) || 0,
      })
      .then((r) => live && setVenues(r.venues))
      .catch((e) => live && setError(serverError(e)))
    return () => {
      live = false
    }
  }, [form])

  const set = (k: keyof typeof form, v: string) =>
    setForm((f) => ({ ...f, [k]: v }))

  return (
    <Sheet
      title={translate("Is the hall free?")}
      description={translate("Two functions can share a hall morning and evening - only a real overlap in hours counts as taken.")}
      onClose={onClose}
      wide
    >
      <ErrorNote error={error} />
      <div className="grid gap-3 sm:grid-cols-5">
        <Field label={translate("Date")}>
          <input
            type="date"
            className={inputCls}
            value={form.event_date}
            onChange={(e) => set("event_date", e.target.value)}
          />
        </Field>
        <Field label={translate("Ends")}>
          <input
            type="date"
            className={inputCls}
            value={form.end_date}
            onChange={(e) => set("end_date", e.target.value)}
          />
        </Field>
        <Field label={translate("From")}>
          <input
            type="time"
            className={inputCls}
            value={form.start_time}
            onChange={(e) => set("start_time", e.target.value)}
          />
        </Field>
        <Field label={translate("To")}>
          <input
            type="time"
            className={inputCls}
            value={form.end_time}
            onChange={(e) => set("end_time", e.target.value)}
          />
        </Field>
        <Field label={translate("Pax")}>
          <input
            type="number"
            className={inputCls}
            value={form.pax}
            onChange={(e) => set("pax", e.target.value)}
          />
        </Field>
      </div>

      <div className="mt-4 space-y-2">
        {venues === null ? (
          <Empty>{translate("Checking…")}</Empty>
        ) : (
          venues.map((v) => (
            <div
              key={v.name}
              className={
                "rounded-lg border px-3 py-2 " +
                (v.available
                  ? v.fits
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-amber-200 bg-amber-50/50"
                  : "border-rose-200 bg-rose-50/50")
              }
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {v.venue_name}
                    <span className="ml-2 text-xs font-normal text-zinc-500">
                      {translate(v.venue_type)}{translate(" · seats ")}{v.capacity}
                      {v.min_capacity ? translate(" (min {v0})", { v0: String(v.min_capacity) }) : ""}
                      {v.area_sqft ? translate(" · {v0} sq ft", { v0: String(v.area_sqft) }) : ""}
                    </span>
                  </p>
                  {v.setup_styles && (
                    <p className="text-xs text-zinc-500">{v.setup_styles}</p>
                  )}
                  {!v.available && (
                    <p className="mt-1 text-xs text-rose-700">
                      {v.conflicts
                        .filter((c) => c.kind === "confirmed")
                        .map(
                          (c) =>
                            translate("{customer} on {date}", { customer: String(c.customer_name), date: String(c.event_date) }) +
                            (c.start_time
                              ? ` ${String(c.start_time).slice(0, 5)}-${String(
                                  c.end_time ?? "",
                                ).slice(0, 5)}`
                              : ""),
                        )
                        .join("; ")}
                    </p>
                  )}
                  {v.available &&
                    v.conflicts.some((c) => c.kind === "tentative") && (
                      <p className="mt-1 text-xs text-amber-700">{translate("Soft hold you can sell over:")}{" "}
                        {v.conflicts
                          .filter((c) => c.kind === "tentative")
                          .map((c) => c.customer_name)
                          .join(", ")}
                      </p>
                    )}
                  {v.available && !v.fits && (
                    <p className="mt-1 text-xs text-amber-700">{translate("Smaller than the pax count.")}</p>
                  )}
                  {v.available && v.under_minimum && (
                    <p className="mt-1 text-xs text-amber-700">{translate("Below this hall's usual minimum - check the minimum spend.")}</p>
                  )}
                </div>
                <div className="shrink-0 text-right text-sm">
                  <p className="tabular-nums">{inr(v.base_price)}</p>
                  {v.hourly_rate > 0 && (
                    <p className="text-xs text-zinc-500">
                      {inr(v.hourly_rate)}{translate("/hr")}{v.min_hours ? translate(", min {v0}h", { v0: String(v.min_hours) }) : ""}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </Sheet>
  )
}
