import { useState, type ReactNode } from "react"
import { Eye } from "lucide-react"

import { Badge } from "../../components/ui/badge"
import { Button } from "../../components/ui/button"
import { LoadFailedBanner } from "../../components/ui/load-failed"
import {
  PrimaryAction, SelectBox, copySelectedAction, exportSelectedAction, useRowSelection,
} from "../../components/ui/row-selection"
import { Problem, SectionCard } from "../../components/ui/section-card"
import { Sheet } from "../../components/ui/sheet"
import { call, getCurrentProperty } from "../../lib/api"
import { downloadCsv } from "../../lib/csv"
import { uiDateLocale, useT } from "../../lib/i18n"
import { cur, fmtMoney } from "../../lib/money"
import { shortDay } from "../../lib/shortDay"
import { todayPlus } from "../../lib/stay"
import { cn } from "../../lib/utils"
import { Field, FormSheet, Nothing, Ticks, inputCls, useCall, useRun } from "../recreation/shared"
import { Earned, StatementFigures, thisMonth, type Portal, type Statement } from "./shared"

interface OwnerRow {
  name: string
  owner_name: string
  access: string
  show_guest_contact: number
  commission_percent: number
  units: string[]
  unit_commission?: Record<string, number>
  room_types?: string[]
  users: string[]
}
interface Desk {
  owners: OwnerRow[]
  rooms: { name: string; room_number: string }[]
  room_types?: { name: string; room_type_name: string }[]
}

const cell = "px-2 py-2.5 align-top text-start"
/** a column that a narrow page folds under the owner */
const wide = "hidden @[52rem]:table-cell"
const folded = "@[52rem]:hidden"

