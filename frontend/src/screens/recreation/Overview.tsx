import { LoadFailedBanner } from "../../components/ui/load-failed"
import { SectionCard } from "../../components/ui/section-card"
import { Stat } from "../../components/ui/stat"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { cn } from "../../lib/utils"
import { ExpiringRows, Nothing, Status, useCall, type Expiring, type Facility } from "./shared"

interface OverviewData {
  visitors: number; inside: number; guests: number; external: number
  active_memberships: number; expiring: Expiring[]
  treatments: number; sessions: number; revenue: number
}

/** Today at a glance. `facilities` is null for Finance, who don't run the desk. */
export function Overview({ property, facilities, onPick }: {
  property: string; facilities: Facility[] | null; onPick?: (customer: string, name: string) => void
}) {
  const { t } = useT()
  const { data, error, reload } = useCall<OverviewData>("kamra.recreation.overview", { property })
  return (
    <div className="space-y-4">
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
      {data ? (
        <div className="grid grid-cols-2 gap-3 @[48rem]:grid-cols-4">
          <Stat tint="bg-sky-50" label={t("Visitors today")}>{data.visitors}</Stat>
          <Stat tint="bg-sky-50" label={t("Checked in now")}>{data.inside}</Stat>
          <Stat tint="bg-sky-50" label={t("Hotel guests / outside")}>{data.guests} / {data.external}</Stat>
          <Stat tint="bg-emerald-50" label={t("Recreation revenue today")}>{fmtMoney(data.revenue)}</Stat>
          <Stat tint="bg-indigo-50" label={t("Treatments today")}>{data.treatments}</Stat>
          <Stat tint="bg-indigo-50" label={t("Sessions today")}>{data.sessions}</Stat>
          <Stat tint="bg-amber-50" label={t("Active memberships")}>{data.active_memberships}</Stat>
          <Stat tint="bg-amber-50" label={t("Ending in the next 7 days")}>{data.expiring.length}</Stat>
        </div>
      ) : null}
      {facilities ? <Facilities rows={facilities} /> : null}
      {data?.expiring.length ? (
        <SectionCard title={t("Ending in the next 7 days")} tint="bg-amber-50">
          <ExpiringRows rows={data.expiring} onPick={onPick} />
        </SectionCard>
      ) : null}
    </div>
  )
}

/** The facilities, to look at or to pick one from. */
export function Facilities({ rows, picked, onPick }: { rows: Facility[]; picked?: string; onPick?: (name: string) => void }) {
  const { t } = useT()
  if (!rows.length) return <Nothing>{t("No facilities yet. A Hotel Admin adds them on Facility desk.")}</Nothing>
  return (
    <div className="grid gap-3 @[32rem]:grid-cols-2 @[56rem]:grid-cols-4">
      {rows.map((f) => {
        const body = (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="font-medium text-zinc-900">{f.facility_name}</span>
              <Status value={f.state} />
            </span>
            <span className="block text-zinc-600">
              {t(f.category)} · {f.opens && f.closes ? `${f.opens.slice(0, 5)}-${f.closes.slice(0, 5)}` : t("All day")}
            </span>
            <span className="mt-1 block tabular-nums text-zinc-700">
              {t("{v0} of {v1} inside", { v0: f.inside, v1: f.capacity })} · {t("{n} free", { n: Math.max(f.capacity - f.inside, 0) })}
            </span>
          </>
        )
        const cls = "rounded-xl border bg-white px-4 py-3 text-start text-sm"
        return onPick ? (
          <button key={f.name} type="button" aria-pressed={picked === f.name} onClick={() => onPick(f.name)}
            className={cn(cls, "focus-visible:outline-2 focus-visible:outline-brand-600",
              picked === f.name ? "border-brand-600 ring-1 ring-brand-600" : "border-zinc-200 hover:bg-zinc-50")}>
            {body}
          </button>
        ) : <div key={f.name} className={cn(cls, "border-zinc-200")}>{body}</div>
      })}
    </div>
  )
}
