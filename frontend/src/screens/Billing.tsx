import { useCallback, useEffect, useState, type ReactNode } from "react"
import { CircleCheck, CircleDot, MoonStar } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"

import AuditRunRow from "../components/AuditRunRow"
import BookingStatus from "../components/BookingStatus"
import { HouseAccountsCard } from "../components/DeskExtras"
import { Button } from "../components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { DataTable } from "../components/ui/data-table"
import LoadFailed from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { auditHistory } from "../lib/eod"
import { useT } from "../lib/i18n"
import { cur, fmtAmount, fmtMoney } from "../lib/money"
import { countResource, listResource, type Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

type GuestOwing = {
  folio: string; guest_name: string; balance: number; reservation: string
  status: string; check_in_date: string; check_out_date: string
}

const PAGE = 25
const RUNS = 3

const billPath = (folio: string) => `/billing/${encodeURIComponent(folio)}`

/** One card's own load, so a card that fails leaves the others alone. */
function useLoad<T>(ask: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    let live = true
    setFailed(false)
    ask().then((d) => { if (live) setData(d) }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [ask])
  useEffect(load, [load])
  return { data, failed, load }
}

function Waiting({ rows }: { rows: number }) {
  const { t } = useT()
  return (
    <div className="space-y-3 py-3" aria-busy="true" aria-label={t("Loading…")}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-8 animate-pulse rounded-lg bg-zinc-100" />)}
    </div>
  )
}

/** A card with its name on a faint band, and a quiet line under it. */
function Section({ tint, title, hint, side, children, className }: {
  tint: string; title: ReactNode; hint?: string; side?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <Card className={className}>
      <CardHeader className={cn("gap-3 rounded-t-xl pb-3 pt-3", tint)}>
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {hint ? <p className="mt-0.5 text-[13px] text-zinc-600">{hint}</p> : null}
        </div>
        {side}
      </CardHeader>
      {children}
    </Card>
  )
}

const askRuns = () => auditHistory(getCurrentProperty(), RUNS)
// departed guests who still owe: the desk chases these, not credit control
const askOwing = () => call<GuestOwing[]>("kamra.receivables.guests_owing", { property: getCurrentProperty() })

function DailyCloseCard() {
  const { t } = useT()
  const navigate = useNavigate()
  const { data: runs, failed, load } = useLoad(askRuns)
  return (
    <Section tint="bg-brand-50" title={t("Daily close")} className="lg:col-span-2"
      side={
        <Link to="/end-of-day" className="shrink-0 text-[13px] font-medium text-brand-700 hover:underline">
          {t("All audits")}
        </Link>
      }>
      <CardContent>
        <h3 className="text-xs font-medium text-zinc-500">{t("Recent runs")}</h3>
        {failed ? <LoadFailed onRetry={load} />
          : !runs ? <Waiting rows={3} />
          : runs.length ? (
            <ul className="divide-y divide-zinc-100">{runs.map((r) => <AuditRunRow key={r.name} run={r} />)}</ul>
          ) : <p className="py-3 text-sm text-zinc-500">{t("No audits yet.")}</p>}
        <Button variant="outline" className="mt-3"
          onClick={() => navigate(`/end-of-day/${encodeURIComponent(getCurrentProperty())}`)}>
          <MoonStar className="size-4" aria-hidden />
          {t("Open Daily close")}
        </Button>
      </CardContent>
    </Section>
  )
}

function OwingCard() {
  const { t } = useT()
  const navigate = useNavigate()
  const { data: owing, failed, load } = useLoad(askOwing)
  if (!failed && !owing?.length) return null
  const stay = (g: GuestOwing) => `${shortDay(g.check_in_date)} → ${shortDay(g.check_out_date)}`
  return (
    <Section tint="bg-amber-50"
      title={owing?.length ? `${t("Guests left owing")} (${owing.length})` : t("Guests left owing")}
      hint={t("Departed stays with a balance. Open the bill to take the payment or move it to a company.")}>
      <CardContent className="pt-3">
        {failed ? <LoadFailed onRetry={load} /> : (
          <DataTable<GuestOwing> selectable plain
            id="billing.guests_owing" exportName="guests-left-owing" rows={owing ?? []} rowKey={(g) => g.folio}
            onRowClick={(g) => navigate(billPath(g.folio))}
            columns={[
              { key: "guest_name", label: t("Guest"), render: (g) => (
                <>
                  <span className="font-medium text-zinc-900">{g.guest_name}</span>
                  <span className="block text-xs text-zinc-500 @[40rem]:hidden">{stay(g)}</span>
                </>
              ) },
              { key: "reservation", label: t("Booking"), className: "hidden @[40rem]:table-cell",
                render: (g) => <span className="whitespace-nowrap font-mono text-xs">{g.reservation}</span> },
              { key: "check_in_date", label: t("Stay"), className: "hidden @[40rem]:table-cell",
                value: (g) => `${g.check_in_date} → ${g.check_out_date}`,
                render: (g) => <span className="whitespace-nowrap text-zinc-600">{stay(g)}</span> },
              { key: "status", label: t("Status"), render: (g) => <BookingStatus status={g.status} /> },
              { key: "balance", label: t("Owed"), align: "right",
                render: (g) => <span className="whitespace-nowrap font-medium text-zinc-900">{fmtMoney(g.balance)}</span> },
            ]}
          />
        )}
      </CardContent>
    </Section>
  )
}

function FolioStatus({ status }: { status: string }) {
  const { t } = useT()
  const open = status === "Open"
  const Icon = open ? CircleDot : CircleCheck
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", open ? "text-amber-600" : "text-emerald-600")} aria-hidden />
      {t(status)}
    </span>
  )
}

