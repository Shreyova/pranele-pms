import { useState, type ReactNode } from "react"

import { Button } from "../../components/ui/button"
import { NumberStepper } from "../../components/ui/number-stepper"
import { Problem } from "../../components/ui/section-card"
import { Sheet } from "../../components/ui/sheet"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { cn } from "../../lib/utils"
import { ExpressToggle, laundryApi, type LaundryOrder, type OrderType, type Rate, type Room } from "./shared"

const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

interface SheetProps {
  /** what the server refused, said in the sheet that asked */
  error: string | null
  busy: boolean
  /** runs the change, and `onClose` once it went through */
  act: (fn: () => Promise<unknown>) => Promise<void>
  onClose: () => void
}

/** A sheet that asks before it drops what was typed or counted. */
function Form({ title, description, changed, error, onClose, action, children }: {
  title: string
  description?: string
  changed: boolean
  error: string | null
  onClose: () => void
  action: ReactNode
  children: ReactNode
}) {
  const { t } = useT()
  return (
    <Sheet title={title} description={description} footer={action}
      onClose={() => { if (!changed || window.confirm(t("Discard changes?"))) onClose() }}>
      <div className="space-y-3">
        <Problem text={error} />
        {children}
      </div>
    </Sheet>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-zinc-700">{label}</span>
      {children}
    </label>
  )
}

interface Whose { orderType: OrderType; room: string; houseLabel: string }
const NOBODY: Whose = { orderType: "Guest", room: "", houseLabel: "" }
const known = (w: Whose) => (w.orderType === "Guest" ? !!w.room : !!w.houseLabel.trim())

