/** Sessions: every till session of one business date, with what it should
 *  hold, what was counted and the difference. A till is opened and closed
 *  here with the same forms as on My till. */
import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { Lock, Unlock } from "lucide-react"

import { CloseTillForm, OpenTillForm, type FreeTill } from "../components/TillForms"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import {
  PrimaryAction,
  SelectBox,
  copySelectedAction,
  exportSelectedAction,
  useRowSelection,
} from "../components/ui/row-selection"
import { SectionCard } from "../components/ui/section-card"
import { Sheet } from "../components/ui/sheet"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { downloadCsv } from "../lib/csv"
import { useT } from "../lib/i18n"
import { fmtAmount, fmtMoney, useLocale } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { serverError } from "../lib/resource"
import { cn } from "../lib/utils"

type Row = {
  name: string
  cashier_id?: string
  user: string
  terminal?: string
  business_date: string
  status: string
  opening_float: number
  system_cash: number
  expected_cash: number
  counted_cash: number
  variance: number
}
type Terminal = FreeTill & { open_session: { user: string } | null }
type Loaded = {
  day: string
  rows: Row[]
  terminals: Terminal[]
  /** the user has a till open already */
  mine: boolean
}
type Counting = { name: string; expected_cash?: number; denominations?: number[] }

const cell = "px-2 py-2.5 align-top"
/** a column that a narrow page folds under the cashier */
const wide = "hidden @[44rem]:table-cell"
const folded = "block text-xs font-normal text-zinc-500 @[44rem]:hidden"
const figure = "whitespace-nowrap text-end tabular-nums"

/** who may count a till that isn't their own (close_session) */
const CLOSES_ANY = ["Finance", "Night Auditor", "Hotel Admin", "System Manager", "Administrator"]

