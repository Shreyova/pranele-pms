import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { CircleCheck, ExternalLink, Printer } from "lucide-react"
import BookingStatus from "../../components/BookingStatus"
import { Button } from "../../components/ui/button"
import { Sheet } from "../../components/ui/sheet"
import { call, newIdempotencyKey, setCurrentProperty } from "../../lib/api"
import { useCashierAuth } from "../../lib/cashierAuth"
import { t as translate, useT } from "../../lib/i18n"
import { useLocale } from "../../lib/money"
import { serverError } from "../../lib/resource"
import { toFullPath } from "../../lib/routing"
import { shortDay } from "../../lib/shortDay"
import { amt, mixedCurrency, moneyOf, tripMoney } from "../../lib/tripMoney"
import { cn } from "../../lib/utils"
import type { AdvancePlan, CancelPreview, Itinerary } from "./types"

export const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

/** Open a stay in Reservations at its own property (deposit, dates, cancel). */
function openLeg(property: string, reservation: string) {
  setCurrentProperty(property)
  window.location.assign(toFullPath(`/reservations?open=${encodeURIComponent(reservation)}`))
}

export function StayLink({ property, reservation }: { property: string; reservation: string }) {
  const { t } = useT()
  return (
    <button type="button" className="inline-flex items-start gap-1 text-start text-xs font-medium text-brand-700 hover:underline"
      onClick={() => openLeg(property, reservation)}>
      <ExternalLink className="mt-0.5 size-3 shrink-0" aria-hidden />
      {t("Open {ref} to change dates, take an advance or cancel this stay", { ref: reservation })}
    </button>
  )
}

/** What was just booked. */
export function Booked({ lines }: { lines: string[] }) {
  return (
    <div role="status" className="flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
      <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{lines.map((l, i) => <p key={l} className={i ? "" : "font-medium"}>{l}</p>)}</div>
    </div>
  )
}

/** The block a button opened further down: bring it into view. */
const show = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" })

const REASONS = ["Guest request", "Change of plans", "Duplicate booking",
  "Payment failed", "Weather / travel disruption", "Booked elsewhere", "Other"]

/** One trip: legs in date order with their status and money, the
 * confirmation to print, and cancelling the whole trip. A single stay is
 * changed, paid or cancelled from its own reservation. */
