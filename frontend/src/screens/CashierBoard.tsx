/** All tills: the ones that closed over or short, who holds which, what is in
 *  the safe and on its way to it, and the terminals themselves (name, outlet,
 *  which printer prints its bills). */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowDown, ArrowRight, ArrowUp, Lock, Plus, Unlock } from "lucide-react"

import ActiveStatus from "../components/ActiveStatus"
import { InfoTip } from "../components/InfoTip"
import TerminalSheet, { type Outlet, type Printer, type Terminal } from "../components/TerminalSheet"
import { Button } from "../components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useCashierAuth } from "../lib/cashierAuth"
import { useT } from "../lib/i18n"
import { cur, fmtMoney, useLocale } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { serverError } from "../lib/resource"
import { clock, shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

type BoardSession = {
  name: string
  user: string
  cashier_id?: string
  opened_at: string
  expected_cash: number
}
type Till = {
  name: string | null
  terminal_name: string
  kind: string
  outlet: string | null
  is_default: boolean
  sessions: BoardSession[]
  safe?: { balance: number; in_transit: number; received: number }
}
type Transfer = {
  name: string
  amount: number
  from_terminal: string | null
  to_terminal: string
  requested_by: string
}
type Review = {
  name: string
  user: string
  cashier_terminal: string | null
  variance: number
  business_date: string
}
type Board = {
  business_date: string
  tills: Till[]
  pending_transfers: Transfer[]
  variance_review: Review[]
}
type Loaded = { board: Board; terminals: Terminal[]; printers: Printer[]; outlets: Outlet[] }
type Part = "review" | "cash"

const cell = "px-2 py-2.5 align-top"
/** a column that a narrow page folds under the name */
const wide = "hidden @[44rem]:table-cell"
const folded = "block text-xs font-normal text-zinc-500 @[44rem]:hidden"
/** a narrow page puts the button under the amount, not beside it */
const stacked = "@max-[44rem]:grid @max-[44rem]:grid-cols-[minmax(0,1fr)_auto]"
const headRow = "border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium"

function Problem({ text }: { text?: string }) {
  const { t } = useT()
  return text ? <p role="alert" className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(text)}</p> : null
}

function Section({ title, tint, tip, action, children }: {
  title: string
  tint: string
  tip?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className={cn("min-h-12 gap-3 rounded-t-xl pb-2 pt-2", tint)}>
        <div className="flex items-center gap-1.5">
          <CardTitle>{title}</CardTitle>
          {tip ? <InfoTip>{tip}</InfoTip> : null}
        </div>
        {action}
      </CardHeader>
      <CardContent className="@container pt-2">{children}</CardContent>
    </Card>
  )
}

