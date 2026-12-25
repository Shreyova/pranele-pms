import { useState, type ReactNode } from "react"

import { Button } from "../../components/ui/button"
import { Problem, SectionCard } from "../../components/ui/section-card"
import { call } from "../../lib/api"
import { useT } from "../../lib/i18n"
import { cur, fmtMoney } from "../../lib/money"
import { listResource, serverError } from "../../lib/resource"
import { LAUNDRY_SERVICES, type Rate } from "./shared"

const inputCls =
  "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const linkCls = "rounded text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"

interface RateForm { name?: string; item: string; service: string; rate: string; express: string }

/** The rate card: read-only for viewers, editable for Front Desk and Finance. */
export default function PriceMenu({ rates, property, canEdit, canDelete, onChanged, card }: {
  rates: Rate[]
  property: string
  canEdit: boolean
  canDelete: boolean
  onChanged: () => void
  /** the frame around it, where it is not on the Laundry page */
  card?: (add: ReactNode, list: ReactNode) => ReactNode
}) {
  const { t } = useT()
  const [form, setForm] = useState<RateForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }
  const save = (f: RateForm) => run(async () => {
    await call("kamra.laundry.save_laundry_rate", {
      property,
      name: f.name || null,
      item_name: f.item,
      service_type: f.service,
      rate: f.rate,
      express_rate: f.express || null,
    })
    setForm(null)
    onChanged()
  })
  // the list's express price may be the multiplier's; saving a blank would
  // drop one that was set by hand, so the form starts from the stored one
  const edit = (r: Rate) => run(async () => {
    const [row] = await listResource("Laundry Rate", { fields: ["express_rate"], filters: [["name", "=", r.name]] })
    const express = Number(row?.express_rate) || 0
    setForm({ name: r.name, item: r.item_name, service: r.service_type, rate: String(r.rate), express: express ? String(express) : "" })
  })
  const remove = (r: Rate) => {
    if (window.confirm(t("Delete {name}?", { name: `${r.item_name}, ${t(r.service_type)}` })))
      void run(async () => {
        await call("kamra.laundry.delete_laundry_rate", { name: r.name })
        onChanged()
      })
  }

  const fields = (f: RateForm) => (
    <form className="flex flex-wrap items-end gap-2 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-700" onSubmit={(e) => { e.preventDefault(); void save(f) }}>
      <label>
        <span className="mb-1 block font-medium">{t("Item")}</span>
        <input className={`${inputCls} w-40`} autoFocus value={f.item} onChange={(e) => setForm({ ...f, item: e.target.value })} />
      </label>
      <label>
        <span className="mb-1 block font-medium">{t("Service")}</span>
        <select className={inputCls} value={f.service} onChange={(e) => setForm({ ...f, service: e.target.value })}>
          {LAUNDRY_SERVICES.map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>
      </label>
      <label>
        <span className="mb-1 block font-medium">{t("Rate {cur}", { cur: cur() })}</span>
        <input className={`${inputCls} w-28`} inputMode="decimal" value={f.rate}
          onChange={(e) => setForm({ ...f, rate: e.target.value.replace(/[^\d.]/g, "") })} />
      </label>
      <label>
        <span className="mb-1 block font-medium">{t("Express {cur} (opt)", { cur: cur() })}</span>
        <input className={`${inputCls} w-32`} inputMode="decimal" value={f.express}
          onChange={(e) => setForm({ ...f, express: e.target.value.replace(/[^\d.]/g, "") })} />
      </label>
      <Button type="submit" disabled={busy || !f.item.trim() || !f.rate}>{t("Save")}</Button>
      <Button type="button" variant="outline" onClick={() => { setForm(null); setError(null) }}>{t("Cancel")}</Button>
      {error ? <div className="w-full [&>p]:mb-0"><Problem text={error} /></div> : null}
    </form>
  )

  const th = "py-2 pe-3 font-medium"
  const td = "py-2 pe-3"
  const add = canEdit ? (
    <Button variant="outline" onClick={() => { setError(null); setForm({ item: "", service: "Wash & Iron", rate: "", express: "" }) }}>{t("Add rate")}</Button>
  ) : null
  const list = (
    <>
      {form ? null : <Problem text={error} />}
      {form && !form.name ? fields(form) : null}
      {rates.length === 0 ? (
        <p className="py-3 text-sm text-zinc-600">{t("No rates yet{hint}", { hint: canEdit ? t(" - add the first item.") : "." })}</p>
      ) : (
        <table className="w-full text-sm text-zinc-700">
          <thead>
            <tr className="border-b border-zinc-200 text-xs text-zinc-600">
              <th className={`${th} text-start`}>{t("Item")}</th>
              <th className={`${th} text-start @max-[30rem]:hidden`}>{t("Service")}</th>
              <th className={`${th} text-end`}>{t("Rate")}</th>
              <th className={`${th} text-end`}>{t("Express")}</th>
              {canEdit ? <th><span className="sr-only">{t("Edit")}</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {rates.map((r) => form?.name === r.name ? (
              <tr key={r.name}><td colSpan={5} className="py-2">{fields(form)}</td></tr>
            ) : (
              <tr key={r.name} className="border-b border-zinc-100">
                <td className={`${td} font-medium text-zinc-900`}>
                  {r.item_name}
                  <span className="block text-xs font-normal text-zinc-600 @[30rem]:hidden">{t(r.service_type)}</span>
                </td>
                <td className={`${td} @max-[30rem]:hidden`}>{t(r.service_type)}</td>
                <td className={`${td} text-end tabular-nums`}>{fmtMoney(r.rate)}</td>
                <td className={`${td} text-end tabular-nums`}>{fmtMoney(r.express_rate)}</td>
                {canEdit ? (
                  <td className="py-2 text-end">
                    <span className="inline-flex flex-wrap justify-end gap-x-3">
                      <button type="button" disabled={busy} className={`${linkCls} text-brand-700`} onClick={() => void edit(r)}>{t("Edit")}</button>
                      {canDelete ? <button type="button" disabled={busy} className={`${linkCls} text-rose-700`} onClick={() => remove(r)}>{t("Delete")}</button> : null}
                    </span>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
  if (card) return card(add, list)
  return (
    <SectionCard title={t("Laundry rate card")} tint="bg-brand-50"
      tip={t("Per-item prices the app quotes and bills from. A blank express price uses the multiplier in Settings → Housekeeping.")}
      action={add}>
      {list}
    </SectionCard>
  )
}
