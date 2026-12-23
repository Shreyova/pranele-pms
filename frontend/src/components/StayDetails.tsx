import { useEffect, useState } from "react"
import { ArrowUpRight, FileText, Loader2, Receipt } from "lucide-react"
import { Link } from "react-router-dom"

import { serverError } from "../lib/resource"
import { reservationDetail, type ReservationDetail } from "../lib/api"
import { uiDateLocale, useT } from "../lib/i18n"
import { cur, fmtAmount } from "../lib/money"
import { stayNights } from "../lib/stayNights"
import { arrivalTime } from "../lib/timeChoices"
import { Avatar } from "./ui/avatar"
import { Badge } from "./ui/badge"

const STATUS_TONE: Record<string, "green" | "sky" | "amber" | "rose" | "zinc"> = {
  Confirmed: "sky",
  "Checked In": "green",
  Held: "amber",
  "Pending Payment": "amber",
  "No Show": "rose",
  Cancelled: "rose",
}

const money = (n: number) => `${cur()}${fmtAmount(n)}`

/** The Details tab of the right-hand panel: the booking picked on the page,
 *  read only, with the way into its full screens. */
export default function StayDetails({ name, refreshKey, rental }: {
  name: string
  refreshKey: number
  /** a rental calls its rooms units */
  rental: boolean
}) {
  const { t, tn } = useT()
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
  }, [name, refreshKey])

  if (error)
    return <p className="m-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(error)}</p>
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
  const rows: [string, React.ReactNode][] = [
    [rental ? t("Unit") : t("Room"), [d.room_number ?? t("Unassigned"), d.room_type_name].filter(Boolean).join(" · ")],
    [t("Guests"), tn(d.adults, "{n} adult", "{n} adults") +
      (d.children ? ` + ${tn(d.children, "{n} child", "{n} children")}` : "")],
    [t("Phone"), d.guest?.phone],
    [t("Booked by"), d.booker ? [d.booker.name, d.booker.phone].filter(Boolean).join(" · ") : null],
    [t("Stay"), `${day(d.check_in_date)} - ${day(d.check_out_date)}`],
    [t("Expected"), d.status === "Confirmed" && d.eta ? arrivalTime(d.eta, uiDateLocale(undefined)) : null],
    [t("Rate"), rate ? [t("{amount} per night", { amount: money(rate) }), d.meal_plan_name].filter(Boolean).join(" · ") : null],
    [t("Balance"), d.money.due > 0
      ? <><span className="font-semibold">{money(d.money.due)}</span>{" "}
          <span className="text-zinc-500">{t("of {total}", { total: money(d.money.total) })}</span></>
      : <span className="font-medium text-emerald-700">{t("Paid")}</span>],
    [t("Source"), d.source ? (d.source === "OTA" ? d.channel || t("OTA") : t(d.source)) : null],
    [t("Pre-check-in"), d.precheckin_status ? t(d.precheckin_status) : null],
  ]
  const link =
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-200 px-2 py-1.5 text-[13px] font-medium text-zinc-700 hover:bg-zinc-50"

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center gap-3">
        <Avatar name={guest} className="size-10" />
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-zinc-900">{guest}</h2>
          <p className="truncate text-xs text-zinc-500">
            {d.name} · {stayNights(d.nights, t, tn)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone={STATUS_TONE[d.status] ?? "zinc"}>{t(d.status)}</Badge>
        {d.guest?.vip ? <Badge tone="indigo">{t("VIP")}</Badge> : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Link to={`/reservations?open=${encodeURIComponent(d.name)}`} className={link}>
          <ArrowUpRight className="size-4 rtl:-scale-x-100" aria-hidden />
          {t("Open booking")}
        </Link>
        <Link to={`/grc/${encodeURIComponent(d.name)}`} className={link}>
          <FileText className="size-4" aria-hidden />
          {t("Registration card")}
        </Link>
        {d.folio_name ? (
          <Link to={`/billing/${encodeURIComponent(d.folio_name)}`} className={link}>
            <Receipt className="size-4" aria-hidden />
            {t("Open bill")}
          </Link>
        ) : null}
      </div>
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
    </div>
  )
}
