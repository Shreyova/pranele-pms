import { useEffect, useMemo, useState } from "react"
import { CheckCircle2, Send, Shirt } from "lucide-react"

import { InfoTip } from "../components/InfoTip"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import {
  PrimaryAction,
  copySelectedAction,
  exportSelectedAction,
  runEach,
  useRowSelection,
  type BulkAction,
} from "../components/ui/row-selection"
import { Problem, SectionCard } from "../components/ui/section-card"
import { getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { downloadCsv } from "../lib/csv"
import { useT } from "../lib/i18n"
import { listResource, serverError } from "../lib/resource"
import { cn } from "../lib/utils"
import Billing from "./laundry/Billing"
import { OrderRow } from "./laundry/OrderRow"
import PriceMenu from "./laundry/PriceMenu"
import { CancelSheet, CountSheet, PickupSheet, ReturnSheet } from "./laundry/sheets"
import { laundryApi, useLaundryBoard, type LaundryOrder, type Room } from "./laundry/shared"

/** Desktop home for the full laundry module: the operational board (pickup →
 * collect → process → deliver + cancel), the price menu (rate card) and a
 * billing view. Reuses kamra.laundry.* - the same backend the /hk phone app
 * drives - so the two stay in lockstep. */

const OPERATOR_ROLES = [
  "Housekeeping",
  "Front Desk",
  "Hotel Admin",
  "System Manager",
  "Administrator",
]
const RATE_EDIT_ROLES = [
  "Front Desk",
  "Finance",
  "Hotel Admin",
  "System Manager",
  "Administrator",
]

type Tab = "board" | "menu" | "billing"

/** The one sheet that is open, and the bag it is for. */
type Open =
  | { sheet: "pickup" }
  | { sheet: "count"; order: LaundryOrder | null }
  | { sheet: "return" | "cancel"; order: LaundryOrder }
  | null

/** A ticked order that is not at the step being moved, with the reason shown. */
class SkipOrder extends Error {}

export default function Laundry() {
  const { t } = useT()
  const { allowed } = useAuth()
  const property = getCurrentProperty()
  const canOperate = allowed("Laundry Order", "handle_laundry", OPERATOR_ROLES)
  const canEditRates = allowed("Laundry Order", "price_laundry", RATE_EDIT_ROLES)
  const canDeleteRates = allowed("Laundry Order", "delete_rates", ["Finance", "Hotel Admin", "System Manager", "Administrator"])

  const { board, rates, failed, error, setError, busy, act, reload } = useLaundryBoard(property)
  const [rooms, setRooms] = useState<Room[]>([])
  const [tab, setTab] = useState<Tab>("board")

  useEffect(() => {
    listResource("Room", {
      fields: ["name", "room_number", "occupancy_status"],
      filters: [["property", "=", property]],
      orderBy: "room_number asc",
    })
      .then((r) => setRooms(r as unknown as Room[]))
      .catch(() => {}) // the server still says whether a room has a guest
  }, [property])

  const occupied = useMemo(
    () => rooms.filter((r) => r.occupancy_status === "Occupied"),
    [rooms],
  )

  const [opened, setOpened] = useState<Open>(null)

  const open = board?.open ?? []
  const requested = open.filter((o) => o.status === "Requested")
  const inHand = open.filter((o) => o.status !== "Requested")
  const recent = board?.recent ?? []

  // tick orders on the board and move them a step together
  const onBoard = tab === "board" ? [...requested, ...inHand, ...recent] : []
  const selection = useRowSelection<LaundryOrder>(onBoard, (o) => o.name, [tab, property])
  const orderTable = (list: LaundryOrder[]) => ({
    header: [t("Order"), t("Room"), t("Guest"), t("Type"), t("Status"), t("Pieces"), t("Ready by"), t("Total")],
    rows: list.map((o) => [o.name, o.room_no, o.order_type === "House" ? o.house_label : o.guest_name, o.order_type,
      o.status, o.pieces, o.ready_by, o.total]),
  })
  const step = (from: string, to: string) => (list: LaundryOrder[]) =>
    runEach(list, (o) => ({ key: o.name, label: o.order_type === "House" ? o.house_label || o.name : `${o.room_no} · ${o.name}` }),
      (o) => o.status === from
        ? laundryApi.setStatus(o.name, to)
        : Promise.reject(new SkipOrder(t("It is {status}, not {from}.", { status: t(o.status), from: t(from) }))),
      (e) => (e instanceof SkipOrder ? e.message : serverError(e)))
      .then((out) => { reload(); return out })
  const orderActions: BulkAction<LaundryOrder>[] = [
    exportSelectedAction<LaundryOrder>((list) => {
      const { header, rows } = orderTable(list)
      downloadCsv(`laundry-${new Date().toISOString().slice(0, 10)}`, header, rows)
    }),
    copySelectedAction<LaundryOrder>(orderTable),
    {
      key: "send",
      label: t("Send to laundry"),
      icon: <Send className="size-4" aria-hidden />,
      kind: "change",
      hidden: !canOperate,
      confirm: (list) => t("Send {n} orders to the laundry? Only collected orders move; the others are listed.", { n: list.length }),
      run: step("Collected", "In Process"),
    },
    {
      key: "ready",
      label: t("Mark ready"),
      icon: <CheckCircle2 className="size-4" aria-hidden />,
      kind: "change",
      hidden: !canOperate,
      confirm: (list) => t("Mark {n} orders ready? Only orders in process move; the others are listed.", { n: list.length }),
      run: step("In Process", "Ready"),
    },
  ]

  const show = (next: Open) => { setError(null); setOpened(next) }
  const sheet = { error, busy, act, onClose: () => show(null) }

  const column = (title: string, tint: string, orders: LaundryOrder[], empty: string) => (
    <SectionCard title={`${title} (${orders.length})`} tint={tint}>
      {orders.length === 0 ? <p className="py-6 text-center text-sm text-zinc-600">{empty}</p> : (
        <ul className="divide-y divide-zinc-100">
          {orders.map((o) => (
            <OrderRow key={o.name} order={o} checked={selection.isSelected(o)} onCheck={() => selection.toggle(o)}
              canOperate={canOperate} busy={busy}
              onCollect={() => show({ sheet: "count", order: o })}
              onMove={(status) => void act(() => laundryApi.setStatus(o.name, status))}
              onReturn={() => show({ sheet: "return", order: o })}
              onCancel={() => show({ sheet: "cancel", order: o })} />
          ))}
        </ul>
      )}
    </SectionCard>
  )
  const TABS: [Tab, string][] = [["board", t("Board")], ["menu", t("Price menu")], ["billing", t("Billing")]]

  return (
    <>
      <PageTitle>{t("Laundry")}</PageTitle>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={orderActions} topBar
        add={tab === "board" && canOperate ? { label: t("Log pickup request"), short: t("Add"), onClick: () => show({ sheet: "pickup" }) } : undefined} />
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-zinc-100 p-1" role="tablist" aria-label={t("Laundry")}>
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cn("h-8 whitespace-nowrap rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand-600",
                  tab === id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
                {label}
              </button>
            ))}
          </div>
          <InfoTip label={t("Laundry")}>{t("Guest laundry - pickup, processing, return and billing.")}</InfoTip>
          {tab === "board" && canOperate ? (
            <Button variant="outline" className="ms-auto" onClick={() => show({ sheet: "count", order: null })}>
              <Shirt className="size-4" aria-hidden />
              {t("Collect now")}
            </Button>
          ) : null}
        </div>

        {opened ? null : <Problem text={error} />}
        {failed ? <LoadFailedBanner error={failed} onRetry={reload} /> : null}
        {!board ? (failed ? null : (
          <div className="h-72 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        )) : tab === "board" ? (
          <div className="grid items-start gap-4 @[52rem]:grid-cols-3">
            {column(t("Pickup requests"), "bg-amber-50", requested, t("No pickups waiting."))}
            {column(t("In hand"), "bg-brand-50", inHand, t("No laundry out right now."))}
            {column(t("Recent"), "bg-zinc-100", recent, t("Nothing recent."))}
          </div>
        ) : tab === "menu" ? (
          <PriceMenu rates={rates} property={property} canEdit={canEditRates} canDelete={canDeleteRates} onChanged={reload} />
        ) : (
          <Billing recent={recent} property={property} seesRevenue={canEditRates} />
        )}
      </div>

      {opened?.sheet === "pickup" ? <PickupSheet {...sheet} property={property} rooms={occupied} /> : null}
      {opened?.sheet === "count" ? <CountSheet {...sheet} property={property} order={opened.order} rooms={occupied} rates={rates} /> : null}
      {opened?.sheet === "return" ? <ReturnSheet {...sheet} order={opened.order} /> : null}
      {opened?.sheet === "cancel" ? <CancelSheet {...sheet} order={opened.order} /> : null}
    </>
  )
}
