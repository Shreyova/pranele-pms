import { useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "../../components/ui/button"
import { LoadFailedBanner } from "../../components/ui/load-failed"
import { PrimaryAction } from "../../components/ui/row-selection"
import { Problem, SectionCard } from "../../components/ui/section-card"
import { call } from "../../lib/api"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { shortDay } from "../../lib/shortDay"
import { addDays, todayPlus } from "../../lib/stay"
import { PayBy } from "./FacilityDesk"
import { TherapistDay } from "./TherapistDay"
import {
  Field, FormSheet, Nothing, PersonPicker, Picked, Segments, Status, Ticks, controlCls, hm, inputCls, useCall, useRun,
  type Facility, type Found, type Spa, type Therapist,
} from "./shared"

const STATUSES = ["Pending", "Confirmed", "Checked In", "Completed", "Cancelled", "No Show"]

interface Booking {
  name: string; facility: string; facility_name: string; treatment: string | null; therapist: string | null
  starts_at: string; ends_at: string; who: string; reservation: string | null; customer: string | null; status: string
  price: number; payment: string | null
}

/** The day's (or the week's) treatments and sessions, and booking one. */
export function Schedule({ property, facilities, people, onReceipt }: {
  property: string; facilities: Facility[]; people: Found[]; onReceipt: (name: string) => void
}) {
  const { t } = useT()
  const [day, setDay] = useState(() => todayPlus(0))
  const [view, setView] = useState<"day" | "week">("day")
  const [by, setBy] = useState<"facility" | "therapist">("facility")
  const [facility, setFacility] = useState("")
  const [therapist, setTherapist] = useState("")
  const [status, setStatus] = useState("")
  const [sheet, setSheet] = useState<"book" | Booking | null>(null)

  const spa = useCall<Spa>("kamra.recreation.spa_setup", { property }).data ?? { treatments: [], therapists: [] }
  const booked = useCall<Booking[]>("kamra.recreation.bookings", {
    property, day, days: view === "week" ? 7 : 1,
    facility: facility || undefined, therapist: therapist || undefined, status: status || undefined,
  })
  const [changes, setChanges] = useState(0)
  const reload = () => { booked.reload(); setChanges((n) => n + 1) }
  const { busy, error, run, clear } = useRun(reload, onReceipt)
  const rows = booked.data ?? []

  const treatmentName = (n: string | null) => n ? spa.treatments.find((x) => x.name === n)?.treatment_name ?? n : t("Session")
  const therapistName = (n: string | null) => n ? spa.therapists.find((x) => x.name === n)?.therapist_name ?? n : ""
  const live = rows.filter((b) => b.status !== "Cancelled" && b.status !== "No Show")
  const groupOf = (b: Booking) => by === "facility" ? b.facility_name : (therapistName(b.therapist) || t("No therapist"))
  // each therapist's day already shows their own bookings
  const groups = [...new Set(live.map(groupOf))].sort()
    .filter((g) => view === "week" || by === "facility" || g === t("No therapist"))
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i))
  const step = view === "week" ? 7 : 1
  const show = (next: typeof sheet) => { clear(); setSheet(next) }
  const change = (method: string, args: Record<string, unknown>) => void run(() => call(`kamra.recreation.${method}`, args))
  /** A walk-in may pay another way than cash: ask first. A guest's goes on the folio. */
  const arrive = (b: Booking) => b.customer && b.price ? show(b) : change("arrive", { booking: b.name })

  return (
    <>
      <PrimaryAction selected={[]} onClear={() => {}} actions={[]} topBar
        add={facilities.length ? { label: t("Book"), onClick: () => show("book") } : undefined} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" className="h-9 px-2" aria-label={t("Earlier")} onClick={() => setDay(addDays(day, -step))}>
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
        </Button>
        <input type="date" className={controlCls} value={day} aria-label={t("Day")}
          onChange={(e) => e.target.value && setDay(e.target.value)} />
        <Button variant="outline" className="h-9 px-2" aria-label={t("Later")} onClick={() => setDay(addDays(day, step))}>
          <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
        </Button>
        <Segments value={view} onChange={setView} options={[["day", t("Day")], ["week", t("Week")]]} />
        <Segments value={by} onChange={setBy} options={[["facility", t("By facility")], ["therapist", t("By therapist")]]} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={controlCls} value={facility} onChange={(e) => setFacility(e.target.value)} aria-label={t("Facility")}>
          <option value="">{t("Every facility")}</option>
          {facilities.map((f) => <option key={f.name} value={f.name}>{f.facility_name}</option>)}
        </select>
        <select className={controlCls} value={therapist} onChange={(e) => setTherapist(e.target.value)} aria-label={t("Therapist")}>
          <option value="">{t("Every therapist")}</option>
          {spa.therapists.map((x) => <option key={x.name} value={x.name}>{x.therapist_name}</option>)}
        </select>
        <select className={controlCls} value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t("Status")}>
          <option value="">{t("Every status")}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>
      </div>
      {booked.error ? <LoadFailedBanner error={booked.error} onRetry={booked.reload} /> : null}

      {view === "day" && by === "therapist" ? <TherapistDay key={changes} property={property} day={day} /> : null}
      {view === "week" && booked.data ? (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full min-w-[52rem] text-start text-sm">
            <thead className="text-zinc-600">
              <tr>
                <th className="sticky start-0 bg-white p-2" />
                {week.map((d) => <th key={d} className="p-2 text-start font-medium">{shortDay(d)}</th>)}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g} className="border-t border-zinc-100 align-top">
                  <th className="sticky start-0 bg-white p-2 text-start font-medium text-zinc-900">{g}</th>
                  {week.map((d) => (
                    <td key={d} className="p-2">
                      {live.filter((b) => groupOf(b) === g && b.starts_at.startsWith(d)).map((b) => (
                        <div key={b.name} className="mb-1 rounded bg-sky-50 px-1.5 py-0.5 text-zinc-900"><span className="tabular-nums">{hm(b.starts_at)}</span> {b.who}</div>
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
              {groups.length ? null : <tr><td className="p-4 text-center text-zinc-600" colSpan={8}>{t("No bookings this week.")}</td></tr>}
            </tbody>
          </table>
        </div>
      ) : null}
      {view === "day" && groups.length ? (
        <div className="grid items-start gap-3 @[32rem]:grid-cols-2 @[56rem]:grid-cols-3">
          {groups.map((g) => (
            <div key={g} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm">
              <h3 className="mb-2 font-medium text-zinc-900">{g}</h3>
              <ul className="space-y-1.5">
                {live.filter((b) => groupOf(b) === g).map((b) => (
                  <li key={b.name} className="rounded-lg bg-zinc-50 px-3 py-1.5 text-zinc-900">
                    <span className="tabular-nums">{hm(b.starts_at)}-{hm(b.ends_at)}</span> · {b.who}
                    <span className="block text-zinc-600">
                      {by === "facility" ? therapistName(b.therapist) || treatmentName(b.treatment) : b.facility_name} · {t(b.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      <SectionCard title={booked.data ? `${t("Booking list")} (${rows.length})` : t("Booking list")} tint="bg-sky-50">
        {sheet ? null : <Problem text={error} />}
        {rows.length ? (
          <div className="hidden gap-3 border-b border-zinc-200 py-2 text-[13px] text-zinc-600 @[48rem]:grid @[48rem]:grid-cols-[7rem_1.2fr_1.5fr_6.5rem_7rem_12rem]">
            <span>{t("Time")}</span><span>{t("Customer")}</span><span>{t("What")}</span><span>{t("Status")}</span><span>{t("Paid by")}</span><span />
          </div>
        ) : null}
        <ul className="divide-y divide-zinc-100">
          {rows.map((b) => (
            <li key={b.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm text-zinc-600 @[48rem]:grid @[48rem]:grid-cols-[7rem_1.2fr_1.5fr_6.5rem_7rem_12rem]">
              <span className="tabular-nums text-zinc-900">
                {view === "week" ? <>{shortDay(b.starts_at)}, </> : null}{hm(b.starts_at)}-{hm(b.ends_at)}
              </span>
              <span className="@max-[48rem]:order-1 @max-[48rem]:basis-full"><b className="font-medium text-zinc-900">{b.who}</b> · {b.reservation ? t("Hotel guest") : t("Customer")}</span>
              <span className="@max-[48rem]:order-1 @max-[48rem]:basis-full">{treatmentName(b.treatment)}{b.therapist ? ` · ${therapistName(b.therapist)}` : ""} · {b.facility_name}</span>
              <span><Status value={b.status} /></span>
              <span className="@max-[48rem]:order-1">{b.payment ? t(b.payment) : t("Not paid yet")}{b.price ? <> · {fmtMoney(b.price)}</> : null}</span>
              {b.status === "Pending" || b.status === "Confirmed" ? (
                <span className="flex flex-wrap gap-x-4 gap-y-1 font-medium @max-[48rem]:order-1 @max-[48rem]:basis-full @[48rem]:justify-end @[48rem]:gap-x-3">
                  {b.status === "Pending" ? <Act disabled={busy} who={b.who} label={t("Confirm")} onClick={() => change("confirm_booking", { booking: b.name })} /> : null}
                  <Act disabled={busy} who={b.who} label={t("Check in")} onClick={() => arrive(b)} />
                  <Act disabled={busy} who={b.who} label={t("No show")} onClick={() => change("cancel_booking", { booking: b.name, no_show: 1 })} />
                  <Act disabled={busy} who={b.who} label={t("Cancel")}
                    onClick={() => { if (window.confirm(t("Cancel this booking?"))) change("cancel_booking", { booking: b.name }) }} />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {booked.data && !rows.length ? <Nothing>{view === "day" ? t("No bookings this day.") : t("No bookings this week.")}</Nothing> : null}
      </SectionCard>

      {sheet === "book" ? (
        <BookSheet property={property} facilities={facilities} people={people} spa={spa} day={day}
          onBooked={(d) => { show(null); setDay(d); reload() }} onClose={() => show(null)} />
      ) : sheet ? (
        <ArriveSheet b={sheet} what={treatmentName(sheet.treatment)} busy={busy} error={error} onClose={() => show(null)}
          onArrive={(mode) => void run(() => call("kamra.recreation.arrive", { booking: sheet.name, mode })).then((ok) => { if (ok) show(null) })} />
      ) : null}
    </>
  )
}

function Act({ label, who, disabled, onClick }: { label: string; who: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} aria-label={`${label}: ${who}`} onClick={onClick}
      className="text-brand-700 hover:underline disabled:opacity-50">{label}</button>
  )
}

/** A booked customer is here. A membership can cover a session; a treatment
 *  and any other session are paid at the desk. */
function ArriveSheet({ b, what, busy, error, onArrive, onClose }: {
  b: Booking; what: string; busy: boolean; error: string; onArrive: (mode: string) => void; onClose: () => void
}) {
  const { t } = useT()
  const [mode, setMode] = useState("Cash")
  const session = useCall<{ mode: string }>(b.treatment ? null : "kamra.recreation.verify", { facility: b.facility, customer: b.customer })
  const pays = b.treatment ? "Cash" : session.data?.mode
  return (
    <FormSheet title={t("Check in")} changed={false} error={error || session.error} busy={busy} submit={t("Check in")} ready={!!pays}
      onSubmit={() => onArrive(mode)} onClose={onClose}>
      <div className="text-sm">
        <p className="text-base font-semibold text-zinc-900">{b.who}</p>
        <p className="text-zinc-600">{what} · {b.facility_name} · <span className="tabular-nums">{hm(b.starts_at)}-{hm(b.ends_at)}</span></p>
        {pays ? (
          <p className="mt-2 font-medium text-zinc-900">
            {t("Comes in on: {v0}", { v0: t(pays) })}{pays === "Cash" ? <> · {fmtMoney(b.price)}</> : null}
          </p>
        ) : null}
      </div>
      {pays === "Cash" ? <PayBy value={mode} onChange={setMode} /> : null}
    </FormSheet>
  )
}

interface Free { starts_at: string; ends_at: string; therapists: string[] }
interface Slot { starts_at: string; ends_at: string; free: number }

/** Book a treatment or a session: the free times are the buttons. */
function BookSheet({ property, facilities, people, spa, day: from, onBooked, onClose }: {
  property: string; facilities: Facility[]; people: Found[]; spa: Spa; day: string
  onBooked: (day: string) => void; onClose: () => void
}) {
  const { t } = useT()
  const [day, setDay] = useState(from)
  const [who, setWho] = useState<Found | null>(null)
  const [facility, setFacility] = useState(facilities[0]?.name ?? "")
  const [treatment, setTreatment] = useState("")
  const [therapist, setTherapist] = useState("")
  const [addons, setAddons] = useState<string[]>([])
  const [time, setTime] = useState("10:00")
  const [pending, setPending] = useState(false)
  const { busy, error, run } = useRun()

  const fac = facilities.find((f) => f.name === facility)
  const roomOf = spa.treatments.find((x) => x.name === treatment)?.facility
  const slots = useCall<Slot[]>(fac?.slot_minutes ? "kamra.recreation.facility_slots" : null, { facility, day }).data
  const free = useCall<Free[]>(treatment && roomOf ? "kamra.recreation.treatment_availability" : null,
    { treatment, day, therapist: therapist || undefined }).data
  const therapistName = (n?: string) => spa.therapists.find((x) => x.name === n)?.therapist_name ?? ""
  const gives = (x: Therapist) => !treatment || !x.skills.length || x.skills.includes(treatment)
  const extras = spa.treatments.filter((x) => x.kind === "Add-on")

  const book = async (startsAt: string, with_?: string) => {
    const ok = await run(() => call("kamra.recreation.book", {
      facility, starts_at: startsAt, reservation: who?.reservation, customer: who?.customer,
      treatment: treatment || undefined, therapist: with_ || therapist || undefined,
      pending: pending ? 1 : 0, addons: addons.length ? JSON.stringify(addons) : undefined,
    }))
    if (ok) onBooked(startsAt.slice(0, 10))
  }
  const pickTreatment = (name: string) => {
    const tr = spa.treatments.find((x) => x.name === name)
    setTreatment(name)
    setAddons([])
    if (tr?.facility) setFacility(tr.facility)
    // the therapist picked before may not give this one
    if (name && !spa.therapists.some((x) => x.name === therapist && (!x.skills.length || x.skills.includes(name)))) setTherapist("")
  }
  const times = treatment && free?.length && !addons.length
    ? free.map((f) => ({ at: f.starts_at, open: true, note: therapistName(therapist || f.therapists[0]), with_: therapist || f.therapists[0] }))
    : !treatment && slots?.length
      ? slots.map((s) => ({ at: s.starts_at, open: s.free > 0, note: t("{n} free", { n: s.free }), with_: undefined }))
      : null

  return (
    <FormSheet title={t("Book a treatment or a session")} changed={!!who || !!treatment} error={error} busy={busy} onClose={onClose}
      {...(times ? {} : { submit: t("Book"), ready: !!who && !!facility && !!time, onSubmit: () => void book(`${day} ${time}:00`) })}>
      {who ? <Picked label={t("Who is it for?")} person={who} onChange={() => setWho(null)} /> : (
        <div>
          <span className="mb-1 block text-sm font-medium text-zinc-700">{t("Who is it for?")}</span>
          <PersonPicker property={property} label={t("Who is it for?")} placeholder={t("Search")} recent={people} onPick={setWho} />
        </div>
      )}
      <Field label={t("Treatment")}>
        <select className={inputCls} value={treatment} onChange={(e) => pickTreatment(e.target.value)}>
          <option value="">{t("No treatment (a session)")}</option>
          {spa.treatments.filter((x) => x.kind !== "Add-on").map((x) => (
            <option key={x.name} value={x.name}>
              {x.treatment_name}{x.kind === "Package" ? ` (${t("package")})` : ""} · {t("{n} min", { n: x.duration })} · {fmtMoney(x.price)}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Facility")}>
          <select className={inputCls} value={facility} onChange={(e) => setFacility(e.target.value)}>
            {facilities.map((f) => <option key={f.name} value={f.name}>{f.facility_name}</option>)}
          </select>
        </Field>
        <Field label={t("Therapist")}>
          <select className={inputCls} value={therapist} onChange={(e) => setTherapist(e.target.value)}>
            <option value="">{t("No therapist")}</option>
            {spa.therapists.filter(gives).map((x) => <option key={x.name} value={x.name}>{x.therapist_name}</option>)}
          </select>
        </Field>
        <Field label={t("Day")}>
          <input type="date" className={inputCls} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </Field>
        {times ? null : (
          <Field label={t("Time")}>
            <input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        )}
      </div>
      {treatment && extras.length ? (
        <Ticks label={t("Add-ons")} value={addons} onChange={setAddons} options={extras.map((x) => ({
          name: x.name, label: <span>{x.treatment_name} · +{t("{n} min", { n: x.duration })} · {fmtMoney(x.price)}</span>,
        }))} />
      ) : null}
      <label className="flex items-center gap-2 text-sm text-zinc-700">
        <input type="checkbox" className="size-4 accent-brand-600" checked={pending} onChange={(e) => setPending(e.target.checked)} />
        {t("Pending (not confirmed yet)")}
      </label>
      {treatment && roomOf && free && !free.length ? <p className="text-sm text-zinc-600">{t("No free time for this treatment on this day.")}</p> : null}
      {times ? (
        <div>
          <p className="mb-2 text-sm font-medium text-zinc-700">
            {treatment ? t("Free times for this treatment, with a therapist who gives it") : t("Time")}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {times.map((x) => (
              <Button key={x.at} variant="outline" className="justify-center" disabled={busy || !who || !x.open}
                onClick={() => void book(x.at, x.with_)}>
                <span className="tabular-nums">{hm(x.at)}</span>{x.note ? <span className="truncate font-normal text-zinc-600">{x.note}</span> : null}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </FormSheet>
  )
}
