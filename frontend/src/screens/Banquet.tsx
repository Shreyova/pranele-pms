/*  Banquets - the sales desk.

    Three things a banquet manager does before lunch: chase what's gone
    quiet, look at where the month is landing, and open a new enquiry. So
    this page is the three lists of what is waiting, then the functions,
    the months and the equipment, with the enquiry form one click away.
    Each function opens on its own sheet at /banquet/:name. */

import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { AlertTriangle, CalendarDays, Hourglass, Phone, Plus, Search, Wallet, type LucideIcon } from "lucide-react"

import {
  banquet,
  getCurrentProperty,
  type AvailabilityVenue,
  type EquipmentCalendar,
  type BanquetPipeline,
  type BanquetTemplate,
  type FunctionStatus,
  type ReminderRow,
} from "../lib/api"
import { listResource, serverError, type Row } from "../lib/resource"
import { Button } from "../components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { DataTable, type Column } from "../components/ui/data-table"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { PAGE_ACTION_SLOT } from "../components/ui/row-selection"
import { Sheet } from "../components/ui/sheet"
import {
  Empty,
  ErrorNote,
  EVENT_TYPES,
  Field,
  inputCls,
  inr,
  monthName,
  Select,
  SESSION_HOURS,
  SESSIONS,
  SOURCES,
  StatusPill,
  STATUSES,
  today,
} from "./banquet/shared"
import { useAuth } from "../lib/auth"
import { awaitingGuest, hallName, salesWindow, unpaid } from "../lib/functionList"
import { useT, t as translate } from "../lib/i18n"
import { pushDone } from "../lib/notifications"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

const VIEWS = [
  ["functions", "All functions"],
  ["months", "Month by month"],
  ["equipment", "Equipment calendar"],
] as const
type View = (typeof VIEWS)[number][0]

interface FunctionRow extends Row {
  customer_name: string
  customer_phone: string | null
  venue: string
  event_type: string
  status: FunctionStatus
  event_date: string
  end_date: string | null
  attendees: number
  pax_guaranteed: number
  grand_total: number
  balance_due: number
  follow_up_date: string | null
  company: string | null
  sales_owner: string | null
  quote_sent_on: string | null
  quote_emailed_on: string | null
  customer_confirm_outcome: string | null
  contract_signed_on: string | null
}
const FIELDS = [
  "name", "customer_name", "customer_phone", "venue", "event_type", "status", "event_date", "end_date",
  "attendees", "pax_guaranteed", "grand_total", "balance_due", "follow_up_date", "company", "sales_owner",
  "quote_sent_on", "quote_emailed_on", "customer_confirm_outcome", "contract_signed_on",
]

const pageOf = (fn: string) => `/banquet/${encodeURIComponent(fn)}`
const hallOf = (venue: string) => hallName(venue, getCurrentProperty())

