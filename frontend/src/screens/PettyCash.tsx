/** Petty Cash: one property's float, what was spent from it, and the
 *  vouchers, each paid out of the open till. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { Pencil } from "lucide-react"

import { InfoTip } from "../components/InfoTip"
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
  useRowSelection,
} from "../components/ui/row-selection"
import { Problem, SectionCard } from "../components/ui/section-card"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useCashierAuth } from "../lib/cashierAuth"
import { downloadCsv } from "../lib/csv"
import { useT } from "../lib/i18n"
import { cur, fmtMoney, useLocale } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

const CATEGORIES = ["Supplies", "Maintenance", "Transport", "Staff Welfare", "Miscellaneous"]

type Voucher = {
  name: string
  voucher_date?: string
  payee?: string
  category?: string
  amount?: number
  reason?: string
  /** who posted it */
  approver?: string
}
type Report = {
  imprest: number
  business_date: string
  spent_today: number
  spent_month: number
  voucher_count: number
  vouchers: Voucher[]
}

const box = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const cell = "px-2 py-2.5 align-top"
/** a column that a narrow page folds under the payee */
const wide = "hidden @[44rem]:table-cell"
const folded = "text-xs font-normal text-zinc-500 @[44rem]:hidden"

export default function PettyCash() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const { allowed } = useAuth()
  const property = getCurrentProperty()
  const operates = allowed("Cashier Session", "operate_till", ["Front Desk", "Finance", "Hotel Admin", "System Manager"])
  const setsFloat = allowed("Cashier Session", "set_float", ["Finance", "Hotel Admin", "System Manager"])
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setReport(await call<Report>("kamra.cashier.petty_cash_report", { property }))
      setError(null)
    } catch (e) {
      setError(serverError(e))
    }
  }, [property])
  useEffect(() => {
    void load()
  }, [load])

  const rows = report?.vouchers ?? []
  const selection = useRowSelection<Voucher>(rows, (r) => r.name, [property])
  const headState = selection.state(rows)
  const tableOf = (list: Voucher[]) => ({
    header: [t("Date"), t("Payee"), t("Category"), t("Amount"), t("Reason"), t("Cashier")],
    rows: list.map((r) => [r.voucher_date, r.payee, r.category, r.amount, r.reason, r.approver]),
  })
  const listActions = [
    exportSelectedAction<Voucher>((list) => {
      const { header, rows: body } = tableOf(list)
      downloadCsv(`petty-cash-${new Date().toISOString().slice(0, 10)}`, header, body)
    }),
    copySelectedAction<Voucher>(tableOf),
  ]
  const total = report?.voucher_count ?? 0

  return (
    <>
      <PageTitle>{t("Petty Cash")}</PageTitle>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={listActions} topBar />
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="flex items-center gap-1.5 text-sm text-zinc-500">
            <span>
              {t("Business date")} <span className="font-medium text-zinc-900">{shortDay(report?.business_date) || "-"}</span>
            </span>
            <InfoTip>
              {t("This property only - switch hotel in the header to see another.")}{" "}
              {t("Each hotel / branch keeps its own float and voucher list. Changing property in the header switches the box.")}
            </InfoTip>
          </p>
          <Link to="/cashier" className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50">
            {t("My Till")}
          </Link>
        </div>

        {error ? <LoadFailedBanner error={error} onRetry={() => void load()} /> : null}

        {report || !error ? (
          <div className="grid grid-cols-2 items-start gap-3 @[48rem]:grid-cols-4">
            <Imprest value={report?.imprest} canEdit={setsFloat} onSaved={() => void load()} />
            <Stat tint="bg-amber-50" label={t("Spent today")}>
              <Figure ready={!!report}>{fmtMoney(report?.spent_today)}</Figure>
            </Stat>
            <Stat tint="bg-sky-50" label={t("Spent this month")}>
              <Figure ready={!!report}>{fmtMoney(report?.spent_month)}</Figure>
            </Stat>
            <Stat tint="bg-zinc-100" label={t("Vouchers")}>
              <Figure ready={!!report}>{total}</Figure>
            </Stat>
          </div>
        ) : null}

        {report && operates ? <NewVoucher day={report.business_date} onPosted={() => void load()} /> : null}

        {report ? (
          <SectionCard title={t("Vouchers")} tint="bg-zinc-50"
            action={total > rows.length
              ? <span className="text-[13px] text-zinc-600">{t("{a}-{b} of {n}", { a: 1, b: rows.length, n: total })}</span>
              : null}>
            {rows.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium">
                    <th className={cn(cell, "w-8")}>
                      <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
                        onChange={() => selection.toggleAll(rows)} label={t("Select all")} />
                    </th>
                    <th className={cn(cell, wide)}>{t("Date")}</th>
                    <th className={cell}>{t("Payee")}</th>
                    <th className={cn(cell, wide)}>{t("Category")}</th>
                    <th className={cn(cell, "!text-end")}>{t("Amount")}</th>
                    <th className={cn(cell, wide)}>{t("Reason")}</th>
                    <th className={cn(cell, wide)}>{t("Cashier")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {rows.map((r) => (
                    <tr key={r.name}>
                      <td className={cell}>
                        <SelectBox checked={selection.isSelected(r)} onChange={() => selection.toggle(r)}
                          label={t("Select {name}", { name: r.payee || r.name })} />
                      </td>
                      <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{shortDay(r.voucher_date)}</td>
                      <td className={cn(cell, "break-words font-medium text-zinc-900")}>
                        {r.payee}
                        <span className={cn(folded, "block")}>{r.reason}</span>
                        <span className={cn(folded, "mt-1 flex flex-wrap items-center gap-x-2 gap-y-1")}>
                          {shortDay(r.voucher_date)}
                          {r.category ? <Badge>{t(r.category)}</Badge> : null}
                        </span>
                        <span className={cn(folded, "block break-all")}>{r.approver}</span>
                      </td>
                      <td className={cn(cell, wide)}>{r.category ? <Badge>{t(r.category)}</Badge> : "-"}</td>
                      <td className={cn(cell, "whitespace-nowrap text-end font-medium tabular-nums text-zinc-900")}>{fmtMoney(r.amount)}</td>
                      <td className={cn(cell, wide, "break-words text-zinc-600")}>{r.reason}</td>
                      <td className={cn(cell, wide, "break-words text-zinc-600")}>{r.approver || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mx-auto max-w-md py-8 text-center text-sm text-zinc-500">
                {t("No petty cash vouchers for this property yet. Post one above - other hotels keep their own lists.")}
              </p>
            )}
          </SectionCard>
        ) : null}
      </div>
    </>
  )
}

function Stat({ tint, label, action, children }: { tint: string; label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 rounded-xl px-4 py-3", tint)}>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <p className="text-[13px] text-zinc-600">{label}</p>
        {action}
      </div>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900">{children}</p>
    </div>
  )
}

/** The standing float, changed in its own card. */
function Imprest({ value, canEdit, onSaved }: { value?: number; canEdit: boolean; onSaved: () => void }) {
  const { t } = useT()
  const [typed, setTyped] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pencil = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const open = typed !== null
  // the keyboard goes back to the pencil
  useEffect(() => {
    if (wasOpen.current && !open) pencil.current?.focus()
    wasOpen.current = open
  }, [open])
  const close = () => {
    setTyped(null)
    setError(null)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy || !typed) return
    setBusy(true)
    setError(null)
    try {
      await call("kamra.cashier.set_petty_cash_float", { property: getCurrentProperty(), amount: Number(typed) })
      close()
      pushDone(t("Saved"))
      onSaved()
    } catch (err) {
      setError(serverError(err))
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <Stat tint="bg-emerald-50" label={t("Imprest (this property)")} action={canEdit && value !== undefined ? (
        <button ref={pencil} type="button" aria-label={t("Edit {v0}", { v0: t("Imprest (this property)") })}
          onClick={() => setTyped(String(value))}
          className="grid size-6 shrink-0 place-items-center rounded text-zinc-500 hover:bg-white hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-brand-600">
          <Pencil className="size-3.5" aria-hidden />
        </button>
      ) : null}>
        <Figure ready={value !== undefined}>{fmtMoney(value)}</Figure>
      </Stat>
    )
  }
  return (
    <form className="col-span-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm @[48rem]:col-span-1" onSubmit={(e) => void save(e)}
      onKeyDown={(e) => { if (e.key === "Escape") close() }}>
      <Problem text={error} />
      <label className="block">
        <span className="mb-1 block text-[13px] text-zinc-600">{t("Imprest for this property")} ({cur()})</span>
        <input autoFocus type="number" min="0" step="any" inputMode="decimal" value={typed} onChange={(e) => setTyped(e.target.value)}
          className={cn(box, "w-full tabular-nums")} />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={busy || typed === ""}>{t("Save imprest")}</Button>
        <Button type="button" variant="ghost" onClick={close}>{t("Cancel")}</Button>
      </div>
    </form>
  )
}

function NewVoucher({ day, onPosted }: { day: string; onPosted: () => void }) {
  const { t } = useT()
  const { withPin } = useCashierAuth()
  const [payee, setPayee] = useState("")
  const [category, setCategory] = useState("Miscellaneous")
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = useRef<HTMLInputElement>(null)
  const ready = !!payee && !!amount && !!reason

  async function post(e: FormEvent) {
    e.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError(null)
    try {
      await withPin((pin) => call("kamra.cashier.post_petty_cash", {
        property: getCurrentProperty(), amount: Number(amount), payee, category, reason, pin,
      }))
      pushDone(t("Voucher posted: {amount}", { amount: fmtMoney(amount) }))
      setPayee("")
      setAmount("")
      setReason("")
      first.current?.focus()
      onPosted()
    } catch (err) {
      setError(serverError(err))
    } finally {
      setBusy(false)
    }
  }

  const field = (label: string, input: ReactNode, className?: string) => (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-zinc-600">{label}</span>
      {input}
    </label>
  )
  return (
    <SectionCard title={t("New voucher")} tint="bg-brand-50">
      <Problem text={error} />
      <form className="px-2 pt-1 text-sm" onSubmit={(e) => void post(e)}>
        <div className="grid gap-3 @[34rem]:grid-cols-2 @[52rem]:grid-cols-[auto_minmax(0,1fr)_11rem_9rem]">
          <div>
            <span className="mb-1 block text-zinc-600">{t("Date")}</span>
            {/* the server dates a voucher with the business date */}
            <span className="block whitespace-nowrap py-1.5 font-medium text-zinc-900 @[52rem]:pe-4">{shortDay(day)}</span>
          </div>
          {field(t("Payee"),
            <input ref={first} className={cn(box, "w-full")} maxLength={120} value={payee} onChange={(e) => setPayee(e.target.value)} />)}
          {field(t("Category"),
            <select className={cn(box, "w-full")} value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            </select>)}
          {field(`${t("Amount")} (${cur()})`,
            <input type="number" min="0" step="any" inputMode="decimal" className={cn(box, "w-full text-end tabular-nums")}
              value={amount} onChange={(e) => setAmount(e.target.value)} />)}
          {field(t("Reason"),
            <input className={cn(box, "w-full")} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />,
            "@[34rem]:col-span-full")}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-xs text-zinc-500">
            {t("Posts against this property's open till. Open My Till first if the drawer is closed.")}
          </p>
          <Button type="submit" className="ms-auto" disabled={busy || !ready}>{t("Post voucher")}</Button>
        </div>
      </form>
    </SectionCard>
  )
}
