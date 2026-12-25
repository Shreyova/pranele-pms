import { useState } from "react"

import { PrimaryAction } from "../../components/ui/row-selection"
import { SectionCard } from "../../components/ui/section-card"
import { call } from "../../lib/api"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { Field, FormSheet, Nothing, Ticks, inputCls, useRun, type Facility, type Plan } from "./shared"

const COLS = "@[48rem]:grid @[48rem]:grid-cols-[1.4fr_6rem_8rem_9rem_1.4fr]"

/** The plans outside customers buy. */
export function Plans({ property, plans, facilities, admin, reload }: {
  property: string; plans: Plan[]; facilities: Facility[]; admin: boolean; reload: () => void
}) {
  const { t } = useT()
  const [adding, setAdding] = useState(false)
  const facName = (n: string) => facilities.find((f) => f.name === n)?.facility_name ?? n
  return (
    <>
      <PrimaryAction selected={[]} onClear={() => {}} actions={[]} topBar
        add={admin ? { label: t("Add plan"), short: t("Add"), onClick: () => setAdding(true) } : undefined} />
      <SectionCard title={`${t("Membership plans")} (${plans.length})`} tint="bg-amber-50">
        {plans.length ? (
          <div className={`hidden gap-3 border-b border-zinc-200 py-2 text-[13px] text-zinc-600 ${COLS}`}>
            <span>{t("Plan name")}</span><span>{t("Valid for")}</span><span className="text-end">{t("Plan price")}</span><span>{t("Visits")}</span><span>{t("Facility")}</span>
          </div>
        ) : <Nothing>{t("No plans yet.")}</Nothing>}
        <ul className="divide-y divide-zinc-100">
          {plans.map((p) => (
            <li key={p.name} className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-sm text-zinc-600 ${COLS}`}>
              <span className="@max-[48rem]:basis-full">
                <span className="font-medium text-zinc-900">{p.plan_name}</span>
                {(p.members_allowed ?? 0) > 1 ? <span className="block">{t("Family: covers {n} people", { n: p.members_allowed ?? 0 })}</span> : null}
              </span>
              <span>{t(p.period)}</span>
              <span className="tabular-nums text-zinc-900 @[48rem]:text-end">{fmtMoney(p.price)}</span>
              <span>{p.visit_limit ? t("{n} visits", { n: p.visit_limit }) : t("Unlimited visits")}</span>
              <span>{p.facilities.length ? p.facilities.map(facName).join(", ") : t("Every facility")}</span>
            </li>
          ))}
        </ul>
      </SectionCard>
      {adding ? <PlanSheet property={property} facilities={facilities} reload={reload} onClose={() => setAdding(false)} /> : null}
    </>
  )
}

const NEW = { name: "", period: "Month", price: "0", visits: "0", people: "1", opens: [] as string[] }

function PlanSheet({ property, facilities, reload, onClose }: {
  property: string; facilities: Facility[]; reload: () => void; onClose: () => void
}) {
  const { t } = useT()
  const [p, setP] = useState(NEW)
  const { busy, error, run } = useRun(reload)
  const set = (next: Partial<typeof NEW>) => setP({ ...p, ...next })
  const save = async () => {
    const ok = await run(() => call("kamra.recreation.save_plan", {
      property, plan_name: p.name.trim(), period: p.period, price: Number(p.price) || 0,
      visit_limit: Number(p.visits) || 0, facilities: JSON.stringify(p.opens), members_allowed: Number(p.people) || 0,
    }))
    if (ok) onClose()
  }
  return (
    <FormSheet title={t("Add plan")} changed={p !== NEW} error={error} busy={busy} submit={t("Add plan")} ready={!!p.name.trim()}
      onSubmit={() => void save()} onClose={onClose}>
      <Field label={t("Plan name")}><input className={inputCls} value={p.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Valid for")}>
          <select className={inputCls} value={p.period} onChange={(e) => set({ period: e.target.value })}>
            {["Day", "Week", "Month", "Year"].map((x) => <option key={x} value={x}>{t(x)}</option>)}
          </select>
        </Field>
        <Field label={t("Plan price")}>
          <input className={inputCls} type="number" min={0} step="any" value={p.price} onChange={(e) => set({ price: e.target.value })} />
        </Field>
      </div>
      <Field label={t("Visits (10, 20, 30 ... or 0 for unlimited)")}>
        <input className={inputCls} type="number" min={0} value={p.visits} onChange={(e) => set({ visits: e.target.value })} />
      </Field>
      <Field label={t("People covered (2 or more: a family plan, visits shared)")}>
        <input className={inputCls} type="number" min={1} value={p.people} onChange={(e) => set({ people: e.target.value })} />
      </Field>
      <Ticks label={t("Opens (none ticked: every facility)")} value={p.opens} onChange={(opens) => set({ opens })}
        options={facilities.map((f) => ({ name: f.name, label: f.facility_name }))} />
    </FormSheet>
  )
}
