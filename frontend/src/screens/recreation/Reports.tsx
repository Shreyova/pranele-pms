import { useState } from "react"

import { LoadFailedBanner } from "../../components/ui/load-failed"
import { SectionCard } from "../../components/ui/section-card"
import { Stat } from "../../components/ui/stat"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { shortDay } from "../../lib/shortDay"
import { todayPlus } from "../../lib/stay"
import { ReportTables } from "./ReportTables"
import { ExpiringRows, Nothing, controlCls, useCall, type Expiring, type Facility } from "./shared"

interface ReportData {
  attendance: { total: number; by_day: Record<string, number> }
  by_facility: Record<string, { visits: number; revenue: number }>
  use: { guest: number; external: number }
  revenue: { guest: number; external: number; membership: number; external_total: number }
  memberships: { active: number; expired: number; expiring_soon: Expiring[] }
}

/** What a range of dates brought: visits, money, memberships, then one report. */
export function Reports({ property, facilities, onReceipt }: {
  property: string; facilities: Facility[] | null; onReceipt: (name: string) => void
}) {
  const { t } = useT()
  const today = todayPlus(0)
  const [from, setFrom] = useState(today.slice(0, 8) + "01")
  const [to, setTo] = useState(today)
  const { data, error, reload } = useCall<ReportData>("kamra.recreation.report", { property, from_date: from, to_date: to })
  const days = Object.entries(data?.attendance.by_day ?? {})
  const most = Math.max(...days.map(([, n]) => n), 1)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
        <label className="flex items-center gap-2">{t("From")}
          <input type="date" className={controlCls} value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-2">{t("To")}
          <input type="date" className={controlCls} value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </label>
      </div>
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
      {data ? (
        <>
          <div className="grid grid-cols-2 gap-3 @[48rem]:grid-cols-4">
            <Stat tint="bg-sky-50" label={t("Visits")}>{data.attendance.total}</Stat>
            <Stat tint="bg-sky-50" label={t("Hotel guests / outside")}>{data.use.guest} / {data.use.external}</Stat>
            <Stat tint="bg-amber-50" label={t("Active memberships")}>{data.memberships.active}</Stat>
            <Stat tint="bg-amber-50" label={t("Expired memberships")}>{data.memberships.expired}</Stat>
            <Stat tint="bg-emerald-50" label={t("Revenue from guests (on the bill)")}>{fmtMoney(data.revenue.guest)}</Stat>
            <Stat tint="bg-emerald-50" label={t("Walk-in payments")}>{fmtMoney(data.revenue.external)}</Stat>
            <Stat tint="bg-emerald-50" label={t("Membership fees")}>{fmtMoney(data.revenue.membership)}</Stat>
            <Stat tint="bg-emerald-50" label={t("Outside customers in all")}>{fmtMoney(data.revenue.external_total)}</Stat>
          </div>
          <div className="grid items-start gap-4 @[48rem]:grid-cols-2">
            <SectionCard title={t("Attendance by day")} tint="bg-sky-50">
              {days.length ? (
                <ul className="max-h-80 space-y-1.5 overflow-y-auto py-2 text-sm">
                  {days.map(([d, n]) => (
                    <li key={d} className="grid grid-cols-[4rem_1fr_2.5rem] items-center gap-2">
                      <span className="text-zinc-600">{shortDay(d)}</span>
                      <span className="h-3" aria-hidden><span className="block h-full rounded-e bg-brand-600" style={{ width: `${(n / most) * 100}%` }} /></span>
                      <span className="text-end tabular-nums text-zinc-900">{n}</span>
                    </li>
                  ))}
                </ul>
              ) : <Nothing>{t("Nothing in this range.")}</Nothing>}
            </SectionCard>
            <SectionCard title={t("By facility")} tint="bg-emerald-50">
              {Object.keys(data.by_facility).length ? (
                <table className="w-full text-sm">
                  <thead className="text-[13px] text-zinc-600">
                    <tr>
                      <th className="py-2 text-start font-medium">{t("Facility")}</th>
                      <th className="py-2 text-end font-medium">{t("Visits")}</th>
                      <th className="py-2 text-end font-medium">{t("Revenue")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(data.by_facility).map(([name, f]) => (
                      <tr key={name} className="border-t border-zinc-100 text-zinc-900">
                        <td className="py-2">{name}</td>
                        <td className="py-2 text-end tabular-nums">{f.visits}</td>
                        <td className="py-2 text-end tabular-nums">{fmtMoney(f.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <Nothing>{t("Nothing in this range.")}</Nothing>}
            </SectionCard>
          </div>
          {data.memberships.expiring_soon.length ? (
            <SectionCard title={t("Ending in the next 7 days")} tint="bg-amber-50"><ExpiringRows rows={data.memberships.expiring_soon} /></SectionCard>
          ) : null}
        </>
      ) : null}
      <ReportTables property={property} facilities={facilities} from={from} to={to} onReceipt={onReceipt} />
    </>
  )
}
