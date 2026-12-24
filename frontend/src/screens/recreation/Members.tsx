import { useState } from "react"
import { ChevronLeft } from "lucide-react"

import { Button } from "../../components/ui/button"
import { LoadFailedBanner } from "../../components/ui/load-failed"
import { PrimaryAction } from "../../components/ui/row-selection"
import { Problem, SectionCard } from "../../components/ui/section-card"
import { call } from "../../lib/api"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { shortDay } from "../../lib/shortDay"
import { cn } from "../../lib/utils"
import {
  ExpiringRows, Field, FormSheet, MembershipLine, Nothing, PersonPicker, Picked, PrintSheet, asFound, inputCls, payModes,
  useCall, useRun, type Customer, type Expiring, type Found, type MembershipRow, type Plan,
} from "./shared"

interface LedgerRow {
  at: string; kind: string; ref: string; detail: string; status?: string
  charged: number; paid: number; visits_left?: number
}
interface Ledger {
  full_name: string; entries: LedgerRow[]; memberships: MembershipRow[]
  charged: number; paid: number; owed: number
}
type Act = (method: string, args: Record<string, unknown>) => Promise<boolean>

/** The outside customers, and the picked one's memberships, pass and ledger. */
export function Members({ property, customers, plans, admin, picked, onPick, reload, onReceipt }: {
  property: string; customers: Customer[]; plans: Plan[]; admin: boolean
  picked: Found | null; onPick: (f: Found | null) => void; reload: () => void; onReceipt: (name: string) => void
}) {
  const { t } = useT()
  const [sheet, setSheet] = useState<"sell" | "add" | null>(null)
  const [sales, setSales] = useState(0)
  const overview = useCall<{ expiring: Expiring[] }>("kamra.recreation.overview", { property })
  const expiring = overview.data?.expiring ?? []
  const open = (customer: string, label: string) => onPick({ kind: "customer", customer, label, detail: null })
  const sold = (who: Found, receipt?: string | null) => {
    setSheet(null)
    onPick(who)
    setSales((n) => n + 1)
    overview.reload()
    if (receipt) onReceipt(receipt)
  }
  return (
    <>
      <PrimaryAction selected={[]} onClear={() => {}} actions={[]} topBar
        add={{ label: t("Sell membership"), short: t("Add"), onClick: () => setSheet("sell") }} />
      <div className="grid items-start gap-4 @[56rem]:grid-cols-[20rem_1fr]">
        <div className={cn("space-y-4", picked && "@max-[56rem]:hidden")}>
          <SectionCard title={t("Outside customers")} tint="bg-brand-50"
            action={<Button variant="outline" onClick={() => setSheet("add")}>{t("Add customer")}</Button>}>
            <PersonPicker property={property} label={t("Search customer by name or phone")} placeholder={t("Search customer by name or phone")}
              recent={[]} onlyCustomers onPick={onPick} />
            <ul className="mt-2 divide-y divide-zinc-100">
              {customers.map((c) => (
                <li key={c.name}>
                  <button type="button" onClick={() => onPick(asFound(c))} aria-current={picked?.customer === c.name}
                    className={cn("flex w-full flex-wrap justify-between gap-x-3 rounded-lg px-2 py-2 text-start text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
                      picked?.customer === c.name ? "bg-brand-50" : "hover:bg-zinc-50")}>
                    <span className="font-medium text-zinc-900">{c.full_name}</span>
                    <span className="tabular-nums text-zinc-600">{c.phone}</span>
                  </button>
                </li>
              ))}
            </ul>
            {customers.length ? null : <Nothing>{t("Nothing here yet.")}</Nothing>}
          </SectionCard>
          {expiring.length ? (
            <SectionCard title={t("Ending in the next 7 days")} tint="bg-amber-50"><ExpiringRows rows={expiring} onPick={open} /></SectionCard>
          ) : null}
        </div>
        {picked?.customer ? (
          <Profile key={`${picked.customer} ${sales}`} property={property} customer={picked.customer} name={picked.label} admin={admin}
            onBack={() => onPick(null)} onReceipt={onReceipt} onChanged={overview.reload} />
        ) : <p className="py-10 text-center text-sm text-zinc-600 @max-[56rem]:hidden">{t("Pick a customer to see their memberships and pass.")}</p>}
      </div>
      {sheet === "add" ? (
        <CustomerSheet property={property} onClose={() => setSheet(null)}
          onAdded={(c) => { setSheet(null); reload(); onPick(c) }} />
      ) : null}
      {sheet === "sell" ? (
        <SellSheet property={property} plans={plans} customers={customers} admin={admin} start={picked}
          onSold={sold} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}

function CustomerSheet({ property, onAdded, onClose }: { property: string; onAdded: (c: Found) => void; onClose: () => void }) {
  const { t } = useT()
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const { busy, error, run } = useRun()
  const save = () => run(async () => {
    const out = await call<{ name: string }>("kamra.recreation.register_customer", {
      property, full_name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined,
    })
    onAdded({ kind: "customer", customer: out.name, label: name.trim(), detail: phone.trim() || null })
  })
  return (
    <FormSheet title={t("Add customer")} changed={!!(name || phone || email)} error={error} busy={busy} submit={t("Add customer")}
      ready={!!name.trim()} onSubmit={() => void save()} onClose={onClose}>
      <Field label={t("Customer name")}><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={t("Phone")}><input className={inputCls} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      <Field label={t("Email")}><input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
    </FormSheet>
  )
}

function SellSheet({ property, plans, customers, admin, start, onSold, onClose }: {
  property: string; plans: Plan[]; customers: Customer[]; admin: boolean; start: Found | null
  onSold: (who: Found, receipt?: string | null) => void; onClose: () => void
}) {
  const { t } = useT()
  const [who, setWho] = useState(start)
  const [plan, setPlan] = useState(plans[0]?.name ?? "")
  const [mode, setMode] = useState("Cash")
  const [voucher, setVoucher] = useState("")
  const [company, setCompany] = useState("")
  const [family, setFamily] = useState<Found[]>([])
  const companies = useCall<{ name: string; company_name: string }[]>(admin ? "kamra.recreation.corporate_accounts" : null, { property }).data ?? []
  const { busy, error, run } = useRun()
  const recent = customers.map(asFound)
  // the holder is one of the people a family plan covers
  const besides = Math.max((plans.find((p) => p.name === plan)?.members_allowed ?? 0) - 1, 0)
  const members = family.filter((f) => f.customer !== who?.customer).slice(0, besides)
  const sell = (person: Found) => run(async () => {
    const out = await call<{ receipt?: string | null }>("kamra.recreation.sell_membership", {
      customer: person.customer, plan, paid: 1, mode, voucher_code: voucher.trim() || undefined, company: company || undefined,
      members: members.length ? JSON.stringify(members.map((f) => f.customer)) : undefined,
    })
    onSold(person, out.receipt)
  })
  return (
    <FormSheet title={t("Sell a membership")} changed={who !== start || !!voucher || !!family.length} error={error} busy={busy}
      submit={t("Sell membership")} ready={!!who && !!plan} onSubmit={() => { if (who) void sell(who) }} onClose={onClose}>
      {who ? <Picked label={t("Customer")} person={who} onChange={() => setWho(null)} /> : (
        <div>
          <span className="mb-1 block text-sm font-medium text-zinc-700">{t("Customer")}</span>
          <PersonPicker property={property} label={t("Customer")} placeholder={t("Search customer by name or phone")} recent={recent} onlyCustomers onPick={setWho} />
        </div>
      )}
      <Field label={t("Plan")}>
        <select className={inputCls} value={plan} onChange={(e) => setPlan(e.target.value)}>
          {plans.length ? null : <option value="">{t("No plans yet.")}</option>}
          {plans.map((p) => <option key={p.name} value={p.name}>{p.plan_name} · {t(p.period)} · {fmtMoney(p.price)}</option>)}
        </select>
      </Field>
      {admin && companies.length ? (
        <Field label={t("Bill to a company")}>
          <select className={inputCls} value={company} onChange={(e) => setCompany(e.target.value)}>
            <option value="">{t("Customer pays")}</option>
            {companies.map((c) => <option key={c.name} value={c.name}>{t("Bill to {v0}", { v0: c.company_name })}</option>)}
          </select>
        </Field>
      ) : null}
      {company ? null : (
        <Field label={t("Paid by")}>
          <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value)}>
            {payModes().map((m) => <option key={m} value={m}>{t(m)}</option>)}
          </select>
        </Field>
      )}
      <Field label={t("Voucher code (optional)")}><input className={inputCls} value={voucher} onChange={(e) => setVoucher(e.target.value)} /></Field>
      {besides ? (
        <div>
          <span className="mb-1 block text-sm font-medium text-zinc-700">{t("Family members (up to {n} besides the holder)", { n: besides })}</span>
          {members.map((f) => (
            <p key={f.customer} className="mb-1 flex justify-between gap-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-900">
              {f.label}
              <button type="button" className="font-medium text-brand-700 hover:underline" aria-label={t("Remove {name}", { name: f.label })}
                onClick={() => setFamily(family.filter((x) => x !== f))}>{t("Remove")}</button>
            </p>
          ))}
          {members.length < besides ? (
            <PersonPicker property={property} label={t("Family")} placeholder={t("Search customer by name or phone")} recent={recent} onlyCustomers
              without={[who?.customer ?? "", ...members.map((f) => f.customer ?? "")]} onPick={(f) => setFamily([...members, f])} />
          ) : null}
        </div>
      ) : null}
    </FormSheet>
  )
}

const linkCls = "font-medium text-brand-700 hover:underline disabled:opacity-50"

function Profile({ property, customer, name, admin, onBack, onReceipt, onChanged }: {
  property: string; customer: string; name: string; admin: boolean
  onBack: () => void; onReceipt: (name: string) => void; onChanged: () => void
}) {
  const { t } = useT()
  const ledger = useCall<Ledger>("kamra.recreation.membership_ledger", { customer })
  const [pass, setPass] = useState<{ code: string; qr: string } | null>(null)
  const [note, setNote] = useState("")
  const [days, setDays] = useState("7")
  const [mode, setMode] = useState("Cash")
  const { busy, error, run } = useRun(() => { ledger.reload(); onChanged() }, onReceipt)
  const act: Act = (method, args) => run(() => call(`kamra.recreation.${method}`, args))
  const d = ledger.data
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" className="px-1.5 @[56rem]:hidden" aria-label={t("Back")} onClick={onBack}>
          <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden />
        </Button>
        <h2 className="min-w-0 flex-1 text-lg font-semibold text-zinc-900">{d?.full_name ?? name}</h2>
        <Button variant="outline" disabled={busy}
          onClick={() => void run(async () => { setPass(await call<{ code: string; qr: string }>("kamra.recreation.entry_pass", { customer })) })}>
          {t("Show pass")}
        </Button>
      </div>
      {ledger.error ? <LoadFailedBanner error={ledger.error} onRetry={ledger.reload} /> : null}
      <Problem text={error} />
      {d ? (
        <>
          <SectionCard title={t("Membership")} tint="bg-amber-50">
            {d.memberships.length ? (
              <div className="grid gap-3 py-2 @[32rem]:grid-cols-[1fr_9rem_9rem]">
                <Field label={t("Note (why), kept in the history")}>
                  <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
                <Field label={t("Paid by")}>
                  <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value)}>
                    {payModes().map((m) => <option key={m} value={m}>{t(m)}</option>)}
                  </select>
                </Field>
                {admin ? (
                  <Field label={t("Days to extend by")}>
                    <input className={inputCls} type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} />
                  </Field>
                ) : null}
              </div>
            ) : <Nothing>{t("No membership.")}</Nothing>}
            <ul className="divide-y divide-zinc-100">
              {d.memberships.map((m) => (
                <li key={m.name} className="space-y-2 py-3 text-sm text-zinc-600">
                  <MembershipLine m={m} />
                  {m.frozen_on ? <p>{t("Frozen since {v0}", { v0: shortDay(m.frozen_on) })}</p> : null}
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {m.status === "Active" ? <button type="button" disabled={busy} className={linkCls} onClick={() => void act("freeze_membership", { membership: m.name, note })}>{t("Freeze")}</button> : null}
                    {m.status === "Frozen" ? <button type="button" disabled={busy} className={linkCls} onClick={() => void act("unfreeze_membership", { membership: m.name, note })}>{t("Unfreeze")}</button> : null}
                    {admin ? (
                      <button type="button" disabled={busy || !(Number(days) > 0)} className={linkCls}
                        onClick={() => void act("extend_membership", { membership: m.name, days: Number(days), note })}>
                        {t("Extend by {n} days", { n: Number(days) || 0 })}
                      </button>
                    ) : null}
                    <button type="button" disabled={busy} className={linkCls} onClick={() => void act("renew_membership", { membership: m.name, mode })}>{t("Renew")}</button>
                  </div>
                  <People property={property} m={m} customer={customer} admin={admin} busy={busy} act={act} note={note} />
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title={t("Ledger")} tint="bg-zinc-50">
            {d.entries.length ? (
              <table className="w-full text-sm">
                <thead className="text-[13px] text-zinc-600">
                  <tr>
                    <th className="py-2 pe-3 text-start font-medium">{t("What")}</th>
                    <th className="py-2 pe-3 text-end font-medium">{t("Charged")}</th>
                    <th className="py-2 text-end font-medium">{t("Paid")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.entries.map((e) => (
                    <tr key={e.ref} className="border-t border-zinc-100 align-top">
                      <td className="py-2 pe-3 text-zinc-600">
                        <span className="font-medium text-zinc-900">{t(e.kind)}</span> · {shortDay(e.at)}
                        {e.status && e.status !== "Active" ? ` · ${t(e.status)}` : ""}
                        <span className="block">
                          {e.detail}{e.visits_left != null ? ` · ${t("{n} visits left", { n: e.visits_left })}` : ""}
                        </span>
                        {e.paid > 0 ? <button type="button" className={linkCls} onClick={() => onReceipt(e.ref)}>{t("Receipt")}</button> : null}
                      </td>
                      <td className="py-2 pe-3 text-end tabular-nums">{e.charged ? fmtMoney(e.charged) : "-"}</td>
                      <td className="py-2 text-end tabular-nums">{e.paid ? fmtMoney(e.paid) : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Nothing>{t("Nothing here yet.")}</Nothing>}
            <p className="border-t border-zinc-200 py-2 text-sm font-medium text-zinc-900">
              {t("Charged {v0} · paid {v1} · owed {v2}", {
                v0: String(fmtMoney(d.charged)), v1: String(fmtMoney(d.paid)), v2: String(fmtMoney(d.owed)),
              })}
            </p>
          </SectionCard>
        </>
      ) : null}
      {pass ? (
        <PrintSheet title={t("Recreation pass")} onClose={() => setPass(null)}>
          <div className="space-y-3 text-center">
            <p className="text-lg font-semibold text-zinc-900">{d?.full_name ?? name}</p>
            {/* white in dark mode too, or a scanner can't read it */}
            <img src={pass.qr} alt={t("Recreation pass")} className="mx-auto size-56 rounded-lg p-2" style={{ background: "#fff" }} />
            <code className="block break-all text-xs text-zinc-600">{pass.code}</code>
          </div>
        </PrintSheet>
      ) : null}
    </div>
  )
}

/** Who a membership covers, plus adding and removing family members and
 *  (managers) transferring it to another customer. */
function People({ property, m, customer, admin, busy, act, note }: {
  property: string; m: MembershipRow; customer: string; admin: boolean; busy: boolean; act: Act; note: string
}) {
  const { t } = useT()
  const [person, setPerson] = useState<Found | null>(null)
  if (m.status !== "Active" && m.status !== "Frozen") return null
  const ids = m.member_ids ?? []
  const send = async (method: string) => {
    if (person && await act(method, { membership: m.name, customer: person.customer, note })) setPerson(null)
  }
  return (
    <div className="space-y-2">
      {m.holder ? <p>{t("Shared membership held by {v0}", { v0: m.holder })}</p> : null}
      {m.company ? <p>{t("Billed to {v0}", { v0: m.company })}</p> : null}
      {m.members?.length ? (
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          {t("Family")}:
          {m.members.map((n, i) => (
            <span key={ids[i]}>
              <span className="text-zinc-900">{n}</span>{" "}
              {m.holder ? null : (
                <button type="button" disabled={busy} className={linkCls} aria-label={t("Remove {name}", { name: n })}
                  onClick={() => void act("remove_family_member", { membership: m.name, customer: ids[i], note })}>
                  {t("Remove")}
                </button>
              )}
            </span>
          ))}
        </p>
      ) : null}
      {m.holder ? null : person ? (
        <>
          <Picked label={t("Another customer")} person={person} onChange={() => setPerson(null)} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void send("add_family_member")}>{t("Add to family")}</Button>
            {admin ? (
              <Button variant="outline" disabled={busy}
                onClick={() => { if (window.confirm(t("Give this membership to {v0}? The holder now is no longer covered.", { v0: person.label }))) void send("transfer_membership") }}>
                {t("Transfer to them")}
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <PersonPicker property={property} label={t("Another customer")} placeholder={t("Another customer")} recent={[]} onlyCustomers
          without={[customer, ...ids]} onPick={setPerson} />
      )}
    </div>
  )
}
