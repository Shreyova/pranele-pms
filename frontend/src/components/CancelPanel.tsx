import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { X } from "lucide-react"
import { call } from "../lib/api"
import { serverError } from "../lib/resource"
import type { Row } from "../lib/resource"
import { Button } from "./ui/button"
import { cur, fmtAmount } from "../lib/money"
import { useT, t as translate } from "../lib/i18n"


/** Cancel a stay the right way: see what it costs, say why, get a
 * cancellation number the guest can keep. A button on the booking that
 * opens a dialog - the status field itself refuses direct flips to Cancelled. */

const REASONS = [
  "Guest request",
  "Change of plans",
  "Duplicate booking",
  "Payment failed",
  "Weather / travel disruption",
  "Booked elsewhere",
  "Other",
]

interface Preview {
  days_before_arrival: number
  free_cancel_days: number
  inside_window: boolean
  fee_basis: string
  estimated_fee: number
  one_night_fee: number
}

type FeeOption = "policy" | "one_night" | "none"

const inr = (n: number) =>
  fmtAmount(n)

export default function CancelPanel({ row, reload }: { row: Row; reload: () => void }) {
  const { t, tn } = useT()
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [reason, setReason] = useState(REASONS[0])
  const [note, setNote] = useState("")
  const [feeOption, setFeeOption] = useState<FeeOption>("policy")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ cancellation_number: string; fee: number } | null>(null)

  useEffect(() => {
    if (open && !preview)
      call<Preview>("kamra.api.cancellation_preview", {
        reservation: row.name,
      })
        .then(setPreview)
        .catch((e) => setError(serverError(e)))
  }, [open, preview, row.name])

  if (row.status !== "Confirmed" && !done) return null

  const close = () => {
    setOpen(false)
    // the stay is read again only now, so the number stays up until it is noted
    if (done) reload()
  }
  if (!open)
    return (
      <Button variant="outline" className="text-rose-700" onClick={() => setOpen(true)}>
        {t("Cancel booking")}
      </Button>
    )

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true"
      aria-label={t("Cancel booking")}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.stopPropagation()
        close()
      }}>
      <div className="absolute inset-0 bg-black/40" onClick={close} aria-hidden />
      <div className="relative flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-zinc-900">{t("Cancel booking")}</h2>
          <Button variant="ghost" onClick={close} aria-label={t("Close")}>
            <X className="size-5" />
          </Button>
        </header>
        <div className="space-y-3 overflow-y-auto px-5 py-4 text-sm">
          {done ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <p className="font-semibold">
                {t("Cancelled - {n}", { n: done.cancellation_number })}
              </p>
              <p className="mt-0.5">
                {done.fee > 0
                  ? t("Cancellation fee {amount} posted to the folio.", {
                      amount: `${cur()}${inr(done.fee)}`,
                    })
                  : t("No fee applied.")}{" "}
                {t("Give the guest the cancellation number.")}
              </p>
              <Link
                to={`/cancelled/${encodeURIComponent(String(row.name))}`}
                className="mt-1.5 inline-block font-medium text-emerald-900 underline"
              >
                {t("Print / share the confirmation letter")}
              </Link>
            </div>
          ) : (
            <>
              {preview && (
                <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-600">
                  {tn(preview.days_before_arrival, "{n} day before arrival.", "{n} days before arrival.")}{" "}
                  {preview.inside_window && preview.fee_basis !== "None" ? (
                    <>
                      {t("Inside the {days}-day window - the {basis} ({amount}) will be charged.", {
                        days: preview.free_cancel_days,
                        basis: preview.fee_basis.toLowerCase(),
                        amount: `${cur()}${inr(preview.estimated_fee)}`,
                      })}
                    </>
                  ) : (
                    t("Outside the fee window - cancellation is free.")
                  )}
                </p>
              )}
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-zinc-600">
                  {t("Reason")}
                </span>
                <select
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  {REASONS.map((r) => (
                    <option key={r} value={r}>{t(r)}</option>
                  ))}
                </select>
              </label>
              <textarea
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
                placeholder={t("Anything worth remembering (optional)")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              {preview && (
                <div role="radiogroup" aria-label={t("Cancellation fee")} className="space-y-1.5 text-sm text-zinc-600">
                  {([
                    ["policy", t("Charge per policy ({amount})", {
                      amount: preview.inside_window && preview.fee_basis !== "None"
                        ? `${cur()}${inr(preview.estimated_fee)}` : t("free"),
                    })],
                    ["one_night", t("Charge one night ({amount})", { amount: `${cur()}${inr(preview.one_night_fee)}` })],
                    ["none", t("Charge nothing (logged - manager's call)")],
                  ] as [FeeOption, string][]).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2">
                      <input type="radio" name="cancel-fee" className="size-4 accent-brand-600"
                        checked={feeOption === k} onChange={() => setFeeOption(k)} />
                      {label}
                    </label>
                  ))}
                </div>
              )}
              {error && <p role="alert" className="text-rose-700">{translate(error)}</p>}
            </>
          )}
        </div>
        <footer className="flex justify-end gap-2 border-t border-zinc-100 px-5 py-3">
          {done ? (
            <Button onClick={close}>{t("Done")}</Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={close}>
                {t("Keep the booking")}
              </Button>
              <Button
                className="bg-rose-600 hover:bg-rose-700"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  setError(null)
                  try {
                    const out = await call<{
                      cancellation_number: string
                      fee: number
                    }>("kamra.api.cancel_reservation", {
                      reservation: row.name,
                      reason,
                      note: note || undefined,
                      fee_option: feeOption,
                    })
                    setDone(out)
                  } catch (e) {
                    setError(serverError(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy ? t("Cancelling…") : t("Confirm cancellation")}
              </Button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