export default function Banquet() {
  const { t } = useT()
  const navigate = useNavigate()
  const { allowed, userId } = useAuth()
  const canManage = allowed("Venue Booking", "manage_functions", ["Hotel Admin", "Front Desk", "Revenue Manager"])
  const canBill = allowed("Venue Booking", "bill_functions", ["Hotel Admin", "Front Desk", "Revenue Manager", "Finance"])
  const [error, setError] = useState<string | null>(null)
  const [reminders, setReminders] = useState<ReminderRow[] | null>(null)
  const [pipeline, setPipeline] = useState<BanquetPipeline | null>(null)
  const [span, setSpan] = useState(() => salesWindow(today()))
  const [rows, setRows] = useState<FunctionRow[] | null>(null)
  const [noHalls, setNoHalls] = useState(false)
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [enquiry, setEnquiry] = useState(false)
  const [followUp, setFollowUp] = useState<FunctionRow | null>(null)
  // the function just opened stays on top of the list, so it is easy to find
  const [added, setAdded] = useState<string | null>(null)
  const [turn, setTurn] = useState(0)
  const reload = () => setTurn((n) => n + 1)

  // the diary and the month grid send an open slot here as query params;
  // without this the click was a dead end
  const [params, setParams] = useSearchParams()
  const view = VIEWS.find(([id]) => id === params.get("view"))?.[0] ?? "functions"
  const slot = params.get("venue")
    ? {
        venue: params.get("venue") ?? "",
        date: params.get("date") ?? today(),
        session: params.get("session") ?? "Evening",
      }
    : null
  useEffect(() => {
    if (slot && canManage) setEnquiry(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, canManage])
  const closeEnquiry = () => {
    setEnquiry(false)
    if (slot) setParams({}, { replace: true })
  }

  const fail = useCallback((e: unknown) => setError(serverError(e)), [])
  useEffect(() => {
    banquet.reminders(60).then((r) => setReminders(r.functions)).catch(fail)
    banquet.availability({ event_date: today() }).then((r) => setNoHalls(!r.venues.length)).catch(fail)
  }, [turn, fail])
  useEffect(() => {
    // an older answer must not land on a newer window
    let live = true
    listResource("Venue Booking", {
      fields: FIELDS,
      filters: [
        ["property", "=", getCurrentProperty()],
        ["event_date", ">=", span.from],
        ["event_date", "<=", span.to],
      ],
      orderBy: "event_date asc",
      limit: 1000,
    })
      .then((r) => live && setRows(r as unknown as FunctionRow[]))
      .catch((e) => live && fail(e))
    if (canBill)
      banquet
        .pipeline({ from_date: span.from, to_date: span.to })
        .then((p) => live && setPipeline(p))
        .catch((e) => live && fail(e))
    return () => {
      live = false
    }
  }, [span, turn, canBill, fail])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const found = (rows ?? []).filter(
      (r) =>
        (!statusFilter || (statusFilter === "awaiting" ? awaitingGuest(r) : r.status === statusFilter)) &&
        (!q || [r.customer_name, r.name, r.venue, r.company].some((v) => v?.toLowerCase().includes(q))),
    )
    return added ? [...found.filter((r) => r.name === added), ...found.filter((r) => r.name !== added)] : found
  }, [rows, query, statusFilter, added])

  const urgent = (reminders ?? []).filter((f) => f.alerts.some((a) => a.urgency === "high"))
  const owners = useMemo(
    () => [...new Set((rows ?? []).map((r) => r.sales_owner).filter((o): o is string => !!o && o !== userId))].sort(),
    [rows, userId],
  )

  const [bar, setBar] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setBar(document.getElementById(PAGE_ACTION_SLOT)), [])
  const buttons = (
    <>
      <Button variant="outline" onClick={() => navigate("/banquet-diary")}>
        <CalendarDays className="size-4" aria-hidden />
        {t("Diary")}
      </Button>
      {canManage && !noHalls && (
        <Button onClick={() => setEnquiry(true)}>
          <Plus className="size-4" aria-hidden />
          {t("New enquiry")}
        </Button>
      )}
    </>
  )

  return (
    <div className="space-y-5">
      <PageTitle>{t("Banquets")}</PageTitle>
      {bar ? createPortal(<span className="hidden sm:contents">{buttons}</span>, bar) : null}
      <div className="flex gap-2 sm:hidden">{buttons}</div>

      {error && <LoadFailedBanner error={error} onRetry={() => { setError(null); reload() }} />}

      {noHalls ? (
        <Card>
          <Empty>{t("No halls set up for this property yet - add one under Halls & Venues.")}</Empty>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <WaitingCard
              icon={AlertTriangle}
              tone="bg-amber-50 text-amber-800"
              title={t("Needs chasing{urgent}", { urgent: urgent.length ? ` (${urgent.length})` : "" })}
              empty={t("Nothing is waiting on you - every follow-up, hold and payment is current.")}
              rows={reminders?.map((f) => {
                const alerts = [...f.alerts].sort((a, b) => Number(b.urgency === "high") - Number(a.urgency === "high"))
                return {
                  key: f.function,
                  name: f.customer_name,
                  amount: inr(f.grand_total),
                  where: `${shortDay(f.event_date)} · ${hallOf(f.venue)}`,
                  note: alerts[0] ? (
                    <span className={alerts[0].urgency === "high" ? "text-amber-800" : undefined}>
                      {translate(alerts[0].message)}
                      {alerts.length > 1 ? ` ${t("+{n} more", { n: alerts.length - 1 })}` : ""}
                    </span>
                  ) : null,
                }
              })}
            />
            <WaitingCard
              icon={Hourglass}
              tone="bg-indigo-50 text-indigo-700"
              title={t("Awaiting guest response")}
              empty={t("No quote is waiting for an answer.")}
              rows={rows?.filter(awaitingGuest).map((r) => ({
                key: r.name,
                name: r.customer_name,
                amount: inr(r.grand_total),
                where: `${shortDay(r.event_date)} · ${hallOf(r.venue)}`,
                note: t("Quote sent {date}", { date: shortDay(r.quote_emailed_on || r.quote_sent_on) }),
              }))}
            />
            <WaitingCard
              icon={Wallet}
              tone="bg-rose-50 text-rose-700"
              title={t("Confirmed but unpaid")}
              total={pipeline && pipeline.totals.outstanding > 0 ? inr(pipeline.totals.outstanding) : undefined}
              empty={t("Every confirmed function is paid.")}
              rows={rows?.filter(unpaid).map((r) => ({
                key: r.name,
                name: r.customer_name,
                amount: inr(r.balance_due),
                where: `${shortDay(r.event_date)} · ${hallOf(r.venue)}`,
              }))}
            />
          </div>

          {pipeline && (
            <Card className="grid divide-zinc-200 max-sm:divide-y sm:grid-cols-3 sm:divide-x rtl:divide-x-reverse">
              <Figure
                title={t("Enquiries and tentative holds")}
                value={inr(pipeline.totals.pipeline_value)}
                note={pipeline.totals.weighted_value != null
                  ? t("{v} weighted", { v: inr(pipeline.totals.weighted_value) }) : undefined}
              />
              <Figure
                title={t("Confirmed")}
                value={inr(pipeline.totals.confirmed_value)}
                note={t("{n} functions on the books", { n: pipeline.totals.functions })}
              />
              <Figure
                title={t("Conversion")}
                value={pipeline.totals.conversion_rate === null ? "-" : `${pipeline.totals.conversion_rate}%`}
                note={t("Of everything decided")}
              />
            </Card>
          )}

          <div className="space-y-4">
            <nav aria-label={t("Banquets")} className="flex gap-1 overflow-x-auto border-b border-zinc-200">
              {VIEWS.filter(([id]) => id !== "months" || canBill).map(([id, label]) => (
                <Link
                  key={id}
                  to={id === "functions" ? "/banquet" : `/banquet?view=${id}`}
                  aria-current={view === id ? "page" : undefined}
                  className={cn(
                    "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
                    view === id
                      ? "border-brand-600 text-brand-700"
                      : "border-transparent text-zinc-500 hover:text-zinc-800",
                  )}
                >
                  {t(label)}
                </Link>
              ))}
            </nav>
            <ViewBody
              view={view}
              functions={
                <FunctionTable
                  rows={rows === null ? null : visible}
                  onFollowUp={canManage ? setFollowUp : undefined}
                  toolbar={
                    <>
                      <div className="relative max-sm:w-full">
                        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" aria-hidden />
                        <input
                          type="search"
                          className={inputCls + " ps-8 sm:!w-56"}
                          aria-label={t("Customer, company, hall…")}
                          placeholder={t("Customer, company, hall…")}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </div>
                      <select
                        className={inputCls + " !w-auto"}
                        aria-label={t("Status")}
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                      >
                        <option value="">{t("All statuses")}</option>
                        <option value="awaiting">{t("Awaiting guest response")}</option>
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{translate(s)}</option>
                        ))}
                      </select>
                      <WindowPicker span={span} onChange={setSpan} />
                    </>
                  }
                />
              }
              months={
                <>
                  <WindowPicker span={span} onChange={setSpan} />
                  <PipelineBoard data={pipeline} />
                </>
              }
              equipment={<EquipmentBoard onOpen={(fn) => navigate(pageOf(fn))} />}
            />
          </div>
        </>
      )}

      {enquiry && !noHalls && (
        <EnquirySheet
          slot={slot}
          owners={owners}
          onClose={closeEnquiry}
          onCreated={(fn, name, date) => {
            pushDone(t("Enquiry opened for {name}", { name }))
            setAdded(fn)
            setQuery("")
            setStatusFilter("")
            // a date outside the window would leave it off the list
            setSpan((s) => ({ from: date < s.from ? date : s.from, to: date > s.to ? date : s.to }))
            setEnquiry(false)
            setParams({}, { replace: true })
            reload()
          }}
        />
      )}
      {followUp && (
        <FollowUpSheet
          fn={followUp}
          onClose={() => setFollowUp(null)}
          onSaved={() => {
            setFollowUp(null)
            pushDone(t("Follow-up saved"))
            reload()
          }}
        />
      )}
    </div>
  )
}

