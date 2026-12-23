/** The outlet's open bills, oldest first, with a search that also finds the
 *  guest's name and phone (those are looked up on the server). */
import { useEffect, useState } from "react"
import { Search } from "lucide-react"
import { call } from "../../lib/api"
import { cn } from "../../lib/utils"
import { cur, fmtAmount } from "../../lib/money"
import { useT, t as translate } from "../../lib/i18n"
import WaitingBadge from "./WaitingBadge"
import type { OpenBillRow } from "./OpenBillsPopup"

export default function OpenBillsList({ outlet, open, selected, waitingOn, onOpen }: {
  outlet: string
  open: (OpenBillRow & { source?: string | null })[]
  selected: string | null
  /** items waiting on this till for a bill */
  waitingOn: (order: string) => number
  onOpen: (name: string) => void
}) {
  const { t } = useT()
  const [q, setQ] = useState("")
  const [found, setFound] = useState<{ q: string; names: string[] } | null>(null)
  const typed = q.trim()

  useEffect(() => {
    if (!typed) return
    let live = true
    const wait = setTimeout(() => {
      call<{ rows: { name: string }[] }>("kamra.pos.orders_list", { outlet, q: typed })
        .then((d) => { if (live) setFound({ q: typed, names: d.rows.map((r) => r.name) }) })
        .catch(() => { /* the bills found by their label still show */ })
    }, 250)
    return () => { live = false; clearTimeout(wait) }
  }, [outlet, typed])

  const shown = open.filter((o) => !typed
    || `${o.label} ${o.name} ${o.kot_no ?? ""}`.toLowerCase().includes(typed.toLowerCase())
    || (found?.q === typed && found.names.includes(o.name)))

  return (
    <div className="shrink-0">
      <h2 className="mb-2 text-sm font-semibold text-zinc-800">{t("Open bills")}</h2>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={t("Bill, KOT, table, room, name or phone")} aria-label={t("Bill, KOT, table, room, name or phone")}
          className="h-11 w-full rounded-lg border border-zinc-300 bg-white pe-2 ps-8 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600" />
      </div>
      <ul className="space-y-1.5">
        {shown.map((o) => {
          const unsent = !o.kot_fired
          return (
            <li key={o.name}>
              <button type="button" onClick={() => onOpen(o.name)} aria-current={selected === o.name || undefined}
                className={cn("w-full rounded-xl border px-3 py-2 text-start transition",
                  o.stale ? "border-rose-300 bg-rose-50" : "border-zinc-200 bg-white hover:border-brand-400",
                  selected === o.name && "ring-2 ring-brand-600")}>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-semibold text-zinc-900">
                    {o.source === "QR" && <span className="me-1 rounded bg-brand-600 px-1 text-xs font-bold text-white">{t("QR")}</span>}
                    {translate(o.label)}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-zinc-900">{cur()}{fmtAmount(o.order_total)}</span>
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-zinc-600">
                  <span className={cn("font-medium", o.stale ? "text-rose-700" : unsent ? "text-amber-800" : o.pending > 0 ? "text-sky-700" : "text-emerald-700")}>
                    {o.stale ? t("Not sent to the kitchen for {mins} min", { mins: o.age_min ?? 0 })
                      : unsent ? t("Not sent") : o.pending > 0 ? t("In kitchen") : t("Ready / unpaid")}
                  </span>
                  <span>{t("Started {time}", { time: o.creation.slice(11, 16) })}</span>
                  <WaitingBadge n={waitingOn(o.name)} />
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {shown.length === 0 && (
        <p className="py-6 text-center text-sm text-zinc-500">{typed ? t("No bills match.") : t("No open bills.")}</p>
      )}
      {shown.some((o) => o.stale) && (
        <p className="mt-2 text-xs text-rose-700">{t("Red bills were never sent. Send them, or cancel with a reason.")}</p>
      )}
    </div>
  )
}