export default function CashierSessions() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const { allowed, roles, userId } = useAuth()
  const property = getCurrentProperty()
  const operates = allowed("Cashier Session", "operate_till", ["Front Desk", "Finance", "Hotel Admin", "System Manager"])
  const closesAny = roles.some((r) => CLOSES_ANY.includes(r))
  // "" is the business date, whatever it is now
  const [picked, setPicked] = useState("")
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [closing, setClosing] = useState<Row | null>(null)
  const [asked, setAsked] = useState(0)
  const reload = () => setAsked((n) => n + 1)

  const load = useCallback(async (): Promise<Loaded> => {
    const [mine, terminals] = await Promise.all([
      call<{ session: string | null; business_date: string }>("kamra.cashier.my_till", { property }),
      call<Terminal[]>("kamra.cashier.terminals", { property }),
    ])
    const day = picked || mine.business_date
    const { sessions } = await call<{ sessions: Row[] }>("kamra.cashier.list_sessions", { property, business_date: day })
    return { day, rows: sessions, terminals, mine: !!mine.session }
  }, [property, picked])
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

  const rows = data?.rows ?? []
  const free = (data?.terminals ?? []).filter((x) => !x.open_session)
  const canOpen = operates && !!data && (!data.mine || free.length > 0)
  const nameOf = (r: Row) => r.cashier_id || r.user
  const selection = useRowSelection<Row>(rows, (r) => r.name, [data?.day])
  const headState = selection.state(rows)
  const tableOf = (list: Row[]) => ({
    header: [t("Cashier"), t("User"), t("Business date"), t("Status"), t("Float"), t("Cash"), t("Expected"), t("Counted"), t("Variance")],
    rows: list.map((r) => [nameOf(r), r.user, r.business_date, r.status, r.opening_float, r.system_cash, r.expected_cash, r.counted_cash, r.variance]),
  })
  const listActions = [
    exportSelectedAction<Row>((list) => {
      const { header, rows: body } = tableOf(list)
      downloadCsv(`cashier-sessions-${data?.day}`, header, body)
    }),
    copySelectedAction<Row>(tableOf),
  ]

  // the Close button goes with the till it closed: the keyboard stays on the row
  const links = useRef(new Map<string, HTMLAnchorElement>())
  const closeButton = (r: Row) => r.status === "Open" && (closesAny || r.user === userId) ? (
    <Button variant="outline" aria-label={`${t("Close till")}: ${nameOf(r)}`} onClick={() => setClosing(r)}>
      {t("Close")}
    </Button>
  ) : null

  return (
    <>
      <PageTitle>{t("Sessions")}</PageTitle>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={listActions} topBar
        add={canOpen ? { label: t("Open a till"), onClick: () => setOpening(true) } : undefined} />
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-sm text-zinc-500">
            {t("Business date")}
            <input type="date" value={picked || data?.day || ""} onChange={(e) => setPicked(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600" />
          </label>
          <Link to="/cashier" className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50">
            {t("My till")}
          </Link>
        </div>

        {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
        {!data && !error ? (
          <div className="h-56 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        ) : null}

        {data ? (
          <SectionCard title={`${t("Sessions")} (${rows.length})`} tint="bg-brand-50">
            {rows.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium">
                    <th className={cn(cell, "w-8")}>
                      <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
                        onChange={() => selection.toggleAll(rows)} label={t("Select all")} />
                    </th>
                    <th className={cell}>{t("Cashier")}</th>
                    <th className={cn(cell, wide)}>{t("Status")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Float")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Cash")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Expected")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Counted")}</th>
                    <th className={cn(cell, "!text-end")}>{t("Variance")}</th>
                    <th className={cn(cell, wide)}><span className="sr-only">{t("Close till")}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {rows.map((r) => {
                    const open = r.status === "Open"
                    // an open till isn't counted yet: its zeros would read as a result
                    const counted = open ? "-" : fmtAmount(r.counted_cash)
                    const button = closeButton(r)
                    const status = (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        {open ? <Unlock className="size-3.5 text-emerald-600" aria-hidden /> : <Lock className="size-3.5 text-zinc-400" aria-hidden />}
                        {t(r.status)}
                      </span>
                    )
                    const off = open ? 0 : Number(r.variance || 0)
                    return (
                      <tr key={r.name}>
                        <td className={cell}>
                          <SelectBox checked={selection.isSelected(r)} onChange={() => selection.toggle(r)}
                            label={t("Select {name}", { name: nameOf(r) })} />
                        </td>
                        <td className={cn(cell, "break-words")}>
                          <Link to={`/cashier/shift-report?session=${r.name}`} className="font-medium text-brand-700 hover:underline"
                            ref={(el) => {
                              if (el) links.current.set(r.name, el)
                              else links.current.delete(r.name)
                            }}>
                            {nameOf(r)}
                          </Link>
                          <span className="block break-all text-xs text-zinc-500">{r.user}</span>
                          {r.terminal ? <span className="block text-xs text-zinc-500">{r.terminal}</span> : null}
                          <span className={cn(folded, "mt-1 !text-sm !text-zinc-700")}>{status}</span>
                          {([["Float", fmtAmount(r.opening_float)], ["Cash", fmtAmount(r.system_cash)],
                            ["Expected", fmtAmount(r.expected_cash)], ["Counted", counted]] as const).map(([label, value]) => (
                            <span key={label} className={cn(folded, "tabular-nums")}>{t(label)}: {value}</span>
                          ))}
                        </td>
                        <td className={cn(cell, wide, "text-zinc-700")}>{status}</td>
                        <td className={cn(cell, wide, figure, "text-zinc-600")}>{fmtAmount(r.opening_float)}</td>
                        <td className={cn(cell, wide, figure, "text-zinc-600")}>{fmtAmount(r.system_cash)}</td>
                        <td className={cn(cell, wide, figure, "font-medium text-zinc-900")}>{fmtAmount(r.expected_cash)}</td>
                        <td className={cn(cell, wide, figure, "font-medium text-zinc-900")}>{counted}</td>
                        <td className={cn(cell, figure, "font-medium",
                          off < 0 ? "text-rose-700" : off > 0 ? "text-amber-700 dark:text-amber-300" : "text-zinc-900")}>
                          {/* left to right, so that the minus stays in front */}
                          <bdi dir="ltr" className={button ? "hidden @[44rem]:inline" : undefined}>{open ? "-" : fmtAmount(off)}</bdi>
                          {/* a narrow page has the button in place of a count not made yet */}
                          {button ? <span className="@[44rem]:hidden">{button}</span> : null}
                        </td>
                        <td className={cn(cell, wide, "w-px !py-1 text-end")}>{button}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <p className="py-8 text-center text-sm text-zinc-500">{t("No sessions for this date.")}</p>
            )}
          </SectionCard>
        ) : null}
      </div>

      {opening && data ? (
        <Sheet title={t("Open a till")} onClose={() => setOpening(false)}>
          <OpenTillForm free={free} another={data.mine} onCancel={() => setOpening(false)}
            onOpened={() => {
              setOpening(false)
              setPicked("") // a till opens on the business date
              reload()
              pushDone(t("Till opened"))
            }} />
        </Sheet>
      ) : null}
      {closing ? (
        <CloseSheet row={closing} name={nameOf(closing)} onClose={() => setClosing(null)}
          onClosed={(variance) => {
            links.current.get(closing.name)?.focus()
            setClosing(null)
            reload()
            pushDone(t("Session closed. Variance {amount}", { amount: fmtMoney(variance) }))
          }} />
      ) : null}
    </>
  )
}

/** Counts one till, against what it holds now rather than when the list loaded. */
function CloseSheet({ row, name, onClose, onClosed }: {
  row: Row
  name: string
  onClose: () => void
  onClosed: (variance: number) => void
}) {
  const { t } = useT()
  const [session, setSession] = useState<Counting | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try {
      setSession(await call<Counting>("kamra.cashier.session_report", { session: row.name }))
      setError(null)
    } catch (e) {
      setError(serverError(e))
    }
  }, [row.name])
  useEffect(() => {
    void load()
  }, [load])

  return (
    <Sheet title={t("Close till")} description={[name, row.user, row.terminal].filter((x, i, all) => x && all.indexOf(x) === i).join(" · ")}
      onClose={onClose}>
      {error ? <LoadFailedBanner error={error} onRetry={() => void load()} /> : null}
      {session ? <CloseTillForm session={session} onClosed={onClosed} />
        : error ? null : <div className="h-64 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />}
    </Sheet>
  )
}
