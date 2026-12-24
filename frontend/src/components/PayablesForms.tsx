/** The side forms of Payables: a supplier's bill, a supplier, a payment and
 *  a cancelled bill. A refused form keeps what was typed. */
import { useId, useState, type FormEvent, type ReactNode } from "react"

import { call, getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { fmtMoney, taxLabel, taxRates, useLocale } from "../lib/money"
import { serverError } from "../lib/resource"
import { todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"
import { Button } from "./ui/button"
import { Problem } from "./ui/section-card"
import { Sheet } from "./ui/sheet"

export type Bill = {
  name: string
  vendor: string
  vendor_name: string
  bill_number?: string | null
  bill_date: string
  due_date: string
  expense_category: string
  description?: string | null
  amount: number
  tax_rate: number
  tax_amount: number
  total: number
  paid: number
  outstanding: number
  status: string
  days_overdue: number
}

export type Vendor = {
  name: string
  vendor_name: string
  expense_category: string
  payment_terms_days: number
  tax_id?: string | null
  contact_name?: string | null
  phone?: string | null
  email?: string | null
  notes?: string | null
  disabled: number
  balance: number
  overdue: number
}

/** What the paper calls the bill, or our own number for it. */
export const billNo = (b: Bill) => b.bill_number || b.name

const box = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const money = cn(box, "text-end tabular-nums")

function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-zinc-600">{label}</span>
      {children}
    </label>
  )
}

/** The sheet around a form: Save at the bottom, what the server refused on top. */
function FormSheet({ title, about, save, danger, ready, onSave, onClose, children }: {
  title: string
  about: string
  save: string
  danger?: boolean
  ready: boolean
  onSave: () => Promise<void>
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useT()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSave()
    } catch (err) {
      setError(serverError(err))
      setBusy(false)
    }
  }

  return (
    <Sheet title={title} description={about} onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" className="py-2" onClick={onClose}>{t("Close")}</Button>
          <Button type="submit" form={id} disabled={busy || !ready}
            className={cn("py-2", danger && "bg-rose-600! hover:bg-rose-700!")}>
            {busy ? t("Saving…") : save}
          </Button>
        </div>
      }>
      <form id={id} className="space-y-4 text-sm" onSubmit={(e) => void submit(e)}>
        <Problem text={error} />
        {children}
      </form>
    </Sheet>
  )
}

function CategoryBox({ value, categories, onChange }: { value: string; categories: string[]; onChange: (v: string) => void }) {
  const { t } = useT()
  return (
    <select className={box} value={value} onChange={(e) => onChange(e.target.value)}>
      {categories.map((c) => <option key={c} value={c}>{t(c)}</option>)}
    </select>
  )
}

