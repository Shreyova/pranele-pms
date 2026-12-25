/*  Allowances waiting for a manager. A manager approves or rejects
    (a rejection says why); at the desk, a manager can approve on the spot
    by picking their name and typing their own PIN. A signed-in manager
    types their PIN too: it is the signature on the allowance voucher.
    Nothing is on the bill until it is approved. The server (kamra.api.decide_allowance) checks who
    may approve; agents never can. */

import { useCallback, useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { CircleCheck, CircleX, Clock } from "lucide-react"
import { call } from "../lib/api"
import { serverError } from "../lib/resource"
import { useCashierAuth } from "../lib/cashierAuth"
import { fmtMoney } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { useT } from "../lib/i18n"
import { dayTime } from "../lib/shortDay"
import { roomNo } from "../lib/tickets"
import { cn } from "../lib/utils"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { LoadFailedBanner } from "./ui/load-failed"
import { Problem } from "./ui/section-card"

interface Req {
  name: string
  serial: string | null
  kind?: "Allowance" | "Write Off" | null
  city_ledger_account?: string | null
  folio: string
  amount: number
  reason: string
  status: "Pending" | "Approved" | "Rejected"
  requested_by: string
  requested_on: string
  channel: string | null
  decided_by: string | null
  decided_by_name?: string | null
  decided_by_title?: string | null
  decided_on: string | null
  decision_note: string | null
  guest_name: string | null
  room: string | null
  folio_status: string | null
  bill_to_name: string | null
}
interface Approver { user: string; full_name: string }

const inputCls =
  "rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-900 " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const STATUS = {
  Pending: { icon: Clock, label: "Waiting", cls: "text-amber-600" },
  Approved: { icon: CircleCheck, label: "Approved", cls: "text-emerald-600" },
  Rejected: { icon: CircleX, label: "Rejected", cls: "text-rose-600" },
} as const

export default function AllowanceRequests({ property, folio, cityLedgerAccount, status = "Pending", refreshKey, onChanged, onLoaded, showStay }: {
  property: string
  folio?: string
  /** only the write-offs on this company account */
  cityLedgerAccount?: string
  status?: string
  refreshKey?: number
  onChanged?: () => void
  /** how many there are, each time the list comes */
  onLoaded?: (count: number) => void
  /** list view: show guest, room and a link to the folio */
  showStay?: boolean
}) {
  const { t } = useT()
  const [rows, setRows] = useState<Req[] | null>(null)
  const [canDecide, setCanDecide] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    call<{ requests: Req[]; can_decide: boolean }>("kamra.api.allowance_requests", {
      property, status, folio, city_ledger_account: cityLedgerAccount,
    })
      .then((r) => {
        setRows(r.requests)
        setCanDecide(r.can_decide)
        setError(null)
        onLoaded?.(r.requests.length)
      })
      .catch((e) => setError(serverError(e)))
  }, [property, status, folio, cityLedgerAccount, onLoaded])
  useEffect(load, [load, refreshKey])

  const decided = (approved: boolean) => {
    if (showStay) {
      pushDone(t(approved ? "Approved" : "Rejected"))
      list.current?.focus() // the card, and its button, are about to go
    }
    load()
    onChanged?.()
  }

  const failed = error ? <LoadFailedBanner error={error} onRetry={load} /> : null
  if (!rows)
    return failed ?? (showStay
      ? <div className="h-40 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
      : null)
  if (!rows.length)
    return failed ?? (showStay
      ? <p ref={list} tabIndex={-1} className="py-10 text-center text-sm text-zinc-500 focus:outline-none">{t("Nothing here.")}</p>
      : null)

  return (
    <div ref={list} tabIndex={showStay ? -1 : undefined} className={cn("focus:outline-none", showStay ? "space-y-3" : "space-y-2")}>
      {failed}
      {!showStay && (
        <p className="text-xs font-medium uppercase tracking-wider text-amber-700">
          {t("Waiting for a manager's approval")}
        </p>
      )}
      {rows.map((r) => (
        <RequestCard key={r.name} r={r} property={property} canDecide={canDecide} showStay={showStay} onDecided={decided} />
      ))}
    </div>
  )
}

/** One request. It keeps its own PIN and reason, so that what is typed on one
 *  card never goes with another. */
