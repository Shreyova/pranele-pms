import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { ArrowDownToLine, Banknote, ChevronRight, TriangleAlert, Unlock, X } from "lucide-react"
import { Link } from "react-router-dom"

import { Button } from "../components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { NumberStepper } from "../components/ui/number-stepper"
import { PageTitle } from "../components/ui/page-title"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useCashierAuth } from "../lib/cashierAuth"
import { uiDateLocale, useT } from "../lib/i18n"
import { cur, fmtAmount, fmtMoney, useLocale } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { useRental } from "../lib/rental"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"

type Terminal = {
  name: string
  terminal_name: string
  kind: string
  default_float: number
  open_session: { user: string } | null
}

type Transaction = {
  name: string
  kind: string
  mode: string
  amount: number
  folio?: string
  pos_order?: string
  reference?: string
  notes?: string
  posted_at?: string
}

type Session = {
  open: boolean
  name?: string
  terminal?: string
  open_tills?: { name: string; terminal: string }[]
  business_date?: string
  cashier_id?: string
  opened_at?: string
  opening_float?: number
  system_cash?: number
  system_card?: number
  system_upi?: number
  paid_outs?: number
  drops?: number
  petty_cash?: number
  expected_cash?: number
  denominations?: number[]
  totals?: { foreign_cash?: number }
  transactions?: Transaction[]
}

const box = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const SHORT = 10

const round = (n: number) => Math.round(n * 100) / 100

/** "2:05 PM" today, "22 Dec, 11:40 PM" on another day. */
function clock(at?: string) {
  if (!at) return ""
  const time = new Date(at.replace(" ", "T").slice(0, 19))
    .toLocaleTimeString(uiDateLocale(undefined), { hour: "numeric", minute: "2-digit" })
  return at.slice(0, 10) === todayPlus(0) ? time : `${shortDay(at)}, ${time}`
}

function Problem({ text }: { text: string | null }) {
  const { t } = useT()
  return text ? <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(text)}</p> : null
}