/** A guest's room, or what the hotel's own laundry is. */
function WhoseFields({ value, rooms, onChange }: { value: Whose; rooms: Room[]; onChange: (w: Whose) => void }) {
  const { t } = useT()
  return (
    <>
      <div className="flex rounded-xl bg-zinc-100 p-1">
        {(["Guest", "House"] as OrderType[]).map((ot) => (
          <button key={ot} type="button" aria-pressed={value.orderType === ot} onClick={() => onChange({ ...value, orderType: ot })}
            className={cn("h-8 flex-1 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand-600",
              value.orderType === ot ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
            {ot === "Guest" ? t("Guest") : t("House (uniforms / linen)")}
          </button>
        ))}
      </div>
      {value.orderType === "Guest" ? (
        <Field label={t("Room")}>
          <select className={inputCls} value={value.room} onChange={(e) => onChange({ ...value, room: e.target.value })}>
            <option value="">{t("Room…")}</option>
            {rooms.map((r) => <option key={r.name} value={r.name}>{t("Room {n}", { n: r.room_number })}</option>)}
          </select>
        </Field>
      ) : (
        <Field label={t("What is it? (Staff uniforms, Pool towels…)")}>
          <input className={inputCls} value={value.houseLabel} onChange={(e) => onChange({ ...value, houseLabel: e.target.value })} />
        </Field>
      )}
    </>
  )
}

export function PickupSheet({ property, rooms, error, busy, act, onClose }: SheetProps & { property: string; rooms: Room[] }) {
  const { t } = useT()
  const [whose, setWhose] = useState(NOBODY)
  const [notes, setNotes] = useState("")
  const [express, setExpress] = useState(false)
  const save = () => act(async () => {
    const guest = whose.orderType === "Guest"
    await laundryApi.requestPickup(property, guest ? whose.room : "", notes || null, express, whose.orderType, guest ? null : whose.houseLabel)
    onClose()
  })
  return (
    <Form title={t("Laundry pickup request")} error={error} onClose={onClose} changed={known(whose) || !!notes.trim() || express}
      action={<Button className="w-full justify-center" disabled={busy || !known(whose)} onClick={save}>{t("Add to pickup queue")}</Button>}>
      <WhoseFields value={whose} rooms={rooms} onChange={setWhose} />
      <Field label={t("Notes (bag on door, after 3pm…)")}>
        <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <ExpressToggle value={express} onChange={setExpress} />
    </Form>
  )
}

/** The bag is counted with the guest: for a pickup request, or with none. */
export function CountSheet({ property, order, rooms, rates, error, busy, act, onClose }: SheetProps & {
  property: string
  order: LaundryOrder | null
  rooms: Room[]
  rates: Rate[]
}) {
  const { t, tn } = useT()
  const [whose, setWhose] = useState(NOBODY)
  const [comp, setComp] = useState(false)
  const [express, setExpress] = useState(!!order?.express)
  const [qty, setQty] = useState<Record<string, string>>({})
  const count = (r: Rate) => Number(qty[r.name]) || 0
  const pieces = rates.reduce((s, r) => s + count(r), 0)
  const total = rates.reduce((s, r) => s + count(r) * (express ? r.express_rate : r.rate), 0)
  const guest = whose.orderType === "Guest"
  const save = () => act(async () => {
    const items = rates.filter((r) => count(r) > 0)
      .map((r) => ({ item_name: r.item_name, service_type: r.service_type, qty: count(r) }))
    if (order) await laundryApi.collect(property, order.room, items, order.name, express)
    else await laundryApi.collect(property, guest ? whose.room : "", items, null, express, whose.orderType, guest ? null : whose.houseLabel, guest && comp)
    onClose()
  })
  return (
    <Form title={t("Count the bag")} error={error} onClose={onClose}
      description={order ? (order.order_type === "House" ? order.house_label || t("House") : t("Room {n}", { n: order.room_no })) : undefined}
      changed={pieces > 0 || known(whose)}
      action={
        <Button className="w-full justify-center" disabled={busy || pieces === 0 || (!order && !known(whose))} onClick={save}>
          {tn(pieces, "Collect {n} piece · {total}", "Collect {n} pieces · {total}", { total: fmtMoney(total) })}
        </Button>
      }>
      {order ? null : (
        <>
          <WhoseFields value={whose} rooms={rooms} onChange={setWhose} />
          {guest ? (
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <input type="checkbox" className="size-4 accent-brand-600" checked={comp} onChange={(e) => setComp(e.target.checked)} />
              {t("Complimentary (don't bill the guest)")}
            </label>
          ) : null}
        </>
      )}
      <ExpressToggle value={express} onChange={setExpress} />
      {rates.length === 0 ? (
        <p className="py-4 text-center text-sm text-zinc-600">{t("No rate card yet - add laundry rates in the Price menu tab.")}</p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {rates.map((r) => (
            <li key={r.name} className={cn("flex items-center gap-2 rounded-lg px-2 py-2", count(r) > 0 && "bg-brand-50")}>
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium text-zinc-900">{r.item_name}</p>
                <p className="text-xs text-zinc-600">{t(r.service_type)} · {fmtMoney(express ? r.express_rate : r.rate)}</p>
              </div>
              <NumberStepper label={`${r.item_name}, ${t(r.service_type)}`} value={qty[r.name] ?? ""}
                onChange={(v) => setQty({ ...qty, [r.name]: v })} />
            </li>
          ))}
        </ul>
      )}
    </Form>
  )
}

export function ReturnSheet({ order, error, busy, act, onClose }: SheetProps & { order: LaundryOrder }) {
  const { t } = useT()
  const [back, setBack] = useState<Record<string, number>>(() =>
    Object.fromEntries(order.items.map((it) => [it.name, it.returned_qty || 0])))
  const [note, setNote] = useState("")
  const short = order.items.reduce((s, it) => s + it.qty - back[it.name], 0)
  const house = order.order_type === "House"
  const missing = short > 0 ? t(" ({n} short)", { n: short }) : ""
  const save = () => act(async () => {
    await laundryApi.returnItems(order.name, back)
    await laundryApi.deliver(order.name, short > 0 ? note : null)
    onClose()
  })
  return (
    <Form title={house ? t("Return & deliver") : t("Return to room {room}", { room: order.room_no })} error={error} onClose={onClose}
      description={house ? order.house_label || t("House") : order.guest_name || undefined}
      changed={!!note.trim() || order.items.some((it) => back[it.name] !== (it.returned_qty || 0))}
      action={
        <Button className="w-full justify-center" disabled={busy || (short > 0 && !note.trim())} onClick={save}>
          {/* house and complimentary bags are never billed */}
          {house || order.complimentary ? t("Return & deliver") + missing
            : t("Deliver & bill {total}{short}", { total: fmtMoney(order.total), short: missing })}
        </Button>
      }>
      <Button variant="outline" className="w-full justify-center" onClick={() => setBack(Object.fromEntries(order.items.map((it) => [it.name, it.qty])))}>
        {t("Everything came back")}
      </Button>
      <ul className="divide-y divide-zinc-100">
        {order.items.map((it) => (
          <li key={it.name} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium text-zinc-900">{it.item_name}</p>
              <p className="text-xs text-zinc-600">{t(it.service_type)} · {t("collected {n}", { n: it.qty })}</p>
            </div>
            <NumberStepper label={`${it.item_name}, ${t(it.service_type)}`} value={back[it.name] ? String(back[it.name]) : ""}
              onChange={(v) => setBack({ ...back, [it.name]: Math.min(it.qty, Number(v) || 0) })} />
            <span className={cn("w-9 text-sm tabular-nums", back[it.name] < it.qty ? "text-rose-700" : "text-emerald-700")}>/ {it.qty}</span>
          </li>
        ))}
      </ul>
      {short > 0 ? (
        <Field label={t("{n} piece(s) short - why? (required)", { n: short })}>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      ) : null}
    </Form>
  )
}

export function CancelSheet({ order, error, busy, act, onClose }: SheetProps & { order: LaundryOrder }) {
  const { t } = useT()
  const [reason, setReason] = useState("")
  const house = order.order_type === "House"
  const save = () => act(async () => {
    await laundryApi.cancel(order.name, reason.trim())
    onClose()
  })
  return (
    <Form title={house ? t("Cancel this order") : t("Cancel laundry - room {room}", { room: order.room_no })}
      description={house ? order.house_label || t("House") : order.guest_name || undefined}
      error={error} onClose={onClose} changed={!!reason.trim()}
      action={<Button className="w-full justify-center" disabled={busy || !reason.trim()} onClick={save}>{t("Cancel this order")}</Button>}>
      <p className="text-sm text-zinc-600">{t("This closes the bag without billing. Tell us why - it's recorded on the order.")}</p>
      <Field label={t("Reason (guest declined, duplicate…)")}>
        <input className={inputCls} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Form>
  )
}
