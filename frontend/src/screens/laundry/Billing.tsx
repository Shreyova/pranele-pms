import { useCallback, useEffect, useState } from "react"
import { Check, TriangleAlert, X } from "lucide-react"

import LoadFailed from "../../components/ui/load-failed"
import { SectionCard } from "../../components/ui/section-card"
import { Stat } from "../../components/ui/stat"
import { call } from "../../lib/api"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { todayPlus } from "../../lib/stay"
import { LaundryStatus } from "./OrderRow"
import type { LaundryOrder } from "./shared"

interface Revenue {
  days: number
  orders: number
  billed_orders: number
  pieces: number
  revenue: number
  express_orders: number
  non_billable_orders: number
  by_service: { service_type: string; pieces: number; revenue: number }[]
}

/** The board sends only this many closed bags. */
const RECENT = 8

/** What laundry earned, and whether each recent bag reached its folio. */
export default function Billing({ recent, property, seesRevenue }: {
  recent: LaundryOrder[]
  property: string
  seesRevenue: boolean
}) {
  const { t, tn } = useT()
  const [rev, setRev] = useState<Revenue | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    if (!seesRevenue) return
    setFailed(false)
    call<Revenue>("kamra.laundry.laundry_revenue", { property, days: 30 })
      .then(setRev)
      .catch(() => setFailed(true))
  }, [property, seesRevenue])
  useEffect(load, [load])

  const today = recent.filter((o) => o.status === "Delivered" && o.delivered_at?.slice(0, 10) === todayPlus(0))
  // with every bag sent being today's there may be more of them: no total then
  const whole = recent.length < RECENT || today.length < recent.length
  const th = "py-2 pe-3 font-medium"
  const td = "py-2 pe-3"
  return (
    <div className="space-y-4">
      {seesRevenue ? (
        <SectionCard title={t("Last {days} days", { days: rev?.days ?? 30 })} tint="bg-emerald-50">
          {failed ? <LoadFailed onRetry={load} /> : !rev ? (
            <div className="h-20 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 @[36rem]:grid-cols-4">
                <Stat tint="bg-emerald-50" label={t("Revenue")}>{fmtMoney(rev.revenue)}</Stat>
                <Stat tint="bg-zinc-100" label={t("Billed orders")}>{rev.billed_orders}</Stat>
                <Stat tint="bg-zinc-100" label={t("Pieces")}>{rev.pieces}</Stat>
                <Stat tint="bg-zinc-100" label={t("Express")}>{rev.express_orders}</Stat>
              </div>
              {rev.non_billable_orders > 0 ? (
                <p className="mt-2 text-xs text-zinc-600">
                  {tn(rev.non_billable_orders, "+{n} house / complimentary order (not billed)", "+{n} house / complimentary orders (not billed)")}
                </p>
              ) : null}
              {rev.by_service.length > 0 ? (
                <table className="mt-3 w-full text-sm text-zinc-700">
                  <thead>
                    <tr className="border-b border-zinc-200 text-xs text-zinc-600">
                      <th className={`${th} text-start`}>{t("Service")}</th>
                      <th className={`${th} text-end`}>{t("Pieces")}</th>
                      <th className="py-2 text-end font-medium">{t("Revenue")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rev.by_service.map((s) => (
                      <tr key={s.service_type} className="border-b border-zinc-100">
                        <td className={`${td} text-zinc-900`}>{t(s.service_type)}</td>
                        <td className={`${td} text-end tabular-nums`}>{s.pieces}</td>
                        <td className="py-2 text-end tabular-nums">{fmtMoney(s.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </>
          )}
        </SectionCard>
      ) : null}
      <SectionCard title={t("Recent laundry billing")} tint="bg-zinc-100"
        action={whole && today.length > 0 ? (
          <p className="text-sm text-zinc-700">
            {t("Delivered today")}: <span className="font-semibold tabular-nums text-zinc-900">
              {fmtMoney(today.reduce((s, o) => s + (o.posted_to_folio ? o.total : 0), 0))}
            </span>
          </p>
        ) : undefined}>
        {recent.length === 0 ? <p className="py-3 text-sm text-zinc-600">{t("Nothing delivered yet.")}</p> : (
          <table className="w-full text-sm text-zinc-700">
            <thead>
              <tr className="border-b border-zinc-200 text-xs text-zinc-600">
                <th className={`${th} text-start`}>{t("Room")}</th>
                <th className={`${th} text-start @max-[36rem]:hidden`}>{t("Guest")}</th>
                <th className={`${th} text-end @max-[36rem]:hidden`}>{t("Pieces")}</th>
                <th className={`${th} text-end`}>{t("Total")}</th>
                <th className={`${th} text-start`}>{t("Status")}</th>
                <th className="py-2 text-start font-medium">{t("Folio")}</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((o) => (
                <tr key={o.name} className="border-b border-zinc-100 align-top">
                  <td className={`${td} font-medium text-zinc-900`}>
                    {o.room_no}
                    <span className="block text-xs font-normal text-zinc-600 @[36rem]:hidden">{o.guest_name || o.name}</span>
                    {o.shortage_note ? (
                      <span className="mt-0.5 flex gap-1 text-xs font-normal text-rose-700">
                        <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 break-words">{t("Shortage")}: {o.shortage_note}</span>
                      </span>
                    ) : null}
                  </td>
                  <td className={`${td} @max-[36rem]:hidden`}>{o.guest_name || o.name}</td>
                  <td className={`${td} text-end tabular-nums @max-[36rem]:hidden`}>{o.pieces}</td>
                  <td className={`${td} text-end tabular-nums`}>{o.total > 0 ? fmtMoney(o.total) : "-"}</td>
                  <td className={td}><LaundryStatus status={o.status} /></td>
                  <td className="py-2">
                    {o.status !== "Delivered" ? "-" : (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        {o.posted_to_folio ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : <X className="size-3.5 text-amber-600" aria-hidden />}
                        {o.posted_to_folio ? t("Posted") : t("not posted")}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
    </div>
  )
}
