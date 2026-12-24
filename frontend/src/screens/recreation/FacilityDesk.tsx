import { useState } from "react"
import { LogOut } from "lucide-react"

import { Button } from "../../components/ui/button"
import {
  PrimaryAction, SelectBox, copySelectedAction, exportSelectedAction, runEach, useRowSelection, type BulkAction,
} from "../../components/ui/row-selection"
import { Problem, SectionCard } from "../../components/ui/section-card"
import { call, serverError } from "../../lib/api"
import { downloadCsv } from "../../lib/csv"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { todayPlus } from "../../lib/stay"
import { Facilities } from "./Overview"
import {
  Field, FormSheet, MembershipLine, Nothing, PersonPicker, asFound, inputCls, payModes, useCall, useRun,
  type Desk, type Found, type MembershipRow, type Visit,
} from "./shared"

const CATEGORIES = ["Gym", "Pool", "Spa", "Sauna", "Steam", "Yoga", "Court", "Other"]

interface Verdict {
  who: string; kind: "guest" | "customer" | null; room: string | null; membership: string | null
  mode: string; amount: number; inside: number; capacity: number; problems: string[]
  customer: string | null; reservation: string | null; facility_name: string; memberships: MembershipRow[]
}

/** Find or scan a person, see whether they may come in, let them in, and see
 *  who is inside. */
export function FacilityDesk({ property, desk, stays, admin, reload, onReceipt }: {
  property: string; desk: Desk; stays: Found[]; admin: boolean; reload: () => void; onReceipt: (name: string) => void
}) {
  const { t } = useT()
  const [chosen, setFacility] = useState("")
  const facility = chosen || desk.facilities[0]?.name || ""
  const [who, setWho] = useState<{ customer?: string; reservation?: string; code?: string } | null>(null)
  const [comp, setComp] = useState(false)
  const [mode, setMode] = useState("Cash")
  const [adding, setAdding] = useState(false)
  const door = useRun(reload, onReceipt)
  const list = useRun(reload)
  const verify = useCall<Verdict>(who && facility ? "kamra.recreation.verify" : null, { facility, ...who, complimentary: comp ? 1 : 0 })
  const verdict = verify.data

  // tick the people inside and see them out together at closing time
  const inside = desk.visits
  const selection = useRowSelection<Visit>(inside, (v) => v.name, [property])
  const headState = selection.state(inside)
  const visitTable = (rows: Visit[]) => ({
    header: [t("Who"), t("Facility"), t("Payment"), t("Amount")],
    rows: rows.map((v) => [v.who, v.facility_name, v.payment_mode, v.amount]),
  })
  const actions: BulkAction<Visit>[] = [
    exportSelectedAction<Visit>((rows) => {
      const table = visitTable(rows)
      downloadCsv(`recreation-inside-${todayPlus(0)}`, table.header, table.rows)
    }),
    copySelectedAction<Visit>(visitTable),
    {
      key: "check-out",
      label: t("Check out"),
      icon: <LogOut className="size-4" aria-hidden />,
      kind: "change",
      confirm: (rows) => t("Check out {n} people?", { n: rows.length }),
      run: async (rows) => {
        const out = await runEach(rows, (v) => ({ key: v.name, label: `${v.who} · ${v.facility_name}` }),
          (v) => call("kamra.recreation.check_out", { visit: v.name }), serverError)
        reload()
        return out
      },
    },
  ]

  const choose = (next: typeof who) => { door.clear(); setComp(false); setWho(next) }
  const admit = async (v: Verdict) => {
    const ok = await door.run(() => call("kamra.recreation.check_in", {
      facility, reservation: v.reservation ?? undefined, customer: v.customer ?? undefined,
      complimentary: comp ? 1 : 0, mode,
    }))
    if (ok) choose(null)
  }

  return (
    <>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={actions} topBar
        add={admin ? { label: t("Add facility"), short: t("Add"), onClick: () => setAdding(true) } : undefined} />
      <Facilities rows={desk.facilities} picked={facility} onPick={(f) => { door.clear(); setFacility(f) }} />
      {facility ? (
        <SectionCard title={t("Check in")} tint="bg-brand-50">
          <PersonPicker property={property} label={t("Search or scan a pass")}
            placeholder={t("Search a guest, room or customer, or scan a pass and press Enter")}
            recent={[...stays, ...desk.customers.map(asFound)]}
            onPick={(f) => choose(f.kind === "guest" ? { reservation: f.reservation } : { customer: f.customer })}
            onCode={(code) => choose({ code })} />
          <div className="mt-3"><Problem text={verify.error || door.error} /></div>
          {verdict ? (
            <div className="space-y-3 rounded-xl border border-zinc-200 p-4 text-sm">
              <div>
                <p className="text-base font-semibold text-zinc-900">{verdict.who || "-"}</p>
                <p className="text-zinc-600">
                  {verdict.kind === "guest"
                    ? t("Hotel guest") + (verdict.room ? ` · ${t("Room {n}", { n: verdict.room.split("-").pop() ?? "" })}` : "")
                    : t("Customer")}
                  {" · "}{verdict.facility_name} · {t("{v0} of {v1} inside", { v0: verdict.inside, v1: verdict.capacity })}
                </p>
              </div>
              {verdict.memberships.slice(0, 3).map((m) => <MembershipLine key={m.name} m={m} />)}
              {verdict.kind === "customer" && !verdict.memberships.length ? <p className="text-zinc-600">{t("No membership.")}</p> : null}
              <p className="font-medium text-zinc-900">
                {t("Comes in on: {v0}", { v0: t(verdict.mode) })}{verdict.amount ? <> · {fmtMoney(verdict.amount)}</> : null}
              </p>
              {verdict.problems.map((p) => <p key={p} className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{p}</p>)}
              {verdict.kind === "guest" ? (
                <label className="flex items-center gap-2 text-zinc-700">
                  <input type="checkbox" className="size-4 accent-brand-600" checked={comp} onChange={(e) => setComp(e.target.checked)} />
                  {t("Complimentary")}
                </label>
              ) : null}
              {verdict.mode === "Cash" ? <PayBy value={mode} onChange={setMode} /> : null}
              <div className="flex gap-2">
                <Button disabled={door.busy || verdict.problems.length > 0} onClick={() => void admit(verdict)}>{t("Admit")}</Button>
                <Button variant="outline" onClick={() => choose(null)}>{t("Cancel")}</Button>
              </div>
            </div>
          ) : null}
        </SectionCard>
      ) : null}
      <SectionCard title={`${t("Inside now")} (${inside.length})`} tint="bg-emerald-50">
        <Problem text={list.error} />
        {inside.length > 1 ? (
          <label className="flex items-center gap-3 py-2 text-sm text-zinc-600">
            <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
              onChange={() => selection.toggleAll(inside)} label={t("Select all")} />
            {t("Select all")}
          </label>
        ) : null}
        <ul className="divide-y divide-zinc-100">
          {inside.map((v) => (
            <li key={v.name} className="flex items-center gap-3 py-2.5 text-sm">
              <SelectBox checked={selection.isSelected(v)} onChange={() => selection.toggle(v)} label={t("Select {name}", { name: v.who })} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-zinc-900">{v.who}</p>
                <p className="text-zinc-600">{v.facility_name} · {t(v.payment_mode)}{v.amount ? <> · {fmtMoney(v.amount)}</> : null}</p>
              </div>
              <Button variant="outline" disabled={list.busy} aria-label={`${t("Check out")}: ${v.who}`}
                onClick={() => void list.run(() => call("kamra.recreation.check_out", { visit: v.name }))}>
                {t("Check out")}
              </Button>
            </li>
          ))}
        </ul>
        {inside.length ? null : <Nothing>{t("Nobody is inside.")}</Nothing>}
      </SectionCard>
      {adding ? <FacilitySheet property={property} reload={reload} onClose={() => setAdding(false)} /> : null}
    </>
  )
}

