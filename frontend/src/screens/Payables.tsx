/** Payables: the suppliers and the bills the hotel owes them. Every figure
 *  (tax, total, still to pay, aging) comes from kamra.payables. Finance and
 *  Hotel Admin enter and pay bills; only Hotel Admin approves them. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { AlertTriangle, Ban, CheckCheck, CheckCircle2, CircleDashed, Clock, Plus, ThumbsUp, type LucideIcon } from "lucide-react"

import { InfoTip } from "../components/InfoTip"
import {
  CancelBillSheet,
  NewBillSheet,
  PayBillSheet,
  VendorSheet,
  billNo,
  type Bill,
  type Vendor,
} from "../components/PayablesForms"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { Figure } from "../components/ui/figure"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import {
  PrimaryAction,
  SelectBox,
  copySelectedAction,
  exportSelectedAction,
  runEach,
  useRowSelection,
  type BulkAction,
} from "../components/ui/row-selection"
import { Problem, SectionCard } from "../components/ui/section-card"
import { Stat } from "../components/ui/stat"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { downloadCsv } from "../lib/csv"
import { useT } from "../lib/i18n"
import { fmtMoney, taxLabel, useLocale } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"

const ENTER = ["Finance", "Hotel Admin", "System Manager", "Administrator"]
const APPROVE = ["Hotel Admin", "System Manager", "Administrator"]

/** the most the server lists at once */
const MOST = 2000

const FILTERS = [
  ["all", "All bills"],
  ["open", "Still to pay"],
  ["Awaiting Approval", "Awaiting approval"],
  ["Approved", "Approved"],
  ["Part Paid", "Part Paid"],
  ["Paid", "Paid"],
  ["Cancelled", "Cancelled"],
] as const

const OVERDUE = [
  ["d1_30", "1 to 30 overdue"],
  ["d31_60", "31 to 60"],
  ["d61_90", "61 to 90"],
  ["d90p", "90+"],
] as const

const STATUS: Record<string, { icon: LucideIcon; tone: "amber" | "sky" | "green" | "zinc" }> = {
  "Awaiting Approval": { icon: Clock, tone: "amber" },
  Approved: { icon: ThumbsUp, tone: "sky" },
  "Part Paid": { icon: CircleDashed, tone: "sky" },
  Paid: { icon: CheckCircle2, tone: "green" },
  Cancelled: { icon: Ban, tone: "zinc" },
}

type Aging = Record<"not_due" | "overdue" | "balance" | (typeof OVERDUE)[number][0], number>
type Loaded = {
  /** what is still to pay, most urgent first */
  open: Bill[]
  /** the bills of the chosen status */
  bills: Bill[]
  vendors: Vendor[]
  categories: string[]
  aging: Aging
}
type Open = { form: "bill" } | { form: "vendor"; vendor?: Vendor } | { form: "pay" | "cancel"; bill: Bill }

/** A ticked bill the bulk approve leaves alone, with the reason shown. */
class SkipBill extends Error {}

const cell = "px-2 py-2.5 align-top"
/** a column that a narrow page folds under the bill or the vendor */
const wide = "hidden @[48rem]:table-cell"
const folded = "text-xs font-normal text-zinc-500 @[48rem]:hidden"
const figure = "whitespace-nowrap text-end tabular-nums"
const headRow = "border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium"

