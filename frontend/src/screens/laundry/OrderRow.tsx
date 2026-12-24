import { Ban, CheckCheck, CircleCheck, CircleDot, Clock, Printer, RefreshCw, Shirt, Zap, type LucideIcon } from "lucide-react"

import { Badge } from "../../components/ui/badge"
import { Button } from "../../components/ui/button"
import { SelectBox } from "../../components/ui/row-selection"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { clock } from "../../lib/shortDay"
import { laundryDocketHtml, printThermal } from "../../lib/thermal"
import { cn } from "../../lib/utils"
import type { LaundryOrder } from "./shared"

const STATUS: Record<string, [LucideIcon, string]> = {
  Requested: [Clock, "text-amber-600"],
  Collected: [CircleDot, "text-brand-600"],
  "In Process": [RefreshCw, "text-sky-600"],
  Ready: [CircleCheck, "text-emerald-600"],
  Delivered: [CheckCheck, "text-emerald-600"],
  Cancelled: [Ban, "text-zinc-500"],
}

export function LaundryStatus({ status }: { status: string }) {
  const { t } = useT()
  const [Icon, tone] = STATUS[status] ?? STATUS.Requested
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
      {t(status)}
    </span>
  )
}

const printDocket = (o: LaundryOrder) =>
  printThermal(
    `Laundry ${o.name}`,
    laundryDocketHtml({
      order: o.name,
      room_no: o.room_no,
      guest_name: o.guest_name,
      order_type: o.order_type,
      express: !!o.express,
      ready_by: o.ready_by,
      items: o.items.map((it) => ({
        item_name: it.item_name,
        service_type: it.service_type,
        qty: it.qty,
      })),
      total: o.total,
    }),
  )

/** One bag on the board: whose it is, where it stands and its next step. */
export function OrderRow({ order: o, checked, onCheck, canOperate, busy, onCollect, onMove, onReturn, onCancel }: {
  order: LaundryOrder
  checked: boolean
  onCheck: () => void
  canOperate: boolean
  busy: boolean
  onCollect: () => void
  onMove: (status: string) => void
  onReturn: () => void
  onCancel: () => void
}) {
  const { t } = useT()
  const house = o.order_type === "House"
  const closed = o.status === "Delivered" || o.status === "Cancelled"
  // a house order has no room: its label is the name
  const name = house ? o.house_label || t("House") : t("Room {n}", { n: o.room_no })
  return (
    <li className="flex gap-3 py-3">
      <SelectBox checked={checked} onChange={onCheck} label={t("Select {name}", { name })} />
      <div className="min-w-0 flex-1 text-sm text-zinc-700">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 break-words font-semibold text-zinc-900">
            {house ? <Shirt className="me-1.5 inline size-4 text-indigo-600" aria-hidden /> : null}
            {name}
            {house ? null : <span className="block font-normal text-zinc-700">{o.guest_name || o.name}</span>}
          </p>
          {o.total > 0 ? <span className="shrink-0 font-semibold tabular-nums text-zinc-900">{fmtMoney(o.total)}</span> : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <LaundryStatus status={o.status} />
          {o.pieces > 0 ? <span>{t("{n} pc", { n: o.pieces })}</span> : null}
          {o.pending > 0 && o.status !== "Requested" ? <span className="text-rose-700">{t("{n} pending", { n: o.pending })}</span> : null}
          {o.express ? (
            <span className="inline-flex items-center gap-1 text-amber-800">
              <Zap className="size-3.5 text-amber-600" aria-hidden />
              {t("express")}
            </span>
          ) : null}
          {house ? <Badge tone="indigo">{t("house")}</Badge> : o.complimentary ? <Badge tone="green">{t("comp")}</Badge> : null}
        </div>
        {o.ready_by && !closed ? (
          <p className={cn("mt-1 text-xs", o.overdue ? "font-medium text-rose-700" : "text-zinc-600")}>
            {t("Ready by")} {clock(o.ready_by)}{o.overdue ? ` · ${t("overdue")}` : null}
          </p>
        ) : null}
        {o.notes ? <p className="mt-1 whitespace-pre-wrap break-words text-zinc-600">{o.notes}</p> : null}
        {o.shortage_note ? (
          <p className="mt-1.5 break-words rounded-lg bg-rose-50 px-2.5 py-1.5 text-rose-700">{t("Shortage")}: {o.shortage_note}</p>
        ) : null}
        {canOperate && (!closed || o.items.length > 0) ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {o.status === "Requested" ? <Button variant="outline" disabled={busy} onClick={onCollect}>{t("Collect & count")}</Button> : null}
            {o.status === "Collected" ? <Button variant="outline" disabled={busy} onClick={() => onMove("In Process")}>{t("Send to laundry")}</Button> : null}
            {o.status === "In Process" ? <Button variant="outline" disabled={busy} onClick={() => onMove("Ready")}>{t("Mark ready")}</Button> : null}
            {!closed && o.status !== "Requested" ? <Button variant="outline" disabled={busy} onClick={onReturn}>{t("Return & deliver")}</Button> : null}
            {closed ? null : <Button variant="ghost" disabled={busy} onClick={onCancel}>{t("Cancel")}</Button>}
            {o.items.length > 0 ? (
              <Button variant="ghost" onClick={() => printDocket(o)}>
                <Printer className="size-4" aria-hidden />
                {t("Docket")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  )
}
