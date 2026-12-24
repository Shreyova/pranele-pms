import { useState } from "react"

import { Button } from "../../components/ui/button"
import { LoadFailedBanner } from "../../components/ui/load-failed"
import { PrimaryAction } from "../../components/ui/row-selection"
import { SectionCard } from "../../components/ui/section-card"
import { call } from "../../lib/api"
import { uiDateLocale, useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { shortDay } from "../../lib/shortDay"
import { todayPlus } from "../../lib/stay"
import { TherapistDay } from "./TherapistDay"
import {
  Field, FormSheet, Nothing, Ticks, controlCls, inputCls, useCall, useRun,
  type Facility, type HourRow, type Spa, type Therapist, type Treatment,
} from "./shared"

const COLS = "@[48rem]:grid @[48rem]:grid-cols-[1.6fr_6rem_8rem_1fr]"

/** What the spa sells, and who gives it when. */
export function SpaSetup({ property, facilities, admin }: { property: string; facilities: Facility[]; admin: boolean }) {
  const { t } = useT()
  const [day, setDay] = useState(() => todayPlus(0))
  const [saves, setSaves] = useState(0)
  const [sheet, setSheet] = useState<"treatment" | "therapist" | Therapist | null>(null)
  const { data, error, reload } = useCall<Spa>("kamra.recreation.spa_setup", { property })
  const spa = data ?? { treatments: [], therapists: [] }
  const saved = () => { setSheet(null); reload(); setSaves((n) => n + 1) }
  const facName = (n: string | null) => facilities.find((f) => f.name === n)?.facility_name ?? ""
  const trName = (n: string) => spa.treatments.find((x) => x.name === n)?.treatment_name ?? n
  const categories = [...new Set(spa.treatments.map((x) => x.category ?? ""))]
  return (
    <>
      <PrimaryAction selected={[]} onClear={() => {}} actions={[]} topBar
        add={admin ? { label: t("Add"), choices: [
          { label: t("Add treatment"), onClick: () => setSheet("treatment") },
          { label: t("Add therapist"), onClick: () => setSheet("therapist") },
        ] } : undefined} />
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
      <SectionCard title={t("Treatments")} tint="bg-indigo-50">
        {categories.map((c) => (
          <div key={c} className="pb-2">
            <h3 className="border-b border-zinc-200 pb-1 pt-3 text-[13px] font-medium text-zinc-600">{c || t("No category")}</h3>
            <ul className="divide-y divide-zinc-100">
              {spa.treatments.filter((x) => (x.category ?? "") === c).map((x) => (
                <li key={x.name} className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-sm text-zinc-600 ${COLS}`}>
                  <span className="@max-[48rem]:basis-full">
                    <span className="font-medium text-zinc-900">{x.treatment_name}</span>
                    {x.kind && x.kind !== "Treatment" ? ` (${x.kind === "Package" ? t("package") : t("add-on")})` : ""}
                    {x.includes.length ? <span className="block">{x.includes.map(trName).join(" + ")}</span> : null}
                  </span>
                  <span>{t("{n} min", { n: x.duration })}</span>
                  <span className="tabular-nums text-zinc-900 @[48rem]:text-end">{fmtMoney(x.price)}</span>
                  <span>{facName(x.facility)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {data && !spa.treatments.length ? <Nothing>{t("No treatments yet.")}</Nothing> : null}
      </SectionCard>
      <SectionCard title={t("Therapists' day")} tint="bg-sky-50" action={
        <input type="date" className={controlCls} value={day} aria-label={t("Day")} onChange={(e) => e.target.value && setDay(e.target.value)} />
      }>
        <TherapistDay key={saves} property={property} day={day}
          onEdit={admin ? (name) => setSheet(spa.therapists.find((x) => x.name === name) ?? null) : undefined} />
      </SectionCard>
      {sheet === "treatment" ? (
        <TreatmentSheet property={property} facilities={facilities} treatments={spa.treatments} categories={categories.filter(Boolean)}
          onSaved={saved} onClose={() => setSheet(null)} />
      ) : sheet === "therapist" ? <TherapistSheet property={property} onSaved={saved} onClose={() => setSheet(null)} />
        : sheet ? <WeekSheet property={property} th={sheet} treatments={spa.treatments} onSaved={saved} onClose={() => setSheet(null)} /> : null}
    </>
  )
}

interface SheetProps { property: string; onSaved: () => void; onClose: () => void }

function TreatmentSheet({ property, facilities, treatments, categories, onSaved, onClose }: SheetProps & {
  facilities: Facility[]; treatments: Treatment[]; categories: string[]
}) {
  const { t } = useT()
  const [start] = useState({
    name: "", category: "", kind: "Treatment", minutes: "60", price: "0", includes: [] as string[],
    room: facilities.find((f) => f.category === "Spa")?.name ?? facilities[0]?.name ?? "",
  })
  const [x, setX] = useState(start)
  const set = (next: Partial<typeof start>) => setX({ ...x, ...next })
  const { busy, error, run } = useRun(onSaved)
  const addOn = x.kind === "Add-on"
  const save = () => run(() => call("kamra.recreation.save_treatment", {
    property, treatment_name: x.name.trim(), duration: Number(x.minutes) || (addOn ? 0 : 60),
    price: Number(x.price) || 0, facility: addOn ? undefined : x.room || undefined,
    category: x.category.trim() || undefined, kind: x.kind, includes: JSON.stringify(x.kind === "Package" ? x.includes : []),
  }))
  return (
    <FormSheet title={t("Add treatment")} changed={x !== start} error={error} busy={busy} submit={t("Add treatment")}
      ready={!!x.name.trim()} onSubmit={() => void save()} onClose={onClose}>
      <Field label={t("Treatment name")}><input className={inputCls} value={x.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label={t("Kind")}>
        <select className={inputCls} value={x.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="Treatment">{t("Treatment")}</option>
          <option value="Package">{t("Package of treatments")}</option>
          <option value="Add-on">{t("Add-on to a treatment")}</option>
        </select>
      </Field>
      <Field label={t("Category (Massage, Face, ...)")}>
        <input className={inputCls} value={x.category} onChange={(e) => set({ category: e.target.value })} list="rec-categories" />
        <datalist id="rec-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {x.kind === "Package" ? null : (
          <Field label={t("Minutes")}>
            <input className={inputCls} type="number" min={0} value={x.minutes} onChange={(e) => set({ minutes: e.target.value })} />
          </Field>
        )}
        <Field label={t("Price")}>
          <input className={inputCls} type="number" min={0} step="any" value={x.price} onChange={(e) => set({ price: e.target.value })} />
        </Field>
      </div>
      {addOn ? null : (
        <Field label={t("Treatment room")}>
          <select className={inputCls} value={x.room} onChange={(e) => set({ room: e.target.value })}>
            {facilities.map((f) => <option key={f.name} value={f.name}>{f.facility_name}</option>)}
          </select>
        </Field>
      )}
      {x.kind === "Package" ? (
        <Ticks label={t("Includes (its minutes are theirs added up)")} value={x.includes} onChange={(includes) => set({ includes })}
          options={treatments.filter((o) => !o.kind || o.kind === "Treatment").map((o) => ({ name: o.name, label: o.treatment_name }))} />
      ) : null}
    </FormSheet>
  )
}

function TherapistSheet({ property, onSaved, onClose }: SheetProps) {
  const { t } = useT()
  const [name, setName] = useState("")
  const { busy, error, run } = useRun(onSaved)
  return (
    <FormSheet title={t("Add therapist")} changed={!!name} error={error} busy={busy} submit={t("Add therapist")} ready={!!name.trim()}
      onSubmit={() => void run(() => call("kamra.recreation.save_therapist", { property, therapist_name: name.trim() }))} onClose={onClose}>
      <Field label={t("Therapist name")}><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </FormSheet>
  )
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
/** The weekday's name in the UI language (1 Jan 2024 was a Monday). */
const dayName = (w: string) => new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(w)))
  .toLocaleDateString(uiDateLocale("en-GB"), { weekday: "long", timeZone: "UTC" })

/** A therapist's treatments (none ticked: every one) and their week:
 *  working hours, breaks and days off. */
function WeekSheet({ property, th, treatments, onSaved, onClose }: SheetProps & { th: Therapist; treatments: Treatment[] }) {
  const { t } = useT()
  const [skills, setSkills] = useState(th.skills)
  const [hours, setHours] = useState(th.hours)
  const [row, setRow] = useState<HourRow>({ kind: "Work", weekday: null, on_date: null, starts: "09:00", ends: "17:00" })
  const { busy, error, run } = useRun(onSaved)
  const when = (h: HourRow) => h.on_date ? shortDay(h.on_date) : h.weekday ? dayName(h.weekday) : t("Every day")
  const kindLabel = (k: HourRow["kind"]) => k === "Work" ? t("Work") : k === "Break" ? t("Break") : t("Day off")
  const line = (h: HourRow) => `${kindLabel(h.kind)} · ${when(h)}${h.kind === "Day off" ? "" : ` · ${(h.starts ?? "00:00").slice(0, 5)}-${(h.ends ?? "24:00").slice(0, 5)}`}`
  return (
    <FormSheet title={th.therapist_name} changed={skills !== th.skills || hours !== th.hours} error={error} busy={busy}
      submit={t("Save")} ready onClose={onClose}
      onSubmit={() => void run(() => call("kamra.recreation.save_therapist", {
        property, name: th.name, therapist_name: th.therapist_name, skills: JSON.stringify(skills), hours: JSON.stringify(hours),
      }))}>
      <Ticks label={t("Gives (none ticked: every treatment)")} value={skills} onChange={setSkills}
        options={treatments.filter((x) => x.kind !== "Add-on").map((x) => ({ name: x.name, label: x.treatment_name }))} />
      <div>
        <h3 className="mb-1 text-sm font-medium text-zinc-700">{t("Week")}</h3>
        <ul className="divide-y divide-zinc-100 text-sm text-zinc-900">
          {hours.map((h, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              {line(h)}
              <button type="button" className="font-medium text-brand-700 hover:underline" aria-label={t("Remove {name}", { name: line(h) })}
                onClick={() => setHours(hours.filter((_, j) => j !== i))}>{t("Remove")}</button>
            </li>
          ))}
        </ul>
        {hours.length ? null : <p className="text-sm text-zinc-600">{t("No set hours: books at any time the room is open.")}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-3">
        <Field label={t("Kind")}>
          <select className={inputCls} value={row.kind} onChange={(e) => setRow({ ...row, kind: e.target.value as HourRow["kind"] })}>
            {(["Work", "Break", "Day off"] as const).map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
          </select>
        </Field>
        <Field label={t("Weekday")}>
          <select className={inputCls} value={row.weekday ?? ""} onChange={(e) => setRow({ ...row, weekday: e.target.value || null })}>
            <option value="">{t("Every day")}</option>
            {WEEKDAYS.map((w) => <option key={w} value={w}>{dayName(w)}</option>)}
          </select>
        </Field>
        <Field label={t("One date only")} className="col-span-2">
          <input type="date" className={inputCls} value={row.on_date ?? ""} onChange={(e) => setRow({ ...row, on_date: e.target.value || null })} />
        </Field>
        {row.kind === "Day off" ? null : (
          <>
            <Field label={t("From")}>
              <input type="time" className={inputCls} value={row.starts ?? ""} onChange={(e) => setRow({ ...row, starts: e.target.value || null })} />
            </Field>
            <Field label={t("To")}>
              <input type="time" className={inputCls} value={row.ends ?? ""} onChange={(e) => setRow({ ...row, ends: e.target.value || null })} />
            </Field>
          </>
        )}
        <Button variant="outline" className="col-span-2 justify-center" onClick={() => setHours([...hours, row])}>{t("Add to the week")}</Button>
      </div>
    </FormSheet>
  )
}