export default function TripSheet({ name, booked, onClose, onChanged }: {
  name: string
  /** said on top, right after booking it */
  booked?: string[]
  onClose: () => void
  onChanged: () => void
}) {
  const { t } = useT()
  const [d, setD] = useState<Itinerary | null>(null)
  const [preview, setPreview] = useState<CancelPreview | null>(null)
  const [reason, setReason] = useState(REASONS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loc = useLocale()
  const { ensureUnlocked } = useCashierAuth()
  const [adv, setAdv] = useState<{ amount: string; mode: string; plan: AdvancePlan | null; key: string } | null>(null)

  const load = () => call<Itinerary>("kamra.crs.get_itinerary", { itinerary: name })
    .then(setD).catch((e) => setError(serverError(e)))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [name])

  async function askCancel() {
    setError(null)
    try {
      setPreview(await call<CancelPreview>("kamra.crs.cancel_itinerary_preview", { itinerary: name }))
    } catch (e) { setError(serverError(e)) }
  }
  async function cancelTrip() {
    setBusy(true)
    setError(null)
    try {
      setD(await call<Itinerary>("kamra.crs.cancel_itinerary", { itinerary: name, reason }))
      setPreview(null)
      onChanged()
    } catch (e) { setError(serverError(e)) } finally { setBusy(false) }
  }

  async function planAdvance(amount?: string) {
    setError(null)
    try {
      const plan = await call<AdvancePlan>("kamra.crs.trip_advance_preview", {
        itinerary: name, ...(amount ? { amount: Number(amount) } : {}) })
      setAdv({ amount: amount ?? String(plan.amount), mode: adv?.mode ?? loc.payment_modes[0] ?? "Cash", plan,
        // one key per "Take advance": a retry after a lost response replays
        key: adv?.key ?? newIdempotencyKey() })
    } catch (e) {
      setError(serverError(e))
      if (adv) setAdv({ ...adv, plan: null })
    }
  }
  async function takeAdvance() {
    if (!adv?.plan) return
    setBusy(true)
    setError(null)
    try {
      // money action: the till's cashier PIN, as on a single booking's deposit
      await ensureUnlocked()
      setD(await call<Itinerary>("kamra.crs.record_trip_advance", {
        itinerary: name, amount: adv.plan.amount, mode: adv.mode, idempotency_key: adv.key }))
      setAdv(null)
      onChanged()
    } catch (e) { setError(serverError(e)) } finally { setBusy(false) }
  }

  const { live, held } = tripMoney(d?.legs ?? [])
  const mixed = mixedCurrency(d?.legs ?? [])
  const canAdvance = d?.legs.some((l) => ["Confirmed", "Pending Payment", "Held"].includes(l.status))
  const cancellable = d?.legs.some((l) => l.status === "Confirmed")
  const due = (d?.advance_due ?? 0) > 0
  const money: [label: string, value: string, tone?: string][] = d && d.total != null ? [
    [t("Total"), amt(d.total, live, mixed)],
    [t("Advance paid"), amt(d.advance_paid, live, mixed)],
    ...(due ? [[t("Advance due"), amt(d.advance_due, live, mixed), "text-amber-700 dark:text-amber-300"] as [string, string, string]] : []),
  ] : []
  return (
    <Sheet wide title={t("Trip {ref}", { ref: name })}
      description={d ? `${d.guest_name}${d.check_in_date ? ` · ${shortDay(d.check_in_date)} - ${shortDay(d.check_out_date)}` : ""}` : undefined}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {cancellable && !preview && (
            <Button variant="ghost" className="me-auto text-rose-700!" onClick={askCancel}>{t("Cancel whole trip")}</Button>
          )}
          <Link to={`/trip/${encodeURIComponent(name)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400">
            <Printer className="size-4" aria-hidden />{t("Confirmation")}
          </Link>
          {canAdvance && !adv && due && (
            <Button onClick={() => planAdvance()}>{t("Take trip advance")}</Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <div role="alert" ref={show} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{translate(error)}</div>
        )}
        {booked && <Booked lines={booked} />}
        {!d && !error && <div className="h-40 animate-pulse rounded-lg bg-zinc-100" aria-hidden />}
        {d && (
          <>
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3 text-sm">
              <BookingStatus status={d.status} />
              {money.map(([label, value, tone]) => (
                <div key={label}>
                  <div className="text-xs text-zinc-500">{label}</div>
                  <div className={cn("font-semibold tabular-nums", tone ?? "text-zinc-900")}>{value}</div>
                </div>
              ))}
              {(d.advance_held_cancelled ?? 0) > 0 && (
                <span className="text-zinc-600">
                  {t("still held on cancelled stays {amount}", { amount: amt(d.advance_held_cancelled, held, mixed) })}
                </span>
              )}
            </div>
            <ol className="divide-y divide-zinc-100 border-y border-zinc-100">
              {d.legs.map((l) => (
                <li key={l.reservation} className="space-y-1 py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-medium text-zinc-900">{l.property_name}</span>
                      {l.city && <span className="ms-2 text-xs text-zinc-500">{l.city}</span>}
                    </div>
                    <span className="shrink-0 font-medium tabular-nums text-zinc-900">{amt(l.amount_after_tax, moneyOf(l), mixed)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-zinc-600">
                    <span>{l.room_type_name}{l.room ? ` · ${l.room.split("-").pop()}` : ""}</span>
                    <span>{shortDay(l.check_in_date)} - {shortDay(l.check_out_date)}</span>
                    <BookingStatus status={l.status} />
                    {l.advance_paid > 0 && <span>{t("Paid {amount}", { amount: amt(l.advance_paid, moneyOf(l), mixed) })}</span>}
                    {l.deposit_due > 0 && <span className="text-amber-700 dark:text-amber-300">{t("Advance due {amount} ({pct}%)", { amount: amt(l.deposit_due, moneyOf(l), mixed), pct: String(l.advance_percent) })}</span>}
                    {l.cancellation_number && <span>{l.cancellation_number}</span>}
                  </div>
                  <StayLink property={l.property} reservation={l.reservation} />
                </li>
              ))}
            </ol>
            {adv && (
              <div ref={show} className="space-y-2 rounded-lg border border-zinc-200 p-3 text-sm">
                <p className="font-medium">{t("One advance for the whole trip")}</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <input className={inputCls} type="number" min={0} aria-label={t("Amount")}
                    value={adv.amount} onChange={(e) => setAdv({ ...adv, amount: e.target.value })}
                    onBlur={() => adv.amount && planAdvance(adv.amount)} />
                  <select className={inputCls} aria-label={t("Payment mode")} value={adv.mode}
                    onChange={(e) => setAdv({ ...adv, mode: e.target.value })}>
                    {loc.payment_modes.map((m) => <option key={m} value={m}>{t(m)}</option>)}
                  </select>
                  <Button variant="outline" onClick={() => planAdvance(adv.amount)}>{t("Show split")}</Button>
                </div>
                {adv.plan && (
                  <>
                    <p className="text-xs text-zinc-500">
                      {t("Each stay first gets the advance its own dates ask for, earliest first. Anything more goes to the earliest stay, never past its bill.")}
                    </p>
                    {adv.plan.legs.map((l) => (
                      <div key={l.reservation} className="flex justify-between gap-2">
                        <span>{l.property_name} · {shortDay(l.check_in_date)} · {t("due {amount} ({pct}%)", {
                          amount: amt(l.advance_due, moneyOf(adv.plan!), mixed), pct: String(l.advance_percent) })}</span>
                        <span className="font-medium">{amt(l.share, moneyOf(adv.plan!), mixed)}</span>
                      </div>
                    ))}
                  </>
                )}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setAdv(null)}>{t("Close")}</Button>
                  <Button disabled={busy || !adv.plan || Number(adv.amount) !== adv.plan.amount} onClick={takeAdvance}>
                    {adv.plan ? t("Take {amount}", { amount: amt(adv.plan.amount, moneyOf(adv.plan), mixed) }) : t("Take advance")}
                  </Button>
                </div>
              </div>
            )}
            {preview && (
              <div ref={show} className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-zinc-800">
                <p className="font-medium">{t("Cancel every confirmed stay, each under its own property's policy:")}</p>
                {preview.legs.map((l) => (
                  <div key={l.reservation} className="flex justify-between">
                    <span>{l.property} · {l.reservation}</span>
                    <span>{l.estimated_fee > 0 ? amt(l.estimated_fee, moneyOf(l), mixed) : t("No fee")}</span>
                  </div>
                ))}
                {preview.not_cancellable.length > 0 && (
                  <p className="text-xs text-zinc-500">
                    {t("Not cancelled (already started or finished): {refs}", {
                      refs: preview.not_cancellable.map((x) => x.reservation).join(", ") })}
                  </p>
                )}
                <select className={inputCls} aria-label={t("Reason")} value={reason} onChange={(e) => setReason(e.target.value)}>
                  {REASONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}
                </select>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setPreview(null)}>{t("Keep trip")}</Button>
                  <Button className="bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600 dark:hover:bg-rose-700" disabled={busy} onClick={cancelTrip}>
                    {preview.total_fee
                      ? t("Cancel trip, fees {amount}", { amount: amt(preview.total_fee, moneyOf(preview.legs[0]), mixed) })
                      : t("Cancel trip")}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}
