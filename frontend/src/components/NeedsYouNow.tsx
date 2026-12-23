import { useCallback, useEffect, useState, type ReactNode } from "react"
import { BedDouble, Brush, CircleCheck, Inbox, LogOut, Wallet, type LucideIcon } from "lucide-react"
import { useNavigate } from "react-router-dom"
import {
  acceptBookingRequest,
  call,
  declineBookingRequest,
  getCurrentProperty,
  reservationDetail,
  type ReservationRow,
  type Snapshot,
} from "../lib/api"
import { stayDates } from "./EnquiryClashWarning"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card"
import { serverError } from "../lib/resource"
import { cur, fmtAmount } from "../lib/money"
import { useT, t as translate, uiDateLocale } from "../lib/i18n"
import { useAuth } from "../lib/auth"
import { guestNeeds, type NeedKind } from "../lib/needsYou"
import { useRental } from "../lib/rental"
import { roomLabel } from "../lib/roomLabel"
import { arrivalTime } from "../lib/timeChoices"
import { cn } from "../lib/utils"
import LoadFailed from "./ui/load-failed"


// kamra.booking_requests.booking_requests: Front Desk, plus the admins
const INBOX_ROLES = ["Front Desk", "Hotel Admin", "System Manager", "Administrator", "Kamra Agent"]

type BookingRequest = {
  name: string
  guest_name: string
  room_type: string
  room_type_name: string
  check_in_date: string
  check_out_date: string
  nights: number
  adults: number
  children: number
  source: string
  channel?: string | null
  amount_after_tax?: number | null
  special_requests?: string | null
  rooms_free: number
  can_accept: boolean
  blocker?: string | null
}

type InboxData = { holds_inventory: boolean; count: number; requests: BookingRequest[] }

const money0 = (n: number) =>
  fmtAmount(n)

/** rows shown before "Show all" */
const SHORT = 6

const TILE: Record<NeedKind | "request", { icon: LucideIcon; tone: string }> = {
  request: { icon: Inbox, tone: "bg-sky-50 text-sky-700" },
  overstay: { icon: LogOut, tone: "bg-rose-50 text-rose-700" },
  no_room: { icon: BedDouble, tone: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  dirty: { icon: Brush, tone: "bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300" },
  unpaid: { icon: Wallet, tone: "bg-amber-50 text-amber-700" },
}

/** One thing to do: the row opens the booking in Details, the buttons do it. */
function NeedRow({ kind, title, sub, onOpen, children }: {
  kind: NeedKind | "request"
  title: ReactNode
  sub: string
  onOpen: () => void
  children: ReactNode
}) {
  const { icon: Icon, tone } = TILE[kind]
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <button type="button" onClick={onOpen} className="group flex min-w-0 flex-1 basis-48 items-center gap-3 text-start">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tone)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-zinc-900 group-hover:text-brand-700">{title}</span>
          <span className="block text-xs text-zinc-500">{sub}</span>
        </span>
      </button>
      <span className="ms-auto flex shrink-0 gap-1.5">{children}</span>
    </div>
  )
}

/** Today's to-do list for the desk: stays waiting for the host's yes / no,
 *  then guests who should have left and what
 *  today's arrivals still need (lib/needsYou).
 *  A request holds no room until it is accepted, so "rooms free" is live
 *  availability - accept re-checks it and refuses if the dates sold. */