function ViewBody({ view, ...views }: { view: View } & Record<View, ReactNode>) {
  return <div className="space-y-4">{views[view]}</div>
}

/** The days the list and the figures cover. */
function WindowPicker({ span, onChange }: {
  span: { from: string; to: string }
  onChange: (span: { from: string; to: string }) => void
}) {
  const { t } = useT()
  const start = salesWindow(today())
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm text-zinc-500">
      <input type="date" aria-label={t("From")} className={inputCls + " !w-auto text-zinc-900"} value={span.from}
        max={span.to} onChange={(e) => onChange({ ...span, from: e.target.value || start.from })} />
      <span className="rtl:-scale-x-100" aria-hidden>→</span>
      <input type="date" aria-label={t("To")} className={inputCls + " !w-auto text-zinc-900"} value={span.to}
        min={span.from} onChange={(e) => onChange({ ...span, to: e.target.value || start.to })} />
      {t("by event date")}
    </div>
  )
}

/* ── what is waiting ──────────────────────────────────────────────────── */

interface WaitingRow {
  key: string
  name: string
  amount: string
  where: string
  note?: ReactNode
}
const FEW = 3

/** One list of functions that wait on somebody, the first few in view. */
function WaitingCard({ icon: Icon, tone, title, total, empty, rows }: {
  icon: LucideIcon
  tone: string
  title: string
  total?: string
  empty: string
  rows: WaitingRow[] | undefined
}) {
  const { t, tn } = useT()
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows?.slice(0, FEW)
  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="flex items-center gap-2.5 px-4 py-3">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tone)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-zinc-900">{title}</h2>
          {rows ? (
            <p className="text-xs tabular-nums text-zinc-500">
              {[tn(rows.length, "{n} function", "{n} functions"), total].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
      </div>
      {!rows ? (
        <p className="px-4 pb-4 text-sm text-zinc-500">{t("Loading…")}</p>
      ) : !rows.length ? (
        <p className="px-4 pb-4 text-sm text-zinc-500">{empty}</p>
      ) : (
        <ul>
          {shown?.map((r) => (
            <li key={r.key} className="border-t border-zinc-100">
              <Link to={pageOf(r.key)}
                className="block px-4 py-2.5 text-sm hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium text-zinc-900">{r.name}</span>
                  <span className="shrink-0 tabular-nums text-zinc-700">{r.amount}</span>
                </span>
                <span className="block truncate text-xs text-zinc-500">{r.where}</span>
                {r.note && <span className="mt-0.5 block text-xs text-zinc-600">{r.note}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rows && rows.length > FEW && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all}
          className="mt-auto w-full border-t border-zinc-100 px-4 py-2 text-start text-sm font-medium text-brand-700 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600">
          {all ? t("Show less") : t("Show all {n}", { n: rows.length })}
        </button>
      )}
    </Card>
  )
}

function Figure({ title, value, note }: { title: string; value: string; note?: string }) {
  return (
    <div className="px-4 py-3">
      <h2 className="text-sm font-medium text-zinc-600">{title}</h2>
      <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-900">{value}</p>
      {note && <p className="mt-0.5 text-xs tabular-nums text-zinc-500">{note}</p>}
    </div>
  )
}

/* ── the functions ────────────────────────────────────────────────────── */

function FunctionTable({ rows, toolbar, onFollowUp }: {
  rows: FunctionRow[] | null
  toolbar: ReactNode
  onFollowUp?: (row: FunctionRow) => void
}) {
  const { t } = useT()
  const navigate = useNavigate()
  const wide = "hidden whitespace-nowrap @[42rem]:table-cell"
  const columns: Column<FunctionRow>[] = [
    {
      key: "customer_name", label: t("Customer"), className: "w-full max-w-0 min-w-28",
      render: (r) => (
        <>
          <Link to={pageOf(r.name)} onClick={(e) => e.stopPropagation()} title={t("Open the enquiry")}
            aria-label={`${t("Open the enquiry")}: ${r.customer_name}`}
            className="block truncate font-medium text-zinc-900 hover:text-brand-700 hover:underline">
            {r.customer_name}
          </Link>
          <span className="block truncate text-xs text-zinc-500">
            {[translate(r.event_type), r.company].filter(Boolean).join(" · ")}
          </span>
          <span className="block truncate text-xs text-zinc-500 @[42rem]:hidden">
            <span className="@[30rem]:hidden">{shortDay(r.event_date)} · </span>{hallOf(r.venue)}
          </span>
        </>
      ),
    },
    { key: "venue", label: t("Hall"), className: wide, value: (r) => hallOf(r.venue) },
    {
      key: "event_date", label: t("Date"), className: "hidden whitespace-nowrap @[30rem]:table-cell",
      render: (r) => (
        <>
          {shortDay(r.event_date)}
          {r.end_date && r.end_date !== r.event_date && (
            <span className="block text-xs text-zinc-500 @[52rem]:hidden">- {shortDay(r.end_date)}</span>
          )}
        </>
      ),
    },
    {
      key: "end_date", label: t("Ends"), className: "hidden whitespace-nowrap @[52rem]:table-cell", value: (r) => r.end_date || r.event_date,
      render: (r) => shortDay(r.end_date || r.event_date),
    },
    { key: "pax", label: t("Pax"), align: "right", className: wide, value: (r) => r.pax_guaranteed || r.attendees || null, render: (r) => r.pax_guaranteed || r.attendees || "-" },
    {
      key: "status", label: t("Status"), className: "whitespace-nowrap",
      render: (r) => (
        <>
          <StatusPill status={r.status} />
          <span className="block text-xs text-zinc-500">
            {awaitingGuest(r)
              ? t("Awaiting response")
              : r.contract_signed_on
                ? t("Signed {date}", { date: shortDay(r.contract_signed_on) })
                : r.status === "Confirmed"
                  ? t("Not signed")
                  : r.customer_confirm_outcome
                    ? translate(r.customer_confirm_outcome)
                    : null}
          </span>
        </>
      ),
    },
    { key: "grand_total", label: t("Value"), align: "right", className: wide, render: (r) => inr(r.grand_total) },
    {
      key: "balance_due", label: t("Outstanding"), align: "right", className: "hidden whitespace-nowrap sm:table-cell",
      // only what is sold owes money, as in the card above and the months
      value: (r) => (unpaid(r) ? r.balance_due : 0),
      render: (r) => (unpaid(r) ? <span className="font-medium">{inr(r.balance_due)}</span> : "-"),
    },
    ...(onFollowUp ? [{
      key: "follow_up", label: "", noSort: true, className: "whitespace-nowrap",
      render: (r: FunctionRow) =>
        r.status === "Enquiry" || r.status === "Tentative" ? (
          <button type="button" onClick={(e) => { e.stopPropagation(); onFollowUp(r) }}
            aria-label={`${t("Follow up")}: ${r.customer_name}`}
            className="rounded font-medium text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600">
            {t("Follow up")}
          </button>
        ) : null,
    } satisfies Column<FunctionRow>] : []),
    // off until picked under Columns, which also adds them to the export
    { key: "event_type", label: t("Type"), hidden: true, value: (r) => translate(r.event_type) },
    { key: "company", label: t("Company"), hidden: true },
    { key: "follow_up_date", label: t("Next follow-up"), hidden: true, render: (r) => shortDay(r.follow_up_date) },
    { key: "sales_owner", label: t("Sales owner"), hidden: true },
  ]
  return (
    <DataTable<FunctionRow>
      id="banquet.functions" exportName={`banquet-functions-${today()}`} plain selectable
      rows={rows ?? []} rowKey={(r) => r.name} columns={columns} toolbar={toolbar}
      onRowClick={(r) => navigate(pageOf(r.name))}
      empty={<span className="text-zinc-500">{rows === null ? t("Loading…") : t("No functions in this window.")}</span>}
    />
  )
}

/** When to speak to them next. Saved on the function, where its own page
 *  shows the same date. */
function FollowUpSheet({ fn, onClose, onSaved }: { fn: FunctionRow; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const [date, setDate] = useState(fn.follow_up_date && fn.follow_up_date > today() ? fn.follow_up_date : "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    setBusy(true)
    setError(null)
    try {
      await banquet.update(fn.name, { follow_up_date: date })
      onSaved()
    } catch (e) {
      setError(serverError(e))
      setBusy(false)
    }
  }
  return (
    <Sheet
      title={t("Follow up")}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{t("Cancel")}</Button>
          <Button disabled={busy || !date} onClick={save}>{t("Save")}</Button>
        </div>
      }
    >
      <ErrorNote error={error} />
      <div className="space-y-4">
        <div>
          <p className="font-medium text-zinc-900">{fn.customer_name}</p>
          <p className="text-sm text-zinc-500">
            {[translate(fn.event_type), shortDay(fn.event_date), hallOf(fn.venue)].join(" · ")}
          </p>
          {fn.customer_phone && (
            <a href={`tel:${fn.customer_phone}`} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
              <Phone className="size-4" aria-hidden />
              <span dir="ltr">{fn.customer_phone}</span>
            </a>
          )}
        </div>
        <Field label={t("Next follow-up")}
          hint={fn.follow_up_date ? t("Now set to {date}", { date: shortDay(fn.follow_up_date) }) : undefined}>
          <input type="date" className={inputCls} min={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  )
}

/* ── month by month ───────────────────────────────────────────────────── */

function PipelineBoard({ data }: { data: BanquetPipeline | null }) {
  const { t, tn } = useT()
  const [by, setBy] = useState<"by_event_type" | "by_venue" | "by_status">("by_event_type")
  if (!data) return <Empty>{t("Loading…")}</Empty>
  const cuts = [["by_event_type", "By event type"], ["by_venue", "By hall"], ["by_status", "By status"]] as const
  const peak = Math.max(1, ...data[by].map((r) => r.value))
  return (
    <>
      <section>
        <h2 className="mb-2 text-sm font-semibold text-zinc-700">{t("Where the months are landing")}</h2>
        {data.months.length === 0 ? (
          <Empty>{t("No functions in this window.")}</Empty>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.months.map((m) => (
              <li key={m.month} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-zinc-900">{monthName(m.month)}</span>
                  <span className="text-xs text-zinc-500">
                    {tn(m.count, "{n} function", "{n} functions")} · {t("{pax} pax", { pax: m.pax })}
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <dt className="text-xs text-zinc-500">{t("Value")}</dt>
                    <dd className="font-medium tabular-nums text-zinc-900">{inr(m.confirmed_value + m.pipeline_value)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-zinc-500">{t("Outstanding")}</dt>
                    <dd className="font-medium tabular-nums text-zinc-900">{m.outstanding > 0 ? inr(m.outstanding) : "-"}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs tabular-nums text-zinc-500">
                  {inr(m.confirmed_value)} {t("confirmed")}
                  {m.pipeline_value > 0 && <> + {inr(m.pipeline_value)} {t("in play")}</>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap gap-1 p-3 pb-0">
            {cuts.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={by === id} onClick={() => setBy(id)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand-600",
                  by === id ? "bg-brand-50 text-brand-700" : "text-zinc-600 hover:bg-zinc-100",
                )}>
                {t(label)}
              </button>
            ))}
          </div>
          <CardContent>
            {data[by].length === 0 ? (
              <Empty>{t("Nothing yet.")}</Empty>
            ) : (
              <ul className="space-y-2.5">
                {data[by].map((r) => (
                  <li key={r.key}>
                    <div className="flex justify-between gap-3 text-sm">
                      {by === "by_status" && (STATUSES as string[]).includes(r.key)
                        ? <StatusPill status={r.key as FunctionStatus} />
                        : <span className="truncate text-zinc-700">{by === "by_venue" ? hallOf(r.key) : translate(r.key)}</span>}
                      <span className="shrink-0 tabular-nums text-zinc-900">
                        {inr(r.value)} <span className="text-zinc-500">({r.count})</span>
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
                      <div className="h-full rounded-full bg-zinc-400" style={{ width: `${(r.value / peak) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("Why business went away")}</CardTitle>
          </CardHeader>
          <CardContent>
            {data.lost_reasons.length === 0 ? (
              <p className="text-sm text-zinc-500">{t("Nothing yet.")}</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {data.lost_reasons.map((r) => (
                  <li key={r.reason} className="flex justify-between gap-3">
                    <span className="text-zinc-700">{r.reason}</span>
                    <span className="tabular-nums text-zinc-500">{r.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

/* ── the new enquiry ──────────────────────────────────────────────────── */

function EnquirySheet({
  slot,
  owners,
  onClose,
  onCreated,
}: {
  /** A hall, day and session picked straight off the diary. */
  slot: { venue: string; date: string; session: string } | null
  /** Who else looks after functions here, besides the person signed in. */
  owners: string[]
  onClose: () => void
  onCreated: (fn: string, customer: string, date: string) => void
}) {
  const { t } = useT()
  const { user, userId } = useAuth()
  const [form, setForm] = useState({
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    company: "",
    event_type: "Wedding",
    event_date: slot?.date ?? today(),
    end_date: "",
    session: slot?.session ?? "Evening",
    start_time: "19:00",
    end_time: "23:00",
    attendees: "",
    venue: slot?.venue ?? "",
    source: "Phone",
    requirements: "",
    sales_owner: userId ?? "",
  })
  const [avail, setAvail] = useState<AvailabilityVenue[] | null>(null)
  const [companies, setCompanies] = useState<Row[]>([])
  const [templates, setTemplates] = useState<BanquetTemplate[]>([])
  const [template, setTemplate] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // what is missing shows under its field once they have tried to save
  const [tried, setTried] = useState(false)

  const set = (k: keyof typeof form, v: string) =>
    setForm((f) => ({ ...f, [k]: v }))

  const custom = form.session === "Custom Hours"
  // the window an availability check should ask about, and the times the
  // enquiry is saved with - the session owns both unless it's custom
  const [from, to] = custom
    ? [form.start_time, form.end_time]
    : (SESSION_HOURS[form.session] ?? ["", ""])

  useEffect(() => {
    listResource("Corporate Account", { fields: ["name", "company_name"], limit: 200 })
      .then(setCompanies)
      .catch(() => {})
    banquet.catalogue().then((c) => setTemplates(c.templates ?? [])).catch(() => {})
  }, [])

  // a template fills the form; anything typed afterwards still wins
  function pickTemplate(name: string) {
    setTemplate(name)
    const tpl = templates.find((x) => x.name === name)
    if (!tpl) return
    const s = tpl.setup
    setForm((f) => ({
      ...f,
      event_type: tpl.event_type || f.event_type,
      session: String(s.session || f.session),
      start_time: s.start_time ? String(s.start_time).slice(0, 5) : f.start_time,
      end_time: s.end_time ? String(s.end_time).slice(0, 5) : f.end_time,
      attendees: s.attendees ? String(s.attendees) : f.attendees,
      requirements: f.requirements || String(s.requirements ?? ""),
      venue: tpl.venue || f.venue,
    }))
  }

  // the halls free for these dates re-check themselves as the date, hours
  // and pax move - picking a booked hall shouldn't be possible by accident
  useEffect(() => {
    if (!form.event_date) return
    let live = true
    banquet
      .availability({
        event_date: form.event_date,
        end_date: form.end_date || null,
        start_time: from || null,
        end_time: to || null,
        pax: Number(form.attendees) || 0,
      })
      .then((r) => {
        if (!live) return
        setAvail(r.venues)
        // a hall that is taken on the new date is no longer their choice
        setForm((f) => (r.venues.some((v) => v.name === f.venue && v.available) ? f : { ...f, venue: "" }))
      })
      .catch((e) => live && setError(serverError(e)))
    return () => {
      live = false
    }
  }, [form.event_date, form.end_date, from, to, form.attendees])

  async function submit() {
    setTried(true)
    if (!form.customer_name.trim() || !form.venue) return
    setBusy(true)
    setError(null)
    try {
      const r = await banquet.createEnquiry({
        venue: form.venue,
        event_date: form.event_date,
        end_date: form.end_date || null,
        session: form.session,
        start_time: from || null,
        end_time: to || null,
        customer_name: form.customer_name,
        customer_phone: form.customer_phone || null,
        customer_email: form.customer_email || null,
        company: form.company || null,
        event_type: form.event_type,
        attendees: Number(form.attendees) || 0,
        source: form.source,
        requirements: form.requirements || null,
        template: template || null,
        sales_owner: form.sales_owner || null,
      })
      onCreated(r.function, form.customer_name.trim(), form.event_date)
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const chosen = avail?.find((v) => v.name === form.venue)

  return (
    <Sheet
      title={t("New function enquiry")}
      onClose={onClose}
      medium
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button disabled={busy} onClick={submit}>
            {t("Open the enquiry")}
          </Button>
        </div>
      }
    >
      <ErrorNote error={error} />
      <div className="space-y-5">
        {templates.length > 0 && (
          <Field
            label={t("Start from a template")}
            hint={t("Copies its lines, setup, notes and checklist tasks onto the new function.")}
          >
            <select className={inputCls} value={template} onChange={(e) => pickTemplate(e.target.value)}>
              <option value="">{t("No template")}</option>
              {templates.map((x) => (
                <option key={x.name} value={x.name}>{x.template_name}</option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Field label={t("Customer")} hint={form.customer_name.trim() || tried ? undefined : t("Whose function is this?")}>
              <input
                className={inputCls}
                autoFocus
                aria-invalid={tried && !form.customer_name.trim()}
                value={form.customer_name}
                onChange={(e) => set("customer_name", e.target.value)}
              />
            </Field>
            {tried && !form.customer_name.trim() && <Missing>{t("Whose function is this?")}</Missing>}
          </div>
          <Field label={t("Phone")}>
            <input type="tel" className={inputCls} value={form.customer_phone}
              onChange={(e) => set("customer_phone", e.target.value)} />
          </Field>
          <Field label={t("Email")}>
            <input type="email" className={inputCls} value={form.customer_email}
              onChange={(e) => set("customer_email", e.target.value)} />
          </Field>
          <Field
            label={t("Corporate Account")}
            hint={t("Set for corporate business - it also decides which folio the bill lands on.")}
          >
            <select className={inputCls} value={form.company} onChange={(e) => set("company", e.target.value)}>
              <option value="">{t("Not a corporate booking")}</option>
              {companies.map((c) => (
                <option key={c.name} value={c.name}>{String(c.company_name ?? c.name)}</option>
              ))}
            </select>
          </Field>
        </div>

        <div role="group" aria-label={t("Hall")}>
          <p className="text-xs font-medium text-zinc-500">{t("Hall")}</p>
          <p className="mb-2 text-xs text-zinc-500">{t("Which hall - free for these dates and hours")}</p>
          {avail === null ? (
            <p className="text-sm text-zinc-500">{t("Checking…")}</p>
          ) : avail.length === 0 ? (
            <p className="text-sm text-zinc-500">
              {t("No halls set up for this property yet - add one under Halls & Venues.")}
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {avail.map((v) => {
                const blocked = !v.available
                return (
                  <button
                    key={v.name}
                    type="button"
                    disabled={blocked}
                    aria-pressed={form.venue === v.name}
                    onClick={() => set("venue", v.name)}
                    className={
                      "rounded-lg border px-3 py-2 text-start text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 " +
                      (form.venue === v.name
                        ? "border-brand-600 bg-brand-50"
                        : blocked
                          ? "border-zinc-200 bg-zinc-50"
                          : "border-zinc-200 hover:bg-zinc-50")
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={blocked ? "text-zinc-500" : "font-medium text-zinc-900"}>{v.venue_name}</span>
                      <span className="tabular-nums text-zinc-600">{inr(v.base_price)}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">
                      {translate(v.venue_type)} · {t("seats {n}", { n: v.capacity })}
                      {v.hourly_rate ? translate(" · {v0}/hr", { v0: String(inr(v.hourly_rate)) }) : ""}
                    </div>
                    {blocked && (
                      <div className="mt-1 text-xs text-rose-700">
                        {t("Taken")}: {v.conflicts[0]?.customer_name}
                      </div>
                    )}
                    {!blocked && !v.fits && (
                      <div className="mt-1 text-xs text-amber-800">{t("Smaller than the pax count")}</div>
                    )}
                    {!blocked && v.conflicts.some((c) => c.kind === "tentative") && (
                      <div className="mt-1 text-xs text-amber-800">{t("Soft hold you can sell over")}</div>
                    )}
                  </button>
                )
              })}
            </div>
          )}
          {tried && !form.venue && <Missing>{t("Pick a hall.")}</Missing>}
          {chosen && (
            <p className="mt-2 text-xs text-zinc-500">
              {t("The hall's rack rental goes on as the first line - the number the conversation starts from.")}
            </p>
          )}
          {chosen?.under_minimum && (
            <p className="mt-1 text-xs text-amber-800">
              {t("{name} usually takes {min}+ - check the minimum spend applies.", {
                name: chosen.venue_name,
                min: chosen.min_capacity,
              })}
            </p>
          )}
        </div>

        <div className="grid items-start gap-3 sm:grid-cols-2">
          <Field label={t("Date")}>
            <input type="date" className={inputCls} min={today()} value={form.event_date}
              onChange={(e) => set("event_date", e.target.value)} />
          </Field>
          <Field label={t("End date")} hint={t("Blank for a single day")}>
            <input type="date" className={inputCls} min={form.event_date || today()} value={form.end_date}
              onChange={(e) => set("end_date", e.target.value)} />
          </Field>
          <Field label={t("Session")} hint={custom ? undefined : `${from}-${to}`}>
            <Select value={form.session} onChange={(v) => set("session", v)} options={SESSIONS} />
          </Field>
          {custom && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("From")}>
                <input type="time" className={inputCls} value={form.start_time}
                  onChange={(e) => set("start_time", e.target.value)} />
              </Field>
              <Field label={t("To")}>
                <input type="time" className={inputCls} value={form.end_time}
                  onChange={(e) => set("end_time", e.target.value)} />
              </Field>
            </div>
          )}
          <Field label={t("Event type")}>
            <Select value={form.event_type} onChange={(v) => set("event_type", v)} options={EVENT_TYPES} />
          </Field>
          <Field label={t("Expected pax")}>
            <input type="number" min={0} className={inputCls} value={form.attendees}
              onChange={(e) => set("attendees", e.target.value)} />
          </Field>
          <Field label={t("Sales owner")}>
            <select className={inputCls} value={form.sales_owner} onChange={(e) => set("sales_owner", e.target.value)}>
              <option value={userId ?? ""}>{user}</option>
              {owners.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label={t("Came from")}>
            <Select value={form.source} onChange={(v) => set("source", v)} options={SOURCES} />
          </Field>
        </div>

        <Field label={t("What they asked for")}>
          <textarea
            rows={3}
            className={inputCls}
            placeholder={t("300 pax sangeet, veg buffet, DJ till 1am, green room for the bride…")}
            value={form.requirements}
            onChange={(e) => set("requirements", e.target.value)}
          />
        </Field>
      </div>
    </Sheet>
  )
}

const Missing = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="mt-1 text-xs font-medium text-rose-700">{children}</p>
)

/* ── equipment calendar (#67) ─────────────────────────────────────────── */

/** Each item the hotel counts (units owned set in the catalogue), day by
 *  day: what confirmed and tentative functions have on it. A confirmed
 *  function can't take more than the hotel owns. */
function EquipmentBoard({ onOpen }: { onOpen: (fn: string) => void }) {
  const { t } = useT()
  const [start, setStart] = useState(today())
  const [data, setData] = useState<EquipmentCalendar | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    banquet.equipmentCalendar(start, 14).then(setData).catch((e) => setError(serverError(e)))
  }, [start])
  if (error) return <ErrorNote error={error} />
  if (!data) return <Empty>{t("Loading…")}</Empty>
  const days = data.items[0]?.days.map((d) => d.date) ?? []
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("Equipment calendar")}</CardTitle>
        <input type="date" aria-label={t("From")} className={inputCls + " !w-auto"}
          value={start} onChange={(e) => setStart(e.target.value || today())} />
      </CardHeader>
      <CardContent>
        {!data.items.length ? (
          <Empty>{t("No equipment is counted yet - set Units owned on a service in Menus & services.")}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-zinc-500">
                  <th className="py-2 pr-3 font-medium">{t("Item")}</th>
                  {days.map((d) => <th key={d} className="px-1 py-2 text-center font-medium tabular-nums">{d.slice(5)}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.items.map((it) => (
                  <tr key={it.item} className="border-b border-zinc-100">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{it.item_name}</div>
                      <div className="text-zinc-500">{t("{n} owned", { n: it.stock_qty })}</div>
                    </td>
                    {it.days.map((d) => {
                      const used = d.confirmed + d.tentative
                      return (
                        <td key={d.date} className="px-1 py-2 text-center">
                          {used ? (
                            <button
                              title={d.functions.map((f) => `${f.customer_name} (${translate(f.status)}) ×${f.qty}`).join("\n")}
                              onClick={() => d.functions[0] && onOpen(d.functions[0].function)}
                              className={"rounded px-1.5 py-0.5 tabular-nums " + (d.over
                                ? "bg-rose-100 text-rose-800"
                                : used > it.stock_qty ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-800")}
                            >{d.confirmed}{d.tentative ? `+${d.tentative}` : ""}</button>
                          ) : <span className="text-zinc-300">·</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-zinc-500">{t("Confirmed + tentative units booked each day. Amber: tentative holds would need more than you own.")}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