export default function CashierBoard() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const { allowed } = useAuth()
  const { withPin } = useCashierAuth()
  const property = getCurrentProperty()
  const canEdit = allowed("Cashier Session", "manage_cash_office", ["Finance", "Hotel Admin", "System Manager", "Administrator"])
  const canReceive = allowed("Cashier Session", "operate_till", ["Front Desk", "Finance", "Hotel Admin", "System Manager"])
  // names only, for the terminal list; not every till role may read them
  const seesPrinters = allowed("Kitchen Printer", "print_tickets")
  const seesOutlets = allowed("POS Order", "take_orders")
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ part: Part; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<Terminal | "new" | null>(null)

  const load = useCallback(async () => {
    try {
      const [board, terminals, printers, outlets] = await Promise.all([
        call<Board>("kamra.cashier.tills_board", { property }),
        call<Terminal[]>("kamra.cashier.terminals", { property, include_disabled: 1 }),
        seesPrinters ? call<Printer[]>("kamra.printing.printers", { property }) : [],
        seesOutlets ? call<Outlet[]>("kamra.pos.outlets", { property }) : [],
      ])
      setData({ board, terminals, printers, outlets })
      setError(null)
    } catch (e) {
      setError(serverError(e))
    }
  }, [property, seesPrinters, seesOutlets])
  useEffect(() => {
    void load()
  }, [load])

  /** true when it went through */
  const act = async (part: Part, done: string, fn: () => Promise<unknown>) => {
    setBusy(true)
    setFailed(null)
    try {
      await fn()
      pushDone(done)
      await load()
      return true
    } catch (e) {
      setFailed({ part, text: serverError(e) })
      return false
    } finally {
      setBusy(false)
    }
  }

  // an id is "<property>-<name>": the name still reads when this role can't list them
  const short = (id: string) => (id.startsWith(`${property}-`) ? id.slice(property.length + 1) : id)
  const outletName = (id: string) => data?.outlets.find((o) => o.name === id)?.outlet_name ?? short(id)
  const printerName = (id: string) => data?.printers.find((p) => p.name === id)?.printer_name ?? short(id)
  const tillName = (id: string | null) =>
    id ? (data?.terminals.find((x) => x.name === id)?.terminal_name ?? short(id)) : t("Default")

  const board = data?.board
  const review = board?.variance_review ?? []
  const transfers = board?.pending_transfers ?? []
  const offices = (board?.tills ?? []).filter((x) => x.safe && x.name)
  const problem = (part: Part) => (failed?.part === part ? failed.text : undefined)

  return (
    <>
      <PageTitle>{t("All tills")}</PageTitle>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm text-zinc-500">
            {t("Business date")}{" "}
            <span className="font-medium text-zinc-900">{shortDay(board?.business_date) || "-"}</span>
          </p>
          <Link to="/cashier" className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50">
            {t("My till")}
          </Link>
        </div>

        {error ? <LoadFailedBanner error={error} onRetry={() => void load()} /> : null}
        {!data && !error ? (
          <div className="space-y-4" aria-busy="true" aria-label={t("Loading…")}>
            {["h-56", "h-32", "h-56"].map((h, i) => <div key={i} className={cn("animate-pulse rounded-xl bg-zinc-100", h)} />)}
          </div>
        ) : null}

        {review.length ? (
          <Section title={`${t("Tills to review")} (${review.length})`} tint="bg-amber-50">
            <Problem text={problem("review")} />
            <p className="px-2 pb-1 text-sm text-zinc-600">{t("Closed over or short by more than the allowed variance.")}</p>
            <table className="w-full text-sm @max-[44rem]:block">
              <thead className="@max-[44rem]:block">
                <tr className={cn(headRow, stacked)}>
                  <th className={cell}>{t("Till")}</th>
                  <th className={cn(cell, wide)}>{t("Cashier")}</th>
                  <th className={cn(cell, wide)}>{t("Business date")}</th>
                  <th className={cn(cell, "!text-end")}>{t("Variance")}</th>
                  {canEdit ? <th className={cn(cell, wide)}><span className="sr-only">{t("Approve")}</span></th> : null}
                </tr>
              </thead>
              <tbody className="@max-[44rem]:block divide-y divide-zinc-100">
                {review.map((x) => {
                  const Icon = x.variance < 0 ? ArrowDown : ArrowUp
                  // isolated, so that a right-to-left text keeps the currency in front
                  const amount = `\u2068${fmtMoney(Math.abs(x.variance))}\u2069`
                  return (
                    <tr key={x.name} className={stacked}>
                      <td className={cn(cell, "row-span-2 font-medium text-zinc-900")}>
                        {tillName(x.cashier_terminal)}
                        <span className={cn(folded, "break-all")}>{x.user}</span>
                        <span className={folded}>{shortDay(x.business_date)}</span>
                      </td>
                      <td className={cn(cell, wide, "text-zinc-600")}>{x.user}</td>
                      <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{shortDay(x.business_date)}</td>
                      <td className={cn(cell, "whitespace-nowrap text-end font-medium tabular-nums",
                        x.variance < 0 ? "text-rose-700" : "text-amber-700 dark:text-amber-300")}>
                        <Icon className="me-1 inline size-3.5 align-[-2px]" aria-hidden />
                        {x.variance < 0 ? t("Short by {amount}", { amount }) : t("Over by {amount}", { amount })}
                      </td>
                      {canEdit ? (
                        <td className={cn(cell, "w-px !py-1 text-end @max-[44rem]:col-start-2 @max-[44rem]:w-auto @max-[44rem]:!pb-2.5")}>
                          <Button variant="outline" disabled={busy}
                            aria-label={`${t("Approve")}: ${tillName(x.cashier_terminal)}, ${x.user}`}
                            onClick={() => void act("review", t("Approved"), () =>
                              call("kamra.cashier.approve_variance", { session: x.name }))}>
                            {t("Approve")}
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Section>
        ) : null}

        {board ? (
          <Section title={t("Tills")} tint="bg-brand-50">
            <table className="w-full text-sm">
              <thead>
                <tr className={headRow}>
                  <th className={cell}>{t("Till")}</th>
                  <th className={cell}>{t("Status")}</th>
                  <th className={cn(cell, wide)}>{t("Cashier")}</th>
                  <th className={cn(cell, wide)}>{t("Opened")}</th>
                  <th className={cn(cell, "!text-end")}>{t("Expected cash")}</th>
                </tr>
              </thead>
              {/* a till is one group of rows: the Default till can be open for several people */}
              {board.tills.map((x) => (
                <tbody key={x.name ?? "default"} className="border-b border-zinc-100 last:border-0">
                  {(x.sessions.length ? x.sessions : [null]).map((s, i) => (
                    <tr key={s?.name ?? "closed"}>
                      {i ? null : (
                        <td rowSpan={x.sessions.length || 1} className={cn(cell, "font-medium text-zinc-900 @[44rem]:w-2/5")}>
                          {x.is_default ? t("Default") : x.terminal_name}
                          <span className="block text-xs font-normal text-zinc-500">
                            {t(x.kind)}{x.outlet ? ` · ${outletName(x.outlet)}` : ""}
                          </span>
                          {x.is_default && s ? (
                            <span className="block text-xs font-normal text-zinc-500">{t("Sessions opened without choosing a till.")}</span>
                          ) : null}
                        </td>
                      )}
                      <td className={cn(cell, "text-zinc-700")}>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          {s ? <Unlock className="size-3.5 text-emerald-600" aria-hidden /> : <Lock className="size-3.5 text-zinc-400" aria-hidden />}
                          {s ? t("Open") : t("Closed")}
                        </span>
                        {s ? <span className={cn(folded, "break-words")}>{s.cashier_id || s.user} · {clock(s.opened_at)}</span> : null}
                      </td>
                      <td className={cn(cell, wide, "text-zinc-600")}>{s ? s.cashier_id || s.user : "-"}</td>
                      <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{s ? clock(s.opened_at) : "-"}</td>
                      <td className={cn(cell, "whitespace-nowrap text-end font-medium tabular-nums text-zinc-900")}>
                        {s ? fmtMoney(s.expected_cash) : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </Section>
        ) : null}

        {offices.length || transfers.length ? (
          <Section title={t("Cash on its way to the cash office")} tint="bg-emerald-50"
            tip={t("Received is all the cash the office has taken in so far. In the safe is what is left of it after banking.")}>
            <Problem text={problem("cash")} />
            <div className="divide-y divide-zinc-100">
              {offices.map((x) => (
                <Safe key={x.name} office={x} named={offices.length > 1} canBank={canEdit} busy={busy}
                  onBank={(amount) => act("cash", t("Banked: {amount}", { amount: fmtMoney(amount) }), () =>
                    withPin((pin) => call("kamra.cashier.bank_deposit", { cash_office: x.name, amount, pin })))} />
              ))}
            </div>
            {transfers.length ? (
              <ul className={cn("divide-y divide-zinc-100", offices.length > 0 && "mt-1 border-t border-zinc-100")}>
                {transfers.map((x) => (
                  <li key={x.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-x-1.5 font-medium text-zinc-900">
                        {tillName(x.from_terminal)}
                        <ArrowRight className="size-3.5 text-zinc-500 rtl:-scale-x-100" aria-label={t("To")} />
                        {tillName(x.to_terminal)}
                      </span>
                      <span className="block break-all text-xs text-zinc-500">{x.requested_by}</span>
                    </span>
                    <span className="ms-auto flex items-center gap-3">
                      <span className="font-medium tabular-nums text-zinc-900">{fmtMoney(x.amount)}</span>
                      {canReceive ? (
                        <Button variant="outline" disabled={busy}
                          aria-label={`${t("Received")}: ${tillName(x.from_terminal)}, ${fmtMoney(x.amount)}`}
                          onClick={() => void act("cash", t("Cash received: {amount}", { amount: fmtMoney(x.amount) }), () =>
                            withPin((pin) => call("kamra.cashier.receive_transfer", { transfer: x.name, pin })))}>
                          {t("Received")}
                        </Button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>
        ) : null}

        {data ? (
          <Section title={t("Terminals")} tint="bg-zinc-50"
            tip={t("Name each till, tie it to an outlet, and choose the printer that prints its bills. Without terminals everyone uses the Default till.")}
            action={canEdit ? (
              <Button onClick={() => setEditing("new")}>
                <Plus className="size-4" aria-hidden />
                {t("Add terminal")}
              </Button>
            ) : null}>
            {data.terminals.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className={headRow}>
                    <th className={cell}>{t("Name")}</th>
                    <th className={cn(cell, wide)}>{t("Kind")}</th>
                    <th className={cn(cell, wide)}>{t("Outlet")}</th>
                    <th className={cn(cell, wide)}>{t("Bill printer")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Default opening float")}</th>
                    <th className={cell}>{t("Status")}</th>
                    {canEdit ? <th className={cell}><span className="sr-only">{t("Edit")}</span></th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {data.terminals.map((x) => {
                    const printer = x.bill_printer ? printerName(x.bill_printer) : t("This device")
                    return (
                      <tr key={x.name}>
                        <td className={cn(cell, "font-medium text-zinc-900")}>
                          {x.terminal_name}
                          <span className={folded}>{t(x.kind)}{x.outlet ? ` · ${outletName(x.outlet)}` : ""}</span>
                          <span className={folded}>{t("Bill printer")}: {printer}</span>
                          <span className={folded}>{t("Default opening float")}: {fmtMoney(x.default_float)}</span>
                        </td>
                        <td className={cn(cell, wide, "text-zinc-600")}>{t(x.kind)}</td>
                        <td className={cn(cell, wide, "text-zinc-600")}>{x.outlet ? outletName(x.outlet) : "-"}</td>
                        <td className={cn(cell, wide, "text-zinc-600")}>{printer}</td>
                        <td className={cn(cell, wide, "whitespace-nowrap text-end tabular-nums text-zinc-900")}>{fmtMoney(x.default_float)}</td>
                        <td className={cell}><ActiveStatus disabled={x.disabled} /></td>
                        {canEdit ? (
                          <td className={cn(cell, "w-px !py-1 text-end")}>
                            <Button variant="outline" aria-label={t("Edit {v0}", { v0: x.terminal_name })} onClick={() => setEditing(x)}>
                              {t("Edit")}
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <p className="py-8 text-center text-sm text-zinc-500">
                {t("No terminals yet. Everyone works from the Default till, as before.")}
              </p>
            )}
          </Section>
        ) : null}
      </div>

      {editing && data ? (
        <TerminalSheet terminal={editing === "new" ? undefined : editing} outlets={data.outlets} printers={data.printers}
          outletName={outletName} printerName={printerName}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            pushDone(t("Saved"))
            void load()
          }} />
      ) : null}
    </>
  )
}

/** One cash office: what it holds, what is coming, and cash leaving for the bank. */
function Safe({ office, named, canBank, busy, onBank }: {
  office: Till
  /** say which office, when there are several */
  named: boolean
  canBank: boolean
  busy: boolean
  onBank: (amount: number) => Promise<boolean>
}) {
  const { t } = useT()
  const [amount, setAmount] = useState("")
  const figures: [string, number | undefined][] = [
    [t("In the safe"), office.safe?.balance],
    [t("On its way"), office.safe?.in_transit],
    [t("Received"), office.safe?.received],
  ]

  async function bank(e: FormEvent) {
    e.preventDefault()
    if (busy || !(Number(amount) > 0)) return
    if (await onBank(Number(amount))) setAmount("")
  }

  return (
    <div className="px-2 py-2.5">
      {named ? <p className="mb-1 text-sm font-medium text-zinc-900">{office.terminal_name}</p> : null}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <dl className="flex flex-wrap gap-x-10 gap-y-2">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt className="text-[13px] text-zinc-600">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums text-zinc-900">{fmtMoney(value)}</dd>
            </div>
          ))}
        </dl>
        {canBank ? (
          <form className="flex items-end gap-2 text-sm" onSubmit={(e) => void bank(e)}>
            <label className="block">
              <span className="mb-1 block text-zinc-600">{t("Amount to bank")} ({cur()})</span>
              <input type="number" min="0" step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                className="w-40 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600" />
            </label>
            <Button type="submit" variant="soft" disabled={busy || !(Number(amount) > 0)}>{t("Bank it")}</Button>
          </form>
        ) : null}
      </div>
    </div>
  )
}
