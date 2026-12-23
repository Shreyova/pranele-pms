import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Link, useNavigate, useParams } from "react-router-dom"
import { ChevronDown, Ellipsis, Plus, Printer, Search } from "lucide-react"
import { call, getCurrentProperty } from "../lib/api"
import { listResource, serverError } from "../lib/resource"
import { Button } from "../components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { DataTable } from "../components/ui/data-table"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageBack, PageTitle } from "../components/ui/page-title"
import { PAGE_ACTION_SLOT } from "../components/ui/row-selection"
import { Sheet } from "../components/ui/sheet"
import { Badge } from "../components/ui/badge"
import { pushDone } from "../lib/notifications"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"
import { fmtMoney, loadLocale, taxLabel, useLocale } from "../lib/money"
import { useAuth } from "../lib/auth"
import { downloadCsv } from "../lib/csv"
import CityLedgerPayment from "./CityLedgerPayment"
import AllowanceRequests from "../components/AllowanceRequests"
import { serverLang, t as translate, useUILanguage } from "../lib/i18n"

// Accounts receivable: the company accounts the hotel bills on credit.
// /receivables lists them; /receivables/:account is one account - its bills,
// payments, and the finance actions (new invoice, payment, transfer,
// statement). Every number comes from kamra.ledger / kamra.receivables.

const FINANCE = ["Finance", "Hotel Admin", "System Manager", "Administrator"]

// what a direct invoice can bill (kamra.ledger.CHARGE_TYPE_TO_CODE, less
// the adjustments, the levy and the go-live opening balance)
const BILLABLE = [
  "Room", "Meal Plan", "Food & Beverage", "Minibar", "Laundry", "Spa",
  "Early Check-in", "Late Checkout", "Cleaning Fee", "Extra Guests",
  "Pet Charge", "Misc",
]

type AccountRow = {
  total_debit?: number
  total_credit?: number
  name: string
  company: string
  company_name: string
  account_number?: string
  contact_name?: string
  contact_email?: string
  contact_phone?: string
  balance: number
  credit_limit: number
  credit_days: number
  overdue: number
  unapplied_credit: number
  restricted: number
  restricted_reason?: string
  travel_agent?: number
  unbilled?: number
  /** payments an AI agent recorded that Finance still has to confirm */
  payments_to_confirm?: number
  last_payment_date?: string | null
  last_payment?: number | null
  not_due?: number; d1_30?: number; d31_60?: number; d61_90?: number; d90p?: number
}

// the work queues on top of the list: each is a filter over the same rows
const QUEUES = {
  all: { label: "All accounts", test: (_r: AccountRow) => true },
  overdue: { label: "Overdue", test: (r: AccountRow) => r.overdue > 0.005 },
  over_limit: { label: "Over credit limit", test: (r: AccountRow) => overLimit(r) },
  unbilled: { label: "In house, not billed", test: (r: AccountRow) => (r.unbilled ?? 0) > 0.005 },
  ahead: { label: "Paid ahead", test: (r: AccountRow) => r.unapplied_credit > 0.005 },
  // OTAs and travel agencies hold money the guest already paid them
  agents: { label: "OTAs and travel agents", test: (r: AccountRow) => !!r.travel_agent },
} as const
type Queue = keyof typeof QUEUES

/** Over the limit the way the night audit counts it: what the company owes
 *  plus what its stays in house are running up. */
function overLimit(r: AccountRow) {
  return r.credit_limit > 0 && r.balance + (r.unbilled ?? 0) > r.credit_limit
}

type HistoryRow = {
  name: string; posting_date: string; kind: string; folio?: string | null
  invoice_number?: string | null; guest_name?: string | null; reference?: string | null
  notes?: string | null; debit: number; credit: number; balance: number
  applied: { folio: string; invoice_number?: string | null; guest_name?: string | null; amount: number }[]
}

type GuestOwing = {
  folio: string; guest_name: string; balance: number; reservation: string
  status: string; check_in_date: string; check_out_date: string
}

type Summary = {
  to_bill: number; billed_pending: number; overdue: number
  received_this_month: number; deposits_held: number; guests_owing: GuestOwing[]
}

type OpenItem = {
  folio: string
  invoice_number?: string | null
  invoice_date: string
  due_date?: string
  days_overdue?: number
  guest_name?: string | null
  reservation?: string | null
  folio_type?: string | null
  billed: number
  paid: number
  outstanding: number
  disputed?: number
  dispute_note?: string | null
}

type Payment = {
  name: string
  posting_date: string
  received_on?: string | null
  credit: number
  debit: number
  reference?: string
  notes?: string
  reverses?: string | null
  reversed?: boolean
}

type PendingPayment = {
  name: string
  amount: number
  mode?: string
  reference?: string
  received_on?: string
  allocations?: string
  requested_by: string
  requested_on: string
  channel?: string
}

// a Finance step on the account that needs a note, a reason or a PIN
type Action =
  | { kind: "dispute"; item: OpenItem }
  | { kind: "writeoff"; item: OpenItem }
  | { kind: "reverse"; payment: Payment }
  | { kind: "confirm" | "reject"; request: PendingPayment }

type Account = {
  total_debit?: number
  total_credit?: number
  account: string
  company: string
  account_number?: string
  credit_limit: number
  account_credit_days: number
  use_default_credit_days: boolean
  credit_days: number
  billing_address?: string | null
  contact_email?: string | null
  restricted: boolean
  restricted_reason?: string | null
  travel_agent?: number
  balance: number
  in_house: number
  available_credit: number | null
  open_balance: number
  unapplied_credit: number
  overdue: number
  not_due: number
  d1_30: number
  d31_60: number
  d61_90: number
  d90p: number
  disputed?: number
  open_items: OpenItem[]
  // every bill on the account, paid ones included (newer servers)
  bills?: OpenItem[]
  payments: (Payment & {
    applied?: { folio: string; invoice_number?: string; guest_name?: string; amount: number }[]
    unapplied?: number
  })[]
  pending_payments: PendingPayment[]
  cashier_pin_required: boolean
  payment_pin_required?: boolean
}

/** Money with the minus in front: "-₹280", not "₹-280". */
const signed = (v: number) => (v < 0 ? `-${fmtMoney(-v)}` : fmtMoney(v))

const field = "w-full rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"

export default function Receivables() {
  const { account } = useParams()
  return account ? <AccountPage account={account} /> : <AccountList />
}

// ── list ────────────────────────────────────────────────────────────────────

