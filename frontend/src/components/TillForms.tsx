/** Opening a till and counting it closed: the same forms on My till and on
 *  the Sessions list. */
import { useState, type FormEvent } from "react"
import { Unlock } from "lucide-react"

import { call, getCurrentProperty } from "../lib/api"
import { useCashierAuth } from "../lib/cashierAuth"
import { useT } from "../lib/i18n"
import { cur, fmtAmount } from "../lib/money"
import { serverError } from "../lib/resource"
import { cn } from "../lib/utils"
import { Button } from "./ui/button"
import { NumberStepper } from "./ui/number-stepper"
import { Problem } from "./ui/section-card"

export type FreeTill = { name: string; terminal_name: string; kind: string; default_float: number }

const box = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

const round = (n: number) => Math.round(n * 100) / 100

export function OpenTillForm<S>({ free, another, onOpened, onCancel }: {
  free: FreeTill[]
  /** one is open already: only the other tills can be opened */
  another: boolean
  onOpened: (session: S) => void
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
      onOpened(await call<S>("kamra.cashier.open_session", {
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
    <div className="space-y-3">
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
    </div>
  )
}

/** The count by note and coin, or one total, and what it differs by. */
export function CloseTillForm({ session, onClosed }: {
  session: { name?: string; expected_cash?: number; denominations?: number[] }
  onClosed: (variance: number) => void
}) {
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
  )
}