export default function NeedsYouNow({
  snap,
  refreshKey,
  onChanged,
  onOpen,
  onAssign,
  onOpenRoom,
  onCheckOut,
}: {
  /** null until Today has loaded */
  snap: Snapshot | null
  refreshKey?: unknown
  onChanged?: () => void
  onOpen: (reservation: string) => void
  onAssign: (reservation: string) => void
  onOpenRoom: (room: string) => void
  onCheckOut: (reservation: string) => void
}) {
  const navigate = useNavigate()
  const { t, tn } = useT()
  const rental = useRental()
  const { allowed } = useAuth()
  // a role without the inbox does not ask for it (the server says 403), nor
  // is it offered a room to assign
  const desk = allowed("Reservation", "handle_stays", INBOX_ROLES)
  const [data, setData] = useState<InboxData | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [declining, setDeclining] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [all, setAll] = useState(false)

  const load = useCallback(async () => {
    try {
      setData(
        await call<InboxData>("kamra.booking_requests.booking_requests", {
          property: getCurrentProperty(),
        }),
      )
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    if (!desk) return
    load()
    const id = setInterval(load, 60_000)
    return () => clearInterval(id)
  }, [load, refreshKey, desk])

  async function run(key: string, fn: () => Promise<{ notified?: string[] }>, done: string) {
    setBusy(key)
    setError(null)
    setNotice(null)
    try {
      const out = await fn()
      const told = out?.notified?.length
        ? t("Guest told by {via}.", { via: out.notified.join(", ") })
        : ""
      setNotice(`${done} ${told}`.trim())
      setDeclining(null)
      setReason("")
      await load()
      onChanged?.()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  /** The guest's bill; a stay without one yet opens its booking. */
  async function openBill(reservation: string) {
    setBusy(reservation)
    setError(null)
    try {
      const { folio_name } = await reservationDetail(reservation)
      navigate(folio_name
        ? `/billing/${encodeURIComponent(folio_name)}`
        : `/reservations?open=${encodeURIComponent(reservation)}`)
    } catch (e) {
      setError(serverError(e))
      setBusy(null)
    }
  }

  const requests = data?.requests ?? []
  const needs = snap ? guestNeeds(snap) : []
  const total = requests.length + needs.length
  // requests always show: a guest is waiting for the answer
  const shown = all ? needs : needs.slice(0, Math.max(0, SHORT - requests.length))
  const loading = !snap || (desk && !data && !failed)
  const small = "text-[13px]"

  const needRow = (kind: NeedKind, row: ReservationRow) => {
    const time = row.eta ? arrivalTime(row.eta, uiDateLocale(undefined)) : ""
    const room = row.room ? roomLabel(row.room, snap?.rooms ?? [], t) : ""
    const line = (...parts: string[]) => parts.filter(Boolean).join(" · ")
    if (kind === "overstay") {
      const left = new Date(row.check_out_date + "T00:00:00").toLocaleDateString(uiDateLocale(undefined), {
        weekday: "short", day: "numeric", month: "short",
      })
      return (
        <NeedRow kind={kind} title={t("{guest} should have left on {date}", { guest: row.guest_name, date: left })}
          sub={line(room, Number(row.balance_due) > 0 ? `${cur()}${money0(Number(row.balance_due))} ${t("due")}` : "")}
          onOpen={() => onOpen(row.name)}>
          {desk ? (
            <Button variant="outline" className={small} onClick={() => onCheckOut(row.name)}>{t("Check out")}</Button>
          ) : null}
        </NeedRow>
      )
    }
    if (kind === "no_room")
      return (
        <NeedRow kind={kind} title={t("No room yet for {guest}", { guest: row.guest_name })}
          sub={line(t("Arriving today"), time, tn(row.nights, "{n} night", "{n} nights"))} onOpen={() => onOpen(row.name)}>
          {desk ? (
            <Button variant="outline" className={small} onClick={() => onAssign(row.name)}>{t("Assign room")}</Button>
          ) : null}
        </NeedRow>
      )
    if (kind === "dirty")
      return (
        <NeedRow kind={kind} title={t("{room} is not clean yet", { room })}
          sub={line(row.guest_name, t("Arriving today"), time)} onOpen={() => onOpen(row.name)}>
          <Button variant="outline" className={small} onClick={() => onOpenRoom(row.room!)}>{rental ? t("Open unit") : t("Open room")}</Button>
        </NeedRow>
      )
    return (
      <NeedRow kind={kind} title={t("{amount} not paid yet", { amount: `${cur()}${money0(Number(row.balance_due))}` })}
        sub={line(row.guest_name, room, time)} onOpen={() => onOpen(row.name)}>
        <Button variant="outline" className={small} disabled={busy === row.name} onClick={() => void openBill(row.name)}>
          {t("Open bill")}
        </Button>
      </NeedRow>
    )
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="justify-start gap-2 bg-amber-50 pb-3">
        <CardTitle>{t("Needs you now")}</CardTitle>
        {total ? <Badge tone="amber">{total}</Badge> : null}
      </CardHeader>
      <CardContent className="pb-1 pt-1">
        {error && (
          <p className="my-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
            {translate(error)}
          </p>
        )}
        {notice && (
          <p className="my-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
            {notice}
          </p>
        )}
        {failed && !data ? <LoadFailed onRetry={() => void load()} /> : null}
        {loading && !total ? (
          <div className="space-y-3 py-3" aria-busy="true" aria-label={t("Loading…")}>
            {[0, 1, 2].map((i) => <div key={i} className="h-8 animate-pulse rounded-lg bg-zinc-100" />)}
          </div>
        ) : !total && !failed ? (
          <p className="flex items-center gap-2 py-4 text-sm text-zinc-500">
            <CircleCheck className="size-5 shrink-0 text-emerald-600" aria-hidden />
            {t("Nothing needs you right now.")}
          </p>
        ) : null}
        <ul className="divide-y divide-zinc-100">
          {requests.map((r) => (
            <li key={r.name} className="py-2.5">
              <NeedRow
                kind="request"
                title={t("{guest} asks to book", { guest: r.guest_name })}
                sub={[
                  r.room_type_name,
                  stayDates(r.check_in_date, r.check_out_date),
                  tn(r.adults, "{n} adult", "{n} adults") +
                    (r.children ? ` + ${tn(r.children, "{n} child", "{n} children")}` : ""),
                  r.source === "OTA" ? r.channel || t("OTA") : t(r.source),
                  Number(r.amount_after_tax) > 0 ? `${cur()}${money0(Number(r.amount_after_tax))}` : "",
                  r.can_accept ? t("{n} free now", { n: r.rooms_free }) : "",
                ].filter(Boolean).join(" · ")}
                onOpen={() => onOpen(r.name)}
              >
                <Button
                  className={small}
                  disabled={busy === r.name || !r.can_accept}
                  title={t("Requests don't hold a room. Accepting checks availability again.")}
                  onClick={() =>
                    run(r.name, () => acceptBookingRequest(r.name), t("Accepted {name}.", { name: r.guest_name }))
                  }
                >
                  {t("Accept")}
                </Button>
                <Button
                  variant="outline"
                  className={small}
                  disabled={busy === r.name}
                  onClick={() => {
                    setDeclining(declining === r.name ? null : r.name)
                    setReason("")
                  }}
                >
                  {t("Decline")}
                </Button>
              </NeedRow>
              {!r.can_accept ? (
                <p className="mt-1 text-xs text-rose-600">{r.blocker ? translate(r.blocker) : t("Sold out")}</p>
              ) : null}
              {r.special_requests ? (
                <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{r.special_requests}</p>
              ) : null}
              {declining === r.name && (
                <form
                  className="mt-2 flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!reason.trim()) return
                    run(
                      r.name,
                      () =>
                        declineBookingRequest(r.name, reason.trim()),
                      t("Declined {name}.", { name: r.guest_name }),
                    )
                  }}
                >
                  <input
                    autoFocus
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={t("Reason (sent to the guest)")}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={!reason.trim() || busy === r.name}
                  >
                    {t("Decline request")}
                  </Button>
                </form>
              )}
            </li>
          ))}
          {shown.map(({ kind, row }) => (
            <li key={`${kind}-${row.name}`} className="py-2.5">{needRow(kind, row)}</li>
          ))}
        </ul>
        {needs.length > shown.length || (all && total > SHORT) ? (
          <button type="button" className="mb-1 py-1.5 text-xs font-medium text-brand-700 hover:underline"
            onClick={() => setAll((v) => !v)}>
            {all ? t("Show less") : t("Show all {n}", { n: total })}
          </button>
        ) : null}
      </CardContent>
    </Card>
  )
}