function BillsCard() {
  const { t } = useT()
  const navigate = useNavigate()
  const [page, setPage] = useState(0)
  const ask = useCallback(async () => {
    const filters = [["property", "=", getCurrentProperty()]]
    const [rows, total] = await Promise.all([
      listResource("Folio", {
        fields: ["name", "guest_name", "status", "invoice_number", "grand_total", "payments_total", "balance"],
        filters, orderBy: "modified desc", limit: PAGE, start: page * PAGE,
      }),
      countResource("Folio", { filters }),
    ])
    return { rows, total }
  }, [page])
  const { data, failed, load } = useLoad<{ rows: Row[]; total: number }>(ask)
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE))
  const cell = "px-2 py-2.5"
  const money = cn(cell, "whitespace-nowrap text-end tabular-nums")
  // a narrow list says the bill and the invoice under the guest
  const wide = "hidden @[44rem]:table-cell"
  return (
    <Section tint="bg-zinc-50" title={t("Bills")}
      hint={t("Click a bill to post charges, settle and print the GST invoice")}>
      <CardContent className="pt-2">
        {failed ? <LoadFailed onRetry={load} />
          : !data ? <Waiting rows={6} />
          : !data.total ? <p className="py-6 text-center text-sm text-zinc-500">{t("No open bills.")}</p>
          : (
            <div className="@container overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-start text-xs text-zinc-500 [&>th]:font-medium">
                    <th className={cn(cell, wide, "text-start")}>{t("Bill")}</th>
                    <th className={cn(cell, "text-start")}>{t("Guest")}</th>
                    <th className={cn(cell, "text-start")}>{t("Status")}</th>
                    <th className={cn(cell, wide, "text-start")}>{t("Invoice")}</th>
                    <th className={cn(money, "hidden @[32rem]:table-cell")}>{t("Total {cur}", { cur: cur() })}</th>
                    <th className={cn(money, "hidden @[32rem]:table-cell")}>{t("Paid {cur}", { cur: cur() })}</th>
                    <th className={money}>{t("Balance {cur}", { cur: cur() })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.rows.map((f) => {
                    const invoice = String(f.invoice_number || "")
                    const balance = Number(f.balance) || 0
                    return (
                      <tr key={f.name} tabIndex={0}
                        className="cursor-pointer hover:bg-zinc-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
                        onClick={() => navigate(billPath(f.name))}
                        onKeyDown={(e) => { if (e.key === "Enter") navigate(billPath(f.name)) }}>
                        <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{f.name}</td>
                        <td className={cn(cell, "font-medium text-zinc-900")}>
                          {String(f.guest_name || "-")}
                          <span className="block text-xs font-normal text-zinc-500 @[44rem]:hidden">
                            {f.name}{invoice ? ` · ${invoice}` : ""}
                          </span>
                        </td>
                        <td className={cell}><FolioStatus status={String(f.status)} /></td>
                        <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{invoice || "-"}</td>
                        <td className={cn(money, "hidden text-zinc-600 @[32rem]:table-cell")}>{fmtAmount(f.grand_total ?? 0)}</td>
                        <td className={cn(money, "hidden text-zinc-600 @[32rem]:table-cell")}>{fmtAmount(f.payments_total ?? 0)}</td>
                        <td className={cn(money, balance > 0 ? "font-medium text-zinc-900" : "text-zinc-500")}>{fmtAmount(balance)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        {pages > 1 ? (
          <div className="mt-3 flex items-center justify-between text-sm text-zinc-500">
            <span>{t("Page {n} of {m}", { n: page + 1, m: pages })}</span>
            <div className="flex gap-2">
              <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{t("Previous")}</Button>
              <Button variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t("Next")}</Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Section>
  )
}

export default function Billing() {
  const { t } = useT()
  const navigate = useNavigate()
  const { allowed } = useAuth()
  // a role that can't close the day isn't shown a card it can't use
  const closes = allowed("Night Audit Run", "run_audit",
    ["Front Desk", "Finance", "Night Auditor", "Hotel Admin", "System Manager"])
  return (
    <>
      <PageTitle>{t("Bills")}</PageTitle>
      <div className="space-y-4">
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {closes ? <DailyCloseCard /> : null}
          <Section tint="bg-emerald-50" title={t("Cashier till")}>
            <CardContent>
              <p className="text-sm text-zinc-600">
                {t("Open your till, reconcile cash and close the session under Money → My till. Collections live there now.")}
              </p>
              <Button variant="outline" className="mt-3" onClick={() => navigate("/cashier")}>{t("Open My Till")}</Button>
            </CardContent>
          </Section>
        </div>
        <OwingCard />
        <HouseAccountsCard />
        <BillsCard />
      </div>
    </>
  )
}
