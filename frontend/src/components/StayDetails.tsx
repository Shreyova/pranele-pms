import { lazy, Suspense, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import {
  ArrowUpRight, Brush, CalendarPlus, CircleCheck, FileText, Loader2, LogIn, LogOut, Receipt, Wallet,
} from "lucide-react"
import { Link, useNavigate } from "react-router-dom"

import { serverError } from "../lib/resource"
import { reservationDetail, type ReservationDetail, type StayEvent } from "../lib/api"
import { sourceOf } from "../lib/deskList"
import { uiDateLocale, useT } from "../lib/i18n"
import { cur, fmtAmount } from "../lib/money"
import { stayNights } from "../lib/stayNights"
import { arrivalTime, dayAndTime } from "../lib/timeChoices"
import { Avatar } from "./ui/avatar"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import LoadFailed from "./ui/load-failed"
import DepositPanel from "./DepositPanel"
import TillCard, { useTill } from "./TillCard"

const CheckInDialog = lazy(() => import("./CheckInDialog"))
const CheckOutDialog = lazy(() => import("./CheckOutDialog"))

const STATUS_TONE: Record<string, "green" | "sky" | "amber" | "rose" | "zinc"> = {
  Confirmed: "sky",
  "Checked In": "green",
  Held: "amber",
  "Pending Payment": "amber",
  "No Show": "rose",
  Cancelled: "rose",
}

const money = (n: number) => `${cur()}${fmtAmount(n)}`

/** This device's date, as the desk lists use it. */
const isoToday = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
const clock = (at: string | Date) =>
  new Date(at).toLocaleTimeString(uiDateLocale(undefined), { hour: "numeric", minute: "2-digit" })
/** "9:12 AM" today, "18 Dec" on any other day or when only the day is known. */
const when = (at: string) => {
  const d = new Date(at.length > 10 ? at.replace(" ", "T") : `${at}T00:00:00`)
  return at.length > 10 && d.toDateString() === new Date().toDateString()
    ? clock(d)
    : d.toLocaleDateString(uiDateLocale(undefined), { day: "numeric", month: "short" })
}

function eventText(e: StayEvent, t: (s: string, v?: Record<string, string | number>) => string) {
  const amount = money(e.amount ?? 0)
  const mode = t(e.mode ?? "")
  switch (e.kind) {
    case "booked": return e.source ? t("Booked: {source}", { source: t(e.source) }) : t("Booked")
    case "link_sent": return t("Check-in link sent")
    case "precheckin": return t("Pre-check-in form submitted")
    case "id_verified": return t("ID checked at the desk")
    case "checked_in": return t("Checked in")
    case "checked_out": return t("Checked out")
    case "payment": return t("{amount} paid by {mode}", { amount, mode })
    case "refund": return t("{amount} refunded by {mode}", { amount, mode })
  }
}

/** The Details tab of the right-hand panel: the booking picked on the page,
 *  what the desk does next with it, and the way into its full screens. */
export default function StayDetails({ name, refreshKey, rental, canHandle, onChanged }: {
  name: string
  refreshKey: number
  /** a rental calls its rooms units */
  rental: boolean
  /** may check guests in and out and take payments */
  canHandle: boolean
  /** something was done here, so the page behind should read again */
  onChanged: () => void
}) {
  const { t, tn } = useT()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<{ kind: "in" | "out"; stay: string } | null>(null)
  const [paying, setPaying] = useState(false)
  const { till, refresh: readTill } = useTill(undefined, paying)
  const [again, setAgain] = useState(0)
  // either way out: the guest may already be in or out when a sheet is closed
  const closeDialog = () => {
    setDialog(null)
    onChanged()
  }
  useEffect(() => {
    setPaying(false)
    setDialog(null)
  }, [name])
  const [d, setD] = useState<ReservationDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setError(null)
    reservationDetail(name)
      .then((r) => live && setD(r))
      .catch((e) => live && setError(serverError(e)))
    return () => {
      live = false
    }
  }, [name, refreshKey, again])

  if (error)
    return (
      <div className="p-4">
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(error)}</p>
        <LoadFailed onRetry={() => setAgain((n) => n + 1)} />
      </div>
    )
  if (d?.name !== name)
    return (
      <p className="grid place-items-center py-16 text-zinc-400" role="status" aria-label={t("Loading…")}>
        <Loader2 className="size-5 animate-spin" aria-hidden />
      </p>
    )

  const day = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(uiDateLocale(undefined), {
      weekday: "short", day: "numeric", month: "short",
    })
  const guest = d.guest?.full_name || d.booker?.name || d.name
  const rate = d.night_rates?.[0]?.rate
  const today = isoToday()
  const roomName = d.room_number
    ? /\d/.test(d.room_number) ? t("Room {n}", { n: d.room_number }) : d.room_number
    : null
  const nights = stayNights(d.nights, t, tn)
  const at = (time: string) => arrivalTime(time, uiDateLocale(undefined))
  // what the desk wants to know first, by where the stay is
  const headline =
    d.status === "Confirmed"
      ? [
          d.check_in_date === today
            ? d.eta || d.planned_check_in_time
              ? t("Arrives today about {time}", { time: at((d.eta || d.planned_check_in_time)!) })
              : t("Arrives today")
            : d.check_in_date < today
              ? t("Was due {date}", { date: day(d.check_in_date) })
              : t("Arrives {date}", { date: day(d.check_in_date) }),
          nights,
        ].join(" · ")
      : d.status === "Checked In"
        ? d.check_out_date === today
          ? d.planned_check_out_time
            ? t("Leaves today by {time}", { time: at(d.planned_check_out_time) })
            : t("Leaves today")
          : d.check_out_date < today
            ? t("Should have left {date}", { date: day(d.check_out_date) })
            : roomName
              ? t("In {room} until {date}", { room: roomName, date: day(d.check_out_date) })
              : t("Leaves {date}", { date: day(d.check_out_date) })
        : nights
  const leaving = d.status === "Checked In" && d.check_out_date <= today
  const mayPay = canHandle && d.deposit.can_take && d.status === "Confirmed" && d.money.due > 0
  const openBill = () => navigate(`/billing/${encodeURIComponent(d.folio_name!)}`)
  const openBooking = `/reservations?open=${encodeURIComponent(d.name)}`
  const rs = d.room_state
  const rows: [string, React.ReactNode][] = [
    [rental ? t("Unit") : t("Room"), [d.room_number ?? t("Unassigned"), d.room_type_name].filter(Boolean).join(" · ")],
    [t("Guests"), tn(d.adults, "{n} adult", "{n} adults") +
      (d.children ? ` + ${tn(d.children, "{n} child", "{n} children")}` : "")],
    [t("Phone"), d.guest?.phone],
    [t("Booked by"), d.booker ? [d.booker.name, d.booker.phone].filter(Boolean).join(" · ") : null],
    [t("Stay"), `${day(d.check_in_date)} - ${day(d.check_out_date)}`],
    [t("Expected"), d.status === "Confirmed" && d.eta ? arrivalTime(d.eta, uiDateLocale(undefined)) : null],
    [t("Checked in"), d.actual_check_in ? dayAndTime(d.actual_check_in, uiDateLocale(undefined)) : null],
    [t("Rate"), rate ? [t("{amount} per night", { amount: money(rate) }), d.meal_plan_name].filter(Boolean).join(" · ") : null],
    [t("Balance"), d.money.due > 0
      ? <><span className="font-semibold">{money(d.money.due)}</span>{" "}
          <span className="text-zinc-500">{t("of {total}", { total: money(d.money.total) })}</span></>
      : <span className="font-medium text-emerald-700">{t("Paid")}</span>],
    [t("Company"), d.company],
    [t("ID"), d.guest?.id_type || d.guest?.id_number
      ? <span className="inline-flex flex-wrap items-center gap-1.5">
          {[d.guest.id_type ? t(d.guest.id_type) : null, d.guest.id_number ? `•••• ${d.guest.id_number.slice(-4)}` : null].filter(Boolean).join(" ")}
          {d.precheckin_status === "Verified"
            ? <CircleCheck className="size-3.5 text-emerald-600" role="img" aria-label={t("Verified")} />
            : null}
        </span>
      : null],
  ]
  const action = "justify-center px-2"
  const link = "inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 hover:underline"

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center gap-3">
        <Avatar name={guest} className="size-10" />
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-zinc-900">{guest}</h2>
          <p className="text-xs text-zinc-500">{headline}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone={STATUS_TONE[d.status] ?? "zinc"}>{t(d.status)}</Badge>
        {d.guest?.vip ? <Badge tone="indigo">{t("VIP")}</Badge> : null}
        {d.source ? <Badge>{t(sourceOf({ source: d.source, channel: d.channel }))}</Badge> : null}
        {d.precheckin_status === "Submitted" || d.precheckin_status === "Verified"
          ? <Badge tone="green">{t("Pre-check-in done")}</Badge>
          : null}
      </div>
      <div className="grid grid-cols-2 gap-2 empty:hidden">
        {canHandle && d.status === "Confirmed" && d.check_in_date <= today ? (
          <Button className={action} onClick={() => setDialog({ kind: "in", stay: d.name })}>
            <LogIn className="size-4 rtl:-scale-x-100" aria-hidden />
            {t("Check in")}
          </Button>
        ) : null}
        {mayPay ? (
          <Button variant="soft" className={action} aria-expanded={paying} onClick={() => setPaying(!paying)}>
            <Wallet className="size-4" aria-hidden />
            {t("Take payment")}
          </Button>
        ) : null}
        {canHandle && leaving ? (
          <Button className={action} onClick={() => setDialog({ kind: "out", stay: d.name })}>
            <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
            {t("Check out")}
          </Button>
        ) : null}
        {d.folio_name && d.status !== "Confirmed" ? (
          <Button variant={d.status === "Checked In" && !leaving ? "primary" : "soft"} className={action} onClick={openBill}>
            <Receipt className="size-4" aria-hidden />
            {t("Open bill")}
          </Button>
        ) : null}
        {canHandle && d.status === "Checked In" && !leaving && d.actions.can_amend ? (
          <Button variant="soft" className={action} onClick={() => navigate(openBooking)}>
            <CalendarPlus className="size-4" aria-hidden />
            {t("Extend stay")}
          </Button>
        ) : null}
      </div>
      {paying ? <TillCard till={till} onOpened={() => void readTill()} /> : null}
      {paying && d.deposit.can_take ? (
        <DepositPanel
          reservation={d.name}
          deposit={d.deposit}
          guestPhone={d.guest?.phone}
          balance={d.money.due}
          onChanged={onChanged}
        />
      ) : null}
      {rs && roomName ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Brush className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">
              {rs.cleaning
                ? t("{room} is being cleaned", { room: roomName })
                : rs.status === "Out of Order"
                  ? t("{room} is out of order", { room: roomName })
                  : t("{room} is dirty", { room: roomName })}
            </p>
            {rs.assignee || rs.due_by ? (
              <p className="text-xs">
                {[rs.assignee, rs.due_by ? t("due {time}", { time: when(rs.due_by) }) : null].filter(Boolean).join(" · ")}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      <dl className="grid grid-cols-[6.5rem_1fr] gap-y-2.5 text-sm">
        {rows.filter(([, v]) => v).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-zinc-500">{label}</dt>
            <dd className="min-w-0 break-words text-zinc-900">{value}</dd>
          </div>
        ))}
      </dl>
      {d.special_requests ? (
        <div className="space-y-1">
          <h3 className="text-xs font-medium text-zinc-500">{t("Note")}</h3>
          <p className="whitespace-pre-wrap text-sm text-zinc-700">{d.special_requests}</p>
        </div>
      ) : null}
      {d.activity.length ? (
        <div className="space-y-2">
          <h3 className="text-xs font-medium text-zinc-500">{t("Activity")}</h3>
          <ul className="space-y-2 border-s border-zinc-200 ps-3">
            {d.activity.map((e, i) => (
              <li key={i} className="text-[13px] text-zinc-700">
                {eventText(e, t)} <span className="text-zinc-500">· {when(e.at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-zinc-100 pt-3">
        <Link to={openBooking} className={link}>
          <ArrowUpRight className="size-4 rtl:-scale-x-100" aria-hidden />
          {t("Open booking")}
        </Link>
        <Link to={`/grc/${encodeURIComponent(d.name)}`} className={link}>
          <FileText className="size-4" aria-hidden />
          {t("Registration card")}
        </Link>
      </div>
      {/* outside the panel, which is itself a layer on small screens */}
      {dialog
        ? createPortal(
            <Suspense fallback={null}>
              {dialog.kind === "in" ? (
                <CheckInDialog
                  reservation={dialog.stay}
                  onClose={closeDialog}
                  onDone={closeDialog}
                />
              ) : (
                <CheckOutDialog
                  reservation={dialog.stay}
                  onClose={closeDialog}
                  onDone={closeDialog}
                  onOpenReservation={(stay) => setDialog({ kind: "out", stay })}
                />
              )}
            </Suspense>,
            document.body,
          )
        : null}
    </div>
  )
}