export default function CashierTill() {
  const { t } = useT()
  const rental = useRental()
  const { allowed } = useAuth()
  // the country's instant modes (system_upi bucket), "" where it has none
  const instant = useLocale().instant_payment_modes.join(" / ")
  const [session, setSession] = useState<Session | null>(null)
  const [terminals, setTerminals] = useState<Terminal[]>([])
  // the open till on screen, when there are several
  const [picked, setPicked] = useState<string | undefined>()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<"drop" | "out" | null>(null)

  const load = useCallback(async (till?: string) => {
    const property = getCurrentProperty()
    const [s, all] = await Promise.all([
      call<Session>("kamra.cashier.current_session", { property, session: till }),
      call<Terminal[]>("kamra.cashier.terminals", { property }),
    ])
    return { s, all }
  }, [])
  const [asked, setAsked] = useState(0)
  const reload = () => setAsked((n) => n + 1)
  useEffect(() => {
    let live = true
    load(picked).then(
      ({ s, all }) => {
        if (!live) return
        setSession(s)
        setTerminals(all)
        setError(null)
      },
      (e) => { if (live) setError(serverError(e)) },
    )
    return () => { live = false }
  }, [load, picked, asked])

  const operates = allowed("Cashier Session", "operate_till", ["Front Desk", "Finance", "Hotel Admin", "System Manager"])
  const free = terminals.filter((x) => !x.open_session)
  const tills = session?.open_tills ?? []
  const canAdd = operates && !!session?.open && free.length > 0
  const link = "rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50"

  const opened = (s: Session) => {
    setAdding(false)
    setPicked(s.name)
    reload()
    pushDone(t("Till opened"))
  }

  return (
    <>
      <PageTitle>{t("My till")}</PageTitle>
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-sm text-zinc-500">
            {t("Business date")}{" "}
            <span className="font-medium text-zinc-900">{shortDay(session?.business_date) || "-"}</span>
            {session?.open ? (
              <>
                {" · "}{t("Till")}{" "}
                <span className="font-medium text-zinc-900">{session.terminal || t("Default")}</span>
                {session.opened_at ? <>{" · "}{t("Open since {time}", { time: clock(session.opened_at) })}</> : null}
                {session.cashier_id ? <>{" · "}{t("Cashier")} {session.cashier_id}</> : null}
              </>
            ) : null}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link to="/cashier/shift-report" className={link}>{t("Shift report")}</Link>
            {rental ? null : (
              <>
                <Link to="/cashier/board" className={link}>{t("All tills")}</Link>
                <Link to="/cashier/sessions" className={link}>{t("All sessions")}</Link>
              </>
            )}
          </div>
        </div>

        {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
        {!session && !error ? (
          <div className="space-y-4" aria-busy="true" aria-label={t("Loading…")}>
            {["h-20", "h-24", "h-64"].map((h) => <div key={h} className={cn("animate-pulse rounded-xl bg-zinc-100", h)} />)}
          </div>
        ) : null}

        {tills.length > 1 || canAdd ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-zinc-500">{t("Your open tills")}</span>
            {tills.map((x) => (
              <button key={x.name} type="button" aria-pressed={x.name === session?.name} onClick={() => setPicked(x.name)}
                className={cn("rounded-full border px-3 py-1 font-medium",
                  x.name === session?.name
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50")}>
                {t(x.terminal)}
              </button>
            ))}
            {canAdd && !adding ? (
              <Button variant="soft" onClick={() => setAdding(true)}>
                <Unlock className="size-4" aria-hidden />
                {t("Open till")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {session && (!session.open || adding) ? (
          <OpenCard free={free} another={session.open} operates={operates} onOpened={opened}
            onCancel={session.open ? () => setAdding(false) : undefined} />
        ) : null}

        {session?.open ? (
          <>
            <div className="grid grid-cols-2 gap-3 @[42rem]:grid-cols-4 @[70rem]:grid-cols-7">
              <Stat tint="bg-zinc-100" label={t("Float")} value={session.opening_float} />
              <Stat tint="bg-emerald-50" label={t("Cash in")} value={session.system_cash} />
              <Stat tint="bg-sky-50" label={t("Card")} value={session.system_card} />
              {instant ? <Stat tint="bg-brand-50" label={t(instant)} value={session.system_upi} /> : null}
              {Number(session.totals?.foreign_cash)
                ? <Stat tint="bg-violet-50 dark:bg-violet-500/15" label={t("Foreign cash")} value={session.totals?.foreign_cash} />
                : null}
              <Stat tint="bg-amber-50" label={t("Paid outs")} value={session.paid_outs} />
              <Stat tint="bg-rose-50" label={t("Drops")} value={session.drops} />
              <Stat tint="bg-zinc-100" label={t("Petty cash")} value={session.petty_cash} />
            </div>

            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div>
                  <p className="text-sm text-zinc-500">{t("Expected cash")}</p>
                  <p className="text-3xl font-semibold tracking-tight tabular-nums text-zinc-900">{fmtMoney(session.expected_cash)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {operates ? (
                    <>
                      <Button variant="soft" onClick={() => setAsking("drop")}>
                        <ArrowDownToLine className="size-4" aria-hidden />
                        {t("Cash drop")}
                      </Button>
                      <Button variant="outline" onClick={() => setAsking("out")}>
                        <Banknote className="size-4" aria-hidden />
                        {t("Paid out")}
                      </Button>
                    </>
                  ) : null}
                  <Link to="/cashier/petty-cash" className="px-2 text-sm font-medium text-brand-700 hover:underline">
                    {t("Petty cash →")}
                  </Link>
                </div>
              </CardContent>
            </Card>

            <div className="grid items-start gap-4 @[56rem]:grid-cols-[minmax(0,1fr)_22rem]">
              <Transactions key={`t-${session.name}`} rows={session.transactions ?? []} />
              {/* a count belongs to one till: another till starts its own */}
              <CloseCard key={session.name} session={session} onClosed={(variance) => {
                setPicked(undefined)
                reload()
                pushDone(t("Session closed. Variance {amount}", { amount: fmtMoney(variance) }))
              }} />
            </div>
          </>
        ) : null}

        <details className="group rounded-xl border border-zinc-200 px-4 py-3 text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-zinc-700 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 text-zinc-400 transition-transform group-open:rotate-90 rtl:-scale-x-100" aria-hidden />
            {t("How the till works")}
          </summary>
          <p className="mt-2 max-w-3xl leading-relaxed text-zinc-600">
            {t("Open a session for your shift (that is the till). Guest payments and POS bills post here automatically while the till is open - take them on Front Desk or Restaurant, not on this page. Use Paid out and Cash drop for cash leaving the drawer, then count and close.")}
          </p>
        </details>
      </div>

      {asking && session?.name ? (
        <CashOut kind={asking} session={session.name} offices={terminals.filter((x) => x.kind === "Cash Office")}
          onClose={() => setAsking(null)}
          onDone={(amount) => {
            setAsking(null)
            reload()
            pushDone(asking === "drop"
              ? t("Cash drop posted: {amount}", { amount: fmtMoney(amount) })
              : t("Paid out posted: {amount}", { amount: fmtMoney(amount) }))
          }} />
      ) : null}
    </>
  )
}

function Stat({ tint, label, value }: { tint: string; label: string; value: unknown }) {
  return (
    <div className={cn("min-w-0 rounded-xl px-4 py-3", tint)}>
      <p className="truncate text-[13px] text-zinc-600">{label}</p>
      <p className="mt-0.5 truncate text-lg font-semibold tabular-nums text-zinc-900">{fmtAmount(value ?? 0)}</p>
    </div>
  )
}

function OpenCard({ free, another, operates, onOpened, onCancel }: {
  free: Terminal[]
  /** one is open already: only the other tills can be opened */
  another: boolean
  operates: boolean
  onOpened: (s: Session) => void
  onCancel?: () => void
}) {
  const { t } = useT()
  const { ensureUnlocked } = useCashierAuth()
  const [till, setTill] = useState(another ? free[0]?.name ?? "" : "")
  const floatOf = (name: string) => free.find((x) => x.name === name)?.default_float
  const [float, setFloat] = useState(String(floatOf(till) || 2000))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function open(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await ensureUnlocked()
      onOpened(await call<Session>("kamra.cashier.open_session", {
        property: getCurrentProperty(),
        // a till with a default float opens at it unless one is typed
        ...(float !== "" ? { opening_float: Number(float) } : {}),
        ...(till ? { cashier_terminal: till } : {}),
      }))
    } catch (err) {
      setError(serverError(err))
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader className="rounded-t-xl bg-brand-50 pb-3 pt-3">
        <CardTitle>{t("Open till")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {operates ? (
          <>
            <p className="text-sm text-zinc-600">
              {t("One open session per cashier per business date. Set the float in the drawer, then open.")}
            </p>
            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => void open(e)}>
              {free.length ? (
                <label className="block text-sm">
                  <span className="mb-1 block text-zinc-600">{t("Till")}</span>
                  <select className={cn(box, "!w-56")} value={till} onChange={(e) => {
                    setTill(e.target.value)
                    const f = floatOf(e.target.value)
                    if (f) setFloat(String(f))
                  }}>
                    {another ? null : <option value="">{t("Default")}</option>}
                    {free.map((x) => <option key={x.name} value={x.name}>{x.terminal_name} ({t(x.kind)})</option>)}
                  </select>
                </label>
              ) : null}
              <label className="block text-sm">
                <span className="mb-1 block text-zinc-600">{t("Opening float")}</span>
                <span className="flex items-center gap-1.5">
                  <span className="text-zinc-500">{cur()}</span>
                  <input className={cn(box, "!w-32")} type="number" min="0" step="any" inputMode="decimal"
                    value={float} onChange={(e) => setFloat(e.target.value)} />
                </span>
              </label>
              <Button type="submit" className="py-2" disabled={busy}>
                <Unlock className="size-4" aria-hidden />
                {t("Open session")}
              </Button>
              {onCancel ? <Button variant="ghost" type="button" className="py-2" onClick={onCancel}>{t("Cancel")}</Button> : null}
            </form>
            <Problem text={error} />
          </>
        ) : (
          <p className="text-sm text-zinc-600">
            {t("Your role can't open a till. Ask {who} to take the money.", {
              who: ["Front Desk", "Finance", "Hotel Admin"].map((r) => t(r)).join(", "),
            })}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/** Cash leaving the drawer: to the safe or the cash office, or paid out. */
function CashOut({ kind, session, offices, onClose, onDone }: {
  kind: "drop" | "out"
  session: string
  offices: Terminal[]
  onClose: () => void
  onDone: (amount: number) => void
}) {
  const { t } = useT()
  const { withPin } = useCashierAuth()
  const [amount, setAmount] = useState("")
  const amountRef = useRef<HTMLInputElement>(null)
  const [to, setTo] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // what the till should hold, when the amount is more than that: ask first
  const [short, setShort] = useState<number | null>(null)
  const drop = kind === "drop"
  const title = drop ? t("Cash drop") : t("Paid out")
  // a drop says where it went; only a paid out has to say why
  const ready = Number(amount) > 0 && (drop || !!reason.trim())

  async function post(e: FormEvent) {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      if (short === null) {
        // asked again now: payments may have come in since the page loaded
        const till = await call<Session>("kamra.cashier.current_session", { property: getCurrentProperty(), session })
        const holds = round(Number(till.expected_cash || 0))
        if (till.name === session && round(Number(amount)) > holds) {
          setShort(holds)
          setBusy(false)
          return
        }
      }
      await withPin((pin) =>
        call(drop ? "kamra.cashier.cash_drop" : "kamra.cashier.post_paid_out", {
          property: getCurrentProperty(),
          session,
          amount: Number(amount),
          reason: reason.trim() || undefined,
          ...(drop && to ? { to_terminal: to } : {}),
          pin,
        }),
      )
      onDone(Number(amount))
    } catch (err) {
      setError(serverError(err))
      setBusy(false)
    }
  }

  const field = (label: string, input: ReactNode) => (
    <label className="block">
      <span className="mb-1 block text-zinc-600">{label}</span>
      {input}
    </label>
  )

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.stopPropagation()
        onClose()
      }}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <form className="relative w-full max-w-sm rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" onSubmit={(e) => void post(e)}>
        <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3">
          <h2 className="text-lg font-semibold text-zinc-900">{title}</h2>
          <Button type="button" variant="ghost" onClick={onClose} aria-label={t("Close")}><X className="size-5" /></Button>
        </header>
        <div className="space-y-3 px-5 py-4 text-sm">
          {field(`${t("Amount")} (${cur()})`,
            <input autoFocus className={box} type="number" min="0" step="any" inputMode="decimal"
              ref={amountRef} value={amount} onChange={(e) => {
                setAmount(e.target.value)
                setShort(null)
              }} />)}
          {drop && offices.length ? field(t("To"),
            <select className={box} value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">{t("Safe (no receipt)")}</option>
              {offices.map((x) => <option key={x.name} value={x.name}>{x.terminal_name}</option>)}
            </select>) : null}
          {field(t("Reason"),
            <input className={box} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />)}
          {short === null ? null : (
            <div role="alert" className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div>
                <p className="font-medium">{t("This is more than the till has")}</p>
                <p>
                  {t("Expected cash is {amount}. It would go to {after}.", {
                    amount: fmtMoney(short), after: fmtMoney(round(short - Number(amount))),
                  })}
                </p>
              </div>
            </div>
          )}
          <Problem text={error} />
        </div>
        <footer className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-3">
          {short === null ? (
            <>
              <Button key="cancel" type="button" variant="outline" disabled={busy} onClick={onClose}>{t("Cancel")}</Button>
              <Button key="post" type="submit" disabled={busy || !ready}>{t("Post")}</Button>
            </>
          ) : (
            <>
              <Button key="change" type="button" autoFocus disabled={busy} onClick={() => {
                setShort(null)
                amountRef.current?.select()
              }}>{t("Change amount")}</Button>
              <Button key="anyway" type="submit" variant="outline" disabled={busy || !ready}>{t("Post anyway")}</Button>
            </>
          )}
        </footer>
      </form>
    </div>
  )
}

function Transactions({ rows }: { rows: Transaction[] }) {
  const { t } = useT()
  const [all, setAll] = useState(false)
  const cell = "px-2 py-2.5 align-top"
  const wide = "hidden @[34rem]:table-cell"
  const ref = (x: Transaction) => x.reference || x.folio || x.pos_order || ""
  return (
    <Card className="min-w-0">
      <CardHeader className="rounded-t-xl bg-zinc-50 pb-3 pt-3">
        <CardTitle>{t("Recent transactions")}</CardTitle>
        <span className="text-[13px] text-zinc-600">{t("{n} this session", { n: rows.length })}</span>
      </CardHeader>
      <CardContent className="@container pt-2">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium">
                  <th className={cell}>{t("When")}</th>
                  <th className={cell}>{t("Kind")}</th>
                  <th className={cell}>{t("Mode")}</th>
                  <th className={cn(cell, "!text-end")}>{t("Amount")}</th>
                  <th className={cn(cell, wide)}>{t("Ref")}</th>
                  <th className={cn(cell, wide)}>{t("Reason")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(all ? rows : rows.slice(0, SHORT)).map((x) => (
                  <tr key={x.name}>
                    <td className={cn(cell, "whitespace-nowrap text-zinc-500")}>{clock(x.posted_at)}</td>
                    <td className={cn(cell, "font-medium text-zinc-900")}>
                      {t(x.kind)}
                      <span className="block break-words text-xs font-normal text-zinc-500 @[34rem]:hidden">
                        {[ref(x), x.notes].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className={cn(cell, "text-zinc-600")}>{t(x.mode)}</td>
                    <td className={cn(cell, "whitespace-nowrap text-end font-medium tabular-nums text-zinc-900")}>{fmtAmount(x.amount)}</td>
                    <td className={cn(cell, wide, "text-zinc-600")}>{ref(x) || "-"}</td>
                    <td className={cn(cell, wide, "text-zinc-600")}>{x.notes || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-8 text-center">
            <p className="text-sm text-zinc-600">{t("No till transactions yet.")}</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500">
              {t("Collect a payment on Front Desk (Today / reservation) or close a restaurant bill - they appear here while the till is open.")}
            </p>
          </div>
        )}
        {rows.length > SHORT ? (
          <button type="button" className="mt-2 px-2 text-sm font-medium text-brand-700 hover:underline" onClick={() => setAll(!all)}>
            {all ? t("Show less") : t("Show all {n}", { n: rows.length })}
          </button>
        ) : null}
      </CardContent>
    </Card>
  )
}

function CloseCard({ session, onClosed }: { session: Session; onClosed: (variance: number) => void }) {
  const { t } = useT()
  const { withPin } = useCashierAuth()
  // the count by note and coin fills the total; a typed total replaces it
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const counts = Object.entries(notes).filter(([, n]) => n !== "").map(([value, n]) => ({ value: Number(value), count: Number(n) }))
  const counted = counts.length ? String(round(counts.reduce((sum, c) => sum + c.value * c.count, 0))) : typed
  const variance = round(Number(counted) - Number(session.expected_cash || 0))

  async function close(e: FormEvent) {
    e.preventDefault()
    if (counted === "" || busy) return
    setBusy(true)
    setError(null)
    try {
      await withPin((pin) =>
        call("kamra.cashier.close_session", {
          session: session.name,
          counted_cash: Number(counted),
          ...(counts.length ? { cash_count: counts } : {}),
          pin,
        }),
      )
      onClosed(variance)
    } catch (err) {
      setError(serverError(err))
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader className="rounded-t-xl bg-emerald-50 pb-3 pt-3">
        <CardTitle>{session.denominations?.length ? t("Count by note and coin") : t("Close till")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-3 text-sm" onSubmit={(e) => void close(e)}>
          {session.denominations?.length ? (
            <ul className="space-y-1.5">
              {session.denominations.map((d) => {
                const n = notes[String(d)] ?? ""
                return (
                  <li key={d} className="flex items-center gap-3">
                    <span className="w-14 text-end tabular-nums text-zinc-600">{cur()}{d}</span>
                    <NumberStepper value={n} label={`${cur()}${d}`} onChange={(v) => {
                      setNotes({ ...notes, [String(d)]: v })
                      setTyped("")
                    }} />
                    <span className={cn("flex-1 text-end tabular-nums", Number(n) ? "text-zinc-900" : "text-zinc-400")}>
                      {fmtAmount(d * (Number(n) || 0))}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : null}
          <label className="block border-t border-zinc-100 pt-3">
            <span className="mb-1 block text-zinc-600">
              {t("Counted cash (expected {amount})", { amount: fmtAmount(session.expected_cash ?? 0) })}
            </span>
            <input className={cn(box, "font-medium tabular-nums")} type="number" min="0" step="any" inputMode="decimal"
              value={counted} onChange={(e) => {
                setNotes({})
                setTyped(e.target.value)
              }} />
          </label>
          <p className="flex items-center justify-between">
            <span className="text-zinc-600">{t("Variance")}</span>
            <span className={cn("font-semibold tabular-nums",
              counted === "" ? "text-zinc-400" : variance === 0 ? "text-emerald-700" : "text-amber-700 dark:text-amber-300")}>
              {counted === "" ? "-" : fmtAmount(variance)}
            </span>
          </p>
          <Problem text={error} />
          <Button type="submit" className="w-full justify-center py-2" disabled={busy || counted === ""}>{t("Close session")}</Button>
        </form>
      </CardContent>
    </Card>
  )
}