/** The admin's side: each owner with their units, commission and logins. */
export function Owners() {
  const { t } = useT()
  const property = getCurrentProperty()
  const { data: desk, error, reload } = useCall<Desk>("kamra.owners.desk", { property })
  const [sheet, setSheet] = useState<{ show: "form" | "cost" | "units"; owner?: OwnerRow } | null>(null)
  const owners = desk?.owners ?? []
  const selection = useRowSelection<OwnerRow>(owners, (o) => o.name, [property])

  const table = (list: OwnerRow[]) => ({
    header: [t("Owner"), t("Access"), t("Commission %"), t("Units"), t("Unit types"), t("Logins"), t("Show guest contact")],
    rows: list.map((o) => [o.owner_name, o.access, o.commission_percent, o.units.join(", "), (o.room_types ?? []).join(", "),
      o.users.join(", "), o.show_guest_contact ? t("Yes") : t("No")]),
  })
  const actions = [
    exportSelectedAction<OwnerRow>((list) => {
      const { header, rows } = table(list)
      downloadCsv(`unit-owners-${todayPlus(0)}`, header, rows)
    }),
    copySelectedAction<OwnerRow>(table),
  ]
  const unitNames = (o: OwnerRow) =>
    o.units.map((u) => desk?.rooms.find((r) => r.name === u)?.room_number ?? u).join(", ")
  const typeNames = (o: OwnerRow) =>
    (o.room_types ?? []).map((n) => desk?.room_types?.find((r) => r.name === n)?.room_type_name || n).join(", ")
  const close = () => setSheet(null)
  const saved = () => { close(); reload() }

  return (
    <>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={actions} topBar
        add={{ label: t("Add owner"), short: t("Add"), onClick: () => setSheet({ show: "form" }), disabled: !desk }} />
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
      {!desk && !error ? (
        <div className="h-56 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
      ) : null}
      {desk ? (
        <SectionCard title={`${t("Owners")} (${owners.length})`} tint="bg-brand-50"
          tip={t("Each owner gets a login that sees only their units. Guest contact stays off unless you turn it on. Identity documents are never shown.")}>
          {owners.length ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-[13px] text-zinc-600 [&>th]:font-medium">
                  <th className={cn(cell, "w-px")}><span className="sr-only">{t("Select")}</span></th>
                  <th className={cell}>{t("Owner")}</th>
                  <th className={cn(cell, wide)}>{t("Units")}</th>
                  <th className={cn(cell, wide, "whitespace-nowrap")}>{t("Commission %")}</th>
                  <th className={cn(cell, wide)}>{t("Logins")}</th>
                  <th className={cn(cell, wide)}>{t("Access")}</th>
                  <th className={cn(cell, wide)}><span className="sr-only">{t("Actions")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {owners.map((o) => {
                  const units = (
                    <>
                      {unitNames(o)}
                      {o.room_types?.length ? <span className="block">{t("Unit types")}: {typeNames(o)}</span> : null}
                    </>
                  )
                  const access = (
                    <span className="flex flex-wrap gap-1">
                      <Badge tone={o.access === "Manage" ? "brand" : undefined}>{t(o.access)}</Badge>
                      {o.show_guest_contact ? <Badge className="gap-1"><Eye className="size-3" aria-hidden />{t("guest contact on")}</Badge> : null}
                    </span>
                  )
                  const buttons = ([["units", t("My units")], ["form", t("Edit")], ["cost", t("Add cost")]] as const).map(([show, label]) => (
                    <button key={show} type="button" aria-label={`${label}: ${o.owner_name}`} onClick={() => setSheet({ show, owner: o })}
                      className="whitespace-nowrap font-medium text-brand-700 hover:underline max-lg:min-h-10">{label}</button>
                  ))
                  return (
                    <tr key={o.name}>
                      <td className={cell}>
                        <SelectBox checked={selection.isSelected(o)} onChange={() => selection.toggle(o)}
                          label={t("Select {name}", { name: o.owner_name })} />
                      </td>
                      <td className={cn(cell, "break-words font-medium text-zinc-900")}>
                        {o.owner_name}
                        <span className={cn(folded, "mt-1 block space-y-1 font-normal text-zinc-600")}>
                          <span className="block">{units}</span>
                          <span className="block">{t("Commission")}: {o.commission_percent}%</span>
                          {o.users.map((u) => <span key={u} className="block break-all">{u}</span>)}
                          {access}
                          <span className="flex flex-wrap gap-x-4">{buttons}</span>
                        </span>
                      </td>
                      <td className={cn(cell, wide, "text-zinc-600")}>{units}</td>
                      <td className={cn(cell, wide, "tabular-nums text-zinc-600")}>{o.commission_percent}%</td>
                      <td className={cn(cell, wide, "[overflow-wrap:anywhere] text-zinc-600")}>{o.users.map((u) => <span key={u} className="block">{u}</span>)}</td>
                      <td className={cn(cell, wide)}>{access}</td>
                      <td className={cn(cell, wide, "w-px")}><span className="flex justify-end gap-3">{buttons}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : <Nothing>{t("No owners yet.")}</Nothing>}
        </SectionCard>
      ) : null}

      {sheet?.show === "form" && desk ? <OwnerForm desk={desk} owner={sheet.owner} onClose={close} onSaved={saved} /> : null}
      {sheet?.show === "cost" && sheet.owner ? <CostForm owner={sheet.owner} onClose={close} onSaved={saved} /> : null}
      {sheet?.show === "units" && sheet.owner ? <TheirUnits owner={sheet.owner} onClose={close} /> : null}
    </>
  )
}

function OwnerForm({ desk, owner, onClose, onSaved }: {
  desk: Desk; owner?: OwnerRow; onClose: () => void; onSaved: () => void
}) {
  const { t } = useT()
  const [start] = useState(() => ({
    ownerName: owner?.owner_name ?? "",
    access: owner?.access ?? "Read only",
    show: !!owner?.show_guest_contact,
    commission: String(owner?.commission_percent ?? 0),
    rooms: owner?.units ?? [],
    types: owner?.room_types ?? [],
    unitCut: Object.fromEntries(Object.entries(owner?.unit_commission ?? {}).map(([k, v]) => [k, String(v)])) as Record<string, string>,
    users: owner?.users.join("\n") ?? "",
  }))
  const [f, setF] = useState(start)
  const set = (part: Partial<typeof start>) => setF((now) => ({ ...now, ...part }))
  const { busy, error, run } = useRun(onSaved)
  const save = () => run(() => call("kamra.owners.save_owner", {
    property: getCurrentProperty(),
    name: owner?.name,
    owner_name: f.ownerName,
    access: f.access,
    show_guest_contact: f.show ? 1 : 0,
    commission_percent: Number(f.commission) || 0,
    rooms: f.rooms,
    room_types: f.types,
    unit_commission: Object.fromEntries(Object.entries(f.unitCut)
      .filter(([room, v]) => f.rooms.includes(room) && v !== "").map(([room, v]) => [room, Number(v)])),
    users: f.users.split(/[\s,]+/).filter(Boolean),
  }))

  return (
    <FormSheet title={owner ? owner.owner_name : t("Add owner")} changed={JSON.stringify(f) !== JSON.stringify(start)}
      error={error} busy={busy} submit={owner ? t("Save owner") : t("Add owner")}
      ready={!!f.ownerName.trim() && f.rooms.length + f.types.length > 0} onSubmit={() => void save()} onClose={onClose}>
      <Field label={t("Owner name")}>
        <input className={inputCls} value={f.ownerName} onChange={(e) => set({ ownerName: e.target.value })} />
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-zinc-700">{t("Units")}</legend>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-zinc-700">
          {desk.rooms.map((r) => (
            <div key={r.name} className="flex min-h-9 items-center justify-between gap-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-brand-600" checked={f.rooms.includes(r.name)}
                  onChange={(e) => set({ rooms: e.target.checked ? [...f.rooms, r.name] : f.rooms.filter((x) => x !== r.name) })} />
                {r.room_number}
              </label>
              {f.rooms.includes(r.name) ? (
                <span className="flex items-center gap-1">
                  <input type="number" min={0} max={100} step="any" inputMode="decimal" placeholder={f.commission || "0"}
                    aria-label={t("Commission % for {unit}", { unit: r.room_number })}
                    className="w-16 rounded-lg border border-zinc-300 bg-white px-2 py-1 text-end text-sm tabular-nums focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
                    value={f.unitCut[r.name] ?? ""} onChange={(e) => set({ unitCut: { ...f.unitCut, [r.name]: e.target.value } })} />
                  %
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </fieldset>
      {desk.room_types?.length ? (
        <div>
          <Ticks label={t("Unit types")} value={f.types} onChange={(types) => set({ types })}
            options={desk.room_types.map((r) => ({ name: r.name, label: r.room_type_name || r.name }))} />
          <Help>{t("Or whole unit types: every unit of the type, including ones added later.")}</Help>
        </div>
      ) : null}
      <Field label={t("Commission %")}>
        <input type="number" min={0} max={100} step="any" inputMode="decimal" className={inputCls}
          value={f.commission} onChange={(e) => set({ commission: e.target.value })} />
      </Field>
      <div>
        <Field label={t("Login emails, one per line")}>
          <textarea className={inputCls} rows={3} value={f.users} onChange={(e) => set({ users: e.target.value })} />
        </Field>
        <Help>{t("A new email is created as a login. Set the password in Staff & Access. Manage can hold and book their own units and price a unit type they own outright. Read only cannot.")}</Help>
      </div>
      <Field label={t("Access")}>
        <select className={inputCls} value={f.access} onChange={(e) => set({ access: e.target.value })}>
          <option value="Read only">{t("Read only")}</option>
          <option value="Manage">{t("Manage")}</option>
        </select>
      </Field>
      <label className="flex items-center gap-2 text-sm text-zinc-700">
        <input type="checkbox" className="size-4 accent-brand-600" checked={f.show} onChange={(e) => set({ show: e.target.checked })} />
        {t("Show guest name and phone")}
      </label>
    </FormSheet>
  )
}

const Help = ({ children }: { children: ReactNode }) => <p className="mt-1 text-xs text-zinc-600">{children}</p>

function CostForm({ owner, onClose, onSaved }: { owner: OwnerRow; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const [date, setDate] = useState(todayPlus(0))
  const [what, setWhat] = useState("")
  const [amount, setAmount] = useState("")
  const { busy, error, run } = useRun(onSaved)
  return (
    <FormSheet title={`${t("Add cost")}: ${owner.owner_name}`} changed={!!(what || amount)} error={error} busy={busy}
      submit={t("Save cost")} ready={!!date && !!what.trim() && !!Number(amount)} onClose={onClose}
      onSubmit={() => void run(() => call("kamra.owners.add_owner_cost", {
        owner: owner.name, posting_date: date, description: what.trim(), amount: Number(amount),
      }))}>
      <Field label={t("Date")}><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label={t("What the cost is for")}><input className={inputCls} value={what} onChange={(e) => setWhat(e.target.value)} /></Field>
      <Field label={`${t("Amount")} (${cur()})`}>
        <input type="number" step="any" inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
    </FormSheet>
  )
}

/** What the owner sees, in short: the next 30 days and this month's statement. */
function TheirUnits({ owner, onClose }: { owner: OwnerRow; onClose: () => void }) {
  const { t } = useT()
  const [from] = useState(todayPlus(0))
  const [to] = useState(todayPlus(30))
  const [month] = useState(thisMonth)
  const { data, error } = useCall<Portal & { statement?: Statement }>("kamra.owners.owner_portal", {
    owner: owner.name, from_date: from, to_date: to, month,
  })
  return (
    <Sheet title={`${t("My units")}: ${owner.owner_name}`} onClose={onClose}
      footer={<div className="flex justify-end"><Button variant="outline" onClick={onClose}>{t("Close")}</Button></div>}>
      <Problem text={error} />
      {error ? null : (
        <div className="@container space-y-5" aria-busy={!data}>
          <section className="space-y-2">
            <h3 className="text-sm font-medium text-zinc-900">{shortDay(from)} - {shortDay(to)}</h3>
            <Earned data={data} revenue={fmtMoney(data?.revenue)} />
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-medium text-zinc-900">
              {t("Statement")}: {new Date(`${month}-01T00:00:00`).toLocaleDateString(uiDateLocale(undefined), { month: "long", year: "numeric" })}
            </h3>
            <StatementFigures of={data?.statement} money={fmtMoney} />
          </section>
        </div>
      )}
    </Sheet>
  )
}
