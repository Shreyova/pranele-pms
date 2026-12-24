import { useState, type FormEvent, type ReactNode } from "react"
import { Link } from "react-router-dom"

import { call, getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { cur } from "../lib/money"
import { serverError } from "../lib/resource"
import { Button } from "./ui/button"
import { Sheet } from "./ui/sheet"

export type Terminal = {
  name: string
  terminal_name: string
  kind: string
  outlet: string | null
  bill_printer: string | null
  default_float: number
  disabled: 0 | 1
}
export type Printer = { name: string; printer_name: string; prints_bills: 0 | 1 }
export type Outlet = { name: string; outlet_name: string }

const KINDS = ["Front Desk", "Restaurant", "Bar", "Spa", "Cash Office", "Other"]
const box = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-zinc-600">{label}</span>
      {children}
    </label>
  )
}

/** Add or change a till. It stays open, with what was typed, when the server
 *  refuses it. */
export default function TerminalSheet({ terminal, outlets, printers, outletName, printerName, onClose, onSaved }: {
  /** left out for a new one */
  terminal?: Terminal
  outlets: Outlet[]
  printers: Printer[]
  /** the name of one this role can't list */
  outletName: (id: string) => string
  printerName: (id: string) => string
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useT()
  const [start] = useState(() => ({
    terminal_name: terminal?.terminal_name ?? "",
    kind: terminal?.kind ?? "Front Desk",
    outlet: terminal?.outlet ?? "",
    bill_printer: terminal?.bill_printer ?? "",
    default_float: String(terminal?.default_float ?? 0),
    disabled: !!terminal?.disabled,
  }))
  const [form, setForm] = useState(start)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<typeof start>) => setForm({ ...form, ...patch })
  const typed = (Object.keys(start) as (keyof typeof start)[]).some((k) => form[k] !== start[k])
  const close = () => { if (!typed || window.confirm(t("Discard changes?"))) onClose() }

  // the one already chosen stays in the list, also when it isn't offered any more
  const outletIds = outlets.map((o) => o.name)
  if (start.outlet && !outletIds.includes(start.outlet)) outletIds.push(start.outlet)
  const printerIds = printers.filter((p) => p.prints_bills).map((p) => p.name)
  if (start.bill_printer && !printerIds.includes(start.bill_printer)) printerIds.push(start.bill_printer)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy || !form.terminal_name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await call("kamra.cashier.save_terminal", {
        property: getCurrentProperty(),
        name: terminal?.name,
        terminal_name: form.terminal_name,
        kind: form.kind,
        outlet: form.outlet || undefined,
        bill_printer: form.bill_printer || undefined,
        default_float: Number(form.default_float || 0),
        disabled: form.disabled ? 1 : 0,
      })
      onSaved()
    } catch (err) {
      setError(serverError(err))
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={terminal ? terminal.terminal_name : t("Add terminal")}
      onClose={close}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>{t("Cancel")}</Button>
          <Button type="submit" form="terminal-form" disabled={busy || !form.terminal_name.trim()}>{t("Save")}</Button>
        </div>
      }
    >
      <form id="terminal-form" className="space-y-4" onSubmit={(e) => void save(e)}>
        {error ? <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(error)}</p> : null}
        <Field label={t("Name")}>
          <input autoFocus className={box} value={form.terminal_name} onChange={(e) => set({ terminal_name: e.target.value })} />
        </Field>
        <Field label={t("Kind")}>
          <select className={box} value={form.kind} onChange={(e) => set({ kind: e.target.value })}>
            {KINDS.map((k) => <option key={k} value={k}>{t(k)}</option>)}
          </select>
        </Field>
        <Field label={t("Outlet")}>
          <select className={box} value={form.outlet} onChange={(e) => set({ outlet: e.target.value })}>
            <option value="">{t("None")}</option>
            {outletIds.map((id) => <option key={id} value={id}>{outletName(id)}</option>)}
          </select>
        </Field>
        <div>
          <Field label={t("Bill printer")}>
            <select className={box} value={form.bill_printer} onChange={(e) => set({ bill_printer: e.target.value })}>
              <option value="">{t("This device prints it")}</option>
              {printerIds.map((id) => <option key={id} value={id}>{printerName(id)}</option>)}
            </select>
          </Field>
          <p className="mt-1 text-xs text-zinc-500">
            {t("Only printers set to print bills are listed. KOTs are set on each printer's routes, not here.")}{" "}
            <Link to="/printers" className="font-medium text-brand-700 hover:underline">{t("Printers")}</Link>
          </p>
        </div>
        <Field label={`${t("Default opening float")} (${cur()})`}>
          <input className={box} type="number" min="0" step="any" inputMode="decimal"
            value={form.default_float} onChange={(e) => set({ default_float: e.target.value })} />
        </Field>
        {terminal ? (
          <label className="flex items-center gap-2 text-sm text-zinc-700">
            <input type="checkbox" className="size-4 accent-brand-600" checked={form.disabled}
              onChange={(e) => set({ disabled: e.target.checked })} />
            {t("Disabled")}
          </label>
        ) : null}
      </form>
    </Sheet>
  )
}