function RequestCard({ r, property, canDecide, showStay, onDecided }: {
  r: Req
  property: string
  canDecide: boolean
  showStay?: boolean
  onDecided: (approved: boolean) => void
}) {
  const { t } = useT()
  const { ensureUnlocked, status: pinStatus } = useCashierAuth()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState("")
  const [onSpot, setOnSpot] = useState(false)
  const [approvers, setApprovers] = useState<Approver[] | null>(null)
  const [sup, setSup] = useState("")
  const [pin, setPin] = useState("")
  const writeOff = r.kind === "Write Off"
  const settled = !writeOff && r.folio_status === "Closed"

  async function decide(params: Record<string, unknown>, ownPin: boolean) {
    setBusy(true)
    setError(null)
    try {
      if (ownPin && pinStatus?.required) await ensureUnlocked()
      await call("kamra.api.decide_allowance", { allowance_request: r.name, ...params })
      onDecided(!!params.approve)
    } catch (e) {
      setPin("") // a refused PIN is typed again
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  function startOnSpot() {
    setOnSpot(true)
    call<Approver[]>("kamra.api.allowance_approvers", { property })
      .then((a) => { setApprovers(a); if (a.length === 1) setSup(a[0].user) })
      .catch((e) => { setOnSpot(false); setError(serverError(e)) })
  }

  const pinInput = (label: string, hint: string) => (
    <input className={`${inputCls} w-28`} type="password" inputMode="numeric" autoComplete="off"
      value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
      placeholder={hint} aria-label={label} />
  )
  const { icon: Icon, label, cls } = STATUS[r.status]
  const stay = writeOff && r.city_ledger_account ? (
    <Link to={`/receivables/${encodeURIComponent(r.city_ledger_account)}`} className="font-medium text-brand-700 hover:underline">
      {[r.bill_to_name || r.guest_name, r.folio].filter(Boolean).join(" · ")}
    </Link>
  ) : (
    <Link to={`/billing/${encodeURIComponent(r.folio)}`} className="font-medium text-brand-700 hover:underline">
      {[r.room && roomNo(r.room), r.bill_to_name || r.guest_name, r.folio].filter(Boolean).join(" · ")}
    </Link>
  )
  const decidedOn = r.decided_on ? ` · ${dayTime(r.decided_on)}` : ""

  return (
    <article className={cn("text-sm", showStay
      ? "rounded-xl border border-zinc-200 bg-white p-4"
      : "rounded-lg border border-amber-200 bg-amber-50/60 p-2.5")}>
      {showStay ? (
        <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="min-w-0 break-words">{stay}</span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-700">
            <Icon className={cn("size-3.5 shrink-0", cls)} aria-hidden />
            {t(label)}
          </span>
        </div>
      ) : null}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={cn("font-semibold tabular-nums text-zinc-900", showStay && "text-base")}>{fmtMoney(r.amount || 0)}</span>
        <span className="min-w-0 flex-1 break-words text-zinc-700">
          {writeOff && <span className="me-1.5"><Badge tone="rose">{t("Bad debt write-off")}</Badge></span>}
          {r.reason}
        </span>
      </div>
      <p className="mt-1 break-words text-xs text-zinc-500">
        {t("Asked by {who} on {when}", { who: r.requested_by, when: dayTime(r.requested_on) })}
        {r.channel && r.channel !== "Desk" ? ` · ${r.channel}` : ""}
      </p>
      {r.status !== "Pending" && (
        <p className="mt-0.5 break-words text-xs text-zinc-600">
          {r.status === "Approved"
            ? (r.decided_by
                ? t("Approved by {who}", {
                    who: [r.decided_by_name || r.decided_by, r.decided_by_title && t(r.decided_by_title)]
                      .filter(Boolean).join(", "),
                  })
                : t("Posted without approval"))
            : t("Rejected by {who}: {why}", { who: r.decided_by_name || r.decided_by || "", why: r.decision_note ?? "" })}
          {decidedOn}
          {r.serial && (
            <>
              {" · "}
              <span className="font-mono">{r.serial}</span>{" · "}
              <Link to={`/allowance-voucher/${encodeURIComponent(r.serial)}`}
                className="text-brand-700 hover:underline">
                {t("Print voucher")}
              </Link>
            </>
          )}
        </p>
      )}
      {error ? <div className="mt-2 [&>p]:mb-0"><Problem text={error} /></div> : null}
      {r.status === "Pending" && settled && (
        <p className="mt-2 text-xs text-rose-700">{t("This bill is settled now. Reject it and pass the allowance on an open bill.")}</p>
      )}
      {r.status === "Pending" && !rejecting && (
        <form className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void decide(canDecide ? { approve: 1, pin } : { approve: 1, supervisor: sup, supervisor_pin: pin }, false)
          }}>
          {canDecide ? (
            <>
              {settled ? null : (
                <>
                  {pinInput(t("Your PIN"), t("Your PIN"))}
                  <Button type="submit" disabled={busy || !pin}>{t("Approve")}</Button>
                </>
              )}
              <Button type="button" variant="outline" disabled={busy} onClick={() => setRejecting(true)}>{t("Reject")}</Button>
            </>
          ) : settled ? null : !onSpot ? (
            <Button type="button" variant="outline" disabled={busy} onClick={startOnSpot}>{t("Manager approves now")}</Button>
          ) : approvers?.length === 0 ? (
            <span className="text-xs text-rose-700">{t("No manager with a cashier PIN can approve here yet.")}</span>
          ) : (
            <>
              <select autoFocus className={inputCls} value={sup} onChange={(e) => setSup(e.target.value)} aria-label={t("Manager")}>
                <option value="">{approvers === null ? t("Loading…") : t("Manager…")}</option>
                {(approvers || []).map((a) => <option key={a.user} value={a.user}>{a.full_name}</option>)}
              </select>
              {pinInput(t("Manager PIN"), t("Their PIN"))}
              <Button type="submit" disabled={busy || !sup || !pin}>{t("Approve")}</Button>
              <Button type="button" variant="ghost" disabled={busy}
                onClick={() => { setOnSpot(false); setPin(""); setError(null) }}>{t("Cancel")}</Button>
            </>
          )}
        </form>
      )}
      {r.status === "Pending" && rejecting && (
        <form className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (note.trim()) void decide({ approve: 0, note: note.trim() }, true)
          }}>
          <input autoFocus className={`${inputCls} min-w-48 flex-1`} value={note} aria-label={t("Why it is rejected (required)")}
            onChange={(e) => setNote(e.target.value)} placeholder={t("Why it is rejected (required)")} />
          <Button type="submit" variant="outline" disabled={busy || !note.trim()}>{t("Reject")}</Button>
          <Button type="button" variant="ghost" disabled={busy}
            onClick={() => { setRejecting(false); setNote(""); setError(null) }}>{t("Cancel")}</Button>
        </form>
      )}
    </article>
  )
}