export function NewBillSheet({ vendors, categories, onClose, onSaved }: {
  vendors: Vendor[]
  categories: string[]
  onClose: () => void
  onSaved: (bill: string) => void
}) {
  const { t } = useT()
  const [vendor, setVendor] = useState(vendors[0]?.name ?? "")
  const [category, setCategory] = useState(vendors[0]?.expense_category ?? "Other")
  const [number, setNumber] = useState("")
  const [billDate, setBillDate] = useState(todayPlus(0))
  const [due, setDue] = useState("")
  const [amount, setAmount] = useState("")
  const [rate, setRate] = useState("0")
  const [description, setDescription] = useState("")
  const from = vendors.find((v) => v.name === vendor)
  // a preview only: the server works out the bill
  const before = Number(amount) || 0
  const tax = Math.round(before * Number(rate)) / 100

  async function save() {
    const bill = await call<{ name: string }>("kamra.payables.create_vendor_bill", {
      property: getCurrentProperty(), vendor, bill_date: billDate, amount: before,
      tax_rate: Number(rate), expense_category: category,
      bill_number: number.trim() || undefined, due_date: due || undefined,
      description: description.trim() || undefined,
    })
    onSaved(bill.name)
  }

  return (
    <FormSheet title={t("New bill")} about={t("A bill from a supplier, paid later")} save={t("Save")}
      ready={!!vendor && !!billDate && before > 0} onSave={save} onClose={onClose}>
      <Field label={t("Vendor")}>
        <select className={box} value={vendor} onChange={(e) => {
          setVendor(e.target.value)
          const v = vendors.find((x) => x.name === e.target.value)
          if (v) setCategory(v.expense_category)
        }}>
          {vendors.map((v) => <option key={v.name} value={v.name}>{v.vendor_name}</option>)}
        </select>
      </Field>
      <Field label={t("Supplier's bill number")}>
        <input className={box} maxLength={80} value={number} onChange={(e) => setNumber(e.target.value)} />
      </Field>
      <div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Bill date")}>
            <input type="date" className={box} required value={billDate} max={todayPlus(0)} onChange={(e) => setBillDate(e.target.value)} />
          </Field>
          <Field label={t("Due date")}>
            <input type="date" className={box} value={due} min={billDate} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        {!due && from ? (
          <p className="mt-1 text-xs text-zinc-500">
            {t("Left empty, it is due {n} days after the bill date.", { n: from.payment_terms_days })}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Amount before tax")}>
          <input type="number" min="0" step="any" inputMode="decimal" className={money} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label={t("{v0} rate %", { v0: taxLabel() })}>
          <select className={box} value={rate} onChange={(e) => setRate(e.target.value)}>
            {Array.from(new Set([0, ...taxRates()])).map((r) => <option key={r} value={String(r)}>{r}%</option>)}
          </select>
        </Field>
      </div>
      <p className="flex flex-wrap justify-between gap-x-3 rounded-lg bg-zinc-50 px-3 py-2 tabular-nums" aria-live="polite">
        <span className="text-zinc-600">{taxLabel()} {fmtMoney(tax)}</span>
        <span className="font-medium text-zinc-900">{t("Total about {v0}", { v0: fmtMoney(before + tax) })}</span>
      </p>
      <Field label={t("Expense category")}>
        <CategoryBox value={category} categories={categories} onChange={setCategory} />
      </Field>
      <Field label={t("Description")}>
        <textarea className={box} rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
    </FormSheet>
  )
}

export function VendorSheet({ vendor, categories, onClose, onSaved }: {
  /** none is a new one */
  vendor?: Vendor
  categories: string[]
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useT()
  const [name, setName] = useState(vendor?.vendor_name ?? "")
  const [contact, setContact] = useState(vendor?.contact_name ?? "")
  const [phone, setPhone] = useState(vendor?.phone ?? "")
  const [email, setEmail] = useState(vendor?.email ?? "")
  const [taxId, setTaxId] = useState(vendor?.tax_id ?? "")
  const [terms, setTerms] = useState(String(vendor?.payment_terms_days ?? 30))
  const [category, setCategory] = useState(vendor?.expense_category ?? "Other")
  const [notes, setNotes] = useState(vendor?.notes ?? "")
  const [disabled, setDisabled] = useState(!!vendor?.disabled)

  async function save() {
    await call("kamra.payables.save_vendor", {
      property: getCurrentProperty(), vendor: vendor?.name, vendor_name: name,
      expense_category: category, payment_terms_days: Number(terms) || 0,
      tax_id: taxId, contact_name: contact, phone, email, notes, disabled: disabled ? 1 : 0,
    })
    onSaved()
  }

  return (
    <FormSheet title={vendor?.vendor_name ?? t("New vendor")} about={t("A supplier you buy from on credit")}
      save={t("Save")} ready={!!name.trim()} onSave={save} onClose={onClose}>
      <Field label={t("Vendor name")}>
        <input className={box} maxLength={140} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Contact name")}>
          <input className={box} maxLength={140} value={contact} onChange={(e) => setContact(e.target.value)} />
        </Field>
        <Field label={t("Phone")}>
          <input type="tel" className={box} maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>
      <Field label={t("Email")}>
        <input inputMode="email" className={box} maxLength={140} value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Tax ID")}>
          <input className={box} maxLength={40} value={taxId} onChange={(e) => setTaxId(e.target.value)} />
        </Field>
        <Field label={t("Pay within (days)")}>
          <input type="number" min="0" step="1" inputMode="numeric" className={box} value={terms} onChange={(e) => setTerms(e.target.value)} />
        </Field>
      </div>
      <Field label={t("Usual expense category")}>
        <CategoryBox value={category} categories={categories} onChange={setCategory} />
      </Field>
      <Field label={t("Notes")}>
        <textarea className={box} rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {vendor ? (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-brand-600" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
          {t("Disabled (no new bills)")}
        </label>
      ) : null}
    </FormSheet>
  )
}

export function PayBillSheet({ bill, onClose, onPaid }: { bill: Bill; onClose: () => void; onPaid: () => void }) {
  const { t } = useT()
  const { payment_modes } = useLocale()
  const [mode, setMode] = useState("Bank Transfer")
  const [reference, setReference] = useState("")
  const [date, setDate] = useState(todayPlus(0))
  const [amount, setAmount] = useState(String(bill.outstanding))
  const modes = Array.from(new Set(["Bank Transfer", "Cheque", ...payment_modes]))

  async function save() {
    await call("kamra.payables.pay_vendor_bill", {
      bill: bill.name, amount: Number(amount), mode, reference: reference.trim() || undefined, payment_date: date,
    })
    onPaid()
  }

  return (
    <FormSheet title={t("Pay {v0}", { v0: bill.vendor_name })}
      about={t("{v0} still owed on {v1}", { v0: fmtMoney(bill.outstanding), v1: billNo(bill) })}
      save={t("Record payment")} ready={Number(amount) > 0 && !!date} onSave={save} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Paid by")}>
          <select className={box} value={mode} onChange={(e) => setMode(e.target.value)}>
            {modes.map((m) => <option key={m} value={m}>{t(m)}</option>)}
          </select>
        </Field>
        <Field label={t("Reference")}>
          <input className={box} maxLength={140} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <Field label={t("Date")}>
          <input type="date" className={box} required value={date} min={bill.bill_date} max={todayPlus(0)} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("Amount")}>
          <input type="number" min="0" step="any" inputMode="decimal" className={money} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs text-zinc-500">{t("This records the payment. It does not take cash from a till.")}</p>
    </FormSheet>
  )
}

/** Asks why first: a cancelled bill stays cancelled. */
export function CancelBillSheet({ bill, onClose, onCancelled }: { bill: Bill; onClose: () => void; onCancelled: () => void }) {
  const { t } = useT()
  const [reason, setReason] = useState("")

  async function save() {
    await call("kamra.payables.cancel_vendor_bill", { bill: bill.name, reason })
    onCancelled()
  }

  return (
    <FormSheet title={t("Cancel bill")} about={`${bill.vendor_name} · ${billNo(bill)} · ${fmtMoney(bill.total)}`}
      save={t("Cancel bill")} danger ready={!!reason.trim()} onSave={save} onClose={onClose}>
      <Field label={t("Why")}>
        <textarea className={box} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </FormSheet>
  )
}