export default function Payables() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const { roles } = useAuth()
  const property = getCurrentProperty()
  const canEnter = roles.some((r) => ENTER.includes(r))
  const canApprove = roles.some((r) => APPROVE.includes(r))
  const [tab, setTab] = useState<"bills" | "vendors">("bills")
  const [status, setStatus] = useState<string>("all")
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const [approving, setApproving] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Open | null>(null)
  const [asked, setAsked] = useState(0)
  const reload = () => setAsked((n) => n + 1)

  const load = useCallback(async (): Promise<Loaded> => {
    const list = async (which: string) =>
      (await call<{ bills: Bill[] }>("kamra.payables.vendor_bills", { property, status: which, limit: MOST })).bills
    const [open, picked, v, a] = await Promise.all([
      list("open"),
      status === "open" ? null : list(status),
      call<{ vendors: Vendor[]; categories: string[] }>("kamra.payables.vendors", { property, include_disabled: 1 }),
      call<{ totals: Aging }>("kamra.payables.payables_aging", { property }),
    ])
    // all bills: what is still to pay first, then the settled ones from the newest
    const bills = status === "all"
      ? [...open, ...picked!.filter((b) => b.status === "Paid" || b.status === "Cancelled").reverse()]
      : picked ?? open
    return { open, bills, vendors: v.vendors, categories: v.categories, aging: a.totals }
  }, [property, status])
  useEffect(() => {
    let live = true
    load().then(
      (d) => {
        if (!live) return
        setData(d)
        setError(null)
      },
      (e) => { if (live) setError(serverError(e)) },
    )
    return () => { live = false }
  }, [load, asked])

  // the button that was pressed may go with what it did: the keyboard stays on the row
  const names = useRef(new Map<string, HTMLElement>())
  const done = (message: string, bill?: Bill) => {
    setSheet(null)
    setRefused(null)
    reload()
    pushDone(message)
    if (bill) names.current.get(bill.name)?.focus()
  }

  async function approve(bill: Bill) {
    setApproving(bill.name)
    try {
      await call("kamra.payables.approve_vendor_bill", { bill: bill.name })
      done(t("Bill {v0} approved.", { v0: billNo(bill) }), bill)
    } catch (e) {
      setRefused(serverError(e))
    } finally {
      setApproving(null)
    }
  }

  const bills = tab === "bills" ? data?.bills ?? [] : []
  const vendors = data?.vendors ?? []
  const waiting = data?.open.filter((b) => b.status === "Awaiting Approval").length ?? 0
  // a cancelled bill keeps its total on record, but nobody pays it
  const toPay = (b: Bill) => (b.status === "Cancelled" ? 0 : b.outstanding)
  const selection = useRowSelection<Bill>(bills, (b) => b.name, [tab, status])
  const headState = selection.state(bills)
  const tableOf = (list: Bill[]) => ({
    header: [t("Vendor"), t("Bill"), t("Bill date"), t("Category"), t("Due date"), t("Total"), t("Still to pay"), t("Status")],
    rows: list.map((b) => [b.vendor_name, billNo(b), b.bill_date, b.expense_category, b.due_date, b.total, toPay(b), b.status]),
  })
  const billActions: BulkAction<Bill>[] = [
    exportSelectedAction<Bill>((list) => {
      const { header, rows } = tableOf(list)
      downloadCsv(`payables-${todayPlus(0)}`, header, rows)
    }),
    copySelectedAction<Bill>(tableOf),
    {
      key: "approve",
      label: t("Approve"),
      icon: <CheckCheck className="size-4" aria-hidden />,
      kind: "change",
      hidden: !canApprove,
      confirm: (list) => t("Approve {n} bills? Only bills awaiting approval are approved; the others are listed.", { n: list.length }),
      run: async (list) => {
        const out = await runEach(list, (b) => ({ key: b.name, label: `${b.vendor_name} · ${billNo(b)}` }),
          (b) => b.status === "Awaiting Approval"
            ? call("kamra.payables.approve_vendor_bill", { bill: b.name })
            : Promise.reject(new SkipBill(t("It is {status}, not awaiting approval.", { status: t(b.status) }))),
          (e) => (e instanceof SkipBill ? e.message : serverError(e)))
        reload()
        return out
      },
    },
  ]

  const buttonsOf = (b: Bill): ReactNode => {
    const unpaid = b.status === "Awaiting Approval" || b.status === "Approved"
    const about = `${b.vendor_name}, ${billNo(b)}`
    return (
      <>
        {canApprove && b.status === "Awaiting Approval" ? (
          <Button variant="soft" disabled={approving === b.name} aria-label={`${t("Approve")}: ${about}`} onClick={() => void approve(b)}>
            {t("Approve")}
          </Button>
        ) : null}
        {canEnter && (b.status === "Approved" || b.status === "Part Paid") ? (
          <Button variant="outline" aria-label={`${t("Pay")}: ${about}`} onClick={() => setSheet({ form: "pay", bill: b })}>{t("Pay")}</Button>
        ) : null}
        {canEnter && unpaid && !b.paid ? (
          <Button variant="ghost" aria-label={`${t("Cancel")}: ${about}`} onClick={() => setSheet({ form: "cancel", bill: b })}>{t("Cancel")}</Button>
        ) : null}
      </>
    )
  }

  const billTable = (
    <table className="w-full text-sm">
      <thead>
        <tr className={headRow}>
          <th className={cn(cell, "w-8")}>
            <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
              onChange={() => selection.toggleAll(bills)} label={t("Select all")} />
          </th>
          <th className={cell}>{t("Bill")}</th>
          <th className={cn(cell, wide)}>{t("Vendor")}</th>
          <th className={cn(cell, wide)}>{t("Bill date")}</th>
          <th className={cn(cell, wide)}>{t("Due date")}</th>
          <th className={cn(cell, wide, "!text-end")}>{t("Total")}</th>
          <th className={cn(cell, "!text-end")}>{t("Still to pay")}</th>
          <th className={cn(cell, wide)}>{t("Status")}</th>
          <th className={cn(cell, wide)}><span className="sr-only">{t("Actions")}</span></th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {bills.map((b) => {
          const late = b.days_overdue > 0
          const state = (
            <span className="inline-flex flex-wrap gap-1">
              <StatusBadge status={b.status} />
              {late ? (
                <Badge tone="rose" className="gap-1 whitespace-nowrap">
                  <AlertTriangle className="size-3" aria-hidden />{t("Overdue")}
                </Badge>
              ) : null}
            </span>
          )
          const lateBy = late ? <span className="text-rose-700">{t("{n}d late", { n: b.days_overdue })}</span> : null
          const buttons = buttonsOf(b)
          return (
            <tr key={b.name}>
              <td className={cell}>
                <SelectBox checked={selection.isSelected(b)} onChange={() => selection.toggle(b)}
                  label={t("Select {name}", { name: billNo(b) })} />
              </td>
              <td className={cn(cell, "break-words @[48rem]:min-w-24")}>
                <span tabIndex={-1} className="rounded font-medium text-zinc-900 focus:outline-2 focus:outline-offset-2 focus:outline-brand-600"
                  ref={(el) => {
                    if (el) names.current.set(b.name, el)
                    else names.current.delete(b.name)
                  }}>
                  {billNo(b)}
                </span>
                <span className={cn(folded, "block !text-sm !text-zinc-700")}>{b.vendor_name}</span>
                <span className={cn(folded, "block")}>{t("Due date")}: {shortDay(b.due_date)} {lateBy}</span>
                <span className={cn(folded, "block tabular-nums")}>{t("Total")}: <bdi>{fmtMoney(b.total)}</bdi></span>
                <span className={cn(folded, "mt-1 block")}>{state}</span>
                <span className={cn(folded, "mt-1.5 flex flex-wrap gap-1 !text-sm")}>{buttons}</span>
              </td>
              <td className={cn(cell, wide, "break-words text-zinc-900")}>
                {b.vendor_name}
                <span className="block text-xs text-zinc-500">{t(b.expense_category)}</span>
              </td>
              <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{shortDay(b.bill_date)}</td>
              <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>
                {shortDay(b.due_date)}
                {lateBy ? <span className="block text-xs">{lateBy}</span> : null}
              </td>
              <td className={cn(cell, wide, figure, "text-zinc-600")}>
                {fmtMoney(b.total)}
                {b.tax_amount ? <span className="block text-xs text-zinc-500">{taxLabel()} {fmtMoney(b.tax_amount)}</span> : null}
              </td>
              <td className={cn(cell, figure, "font-medium text-zinc-900")}>{toPay(b) ? fmtMoney(toPay(b)) : "-"}</td>
              <td className={cn(cell, wide)}>{state}</td>
              <td className={cn(cell, wide, "w-px !py-1.5")}><span className="flex flex-col items-center gap-1 @[64rem]:flex-row @[64rem]:justify-end">{buttons}</span></td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )

  const vendorTable = (
    <table className="w-full text-sm">
      <thead>
        <tr className={headRow}>
          <th className={cell}>{t("Vendor")}</th>
          <th className={cn(cell, wide)}>{t("Contact")}</th>
          <th className={cn(cell, wide)}>{t("Phone")}</th>
          <th className={cn(cell, wide)}>{t("Email")}</th>
          <th className={cn(cell, wide)}>{t("Terms")}</th>
          <th className={cn(cell, "!text-end")}>{t("Owed")}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {vendors.map((v) => (
          <tr key={v.name}>
            <td className={cn(cell, "break-words")}>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {canEnter ? (
                  <button type="button" className="text-start font-medium text-brand-700 hover:underline"
                    onClick={() => setSheet({ form: "vendor", vendor: v })}>
                    {v.vendor_name}
                  </button>
                ) : <span className="font-medium text-zinc-900">{v.vendor_name}</span>}
                {v.disabled ? <Badge className="gap-1"><Ban className="size-3" aria-hidden />{t("Disabled")}</Badge> : null}
              </span>
              <span className="block text-xs text-zinc-500">{t(v.expense_category)}</span>
              {[v.contact_name, v.phone, v.email].filter(Boolean).map((x) => (
                <span key={x} className={cn(folded, "block break-all")}><bdi>{x}</bdi></span>
              ))}
              <span className={cn(folded, "block")}>{t("Terms")}: {t("{n} days", { n: v.payment_terms_days ?? 0 })}</span>
            </td>
            <td className={cn(cell, wide, "break-words text-zinc-600")}>{v.contact_name || "-"}</td>
            <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}><bdi>{v.phone || "-"}</bdi></td>
            <td className={cn(cell, wide, "break-all text-zinc-600")}>{v.email || "-"}</td>
            <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{t("{n} days", { n: v.payment_terms_days ?? 0 })}</td>
            <td className={cn(cell, figure, "font-medium text-zinc-900")}>
              {v.balance ? fmtMoney(v.balance) : "-"}
              {v.overdue ? <span className="block text-xs font-normal text-rose-700">{t("Overdue")} {fmtMoney(v.overdue)}</span> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const aging = data?.aging
  const late = OVERDUE.filter(([key]) => aging?.[key])
  return (
    <>
      <PageTitle>{t("Payables")}</PageTitle>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={billActions} topBar
        add={canEnter
          ? { label: t("New bill"), onClick: () => setSheet({ form: "bill" }), disabled: !vendors.some((v) => !v.disabled) }
          : undefined} />
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-zinc-100 p-1">
            {([["bills", "Bills"], ["vendors", "Vendors"]] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
                className={cn("h-8 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition",
                  tab === id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
                {t(label)}
              </button>
            ))}
          </div>
          <InfoTip>{t("Supplier bills the hotel pays later. Cash paid from the till stays in Petty Cash.")}</InfoTip>
          {canEnter ? (
            <Button variant="outline" className="ms-auto" onClick={() => setSheet({ form: "vendor" })}>
              <Plus className="size-4" aria-hidden />{t("New vendor")}
            </Button>
          ) : null}
        </div>

        {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}

        {data || !error ? (
          <div className="grid grid-cols-2 gap-3 @[48rem]:grid-cols-3">
            <div className="col-span-2 grid @[48rem]:col-span-1">
              <Stat tint="bg-sky-50" label={t("Owed to suppliers")}>
                <Figure ready={!!aging}>{fmtMoney(aging?.balance)}</Figure>
                {waiting ? <Small>{t("Awaiting approval")}: {waiting}</Small> : null}
              </Stat>
            </div>
            <Stat tint={aging?.overdue ? "bg-rose-50" : "bg-zinc-100"} label={t("Overdue")}>
              <Figure ready={!!aging}>{fmtMoney(aging?.overdue)}</Figure>
              {late.map(([key, label]) => <Small key={key}>{t(label)}: <bdi>{fmtMoney(aging?.[key])}</bdi></Small>)}
            </Stat>
            <Stat tint="bg-zinc-100" label={t("Not due")}>
              <Figure ready={!!aging}>{fmtMoney(aging?.not_due)}</Figure>
            </Stat>
          </div>
        ) : null}

        <Problem text={refused} />
        {!data && !error ? (
          <div className="h-56 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        ) : null}
        {data ? (
          tab === "bills" ? (
            <SectionCard title={`${t("Bills")} (${bills.length})`} tint="bg-brand-50"
              action={
                <select aria-label={t("Status")} value={status} onChange={(e) => setStatus(e.target.value)}
                  className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600">
                  {FILTERS.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
                </select>
              }>
              {bills.length ? billTable : <p className="py-8 text-center text-sm text-zinc-500">{t("No bills here.")}</p>}
            </SectionCard>
          ) : (
            <SectionCard title={`${t("Vendors")} (${vendors.length})`} tint="bg-brand-50">
              {vendors.length ? vendorTable : (
                <p className="py-8 text-center text-sm text-zinc-500">{t("No vendors yet. Add the suppliers you buy from on credit.")}</p>
              )}
            </SectionCard>
          )
        ) : null}
      </div>

      {sheet?.form === "bill" && data ? (
        <NewBillSheet vendors={vendors.filter((v) => !v.disabled)} categories={data.categories} onClose={() => setSheet(null)}
          onSaved={(bill) => {
            setTab("bills")
            done(t("Bill {v0} entered. It waits for approval.", { v0: bill }))
          }} />
      ) : null}
      {sheet?.form === "vendor" && data ? (
        <VendorSheet vendor={sheet.vendor} categories={data.categories} onClose={() => setSheet(null)}
          onSaved={() => {
            setTab("vendors")
            done(t("Vendor saved."))
          }} />
      ) : null}
      {sheet?.form === "pay" ? (
        <PayBillSheet bill={sheet.bill} onClose={() => setSheet(null)}
          onPaid={() => done(t("Payment recorded."), sheet.bill)} />
      ) : null}
      {sheet?.form === "cancel" ? (
        <CancelBillSheet bill={sheet.bill} onClose={() => setSheet(null)}
          onCancelled={() => done(t("Bill cancelled."), sheet.bill)} />
      ) : null}
    </>
  )
}

/** What makes up the figure above it. */
const Small = ({ children }: { children: ReactNode }) => (
  <span className="block text-xs font-normal text-zinc-600">{children}</span>
)

function StatusBadge({ status }: { status: string }) {
  const { t } = useT()
  const look = STATUS[status]
  const Icon = look?.icon
  return (
    <Badge tone={look?.tone} className="gap-1 whitespace-nowrap">
      {Icon ? <Icon className="size-3" aria-hidden /> : null}
      {t(status)}
    </Badge>
  )
}