function AccountList() {
  const language = useUILanguage()
  const navigate = useNavigate()
  const { roles } = useAuth()
  const canEdit = roles.some((r) => FINANCE.includes(r))
  const [rows, setRows] = useState<AccountRow[] | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [q, setQ] = useState("")
  const [queue, setQueue] = useState<Queue>("all")
  const [month, setMonth] = useState(lastMonth)
  const [failed, setFailed] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [setup, setSetup] = useState(false)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSlot(document.getElementById(PAGE_ACTION_SLOT)), [])

  const load = useCallback(() => {
    setFailed(null)
    call<{ accounts: AccountRow[]; summary?: Summary }>("kamra.receivables.ar_accounts", {
      property: getCurrentProperty(),
    })
      .then((r) => { setRows(r.accounts); setSummary(r.summary ?? null) })
      .catch((e) => setFailed(serverError(e)))
  }, [])
  useEffect(load, [load])

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (rows ?? []).filter((r) => QUEUES[queue].test(r) &&
      (!s || [r.company_name, r.company, r.account_number, r.contact_name, r.contact_email]
        .some((v) => (v ?? "").toLowerCase().includes(s))))
  }, [rows, q, queue])

  const tally = (k: Queue) => {
    const list = (rows ?? []).filter(QUEUES[k].test)
    const amount = k === "unbilled" ? list.reduce((a, r) => a + (r.unbilled ?? 0), 0)
      : k === "ahead" ? list.reduce((a, r) => a + r.unapplied_credit, 0)
      : k === "overdue" ? list.reduce((a, r) => a + r.overdue, 0)
      : list.reduce((a, r) => a + r.balance, 0)
    return { n: list.length, amount }
  }

  const sendBulk = async (kind: "statement" | "monthly", chosen: AccountRow[], clear: () => void) => {
    const what = kind === "monthly" ? translate("{m} bills", { m: month }) : translate("statements")
    if (!window.confirm(translate("Email {what} to {n} companies?", { what, n: chosen.length }))) return
    setBusy(true)
    setErr(null)
    try {
      const out = await call<{ queued: number; skipped: string[] }>("kamra.statements.email_statements_bulk", {
        property: getCurrentProperty(), accounts: JSON.stringify(chosen.map((r) => r.name)),
        kind, month: kind === "monthly" ? month : undefined, lang: serverLang(language),
      })
      setNotice(translate("Sending {what} to {n} companies. Each one is in the Activity log.", { what, n: out.queued })
        + (out.skipped.length ? " " + translate("Not sent, no billing email: {v0}", { v0: out.skipped.join(", ") }) : ""))
      clear()
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const money = (v?: number) => (v ? fmtMoney(v) : "-")
  // the older the money, the redder the cell
  const late = (v: number | undefined, wash: string) => v
    ? <span className={cn("rounded px-1.5 py-0.5", wash)}>{fmtMoney(v)}</span> : "-"
  const waiting = (rows ?? []).filter((r) => r.payments_to_confirm)
  const page = (name: string) => `/receivables/${encodeURIComponent(name)}`
  const WIDE = "hidden @[60rem]:table-cell"
  const AGE = "hidden whitespace-nowrap @[40rem]:table-cell"
  const newAccount = canEdit ? (
    <Button onClick={() => setSetup(true)}>
      <Plus className="size-4" aria-hidden />{translate("New company account")}
    </Button>
  ) : null

  return (
    <div className="w-full space-y-4">
      <PageTitle>{translate("Money owed to us")}</PageTitle>
      {slot ? createPortal(<span className="hidden sm:contents">{newAccount}</span>, slot) : null}
      {newAccount ? <div className="sm:hidden">{newAccount}</div> : null}
      {failed ? <LoadFailedBanner error={failed} onRetry={load} /> : null}
      {err ? <p role="alert" className="text-sm text-rose-600">{translate(err)}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{notice}</p> : null}

      {canEdit && waiting.length ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <h2 className="font-semibold">
            {translate("Payments to confirm")} · {waiting.reduce((a, r) => a + (r.payments_to_confirm ?? 0), 0)}
          </h2>
          <ul>
            {waiting.map((r) => (
              <li key={r.name} className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span>{r.company_name}{(r.payments_to_confirm ?? 0) > 1 ? ` · ${r.payments_to_confirm}` : ""}</span>
                <Button variant="outline" onClick={() => navigate(page(r.name))}>{translate("Review payment")}</Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {canEdit ? <WithheldTax /> : null}

      {rows ? <div className="flex items-center gap-2 overflow-x-auto sm:flex-wrap" role="group" aria-label={translate("Show")}>
        {(Object.keys(QUEUES) as Queue[]).map((k) => {
          const { n, amount } = tally(k)
          const on = queue === k
          if (!n && !on && k !== "all") return null
          const alarm = (k === "overdue" || k === "over_limit") && n > 0
          return (
            <button key={k} type="button" aria-pressed={on} onClick={() => setQueue(k)}
              className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm max-lg:min-h-11",
                on ? "border-brand-600 bg-brand-50 text-brand-700" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300")}>
              {translate(QUEUES[k].label)} <span className="text-zinc-500">{n}</span>
              <span className={cn("font-semibold tabular-nums", alarm && "text-rose-700")}>{fmtMoney(amount)}</span>
            </button>
          )
        })}
      </div> : null}

      <Card>
        <CardContent className="pt-4">
          {!rows ? (failed ? null : (
            <div className="space-y-3 py-2" role="status" aria-label={translate("Loading…")}>
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-8 animate-pulse rounded-lg bg-zinc-100" />)}
            </div>
          )) : (
          <DataTable<AccountRow> selectable plain
            id="receivables.accounts.v3" exportName="receivables" rows={shown} rowKey={(r) => r.name}
            onRowClick={(r) => navigate(page(r.name))}
            empty={rows.length ? translate("No account matches.") : translate("No company accounts yet. Open one, or check out a stay billed to a company on credit.")}
            toolbar={(
              <label className="relative w-full sm:max-w-sm">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
                <input type="search" className="h-9 w-full rounded-lg border border-zinc-300 ps-8 pe-3 text-sm max-lg:h-11"
                  aria-label={translate("Search company, account no. or contact")}
                  placeholder={translate("Search company, account no. or contact")}
                  value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            )}
            selectionBar={({ selected, selectAll, clear }) => (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm">
                <span className="font-medium text-brand-700">
                  {translate("{n} selected · {v0} owed", { n: selected.length, v0: fmtMoney(selected.reduce((a, r) => a + r.balance, 0)) })}
                </span>
                {selected.length < shown.length ? (
                  <Button variant="ghost" onClick={selectAll}>{translate("Select all {n}", { n: shown.length })}</Button>
                ) : null}
                <Button variant="ghost" onClick={clear}>{translate("Clear selection")}</Button>
                <span className="flex-1" />
                {canEdit ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white ps-2">
                      <input type="month" value={month} onChange={(e) => setMonth(e.target.value)}
                        aria-label={translate("Month")} className="bg-transparent text-sm outline-none" />
                      <Button variant="ghost" disabled={busy || !month}
                        onClick={() => void sendBulk("monthly", selected, clear)}>{translate("Send month-end bills")}</Button>
                    </span>
                    <Button variant="outline" disabled={busy}
                      onClick={() => void sendBulk("statement", selected, clear)}>{translate("Email statements")}</Button>
                  </>
                ) : null}
                <Button variant="outline" onClick={() => downloadCsv("receivables-selected",
                  [translate("Account"), translate("Company"), translate("Contact email"), translate("Not due"), "1-30", "31-60", "61-90", "90+", translate("Balance")],
                  selected.map((r) => [r.account_number ?? "", r.company_name, r.contact_email ?? "", r.not_due ?? 0, r.d1_30 ?? 0,
                    r.d31_60 ?? 0, r.d61_90 ?? 0, r.d90p ?? 0, r.balance]))}>
                  {translate("Export selected")}
                </Button>
              </div>
            )}
            columns={[
              { key: "company_name", label: translate("Company"), render: (r) => (<>
                <span className="flex flex-wrap items-center gap-1.5">
                  <Link className="font-medium hover:underline" to={page(r.name)}
                    onClick={(e) => e.stopPropagation()}>{r.company_name}</Link>
                  {overLimit(r) ? <Badge tone="rose">{translate("Over limit")}</Badge> : null}
                  {r.restricted ? <Badge tone="amber">{translate("Restricted")}</Badge> : null}
                  {r.travel_agent ? <Badge tone="sky">{translate("OTA / agent")}</Badge> : null}
                </span>
                <span className="block text-xs text-zinc-500 @[90rem]:hidden">{[r.account_number, r.contact_name].filter(Boolean).join(" · ")}</span>
              </>) },
              { key: "account_number", label: translate("Account"), className: "hidden @[90rem]:table-cell" },
              { key: "contact_email", label: translate("Contact email"), className: "hidden @[90rem]:table-cell", render: (r) => r.contact_email || "-" },
              { key: "credit_days", label: translate("Terms"), className: AGE,
                render: (r) => <span className="text-zinc-500">{translate("{n} days", { n: r.credit_days ?? 0 })}</span> },
              { key: "credit_limit", label: translate("Credit limit"), align: "right", className: WIDE, render: (r) => money(r.credit_limit) },
              { key: "unbilled", label: translate("In house, not billed"), align: "right", className: WIDE, render: (r) => money(r.unbilled) },
              { key: "not_due", label: translate("Not due"), align: "right", className: AGE, render: (r) => money(r.not_due) },
              { key: "d1_30", label: translate("1 to 30 late"), align: "right", className: AGE, render: (r) => late(r.d1_30, "bg-amber-50 text-amber-800") },
              { key: "d31_60", label: translate("31 to 60"), align: "right", className: AGE, render: (r) => late(r.d31_60, "bg-amber-200 text-amber-900") },
              { key: "d61_90", label: translate("61 to 90"), align: "right", className: AGE, render: (r) => late(r.d61_90, "bg-rose-50 text-rose-700") },
              { key: "d90p", label: "90+", align: "right", className: AGE, render: (r) => late(r.d90p, "bg-rose-200 text-rose-900") },
              { key: "balance", label: translate("Balance"), align: "right", render: (r) => (<>
                <span className="font-semibold">{signed(r.balance)}</span>
                {r.overdue > 0.005 ? (
                  <span className="block text-xs text-rose-700 @[40rem]:hidden">{translate("Overdue")} {fmtMoney(r.overdue)}</span>
                ) : null}
              </>) },
              { key: "last_payment_date", label: translate("Last paid"), align: "right", className: AGE, render: (r) => r.last_payment_date ? (
                <span className="text-zinc-500" title={fmtMoney(r.last_payment ?? 0)}>{shortDay(r.last_payment_date)}</span>) : "-" },
            ]}
          />
          )}
        </CardContent>
      </Card>
      {summary ? (
        <p className="text-xs text-zinc-500">
          {translate("{v0} received this month", { v0: fmtMoney(summary.received_this_month) })}
          {summary.deposits_held ? ` · ${translate("{v0} advances held", { v0: fmtMoney(summary.deposits_held) })}` : ""}
        </p>
      ) : null}

      {setup ? (
        <AccountSetup
          onClose={() => setSetup(false)}
          onSaved={(name) => navigate(`/receivables/${encodeURIComponent(name)}`)}
        />
      ) : null}
    </div>
  )
}

/** Last month as YYYY-MM: the month-end bill goes out after the month closes. */
function lastMonth() {
  const d = new Date()
  d.setDate(0)
  return d.toLocaleDateString("en-CA").slice(0, 7)
}

// ── one account ─────────────────────────────────────────────────────────────

function AccountPage({ account }: { account: string }) {
  const language = useUILanguage()
  const navigate = useNavigate()
  const { roles } = useAuth()
  const isFinance = roles.some((r) => FINANCE.includes(r))
  const [acc, setAcc] = useState<Account | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [month, setMonth] = useState(lastMonth)
  const [failed, setFailed] = useState<string | null>(null)
  const [preview, setPreview] = useState<null | "statement" | "monthly">(null)
  const [tab, setTab] = useState<"open" | "bills" | "payments" | "history">("open")
  const [sheet, setSheet] = useState<
    null | "setup" | "invoice" | "payment" | { pick: "transfer" | "writeoff" } | { view: string } | { transfer: OpenItem } | { action: Action }
  >(null)

  const [history, setHistory] = useState<HistoryRow[]>([])
  const load = useCallback(() => {
    setFailed(null)
    call<Account>("kamra.ledger.city_ledger_account", { account })
      .then(setAcc)
      .catch((e) => setFailed(serverError(e)))
    call<{ entries: HistoryRow[] }>("kamra.ledger.city_ledger_history", { account })
      .then((r) => setHistory(r.entries))
      .catch(() => setHistory([]))
  }, [account])
  useEffect(load, [load])

  const done = (msg: string) => {
    setSheet(null)
    setErr(null)
    pushDone(msg)
    load()
  }

  const emailMonthly = async (): Promise<boolean> => {
    try {
      const res = await call<{ sent_to: string[]; number: string }>("kamra.statements.email_monthly_bill", {
        account, month, lang: serverLang(language),
      })
      pushDone(translate("{v0} sent to {v1}", { v0: res.number, v1: res.sent_to.join(", ") }))
      return true
    } catch (e) {
      setErr(serverError(e))
      return false
    }
  }

  const emailStatement = async (): Promise<boolean> => {
    try {
      const res = await call<{ sent_to: string[] }>("kamra.statements.email_company_statement", {
        account, lang: serverLang(language),
      })
      pushDone(translate("Statement sent to {v0}", { v0: res.sent_to.join(", ") }))
      return true
    } catch (e) {
      setErr(serverError(e))
      return false
    }
  }

  if (!acc) {
    return (
      <div className="space-y-3">
        <PageBack to="/receivables">{translate("Money owed to us")}</PageBack>
        {failed ? <LoadFailedBanner error={failed} onRetry={load} /> : (
          <div className="space-y-3" role="status" aria-label={translate("Loading account…")}>
            {["h-10", "h-28", "h-48"].map((h) => <div key={h} className={cn("animate-pulse rounded-xl bg-zinc-100", h)} />)}
          </div>
        )}
      </div>
    )
  }

  const over = acc.available_credit != null && acc.available_credit < 0
  const open = acc.open_items
  return (
    <div className="w-full space-y-4">
      <PageBack to="/receivables">{translate("Money owed to us")}</PageBack>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            {acc.company}
            {over ? <Badge tone="rose">{translate("Over limit")}</Badge> : null}
            {acc.restricted ? <Badge tone="amber">{translate("Restricted")}</Badge> : null}
          </h1>
          <p className="text-sm text-zinc-500">
            {[acc.account_number, translate("Due {n} days after the invoice date", { n: acc.credit_days ?? 0 })].filter(Boolean).join(" · ")}
          </p>
        </div>
        {isFinance ? (
          <div className="flex flex-wrap items-start gap-2">
            <Button onClick={() => setSheet("payment")}>{translate("Record payment")}</Button>
            <Button variant="outline" disabled={acc.restricted} onClick={() => setSheet("invoice")}>{translate("New invoice")}</Button>
            <Button variant="outline" onClick={() => setPreview("statement")}>{translate("Statement")}</Button>
            <Menu label={translate("More")} trigger={<>{translate("More")}<ChevronDown className="size-4" aria-hidden /></>}
              items={[
                { label: translate("Month-end bill"), run: () => setPreview("monthly") },
                { label: translate("Transfer a bill"), run: () => setSheet({ pick: "transfer" }), off: !open.length },
                { label: translate("Write off"), run: () => setSheet({ pick: "writeoff" }), off: !open.length },
                { label: translate("Account setup"), run: () => setSheet("setup") },
              ]} />
          </div>
        ) : null}
      </div>
      {failed ? <LoadFailedBanner error={failed} onRetry={load} /> : null}
      {err ? <p role="alert" className="text-sm text-rose-600">{translate(err)}</p> : null}
      {acc.restricted ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          {translate("Restricted: no new bills go on this account.")}
          {acc.restricted_reason ? ` ${acc.restricted_reason}` : ""}
        </p>
      ) : null}

      <PaymentsToConfirm acc={acc} canDecide={isFinance} onDecide={(action) => setSheet({ action })} />

      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
          <div>
            <div className="text-xs text-zinc-500">{translate("Balance")}</div>
            <div className="text-3xl font-semibold tabular-nums">{signed(acc.balance)}</div>
          </div>
          <dl className="grid basis-full grid-cols-2 gap-x-6 gap-y-3 text-sm sm:flex-1 sm:basis-auto sm:grid-cols-3 xl:grid-cols-5">
            <Stat label={translate("Overdue")} value={fmtMoney(acc.overdue)} tone={acc.overdue > 0 ? "text-rose-700" : undefined} />
            {/* stays in house still running on the company's folio */}
            <Stat label={translate("In house, not billed")} value={fmtMoney(acc.in_house)} />
            <Stat label={translate("Credit limit")} value={acc.credit_limit > 0 ? fmtMoney(acc.credit_limit) : translate("No limit")} />
            <Stat label={translate("Credit available")}
              value={acc.available_credit == null ? translate("No limit") : signed(acc.available_credit)}
              tone={over ? "text-rose-700" : undefined} />
            <Stat label={translate("Unapplied credit")} value={fmtMoney(acc.unapplied_credit)} />
          </dl>
        </div>
        <AgingBar acc={acc} />
      </div>
      {/* write-offs waiting for a manager (kamra.receivables.write_off_ar_bill) */}
      <AllowanceRequests property={getCurrentProperty()} cityLedgerAccount={acc.account} onChanged={load} />
      {isFinance ? <WithheldTax account={acc.account} /> : null}

      <div role="tablist" aria-label={translate("Account activity")}
        className="inline-flex flex-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-sm">
        {([
          ["open", translate("Open bills · {n}", { n: acc.open_items.length })],
          ["bills", translate("All bills")],
          ["payments", translate("Payments")],
          ["history", translate("Account activity")],
        ] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-md px-3 py-1.5 ${tab === k ? "bg-white font-medium shadow-sm" : "text-zinc-600 hover:text-zinc-900"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "open" || tab === "bills" ? (
      <Card>
        <CardContent className="pt-4">
          <DataTable<OpenItem> selectable plain
            id="receivables.invoices" exportName={`${tab === "open" ? "open-bills" : "bills"}-${acc.company}`}
            rows={(tab === "open" ? open : (acc.bills ?? open)).slice().reverse()} rowKey={(it) => it.folio}
            onRowClick={(it) => setSheet({ view: it.folio })}
            empty={tab === "open" ? translate("No open bills. A payment now is kept as credit.") : translate("No invoices yet.")}
            columns={[
              { key: "invoice_number", label: translate("Invoice"), value: (it) => it.invoice_number || it.folio,
                render: (it) => (<>
                  <span className="whitespace-nowrap font-medium">{it.invoice_number || it.folio}</span>
                  {it.disputed ? <Badge tone="amber" className="ms-1.5">{translate("Disputed")}</Badge> : null}
                  {it.disputed && it.dispute_note ? <span className="block text-xs text-zinc-500">{it.dispute_note}</span> : null}
                </>) },
              { key: "guest_name", label: translate("For"), render: (it) => it.folio_type === "Account"
                ? <span className="text-zinc-500">{translate("Direct invoice")}</span>
                : <>{it.guest_name || "-"}{it.reservation ? <span className="block text-xs text-zinc-500">{it.reservation}</span> : null}</> },
              { key: "invoice_date", label: translate("Billed on"), className: "hidden whitespace-nowrap @[40rem]:table-cell", render: (it) => shortDay(it.invoice_date) },
              { key: "due_date", label: translate("Due"), className: "whitespace-nowrap", render: (it) => (<>
                {it.due_date ? shortDay(it.due_date) : "-"}
                {it.days_overdue ? (
                  <span className={cn("block text-xs font-medium", it.days_overdue > 30 ? "text-rose-700" : "text-amber-700")}>
                    {translate("{n} days late", { n: it.days_overdue })}</span>
                ) : null}
              </>) },
              { key: "billed", label: translate("Debit"), align: "right", className: "hidden @[40rem]:table-cell", render: (it) => fmtMoney(it.billed) },
              { key: "paid", label: translate("Credit"), align: "right", className: "hidden @[40rem]:table-cell", render: (it) => it.paid ? fmtMoney(it.paid) : "-" },
              { key: "outstanding", label: translate("Total Balance"), align: "right", render: (it) => it.outstanding > 0.005
                ? <span className="font-semibold">{fmtMoney(it.outstanding)}</span>
                : <Badge tone="green">{translate("Paid")}</Badge> },
              { key: "actions", label: "", noSort: true, align: "right", render: (it) => {
                const owes = it.outstanding > 0.005
                return (
                  <Menu small label={translate("Actions for {v0}", { v0: it.invoice_number || it.folio })}
                    trigger={<Ellipsis className="size-4" aria-hidden />}
                    items={[
                      ...(it.reservation
                        ? [{ label: translate("Open the stay's bill"), run: () => navigate(`/billing/${encodeURIComponent(it.folio)}`) }]
                        : [{ label: translate("View"), run: () => setSheet({ view: it.folio }) }]),
                      ...(isFinance ? [
                        { label: it.disputed ? translate("Clear the dispute") : translate("Dispute this bill"),
                          run: () => setSheet({ action: { kind: "dispute" as const, item: it } }) },
                        ...(owes ? [
                          { label: translate("Transfer"), run: () => setSheet({ transfer: it }) },
                          { label: translate("Write off"), run: () => setSheet({ action: { kind: "writeoff" as const, item: it } }) },
                        ] : []),
                      ] : []),
                    ]} />
                )
              } },
            ]}
          />
        </CardContent>
      </Card>
      ) : null}

      {tab === "payments" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{translate("Recent payments")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-zinc-100 text-sm">
              {acc.payments.map((p) => (
                <li key={p.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {shortDay(p.posting_date)} · {p.reference || "-"}
                    {p.received_on && p.received_on !== p.posting_date
                      ? <span className="ms-1 text-xs text-zinc-500">({translate("received {v0}", { v0: shortDay(p.received_on) })})</span>
                      : null}
                    {p.reversed ? <span className="ms-2 rounded bg-zinc-100 px-1.5 text-xs text-zinc-600">{translate("Reversed")}</span> : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`tabular-nums ${p.reverses ? "text-rose-700" : ""}`}>
                      {signed(p.reverses ? -(p.debit ?? 0) : p.credit)}
                    </span>
                    {isFinance && !p.reverses && !p.reversed && p.credit > 0 ? (
                      <Button variant="outline" onClick={() => setSheet({ action: { kind: "reverse", payment: p } })}>{translate("Reverse payment")}</Button>
                    ) : null}
                  </span>
                </li>
              ))}
              {!acc.payments?.length ? <li className="py-6 text-center text-zinc-400">{translate("No payments yet.")}</li> : null}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* every bill, credit note and payment on the account, newest first, with the balance after it */}
      {tab === "history" ? (
        <Card>
          <CardContent className="pt-4">
            <DataTable<HistoryRow> selectable plain
              id="receivables.history" exportName={`account-history-${acc.company}`}
              rows={history.slice().reverse()} rowKey={(h) => h.name}
              empty={translate("Nothing on the account yet.")}
              columns={[
                { key: "posting_date", label: translate("Date"), render: (h) => <span className="whitespace-nowrap">{shortDay(h.posting_date)}</span> },
                { key: "kind", label: translate("Entry"), value: (h) => translate(h.kind), render: (h) => translate(h.kind) },
                { key: "details", label: translate("Details"),
                  value: (h) => [h.invoice_number || h.folio || h.reference || h.notes || "",
                    ...h.applied.map((a) => `${a.invoice_number || a.folio} ${a.amount}`)].join("; "),
                  render: (h) => (<>
                    {h.folio ? (
                      <button type="button" className="hover:underline" onClick={() => setSheet({ view: h.folio! })}>
                        {h.invoice_number || h.folio}{h.guest_name ? ` · ${h.guest_name}` : ""}
                      </button>
                    ) : (h.reference || h.notes || "-")}
                    {/* a payment names the bills it cleared */}
                    {h.applied.map((a) => (
                      <button key={a.folio} type="button" onClick={() => setSheet({ view: a.folio })}
                        className="block text-xs text-zinc-500 hover:underline">
                        {a.invoice_number || a.folio}{a.guest_name ? ` · ${a.guest_name}` : ""} · {signed(a.amount)}
                      </button>
                    ))}
                  </>) },
                { key: "debit", label: translate("Debit"), align: "right", render: (h) => h.debit ? fmtMoney(h.debit) : "" },
                { key: "credit", label: translate("Credit"), align: "right", render: (h) => h.credit ? fmtMoney(h.credit) : "" },
                { key: "balance", label: translate("Total Balance"), align: "right", render: (h) => <span className="font-medium">{signed(h.balance)}</span> },
              ]}
            />
          </CardContent>
        </Card>
      ) : null}

      {preview ? (
        <DocumentPreview
          kind={preview} account={account} company={acc.company} lang={serverLang(language)}
          month={month} onMonth={setMonth}
          onClose={() => setPreview(null)}
          onEmail={() => preview === "monthly" ? emailMonthly() : emailStatement()}
        />
      ) : null}
      {sheet === "setup" ? (
        <AccountSetup acc={acc} onClose={() => setSheet(null)} onSaved={() => done(translate("Account saved."))} />
      ) : null}
      {sheet === "payment" ? (
        <CityLedgerPayment account={account} onClose={() => { setSheet(null); load() }} onPosted={load} />
      ) : null}
      {sheet === "invoice" ? (
        <NewInvoice
          acc={acc}
          onClose={() => setSheet(null)}
          onCreated={(inv) => done(translate("Invoice {v0} raised on the account.", { v0: inv }))}
        />
      ) : null}
      {sheet && typeof sheet === "object" && "pick" in sheet ? (
        <Sheet title={sheet.pick === "transfer" ? translate("Transfer a bill") : translate("Write off as bad debt")}
          description={translate("Pick the bill")} onClose={() => setSheet(null)}>
          <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 text-sm">
            {open.map((it) => (
              <li key={it.folio}>
                <button type="button" className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-zinc-50"
                  onClick={() => setSheet(sheet.pick === "transfer" ? { transfer: it } : { action: { kind: "writeoff", item: it } })}>
                  <span>
                    <span className="font-medium">{it.invoice_number || it.folio}</span>
                    <span className="block text-xs text-zinc-500">{[it.guest_name, shortDay(it.invoice_date)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{fmtMoney(it.outstanding)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}
      {sheet && typeof sheet === "object" && "view" in sheet ? (
        <InvoiceView folio={sheet.view} company={acc.company} onClose={() => setSheet(null)} />
      ) : null}
      {sheet && typeof sheet === "object" && "transfer" in sheet ? (
        <TransferInvoice
          acc={acc}
          item={sheet.transfer}
          onClose={() => setSheet(null)}
          onDone={(to) => done(translate("Bill moved to {v0}.", { v0: to }))}
        />
      ) : null}
      {sheet && typeof sheet === "object" && "action" in sheet ? (
        <AccountAction acc={acc} action={sheet.action} onClose={() => setSheet(null)} onDone={done} />
      ) : null}
    </div>
  )
}

// dispute a bill, reverse a payment, confirm or reject an agent's payment
function AccountAction(props: { acc: Account; action: Action; onClose: () => void; onDone: (msg: string) => void }) {
  useUILanguage()
  const a = props.action
  const [note, setNote] = useState(a.kind === "dispute" ? a.item.dispute_note || "" : "")
  const [code, setCode] = useState(a.kind === "writeoff" ? "ADJ-BADDEBT" : "REV-BOUNCE")
  const [amount, setAmount] = useState(a.kind === "writeoff" ? String(a.item.outstanding) : "")
  const [codes, setCodes] = useState<{ name: string; description: string }[]>([])
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const clearing = a.kind === "dispute" && !!a.item.disputed
  // a write-off above the approval line is signed with the manager's PIN,
  // so the field is always there; the server says when it is needed
  const askPin = a.kind === "confirm" || a.kind === "writeoff" || (a.kind === "reverse" && props.acc.cashier_pin_required)
  const pinOptional = a.kind === "writeoff"

  useEffect(() => {
    if (a.kind !== "reverse" && a.kind !== "writeoff") return
    call<{ name: string; description: string }[]>("kamra.ledger.list_reason_codes", {
      category: a.kind === "writeoff" ? "Adjust" : "Payment Reversal",
    })
      .then(setCodes)
      .catch(() => setCodes([]))
  }, [a.kind])

  const title = a.kind === "dispute" ? (clearing ? translate("Clear the dispute") : translate("Dispute this bill"))
    : a.kind === "writeoff" ? translate("Write off as bad debt")
    : a.kind === "reverse" ? translate("Reverse payment")
      : a.kind === "confirm" ? translate("Confirm payment") : translate("Reject payment")

  const summary = a.kind === "dispute" || a.kind === "writeoff" ? `${a.item.invoice_number || a.item.folio} · ${fmtMoney(a.item.outstanding)}`
    : a.kind === "reverse" ? `${a.payment.reference || a.payment.name} · ${fmtMoney(a.payment.credit)}`
      : `${fmtMoney(a.request.amount)} · ${translate(a.request.mode || "Bank Transfer")}${a.request.reference ? ` · ${a.request.reference}` : ""}`

  const plan: { folio: string; amount: number }[] =
    a.kind === "confirm" || a.kind === "reject" ? JSON.parse(a.request.allocations || "[]") : []

  const needsNote = (a.kind === "dispute" && !clearing) || a.kind === "reject"
  const woAmount = Number(amount)
  const ready = !busy && (!needsNote || note.trim()) && (!askPin || pinOptional || pin) && (a.kind !== "reverse" || code)
    && (a.kind !== "writeoff" || (woAmount > 0 && woAmount <= a.item.outstanding + 0.005 && (code || note.trim())))

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      if (a.kind === "dispute") {
        await call("kamra.ledger.set_city_ledger_dispute", {
          account: props.acc.account, folio: a.item.folio, disputed: clearing ? 0 : 1, note: note.trim(),
        })
        props.onDone(clearing ? translate("Dispute cleared.") : translate("Bill marked as disputed. Reminders pause for it."))
      } else if (a.kind === "writeoff") {
        const out = await call<{ pending?: boolean }>("kamra.receivables.write_off_ar_bill", {
          account: props.acc.account, folio: a.item.folio, amount: woAmount,
          reason_code: code || undefined, reason: note.trim(), pin: pin || undefined,
        })
        props.onDone(out.pending
          ? translate("Write-off sent for a manager's approval. The bill stays as it is until then.")
          : translate("Written off. The bill and aging are updated."))
      } else if (a.kind === "reverse") {
        const out = await call<{ balance: number }>("kamra.ledger.reverse_city_ledger_payment", {
          payment: a.payment.name, reason_code: code, reason: note.trim() || undefined, pin: pin || undefined,
        })
        props.onDone(translate("Payment reversed. Account balance is now {v0}.", { v0: fmtMoney(out.balance) }))
      } else {
        await call("kamra.ledger.decide_city_ledger_payment", {
          request: a.request.name, approve: a.kind === "confirm" ? 1 : 0, note: note.trim(), pin: pin || undefined,
        })
        props.onDone(a.kind === "confirm" ? translate("Payment confirmed and posted.") : translate("Payment rejected."))
      }
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={title}
      description={summary}
      onClose={props.onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={props.onClose}>{translate("Cancel")}</Button>
          <Button disabled={!ready} onClick={() => void submit()}>{busy ? translate("Saving…") : title}</Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        {err ? <p className="text-rose-600">{translate(err)}</p> : null}
        {a.kind === "reverse" ? (
          <p className="text-zinc-600">{translate("The bills this payment cleared are owed again, and any credit it left on the account is taken back.")}</p>
        ) : null}
        {a.kind === "writeoff" ? (
          <>
            <p className="text-zinc-600">{translate("The amount comes off the bill and the account as bad debt. Above the approval line a manager approves it first.")}</p>
            <label className="block">
              <span className="mb-1 block text-zinc-500">{translate("Amount")}</span>
              <input type="number" min="0" step="0.01" max={a.item.outstanding} className={field}
                value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
          </>
        ) : null}
        {a.kind === "dispute" && !clearing ? (
          <p className="text-zinc-600">{translate("A disputed bill stays on the account and in aging. It gets no payment reminders and does not count towards the overdue credit block.")}</p>
        ) : null}
        {plan.length ? (
          <ul className="rounded-lg border border-zinc-200 px-3 py-2">
            {plan.map((row) => (
              <li key={row.folio} className="flex justify-between">
                <span>{props.acc.open_items.find((it) => it.folio === row.folio)?.invoice_number || row.folio}</span>
                <span className="tabular-nums">{fmtMoney(row.amount)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {a.kind === "reverse" || a.kind === "writeoff" ? (
          <label className="block">
            <span className="mb-1 block text-zinc-500">{translate("Reason")}</span>
            <select className={field} value={code} onChange={(e) => setCode(e.target.value)}>
              {(codes.length ? codes : a.kind === "writeoff"
                ? [{ name: "ADJ-BADDEBT", description: "Bad debt - the company will not pay" }]
                : [{ name: "REV-BOUNCE", description: "Cheque bounced" }]).map((c) => (
                <option key={c.name} value={c.name}>{translate(c.description)}</option>
              ))}
            </select>
          </label>
        ) : null}
        {a.kind !== "confirm" && !clearing ? (
          <label className="block">
            <span className="mb-1 block text-zinc-500">{needsNote ? translate("Reason") : translate("Note (optional)")}</span>
            <textarea className={field} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        ) : null}
        {askPin ? (
          <label className="block">
            <span className="mb-1 block text-zinc-500">{pinOptional ? translate("Your PIN (if asked)") : translate("Your cashier PIN")}</span>
            <input type="password" inputMode="numeric" autoComplete="off" className={field}
              value={pin} onChange={(e) => setPin(e.target.value)} />
          </label>
        ) : null}
      </div>
    </Sheet>
  )
}

/** How old what the company owes is: one bar, green to red. */
function AgingBar({ acc }: { acc: Account }) {
  useUILanguage()
  const parts = [
    { k: "Not due", v: acc.not_due, cls: "bg-emerald-600" },
    { k: "1 to 30 late", v: acc.d1_30, cls: "bg-amber-400" },
    { k: "31 to 60 late", v: acc.d31_60, cls: "bg-orange-500" },
    { k: "61 to 90 late", v: acc.d61_90, cls: "bg-rose-500" },
    { k: "90+ late", v: acc.d90p, cls: "bg-rose-800" },
  ]
  const total = parts.reduce((a, p) => a + Math.max(0, p.v), 0)
  if (total < 0.005) return null
  return (
    <div className="mt-4 border-t border-zinc-100 pt-3">
      <div className="text-xs text-zinc-500">{translate("Age of what is owed")}</div>
      <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden>
        {parts.map((p) => p.v > 0 ? <div key={p.k} className={p.cls} style={{ width: `${(p.v / total) * 100}%` }} /> : null)}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
        {parts.filter((p) => p.v > 0.005).map((p) => (
          <li key={p.k} className="inline-flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${p.cls}`} aria-hidden />
            <b className="tabular-nums text-zinc-800">{fmtMoney(p.v)}</b> {translate(p.k)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The statement or month-end bill as the company will get it: a preview,
 *  then print (or Save as PDF from the print dialog) or email. */
function DocumentPreview(props: {
  kind: "statement" | "monthly"; account: string; company: string; lang: string
  month: string; onMonth: (m: string) => void; onClose: () => void; onEmail: () => Promise<boolean>
}) {
  useUILanguage()
  const [html, setHtml] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    let stale = false
    setHtml(null)
    setErr(null)
    if (props.kind === "monthly" && !props.month) return
    call<{ content: string }>(
      props.kind === "monthly" ? "kamra.statements.company_monthly_bill" : "kamra.statements.company_statement",
      { account: props.account, format: "html", lang: props.lang, ...(props.kind === "monthly" ? { month: props.month } : {}) },
    ).then((r) => { if (!stale) setHtml(r.content) }).catch((e) => { if (!stale) setErr(serverError(e)) })
    return () => { stale = true }
  }, [props.kind, props.account, props.lang, props.month])

  return (
    <Sheet
      wide
      title={props.kind === "monthly" ? translate("Month-end bill") : translate("Statement")}
      description={props.company}
      onClose={props.onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={!html} onClick={() => frame.current?.contentWindow?.print()}>
            <Printer className="size-4" />{translate("Print or save PDF")}
          </Button>
          <Button disabled={!html || busy} onClick={async () => {
            setBusy(true)
            try {
              if (await props.onEmail()) props.onClose()
              else setErr(translate("Not sent. The reason is on the page behind this one."))
            } finally { setBusy(false) }
          }}>
            {busy ? translate("Sending…") : translate("Email to the billing contact")}
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        {props.kind === "monthly" ? (
          <label className="flex items-center gap-2 text-zinc-600">
            {translate("Month")}
            <input type="month" value={props.month} onChange={(e) => props.onMonth(e.target.value)}
              className="rounded-lg border border-zinc-300 px-2 py-1" />
          </label>
        ) : null}
        {err ? <p className="text-rose-600">{translate(err)}</p> : null}
        {!html && !err ? <p className="text-zinc-400">{translate("Loading…")}</p> : null}
        {html ? (
          // sandboxed: no scripts run. Never add allow-scripts while
          // allow-same-origin is set: together they let the page reach the desk
          <iframe ref={frame} title={translate("Preview")} srcDoc={html} sandbox="allow-modals allow-same-origin"
            className="h-[65vh] w-full rounded-lg border border-zinc-200 bg-white" />
        ) : null}
      </div>
    </Sheet>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className={cn("font-semibold tabular-nums", tone)}>{value}</dd>
    </div>
  )
}

/** A button that opens a short list of actions. It floats over the page, so
 *  a table that scrolls sideways does not cut it off. */
function Menu({ label, trigger, items, small = false }: {
  label: string; trigger: ReactNode; small?: boolean
  items: { label: string; run: () => void; off?: boolean }[]
}) {
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const WIDTH = 224
  const close = () => { setAt(null); button.current?.focus() }
  const toggle = () => {
    if (at) return setAt(null)
    const r = button.current!.getBoundingClientRect()
    const rtl = getComputedStyle(button.current!).direction === "rtl"
    const left = Math.min(Math.max(rtl ? r.left : r.right - WIDTH, 8), window.innerWidth - WIDTH - 8)
    const height = items.length * 36 + 10
    setAt({ left, top: r.bottom + 4 + height > window.innerHeight ? Math.max(r.top - height - 4, 8) : r.bottom + 4 })
  }
  useEffect(() => {
    if (!at) return
    list.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus()
    const shut = () => setAt(null)
    window.addEventListener("scroll", shut, true)
    window.addEventListener("resize", shut)
    return () => { window.removeEventListener("scroll", shut, true); window.removeEventListener("resize", shut) }
  }, [at])
  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => {
      if (!at) return
      if (e.key === "Escape") { e.stopPropagation(); close() }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        const all = [...(list.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])]
        const i = all.indexOf(document.activeElement as HTMLButtonElement) + (e.key === "ArrowDown" ? 1 : -1)
        all[(i + all.length) % all.length]?.focus()
      }
    }}>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={!!at} aria-label={small ? label : undefined}
        title={small ? label : undefined} onClick={toggle}
        className={small
          ? "grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 max-lg:size-11"
          : "inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium hover:bg-zinc-50"}>
        {trigger}
      </button>
      {at ? createPortal(
        <>
          <div className="fixed inset-0 z-40" aria-hidden onClick={(e) => { e.stopPropagation(); setAt(null) }} />
          <div ref={list} role="menu" aria-label={label} style={{ top: at.top, left: at.left, width: WIDTH }}
            className="fixed z-50 rounded-lg border border-zinc-200 bg-white py-1 text-start shadow-lg">
            {items.map((it) => (
              <button key={it.label} type="button" role="menuitem" disabled={it.off}
                className="block w-full px-3 py-2 text-start text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                onClick={(e) => { e.stopPropagation(); setAt(null); it.run() }}>
                {it.label}
              </button>
            ))}
          </div>
        </>, document.body) : null}
    </span>
  )
}

/** Payments an AI agent recorded. Nothing changes until Finance confirms. */
function PaymentsToConfirm({ acc, canDecide, onDecide }: {
  acc: Account; canDecide: boolean
  onDecide: (action: { kind: "confirm" | "reject"; request: NonNullable<Account["pending_payments"]>[number] }) => void
}) {
  if (!acc.pending_payments?.length) return null
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <h2 className="font-semibold">{translate("Payments to confirm")} · {acc.pending_payments.length}</h2>
      <p className="text-xs">{translate("Recorded by an AI agent. They change nothing on the account until Finance confirms them with a PIN.")}</p>
      <ul>
        {acc.pending_payments.map((r) => (
          <li key={r.name} className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              <b className="tabular-nums">{fmtMoney(r.amount)}</b> · {translate(r.mode || "Bank Transfer")}
              {r.reference ? ` · ${r.reference}` : ""}
              <span className="block text-xs">
                {translate("Received {v0}, recorded by {v1}", { v0: r.received_on ? shortDay(r.received_on) : "-", v1: r.requested_by })}
                {r.channel ? ` (${r.channel})` : ""}
              </span>
            </span>
            {canDecide ? (
              <span className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => onDecide({ kind: "reject", request: r })}>{translate("Reject payment")}</Button>
                <Button onClick={() => onDecide({ kind: "confirm", request: r })}>{translate("Confirm payment")}</Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
// ── account setup ───────────────────────────────────────────────────────────

function AccountSetup(props: { acc?: Account; onClose: () => void; onSaved: (account: string) => void }) {
  useUILanguage()
  const a = props.acc
  const [companies, setCompanies] = useState<{ name: string; company_name: string }[]>([])
  const [company, setCompany] = useState(a?.company ?? "")
  const [number, setNumber] = useState(a?.account_number ?? "")
  const [limit, setLimit] = useState(a ? String(a.credit_limit || "") : "")
  const [useDefault, setUseDefault] = useState(a ? a.use_default_credit_days : true)
  const [days, setDays] = useState(a ? String(a.account_credit_days ?? 0) : "30")
  const [address, setAddress] = useState(a?.billing_address ?? "")
  const [restricted, setRestricted] = useState(!!a?.restricted)
  const [reason, setReason] = useState(a?.restricted_reason ?? "")
  const [agent, setAgent] = useState(!!a?.travel_agent)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (a) return
    listResource("Corporate Account", {
      fields: ["name", "company_name"], filters: [["disabled", "=", 0]],
      orderBy: "company_name asc", limit: 500,
    })
      .then((r) => setCompanies(r as unknown as { name: string; company_name: string }[]))
      .catch((e) => setErr(serverError(e)))
  }, [a])

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const out = await call<{ account: string }>("kamra.receivables.save_ar_account", {
        property: getCurrentProperty(),
        company,
        account: a?.account,
        account_number: number.trim() || undefined,
        credit_limit: Number(limit) || 0,
        use_default_credit_days: useDefault ? 1 : 0,
        credit_days: Number(days) || 0,
        billing_address: address.trim() || undefined,
        restricted: restricted ? 1 : 0,
        restricted_reason: restricted ? reason.trim() : undefined,
        travel_agent: agent ? 1 : 0,
      })
      props.onSaved(out.account)
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={a ? translate("Account setup") : translate("New company account")}
      description={a ? a.company : translate("Bill a company on credit")}
      onClose={props.onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={props.onClose}>{translate("Cancel")}</Button>
          <Button disabled={busy || !company || (restricted && !reason.trim())} onClick={() => void save()}>
            {busy ? translate("Saving…") : translate("Save")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {err ? <p className="text-rose-600">{translate(err)}</p> : null}
        {!a ? (
          <label className="block">
            <span className="mb-1 block text-zinc-500">{translate("Company")}</span>
            <select className={field} value={company} onChange={(e) => setCompany(e.target.value)} autoFocus>
              <option value="">{translate("Pick a company…")}</option>
              {companies.map((c) => <option key={c.name} value={c.name}>{c.company_name || c.name}</option>)}
            </select>
            <span className="mt-1 block text-xs text-zinc-400">
              {translate("Not listed? Add it under Companies first. Opening an account puts the company on credit.")}
            </span>
          </label>
        ) : null}
        <label className="block">
          <span className="mb-1 block text-zinc-500">{translate("Account number")}</span>
          <input className={field} value={number} maxLength={40} placeholder={translate("Leave blank to number it for you")}
            onChange={(e) => setNumber(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-zinc-500">{translate("Credit limit")}</span>
          <input className={field} type="number" min="0" step="0.01" inputMode="decimal" value={limit}
            placeholder={translate("0 = no limit")} onChange={(e) => setLimit(e.target.value)} />
        </label>
        <div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={useDefault} onChange={(e) => setUseDefault(e.target.checked)} />
            {translate("Use the property's payment terms")}
          </label>
          {!useDefault ? (
            <label className="mt-2 block">
              <span className="mb-1 block text-zinc-500">{translate("Days to pay after the invoice date")}</span>
              <input className={field} type="number" min="0" step="1" value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
          ) : null}
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={agent} onChange={(e) => setAgent(e.target.checked)} />
          <span>{translate("OTA or travel agency")}
            <span className="block text-xs text-zinc-400">{translate("The guest paid it already: what it owes here is that money, still to be paid out to the hotel.")}</span>
          </span>
        </label>
        {a ? (
          <p>
            <span className="mb-1 block text-zinc-500">{translate("Contact email")}</span>
            <span className="font-medium">{a.contact_email || translate("None yet. Statements can't be emailed.")}</span>
            <Link to="/companies" className="ms-2 text-brand-700 hover:underline">{translate("Change in Companies")}</Link>
          </p>
        ) : null}
        <label className="block">
          <span className="mb-1 block text-zinc-500">{translate("Billing address")}</span>
          <textarea className={field} rows={3} value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <div className="rounded-lg border border-zinc-200 p-3">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={restricted} onChange={(e) => setRestricted(e.target.checked)} />
            {translate("Restricted: take no new bills")}
          </label>
          {restricted ? (
            <input className={`${field} mt-2`} value={reason} maxLength={140}
              placeholder={translate("Why (shown to whoever tries to bill it)")}
              onChange={(e) => setReason(e.target.value)} />
          ) : null}
          <p className="mt-1 text-xs text-zinc-400">{translate("Payments and statements keep working while it is restricted.")}</p>
        </div>
      </div>
    </Sheet>
  )
}

// ── new invoice ─────────────────────────────────────────────────────────────

type Line = { charge_type: string; description: string; amount: string; qty: string; gst_rate: number }

function NewInvoice(props: { acc: Account; onClose: () => void; onCreated: (invoice: string) => void }) {
  useUILanguage()
  const loc = useLocale()
  const [codes, setCodes] = useState<Record<string, string>>({})
  const [lines, setLines] = useState<Line[]>([])
  const [reference, setReference] = useState("")
  const [override, setOverride] = useState("")
  const [needsOverride, setNeedsOverride] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    void loadLocale().then((l) =>
      setLines([{ charge_type: "Misc", description: "", amount: "", qty: "1", gst_rate: l.tax_rates[0] ?? 0 }]))
    listResource("Transaction Code", {
      fields: ["code", "description", "charge_type"],
      filters: [["charge_type", "in", BILLABLE.join(",")]], limit: 200, orderBy: "code asc",
    })
      .then((rows) => {
        const m: Record<string, string> = {}
        for (const r of rows) if (!m[String(r.charge_type)]) m[String(r.charge_type)] = `${r.code} · ${r.description}`
        setCodes(m)
      })
      .catch(() => undefined)
  }, [])

  // the server taxes food & beverage at the hotel's rate whatever is picked
  const fnbRate = (l: Line) => {
    const text = `${l.charge_type} ${l.description}`.toLowerCase()
    return loc.fnb_tax_rate != null && (loc.fnb_charge_words ?? []).some((w) => text.includes(w))
      ? Number(loc.fnb_tax_rate) : null
  }
  const rateOf = (l: Line) => fnbRate(l) ?? l.gst_rate
  const net = (l: Line) => Math.round((Number(l.amount) || 0) * (Number(l.qty) || 0) * 100) / 100
  const subtotal = lines.reduce((s, l) => s + net(l), 0)
  const tax = lines.reduce((s, l) => s + Math.round(net(l) * rateOf(l)) / 100, 0)

  const set = (i: number, patch: Partial<Line>) =>
    setLines((cur) => cur.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  const problem = !lines.length ? "Add a line."
    : lines.some((l) => !l.description.trim()) ? "Every line needs a description."
    : lines.some((l) => !(Number(l.amount) > 0)) ? "Every line needs a price above zero."
    : lines.some((l) => !(Number(l.qty) >= 1) || !Number.isInteger(Number(l.qty))) ? "Quantity is a whole number, 1 or more."
    : null

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const out = await call<{ invoice_number: string; credit?: { warning?: string } }>(
        "kamra.receivables.create_ar_invoice", {
          account: props.acc.account,
          lines: JSON.stringify(lines.map((l) => ({
            charge_type: l.charge_type, description: l.description.trim(),
            amount: Number(l.amount), qty: Number(l.qty), gst_rate: rateOf(l),
          }))),
          reference: reference.trim() || undefined,
          credit_override_reason: override.trim() || undefined,
        })
      props.onCreated(out.invoice_number)
    } catch (e) {
      const msg = serverError(e)
      if (/credit control blocks/i.test(msg)) setNeedsOverride(true)
      setErr(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      wide
      title={translate("New invoice")}
      description={`${translate("Bill a company on credit")} · ${props.acc.company}`}
      onClose={props.onClose}
      footer={
        <div className="flex items-center justify-between gap-2">
          <p className={`text-sm ${problem ? "text-zinc-400" : "text-zinc-600"}`}>
            {problem ? translate(problem) : translate("Due {n} days after today's business date.", { n: props.acc.credit_days ?? 0 })}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={props.onClose}>{translate("Cancel")}</Button>
            <Button disabled={busy || !!problem || (needsOverride && !override.trim())} onClick={() => void submit()}>
              {busy ? translate("Raising…") : translate("Raise invoice for {v0}", { v0: fmtMoney(subtotal + tax) })}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5 text-sm">
        {err ? <p className="text-rose-600">{translate(err)}</p> : null}
        {needsOverride ? (
          <label className="block rounded-lg border border-amber-200 bg-amber-50 p-3">
            <span className="mb-1 block text-amber-900">{translate("Override credit control - say why (it is logged)")}</span>
            <input className={field} value={override} maxLength={140} onChange={(e) => setOverride(e.target.value)} />
          </label>
        ) : null}

        <label className="block max-w-md">
          <span className="mb-1 block text-zinc-500">{translate("Reference (PO number, event, contract)")}</span>
          <input className={field} value={reference} maxLength={140} onChange={(e) => setReference(e.target.value)} />
        </label>

        <div className="overflow-x-auto">
          <table className="w-full text-start">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="text-start py-2 pe-2">{translate("Charge")}</th>
                <th className="text-start py-2 pe-2">{translate("Description")}</th>
                <th className="w-28 py-2 pe-2 text-end">{translate("Price")}</th>
                <th className="w-16 py-2 pe-2 text-end">{translate("Qty")}</th>
                <th className="text-start w-24 py-2 pe-2">{taxLabel()}</th>
                <th className="w-28 py-2 pe-2 text-end">{translate("Total")}</th>
                <th className="text-start w-8 py-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const fnb = fnbRate(l)
                return (
                  <tr key={i} className="border-t border-zinc-100 align-top">
                    <td className="py-2 pe-2">
                      <select className={field} value={l.charge_type} onChange={(e) => set(i, { charge_type: e.target.value })}>
                        {BILLABLE.map((c) => <option key={c} value={c}>{codes[c] ?? translate(c)}</option>)}
                      </select>
                    </td>
                    <td className="py-2 pe-2">
                      <input className={field} value={l.description} maxLength={140}
                        onChange={(e) => set(i, { description: e.target.value })} />
                    </td>
                    <td className="py-2 pe-2">
                      <input className={`${field} text-end`} type="number" min="0" step="0.01" inputMode="decimal"
                        value={l.amount} onChange={(e) => set(i, { amount: e.target.value })} />
                    </td>
                    <td className="py-2 pe-2">
                      <input className={`${field} text-end`} type="number" min="1" step="1"
                        value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} />
                    </td>
                    <td className="py-2 pe-2">
                      <select className={field} value={fnb ?? l.gst_rate} disabled={fnb != null}
                        title={fnb != null ? translate("Food & beverage is taxed at the hotel's F&B rate") : undefined}
                        onChange={(e) => set(i, { gst_rate: Number(e.target.value) })}>
                        {Array.from(new Set([...loc.tax_rates, ...(fnb != null ? [fnb] : [])])).map((r) =>
                          <option key={r} value={r}>{r}%</option>)}
                      </select>
                    </td>
                    <td className="py-2 pe-2 pt-3.5 text-end tabular-nums">
                      {fmtMoney(net(l) + Math.round(net(l) * rateOf(l)) / 100)}
                    </td>
                    <td className="py-2">
                      <Button variant="ghost" aria-label={translate("Remove line")} disabled={lines.length === 1}
                        onClick={() => setLines((cur) => cur.filter((_, j) => j !== i))}>×</Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Button variant="outline" onClick={() =>
          setLines((cur) => [...cur, { charge_type: "Misc", description: "", amount: "", qty: "1", gst_rate: cur[cur.length - 1]?.gst_rate ?? 0 }])}>
          <Plus className="size-4" />{translate("Add line")}
        </Button>

        <dl className="ml-auto max-w-xs space-y-1">
          <div className="flex justify-between"><dt className="text-zinc-500">{translate("Subtotal")}</dt><dd className="tabular-nums">{fmtMoney(subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-zinc-500">{taxLabel()}</dt><dd className="tabular-nums">{fmtMoney(tax)}</dd></div>
          <div className="flex justify-between border-t border-zinc-200 pt-1 font-semibold"><dt>{translate("Invoice total")}</dt><dd className="tabular-nums">{fmtMoney(subtotal + tax)}</dd></div>
        </dl>
      </div>
    </Sheet>
  )
}

// ── one bill ────────────────────────────────────────────────────────────────

type Invoice = {
  folio: string
  folio_type: string
  reservation?: string | null
  guest_name?: string | null
  invoice_number?: string | null
  closed_on?: string | null
  charges_total: number
  tax_total: number
  grand_total: number
  lines: { posting_date: string; transaction_code?: string; description: string; qty: number; rate: number; amount: number; gst_rate: number; total: number }[]
}

function InvoiceView(props: { folio: string; company: string; onClose: () => void }) {
  useUILanguage()
  const [inv, setInv] = useState<Invoice | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    call<Invoice>("kamra.receivables.ar_invoice", { folio: props.folio })
      .then(setInv)
      .catch((e) => setErr(serverError(e)))
  }, [props.folio])

  return (
    <Sheet
      wide
      title={inv?.invoice_number ? translate("Invoice {v0}", { v0: inv.invoice_number }) : translate("Bill")}
      description={props.company}
      onClose={props.onClose}
      footer={
        <div className="flex justify-end gap-2">
          {inv?.reservation ? (
            <Link to={`/billing/${encodeURIComponent(inv.folio)}`}>
              <Button variant="outline">{translate("Open the stay's bill")}</Button>
            </Link>
          ) : inv ? (
            // the account invoice prints on the same tax invoice as any folio
            <Link to={`/billing/${encodeURIComponent(inv.folio)}`}>
              <Button variant="outline"><Printer className="size-4" />{translate("Print invoice")}</Button>
            </Link>
          ) : null}
          <Button onClick={props.onClose}>{translate("Close")}</Button>
        </div>
      }
    >
      {err ? <p className="text-sm text-rose-600">{translate(err)}</p> : null}
      {!inv ? <p className="text-sm text-zinc-400">{translate("Loading…")}</p> : (
        <div className="space-y-4 text-sm">
          <p className="text-zinc-500">
            {inv.folio_type === "Account" ? translate("Raised on the account") : (inv.guest_name || "")}
            {inv.reservation ? ` · ${inv.reservation}` : ""}
            {inv.closed_on ? ` · ${inv.closed_on.slice(0, 10)}` : ""}
          </p>
          <table className="w-full text-start">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="text-start py-2 pe-3">{translate("Date")}</th>
                <th className="text-start py-2 pe-3">{translate("Description")}</th>
                <th className="py-2 pe-3 text-end">{translate("Qty")}</th>
                <th className="py-2 pe-3 text-end">{translate("Amount")}</th>
                <th className="py-2 pe-3 text-end">{taxLabel()}</th>
                <th className="py-2 text-end">{translate("Total")}</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((l, i) => (
                <tr key={i} className="border-t border-zinc-100">
                  <td className="py-2 pe-3">{l.posting_date}</td>
                  <td className="py-2 pe-3">
                    {l.transaction_code ? <span className="mr-1.5 font-mono text-xs text-zinc-400">{l.transaction_code}</span> : null}
                    {l.description}
                  </td>
                  <td className="py-2 pe-3 text-end tabular-nums">{l.qty}</td>
                  <td className="py-2 pe-3 text-end tabular-nums">{fmtMoney(l.amount)}</td>
                  <td className="py-2 pe-3 text-end tabular-nums">{l.gst_rate}%</td>
                  <td className="py-2 text-end tabular-nums">{fmtMoney(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto max-w-xs space-y-1">
            <div className="flex justify-between"><dt className="text-zinc-500">{translate("Subtotal")}</dt><dd className="tabular-nums">{fmtMoney(inv.charges_total)}</dd></div>
            <div className="flex justify-between"><dt className="text-zinc-500">{taxLabel()}</dt><dd className="tabular-nums">{fmtMoney(inv.tax_total)}</dd></div>
            <div className="flex justify-between border-t border-zinc-200 pt-1 font-semibold"><dt>{translate("Total")}</dt><dd className="tabular-nums">{fmtMoney(inv.grand_total)}</dd></div>
          </dl>
        </div>
      )}
    </Sheet>
  )
}

// ── move a bill to another account ──────────────────────────────────────────

function TransferInvoice(props: { acc: Account; item: OpenItem; onClose: () => void; onDone: (to: string) => void }) {
  useUILanguage()
  const [accounts, setAccounts] = useState<AccountRow[]>([])
  const [to, setTo] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    call<{ accounts: AccountRow[] }>("kamra.receivables.ar_accounts", { property: getCurrentProperty() })
      .then((r) => setAccounts(r.accounts.filter((a) => a.name !== props.acc.account && !a.restricted)))
      .catch((e) => setErr(serverError(e)))
  }, [props.acc.account])

  const target = accounts.find((a) => a.name === to)
  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call("kamra.receivables.transfer_ar_invoice", {
        account: props.acc.account, folio: props.item.folio, to_account: to,
        reason: reason.trim() || undefined,
      })
      props.onDone(target?.company_name ?? to)
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={translate("Transfer a bill")}
      description={`${props.item.invoice_number || props.item.folio} · ${fmtMoney(props.item.outstanding)}`}
      onClose={props.onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={props.onClose}>{translate("Cancel")}</Button>
          <Button disabled={busy || !to} onClick={() => void submit()}>
            {busy ? translate("Moving…") : translate("Move {v0}", { v0: fmtMoney(props.item.outstanding) })}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {err ? <p className="text-rose-600">{translate(err)}</p> : null}
        <p className="text-zinc-600">
          {translate("What is still owed moves to the other company's account. What {v0} already paid stays here. The bill keeps its number and date, so it ages from when it was raised.", { v0: props.acc.company })}
        </p>
        <label className="block">
          <span className="mb-1 block text-zinc-500">{translate("Bill to")}</span>
          <select className={field} value={to} onChange={(e) => setTo(e.target.value)} autoFocus>
            <option value="">{translate("Pick an account…")}</option>
            {accounts.map((a) => (
              <option key={a.name} value={a.name}>{a.company_name}{a.account_number ? ` · ${a.account_number}` : ""}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-zinc-500">{translate("Note (optional)")}</span>
          <input className={field} value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} />
        </label>
      </div>
    </Sheet>
  )
}

type Withheld = {
  name: string; company: string; folio: string; invoice_number?: string | null
  tax_label: string; rate?: number | null; amount: number; withheld_on?: string | null
}

/** Tax companies withheld from their payments (TDS and the like) that still
 *  waits for its certificate (kamra.receivables.withheld_tax, #521). */
function WithheldTax({ account }: { account?: string }) {
  useUILanguage()
  const { roles } = useAuth()
  const canRecord = roles.some((r) => FINANCE.includes(r))
  const [data, setData] = useState<{ rows: Withheld[]; total: number } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [no, setNo] = useState("")
  const [period, setPeriod] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => {
    call<{ rows: Withheld[]; total: number }>("kamra.receivables.withheld_tax", { property: getCurrentProperty(), account })
      .then(setData)
      .catch(() => setData(null))
  }, [account])
  useEffect(load, [load])
  if (!data?.rows.length) return null

  const save = async (name: string) => {
    setErr(null)
    try {
      await call("kamra.receivables.record_withholding_certificate", {
        tax_withheld: name, certificate_number: no.trim(), certificate_period: period.trim() || undefined,
      })
      setOpen(null); setNo(""); setPeriod("")
      load()
    } catch (e) {
      setErr(serverError(e))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {translate("Tax withheld, waiting for a certificate")} · {fmtMoney(data.total)}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {err ? <p className="text-rose-600">{translate(err)}</p> : null}
        <ul className="divide-y divide-zinc-100">
          {data.rows.map((r) => (
            <li key={r.name} className="py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span>
                  {account ? null : <b>{r.company} · </b>}
                  <span className="font-mono text-xs">{r.invoice_number || r.folio}</span>
                  {" · "}{translate(r.tax_label)}{r.rate ? ` ${r.rate}%` : ""}
                  {r.withheld_on ? <span className="text-zinc-400"> · {r.withheld_on}</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  <b className="tabular-nums">{fmtMoney(r.amount)}</b>
                  {canRecord && open !== r.name ? (
                    <Button variant="outline" onClick={() => { setOpen(r.name); setNo(""); setPeriod("") }}>
                      {translate("Record certificate")}
                    </Button>
                  ) : null}
                </span>
              </div>
              {open === r.name ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <input autoFocus className={field + " max-w-48"} placeholder={translate("Certificate number")}
                    value={no} onChange={(e) => setNo(e.target.value)} maxLength={140} />
                  <input className={field + " max-w-48"} placeholder={translate("Period (e.g. Q3 FY2026-27)")}
                    value={period} onChange={(e) => setPeriod(e.target.value)} maxLength={140} />
                  <Button disabled={!no.trim()} onClick={() => void save(r.name)}>{translate("Save")}</Button>
                  <Button variant="ghost" onClick={() => setOpen(null)}>{translate("Cancel")}</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
