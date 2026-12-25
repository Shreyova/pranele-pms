/*  Booking links with attribution (#560): build a /book link that opens a
    room type, dates and plan, tagged with a source (src) that the booking
    keeps (Reservation.source_tag), and see what each tag brought in
    (kamra.reports.booking_link_sources). */

import { useEffect, useMemo, useState } from "react"
import { ChartColumn, Check, Copy, Link2 } from "lucide-react"
import { callGuest, call } from "../lib/api"
import { serverError } from "../lib/resource"
import { fmtMoney } from "../lib/money"
import { t as translate, useUILanguage } from "../lib/i18n"
import { inputCls } from "../screens/settings/ModulePage"
import { SettingsCard, cardBody } from "../screens/settings/SettingsCard"
import { Button } from "./ui/button"

const labelCls = "mb-1 block text-sm font-medium text-zinc-800"

type Showcase = {
  room_types: { name: string; room_type_name: string }[]
  meal_plans: { name: string; label: string }[]
}
type Sources = {
  enabled: boolean
  rows: { tag: string; bookings: number; room_nights: number; amount: number }[]
}

export default function BookingLinks({ property, slug }: { property: string; slug?: string | null }) {
  useUILanguage()
  const [show, setShow] = useState<Showcase | null>(null)
  const [sources, setSources] = useState<Sources | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [room, setRoom] = useState("")
  const [plan, setPlan] = useState("")
  const [checkIn, setCheckIn] = useState("")
  const [checkOut, setCheckOut] = useState("")
  const [tag, setTag] = useState("")
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    callGuest<Showcase>("kamra.public_api.showcase", { property }).then(setShow).catch(() => setShow(null))
    call<Sources>("kamra.reports.booking_link_sources", { property })
      .then(setSources)
      .catch((e) => setErr(serverError(e)))
  }, [property])

  const link = useMemo(() => {
    const qs = new URLSearchParams()
    if (slug) qs.set("property", slug)
    if (room) qs.set("room", room)
    if (plan) qs.set("plan", plan)
    const src = tag.trim().replace(/[^A-Za-z0-9_.-]+/g, "-").slice(0, 60)
    if (src) qs.set("src", src)
    const dates = checkIn && checkOut && checkOut > checkIn ? `/${checkIn}/${checkOut}/2/0` : ""
    const q = qs.toString()
    return `${window.location.origin}/book${dates}${q ? `?${q}` : ""}`
  }, [slug, room, plan, checkIn, checkOut, tag])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-5">
      {sources && !sources.enabled ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {translate("Booking links are switched off: the page opens, but bookings don't keep the tag. Turn them on in Settings, Booking Engine.")}
        </p>
      ) : null}
      <SettingsCard id="be-links" icon={Link2} title="Booking links">
        <div className={cardBody}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelCls}>{translate("Room type")}</span>
              <select className={inputCls} value={room}
                onChange={(e) => {
                  setRoom(e.target.value)
                  // a plan goes with a room type: no room type, no plan
                  if (!e.target.value) setPlan("")
                }}>
                <option value="">{translate("Any room type")}</option>
                {(show?.room_types ?? []).map((r) => <option key={r.name} value={r.name}>{r.room_type_name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={labelCls}>{translate("Plan")}</span>
              <select className={inputCls} value={plan} onChange={(e) => setPlan(e.target.value)} disabled={!room}>
                <option value="">{translate("Room only or the guest's pick")}</option>
                {(show?.meal_plans ?? []).map((m) => <option key={m.name} value={m.name}>{m.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={labelCls}>{translate("Check-in (optional)")}</span>
              <input type="date" className={inputCls} value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
            </label>
            <label className="block">
              <span className={labelCls}>{translate("Check-out (optional)")}</span>
              <input type="date" className={inputCls} min={checkIn || undefined} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
            </label>
            <label className="block sm:col-span-2">
              <span className={labelCls}>{translate("Source tag")}</span>
              <input className={inputCls} maxLength={60} placeholder={translate("e.g. instagram-bio, newsletter-nov")}
                value={tag} onChange={(e) => setTag(e.target.value)} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-zinc-100 p-2 ps-3">
            <code dir="ltr" className="min-w-0 flex-1 basis-56 break-all text-xs text-zinc-800">{link}</code>
            <Button onClick={() => void copy()}>
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? translate("Copied") : translate("Copy link")}
            </Button>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard id="be-sources" icon={ChartColumn} tone={1} title="Bookings by source tag, last 90 days">
        {err ? (
          <p role="alert" className="px-5 py-4 text-sm text-rose-700">{translate(err)}</p>
        ) : !sources ? (
          <p className="px-5 py-4 text-sm text-zinc-600">{translate("Loading…")}</p>
        ) : sources.rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="text-xs text-zinc-600">
                <tr className="border-b border-zinc-100">
                  <th className="px-5 py-2 text-start font-medium">{translate("Tag")}</th>
                  <th className="px-3 py-2 text-end font-medium">{translate("Bookings")}</th>
                  <th className="px-3 py-2 text-end font-medium">{translate("Room nights")}</th>
                  <th className="px-5 py-2 text-end font-medium">{translate("Booked value")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {sources.rows.map((r) => (
                  <tr key={r.tag}>
                    <td className="px-5 py-2.5 font-medium text-zinc-800">{r.tag}</td>
                    <td className="px-3 py-2.5 text-end tabular-nums">{r.bookings}</td>
                    <td className="px-3 py-2.5 text-end tabular-nums">{r.room_nights}</td>
                    <td className="px-5 py-2.5 text-end tabular-nums">{fmtMoney(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-4 text-sm text-zinc-600">{translate("No bookings from tagged links yet.")}</p>
        )}
      </SettingsCard>
    </div>
  )
}
