import { useEffect, useRef, useState, type FormEvent } from "react"
import { Loader2, Search, X } from "lucide-react"
import { Button } from "../../components/ui/button"
import { Sheet } from "../../components/ui/sheet"
import { call, newIdempotencyKey } from "../../lib/api"
import { useT } from "../../lib/i18n"
import { serverError } from "../../lib/resource"
import { shortDay } from "../../lib/shortDay"
import { shiftDate } from "../../lib/stay"
import { amt, deskFirst, mixedCurrency, moneyOf } from "../../lib/tripMoney"
import { Booked, inputCls, StayLink } from "./TripSheet"
import type { Itinerary, PropAvail, QuotedLeg, Results, RoomTypeAvail, TripLeg } from "./types"

type Quote = { legs: QuotedLeg[]; total: number | null; advance_due: number | null }

const isoToday = () => new Date().toISOString().slice(0, 10)
const nightsOf = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
const label = "mb-1 block text-sm font-medium text-zinc-600"

/** Find a room at any property and book it: one stay is a normal booking, two
 *  or more are one trip. Closing it keeps what was picked; Cancel drops it. */
export default function BookTrip({ open, onClose, onTrip }: {
  open: boolean
  onClose: () => void
  /** a trip was booked: its reference and what to say about it */
  onTrip: (name: string, said: string[]) => void
}) {
  const { t, tn } = useT()
  const [checkIn, setCheckIn] = useState(isoToday)
  const [checkOut, setCheckOut] = useState(() => shiftDate(isoToday(), 1))
  const [adults, setAdults] = useState(2)
  const [children, setChildren] = useState(0)
  const [data, setData] = useState<Results | null>(null)
  const [stays, setStays] = useState<TripLeg[]>([])
  const [quote, setQuote] = useState<Quote | null>(null)
  const [guest, setGuest] = useState({ name: "", phone: "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ property: string; property_name: string; reservation: string } | null>(null)
  // one key per trip: a second try after a lost answer books nothing twice
  const key = useRef(newIdempotencyKey())
  const mixed = mixedCurrency(quote?.legs ?? [])
  const datesOk = !!checkIn && !!checkOut && checkOut > checkIn

  // the server prices the whole trip each time a stay changes
  useEffect(() => {
    setQuote(null)
    if (!stays.length) return
    let old = false
    call<Quote>("kamra.crs.quote_itinerary", { legs: stays, adults, children })
      .then((q) => { if (!old) setQuote(q) })
      .catch((e) => { if (!old) setError(serverError(e)) })
    return () => { old = true }
  }, [stays, adults, children])

  function reset() {
    setCheckIn(isoToday())
    setCheckOut(shiftDate(isoToday(), 1))
    setAdults(2)
    setChildren(0)
    setData(null)
    setStays([])
    setGuest({ name: "", phone: "" })
    setError(null)
    setDone(null)
    key.current = newIdempotencyKey()
  }

  function arrive(day: string) {
    // the stay keeps its length when the arrival moves
    if (day && datesOk) setCheckOut(shiftDate(day, nightsOf(checkIn, checkOut)))
    setCheckIn(day)
    setData(null)
  }

  async function run(fn: () => Promise<void>) {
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

  const search = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      setData(await call<Results>("kamra.crs.crs_search", { check_in_date: checkIn, check_out_date: checkOut, adults, children }))
    })
  }

  function pick(p: PropAvail, rt: RoomTypeAvail) {
    setError(null)
    setStays([...stays, {
      property: p.property, property_name: p.property_name,
      room_type: rt.room_type, room_type_name: rt.room_type_name,
      check_in_date: checkIn, check_out_date: checkOut,
    }])
    // the next stay starts the day this one ends
    setCheckOut(shiftDate(checkOut, nightsOf(checkIn, checkOut)))
    setCheckIn(checkOut)
    setData(null)
  }

  const confirm = () => run(async () => {
    const who = { guest_name: guest.name.trim(), phone: guest.phone || null, adults, children }
    if (stays.length === 1) {
      const [{ property, property_name, room_type, check_in_date, check_out_date }] = stays
      const r = await call<{ reservation: string }>("kamra.api.create_booking", {
        property, room_type, check_in_date, check_out_date, ...who, source: "Manual",
      })
      reset()
      setDone({ property, property_name, reservation: r.reservation })
      return
    }
    const r = await call<Itinerary>("kamra.crs.create_itinerary", { legs: stays, ...who, idempotency_key: key.current })
    reset()
    onTrip(r.name, [
      t("Trip {ref} booked: {n} stays.", { ref: r.name, n: r.legs.length }),
      ...r.legs.map((l) => t("Booked {ref} at {property}.", { ref: l.reservation, property: l.property_name })),
    ])
  })

  if (!open) return null
  const count = (v: string, least: number) => Math.max(least, Math.floor(Number(v)) || 0)

  return (
    <Sheet wide title={t("Book trip")} onClose={() => { if (done) reset(); onClose() }}
      footer={
        <div className="flex justify-end gap-2">
          {done ? (
            <Button variant="outline" onClick={() => { reset(); onClose() }}>{t("Close")}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => { reset(); onClose() }}>{t("Cancel")}</Button>
              <Button disabled={busy || !stays.length || !guest.name.trim() || !quote} onClick={confirm}>{t("Confirm booking")}</Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {error && (
          <div role="alert" ref={(el) => el?.scrollIntoView({ block: "nearest" })}
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(error)}</div>
        )}
        {done ? (
          <div className="space-y-3">
            <Booked lines={[t("Booked {ref} at {property}.", { ref: done.reservation, property: done.property_name })]} />
            <StayLink property={done.property} reservation={done.reservation} />
          </div>
        ) : (
          <>
            {stays.length > 0 && (
              <section className="space-y-3 rounded-xl border border-zinc-200 p-4 text-sm">
                <h3 className="font-semibold text-zinc-900">{t("Stays")}</h3>
                <ol className="divide-y divide-zinc-100">
                  {stays.map((s, i) => {
                    const q = quote?.legs.find((x) => x.property === s.property && x.check_in_date === s.check_in_date)
                    return (
                      <li key={`${s.property}|${s.check_in_date}`} className="flex items-center gap-3 py-2 first:pt-0">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-zinc-900">{s.property_name}</div>
                          <div className="text-zinc-600">
                            {s.room_type_name} · {shortDay(s.check_in_date)} - {shortDay(s.check_out_date)}
                          </div>
                          {q && q.available < 1 && <div className="font-medium text-rose-700">{t("No room free")}</div>}
                        </div>
                        <span className="font-medium tabular-nums text-zinc-900">{q ? amt(q.amount_after_tax, moneyOf(q), mixed) : "…"}</span>
                        <Button variant="ghost" className="px-1.5" aria-label={`${t("Remove stay")}: ${s.property_name}`} title={t("Remove stay")}
                          onClick={() => setStays(stays.filter((_, j) => j !== i))}>
                          <X className="size-4" aria-hidden />
                        </Button>
                      </li>
                    )
                  })}
                </ol>
                <div className="flex justify-between gap-3 border-t border-zinc-100 pt-3 font-semibold text-zinc-900">
                  <span>{t("Trip total (taxes included)")}</span>
                  <span className="text-end tabular-nums">
                    {quote?.total != null ? amt(quote.total, moneyOf(quote.legs[0]), mixed)
                      : quote ? t("Each stay is billed in its own currency") : "…"}
                  </span>
                </div>
                {quote && (quote.advance_due ?? 0) > 0 && (
                  <div className="flex justify-between gap-3 text-zinc-600">
                    <span>{t("Advance due at booking ({pcts})", { pcts: quote.legs.map((l) => `${l.advance_percent}%`).join(", ") })}</span>
                    <span className="tabular-nums">{amt(quote.advance_due, moneyOf(quote.legs[0]), mixed)}</span>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={label}>{t("Guest name")}<span className="text-rose-600"> *</span></span>
                    <input className={inputCls} value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} />
                  </label>
                  <label className="block">
                    <span className={label}>{t("Phone")}</span>
                    <input type="tel" className={inputCls} value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} />
                  </label>
                </div>
                <p className="text-xs text-zinc-500">
                  {stays.length === 1
                    ? t("One stay is saved as a normal booking. Add another stay to make it a trip.")
                    : t("Each stay becomes a normal booking at its own property, with its own bill. Take one advance for the trip from its sheet, or on each stay.")}
                </p>
              </section>
            )}

            <section className="space-y-4">
              {stays.length > 0 && <p className="text-sm text-zinc-600">{t("Search the next stop, then add it.")}</p>}
              <form onSubmit={search} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_5rem_5rem_auto]">
                <label className="block">
                  <span className={label}>{t("Check-in")}</span>
                  <input type="date" className={inputCls} value={checkIn} onChange={(e) => arrive(e.target.value)} />
                </label>
                <label className="block">
                  <span className={label}>{t("Check-out")}</span>
                  <input type="date" className={inputCls} value={checkOut} min={checkIn ? shiftDate(checkIn, 1) : undefined}
                    onChange={(e) => { setCheckOut(e.target.value); setData(null) }} />
                </label>
                <label className="block">
                  <span className={label}>{t("Adults")}</span>
                  <input type="number" min={1} className={inputCls} value={adults}
                    onChange={(e) => { setAdults(count(e.target.value, 1)); setData(null) }} />
                </label>
                <label className="block">
                  <span className={label}>{t("Children")}</span>
                  <input type="number" min={0} className={inputCls} value={children}
                    onChange={(e) => { setChildren(count(e.target.value, 0)); setData(null) }} />
                </label>
                <Button type="submit" variant={stays.length ? "outline" : "primary"} className="justify-center max-sm:col-span-2"
                  disabled={busy || !datesOk}>
                  {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Search className="size-4" aria-hidden />}
                  {t("Search")}
                </Button>
              </form>

              {data && (
                <div className="space-y-4">
                  <p role="status" className="text-sm text-zinc-600">
                    {tn(data.properties.length, "{n} property with space", "{n} properties with space")} ·{" "}
                    {tn(data.nights, "{n} night", "{n} nights")}, {tn(data.adults, "{n} adult", "{n} adults")}
                    {data.children ? `, ${tn(data.children, "{n} child", "{n} children")}` : ""}
                  </p>
                  {data.properties.length === 0 && (
                    <p className="py-6 text-center text-sm text-zinc-500">{t("No rooms across the chain for these dates and party.")}</p>
                  )}
                  {deskFirst(data.properties).map((p) => (
                    <section key={p.property} className="rounded-xl border border-zinc-200 px-4 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-1">
                        <h3 className="font-semibold text-zinc-900">
                          {p.property_name}
                          {p.city && <span className="ms-2 text-xs font-normal text-zinc-500">{p.city}</span>}
                        </h3>
                        <span className="text-xs text-zinc-500">
                          {t("{n} rooms · from {rate}/night", { n: p.available_rooms, rate: amt(p.from_rate, moneyOf(p)) })}
                        </span>
                      </div>
                      <ul className="divide-y divide-zinc-100">
                        {p.room_types.map((rt) => (
                          <li key={rt.room_type} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                            <div className="min-w-40 flex-1">
                              <div className="text-sm font-medium text-zinc-900">{rt.room_type_name}</div>
                              <div className="text-xs text-zinc-500">
                                {t("{avail} left · sleeps {cap} · {rate}/night", {
                                  avail: rt.available, cap: rt.adults_capacity, rate: amt(rt.per_night, moneyOf(p)),
                                })}
                              </div>
                            </div>
                            <div className="text-end">
                              <div className="text-sm font-semibold tabular-nums text-zinc-900">{amt(rt.total, moneyOf(p))}</div>
                              <div className="text-xs text-zinc-500">{t("total, taxes in")}</div>
                            </div>
                            <Button variant="outline" onClick={() => pick(p, rt)}>{t("Book {type}", { type: rt.room_type_name })}</Button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </Sheet>
  )
}