/** How a walk-in pays: the money goes in the till that way. */
export function PayBy({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT()
  return (
    <Field label={t("A walk-in pays by")}>
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {payModes().map((m) => <option key={m} value={m}>{t(m)}</option>)}
      </select>
    </Field>
  )
}

const NEW = { name: "", category: "Gym", capacity: "20", access: "Both", price: "0", opens: "", closes: "", slot: "0" }

function FacilitySheet({ property, reload, onClose }: { property: string; reload: () => void; onClose: () => void }) {
  const { t } = useT()
  const [f, setF] = useState(NEW)
  const { busy, error, run } = useRun(reload)
  const set = (next: Partial<typeof NEW>) => setF({ ...f, ...next })
  const save = async () => {
    const ok = await run(() => call("kamra.recreation.save_facility", {
      property, facility_name: f.name.trim(), category: f.category, capacity: Number(f.capacity) || 1,
      access: f.access, price: Number(f.price) || 0, opens: f.opens || undefined, closes: f.closes || undefined,
      slot_minutes: Number(f.slot) || 0,
    }))
    if (ok) onClose()
  }
  return (
    <FormSheet title={t("Add facility")} changed={f !== NEW} error={error} busy={busy} submit={t("Add facility")}
      ready={!!f.name.trim()} onSubmit={() => void save()} onClose={onClose}>
      <Field label={t("Facility name")}>
        <input className={inputCls} value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Category")}>
          {/* a spa room takes one treatment at a time */}
          <select className={inputCls} value={f.category}
            onChange={(e) => set({ category: e.target.value, ...(e.target.value === "Spa" ? { capacity: "1" } : {}) })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </select>
        </Field>
        <Field label={t("Capacity")}>
          <input className={inputCls} type="number" min={1} value={f.capacity} onChange={(e) => set({ capacity: e.target.value })} />
        </Field>
        <Field label={t("Session price")}>
          <input className={inputCls} type="number" min={0} step="any" value={f.price} onChange={(e) => set({ price: e.target.value })} />
        </Field>
        <Field label={t("Access")}>
          <select className={inputCls} value={f.access} onChange={(e) => set({ access: e.target.value })}>
            <option value="Both">{t("Free or paid")}</option>
            <option value="Complimentary">{t("Complimentary")}</option>
            <option value="Paid">{t("Paid")}</option>
          </select>
        </Field>
        <Field label={t("Opens")}>
          <input type="time" className={inputCls} value={f.opens} onChange={(e) => set({ opens: e.target.value })} />
        </Field>
        <Field label={t("Closes")}>
          <input type="time" className={inputCls} value={f.closes} onChange={(e) => set({ closes: e.target.value })} />
        </Field>
      </div>
      <Field label={t("Session minutes (pool or court slots, 0 for none)")}>
        <input className={inputCls} type="number" min={0} value={f.slot} onChange={(e) => set({ slot: e.target.value })} />
      </Field>
    </FormSheet>
  )
}
