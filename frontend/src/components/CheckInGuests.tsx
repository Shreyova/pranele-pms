/*  Everyone on the booking, one card each, at the check-in ID step.

    The booking says how many adults and children are coming, so the desk
    sees that many cards: the main guest first, then one per extra guest.
    Each card takes the person's photo, a picture of their ID, and the ID
    details, typed or read by a scanner (IdScan). A child is kept by name
    and age only, unless the country's register needs their ID. */

import { useEffect, useState, type ReactNode, type RefObject } from "react"
import { Camera, Check, ChevronDown, IdCard, Loader2, ScanLine, Trash2, UserRound } from "lucide-react"
import { call } from "../lib/api"
import { serverError } from "../lib/resource"
import { useLocale } from "../lib/money"
import { useT, t as translate } from "../lib/i18n"
import { cn } from "../lib/utils"
import { Button } from "./ui/button"
import CameraCapture from "./CameraCapture"
import IdScan, { type IdRead } from "./IdScan"
import ChangeGuestDialog from "./ChangeGuestDialog"
import NationalityList from "./NationalityList"
import { normalizeNationality } from "../lib/nationalities"

export interface GuestOccupant {
  row: string
  full_name: string
  age: number | null
  /** the age the guest gave online, for the desk to confirm */
  guest_stated_age?: number | null
  gender?: string | null
  nationality?: string | null
  id_type?: string | null
  id_number?: string | null
  has_id: boolean
  exempt: boolean
  has_photo?: boolean
}

interface Draft {
  row?: string
  full_name: string
  age: string
  gender: string
  nationality: string
  id_type: string
  id_number: string
  has_id: boolean
  has_photo: boolean
  stated: number | null
  /** a card the desk added with "Add a guest", beyond the booking's party */
  added?: boolean
}

const draft = (o?: GuestOccupant): Draft => ({
  row: o?.row,
  full_name: o?.full_name ?? "",
  age: o?.age != null ? String(o.age) : "",
  gender: o?.gender ?? "",
  nationality: o?.nationality ?? "",
  id_type: o?.id_type ?? "",
  id_number: o?.id_number ?? "",
  has_id: !!o?.has_id,
  has_photo: !!o?.has_photo,
  stated: o?.guest_stated_age ?? null,
})

const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

type Shot = { who: "main" } | { who: number; kind: "id" | "photo" }

export default function CheckInGuests({ reservation, guest, guestName, guestPhone, onlineCheckIn, guestHasPhoto,
  mainAge, mainGender, onMainChange, adults, children, occupants, idTypes, onChanged, onMainRead: fillMain, saveRef, mainDetails, mainMore }: {
  reservation: string
  guest: string | null
  guestName: string
  guestPhone?: string | null
  onlineCheckIn?: boolean
  guestHasPhoto: boolean
  /** the main guest's age and gender; they save with the details form */
  mainAge: string
  /** contact and ID fields, shown on the main guest's card */
  mainDetails?: ReactNode
  /** the fields seldom needed, under More details with the age and gender */
  mainMore?: ReactNode
  mainGender: string
  onMainChange: (patch: { age?: string; gender?: string }) => void
  adults: number
  children: number
  occupants: GuestOccupant[]
  idTypes: string[]
  onChanged: () => void
  /** a scan of the main guest's ID fills the details form; it saves with it */
  onMainRead: (r: IdRead) => void
  /** lets the sheet's own button save these cards; false when they do not save */
  saveRef?: RefObject<(() => Promise<boolean>) | null>
}) {
  const { t, tn } = useT()
  const loc = useLocale()
  const others = Math.max(occupants.length, (adults || 1) + (children || 0) - 1)
  const [rows, setRows] = useState<Draft[]>(() =>
    Array.from({ length: others }, (_, i) => draft(occupants[i])))
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [scanning, setScanning] = useState<"main" | number | null>(null)
  const [mainRead, setMainRead] = useState<IdRead | null>(null)
  const [shot, setShot] = useState<Shot | null>(null)
  // the card whose removal the desk is confirming
  const [removing, setRemoving] = useState<number | null>(null)
  // cards the booking counts (everyone but the main guest); later ones are extras
  const counted = Math.max(0, (adults || 1) + (children || 0) - 1)
  const [changingGuest, setChangingGuest] = useState(false)

  const minor = (d: Draft) => d.age !== "" && Number(d.age) < loc.adult_age
  const noId = (d: Draft) => minor(d) && loc.minor_ids !== "all" &&
    (!d.nationality.trim() ||
      normalizeNationality(d.nationality).toLowerCase() === normalizeNationality(loc.default_nationality).toLowerCase())

  function set(i: number, patch: Partial<Draft>) {
    setRows((r) => r.map((d, j) => (j === i ? { ...d, ...patch } : d)))
    setDirty(true)
  }

  async function busyDo(fn: () => Promise<unknown>) {
    setBusy(true)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  /** Save the register; hands back the saved rows' ids in card order. */
  async function save(): Promise<(string | undefined)[]> {
    const named = rows.filter((d) => d.full_name.trim())
    const out = await call<{ rows: { row: string }[] }>("kamra.api.update_occupants", {
      reservation,
      occupants: named.map((d) => ({
        row: d.row, full_name: d.full_name.trim(), age: d.age === "" ? null : Number(d.age),
        gender: d.gender, nationality: normalizeNationality(d.nationality), id_type: d.id_type, id_number: d.id_number,
      })),
    })
    let k = 0
    const ids = rows.map((d) => (d.full_name.trim() ? out.rows[k++]?.row : undefined))
    setRows((r) => r.map((d, i) => ({ ...d, row: ids[i] ?? d.row })))
    setDirty(false)
    onChanged()
    return ids
  }

  // no dependency list: the sheet must always save the cards as they are now
  useEffect(() => {
    if (!saveRef) return
    saveRef.current = async () => {
      if (!dirty) return true
      setErr(null)
      try {
        await save()
        return true
      } catch (e) {
        setErr(serverError(e))
        return false
      }
    }
    return () => {
      saveRef.current = null
    }
  })

  function onMainRead(r: IdRead) {
    setScanning(null)
    setMainRead(r)
    fillMain(r)
  }

  function onOtherRead(i: number, r: IdRead) {
    setScanning(null)
    set(i, {
      full_name: r.full_name || rows[i].full_name,
      age: r.age != null ? String(r.age) : rows[i].age,
      gender: r.gender ?? rows[i].gender,
      nationality: r.nationality ?? rows[i].nationality,
      id_type: r.id_type, id_number: r.id_number,
    })
  }

  const party = (a: number, c: number) =>
    c ? `${tn(a, "{n} adult", "{n} adults")} + ${tn(c, "{n} child", "{n} children")}`
      : tn(a, "{n} adult", "{n} adults")

  /** The booking's count after taking off one guest, as the server does it:
   *  where they were counted, else the other way; never below 1 adult. */
  function lowered(child: boolean): [number, number] {
    let a = adults || 1, c = children || 0
    if (child && c > 0) c -= 1
    else if (a > 1) a -= 1
    else if (c > 0) c -= 1
    return [a, c]
  }

  const blank = (d: Draft) => !d.full_name.trim() && !d.age && !d.gender && !d.nationality &&
    !d.id_type && !d.id_number && !d.has_id && !d.has_photo

  function askRemove(i: number) {
    const d = rows[i]
    // an empty card the desk added and never saved just goes
    if (d.added && !d.row && blank(d)) {
      setRows((r) => r.filter((_, j) => j !== i))
      if (scanning === i) setScanning(null)
      return
    }
    setRemoving(i)
  }

  async function remove(i: number, child: boolean | null, lower: boolean) {
    await busyDo(async () => {
      let row = rows[i].row
      // keep what was typed on the other cards: the reload after this
      // rebuilds them from the server
      if (dirty) row = (await save())[i] ?? row
      if (row || lower) {
        await call("kamra.api.remove_occupant", {
          reservation, row: row ?? undefined,
          as_child: child == null ? undefined : child ? 1 : 0,
          lower_count: lower ? 1 : 0,
        })
      }
      setRows((r) => r.filter((_, j) => j !== i))
      setRemoving(null)
      setScanning(null)
      onChanged()
    })
  }

  function confirmRemove(i: number, d: Draft) {
    const name = d.full_name.trim() || t("this guest")
    const extra = i >= counted
    const kind = d.age === "" ? null : minor(d)
    const next = kind == null ? null : lowered(kind)
    const changes = !extra && next != null &&
      (next[0] !== (adults || 1) || next[1] !== (children || 0))
    const cancel = (
      <Button type="button" variant="outline" disabled={busy} onClick={() => setRemoving(null)}>
        {t("Cancel")}
      </Button>
    )
    return (
      <div role="alertdialog" aria-label={t("Remove {name}", { name })}
        className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <p>
          {extra || (next != null && !changes)
            ? t("Remove {name}?", { name })
            : next
              ? t("Remove {name}? The booking goes from {from} to {to}. Charges for extra guests are recalculated.", {
                name, from: party(adults || 1, children || 0), to: party(next[0], next[1]),
              })
              : t("Remove {name}? Is this guest an adult or a child? Charges for extra guests are recalculated.", { name })}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {extra || next ? (
            <Button type="button" disabled={busy} onClick={() => void remove(i, kind, !extra && changes)}>
              <Trash2 className="size-4" />{t("Remove")}
            </Button>
          ) : (
            <>
              <Button type="button" disabled={busy} onClick={() => void remove(i, false, true)}>
                {t("Adult")}
              </Button>
              <Button type="button" disabled={busy} onClick={() => void remove(i, true, true)}>
                {t("Child")}
              </Button>
            </>
          )}
          {cancel}
        </div>
      </div>
    )
  }

  async function takeShot(data: string) {
    const s = shot
    setShot(null)
    if (!s) return
    await busyDo(async () => {
      if (s.who === "main") {
        if (!guest) throw new Error(t("This booking has no guest profile."))
        await call("kamra.guest_documents.save_guest_file", { guest, kind: "photo", data })
        onChanged()
        return
      }
      const i = s.who
      const row = dirty || !rows[i].row ? (await save())[i] : rows[i].row
      if (!row) throw new Error(t("Type the guest's name first."))
      await call("kamra.api.upload_occupant_id", { reservation, row, image: data, kind: s.kind })
      set(i, s.kind === "id" ? { has_id: true } : { has_photo: true })
      setDirty(false)
      onChanged()
    })
  }

  const total = 1 + rows.length

  return (
    <section className="space-y-3">
      <NationalityList id="checkin-guest-nationalities" />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-zinc-800">
          {t("Everyone staying ({n})", { n: total })}
        </h4>
        <span className="text-xs text-zinc-500">
          {t("{adults} adults, {children} children on the booking", { adults: adults || 1, children: children || 0 })}
        </span>
      </div>

      {/* main guest: the sheet's own contact and ID fields sit on this card and
          save with its button, as do the age and gender */}
      <div className="rounded-xl border border-zinc-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <UserRound className="size-4 text-zinc-400" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{guestName}</span>
          <button type="button" className="text-xs text-brand-700 underline" disabled={busy}
            onClick={() => setChangingGuest(true)}>{t("Not the right guest?")}</button>
          <PhotoButton has={guestHasPhoto} disabled={busy || !guest} onClick={() => setShot({ who: "main" })} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => setScanning("main")}>
            <ScanLine className="size-4" />{t("Scan ID")}
          </Button>
        </div>
        {mainDetails && <div className="mt-2 space-y-2">{mainDetails}</div>}
        <MoreDetails>
          {mainMore}
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} placeholder={t("Age")} aria-label={t("Age")} inputMode="numeric"
              value={mainAge}
              onChange={(e) => onMainChange({ age: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
            <GenderSelect value={mainGender} onChange={(gender) => onMainChange({ gender })} />
          </div>
        </MoreDetails>
        {scanning === "main" && (
          <div className="mt-2"><IdScan onRead={onMainRead} onClose={() => setScanning(null)} /></div>
        )}
        {mainRead && (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            {t("Read from the ID: {name}{dob}. Check it is the guest at the desk.", {
              name: mainRead.full_name || mainRead.id_number,
              dob: mainRead.date_of_birth ? ` · ${mainRead.date_of_birth}` : "",
            })}
          </p>
        )}
      </div>

      {rows.map((d, i) => (
        <div key={i} className="rounded-xl border border-zinc-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="flex-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              {t("Guest {n}", { n: i + 2 })}
            </span>
            {!noId(d) && (
              <>
                <Button type="button" variant="outline" disabled={busy || !d.full_name.trim()}
                  onClick={() => setShot({ who: i, kind: "id" })}
                  title={t("Take a picture of this guest's ID")}>
                  {d.has_id ? <Check className="size-4 text-emerald-600" /> : <IdCard className="size-4" />}
                  {t("ID picture")}
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setScanning(i)}>
                  <ScanLine className="size-4" />{t("Scan ID")}
                </Button>
              </>
            )}
            <Button type="button" variant="ghost" disabled={busy} className="px-2"
              onClick={() => askRemove(i)}
              title={t("Remove {name}", { name: d.full_name.trim() || t("this guest") })}
              aria-label={t("Remove {name}", { name: d.full_name.trim() || t("this guest") })}>
              <Trash2 className="size-4 text-rose-600" aria-hidden />
            </Button>
          </div>
          {removing === i && confirmRemove(i, d)}
          {scanning === i && (
            <div className="mb-2"><IdScan onRead={(r) => onOtherRead(i, r)} onClose={() => setScanning(null)} /></div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.6fr_4.5rem_1fr_1.2fr]">
            <input className={inputCls} placeholder={t("Full name")} value={d.full_name}
              onChange={(e) => set(i, { full_name: e.target.value })} />
            <input className={inputCls} placeholder={t("Age")} inputMode="numeric" value={d.age}
              onChange={(e) => set(i, { age: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
            {noId(d) ? (
              <p className="col-span-2 self-center text-xs text-zinc-500 sm:col-span-1">
                {t("Child: name and age are enough, no ID needed.")}
              </p>
            ) : (
              <>
                <select className={inputCls} value={d.id_type} onChange={(e) => set(i, { id_type: e.target.value })}
                  aria-label={t("ID type")}>
                  <option value="">{t("ID type")}</option>
                  {idTypes.map((x) => <option key={x} value={x}>{translate(x)}</option>)}
                </select>
                <input className={inputCls} placeholder={t("ID number")} value={d.id_number} autoComplete="off"
                  onChange={(e) => set(i, { id_number: e.target.value })} />
              </>
            )}
          </div>
          <MoreDetails>
            <div className="grid grid-cols-2 gap-2">
              <input className={inputCls} placeholder={t("Nationality")} value={d.nationality}
                list="checkin-guest-nationalities" autoComplete="off"
                onFocus={(e) => e.target.select()}
                onChange={(e) => set(i, { nationality: e.target.value })}
                onBlur={(e) => {
                  const tidy = normalizeNationality(e.target.value)
                  if (tidy !== e.target.value) set(i, { nationality: tidy })
                }} />
              <GenderSelect value={d.gender} onChange={(gender) => set(i, { gender })} />
            </div>
            {!noId(d) && (
              <PhotoButton has={d.has_photo} disabled={busy || !d.full_name.trim()}
                onClick={() => setShot({ who: i, kind: "photo" })} />
            )}
          </MoreDetails>
          {d.age === "" && d.stated != null && (
            <p className="mt-1 text-xs text-amber-700">
              {t("guest says age {v0}, not confirmed", { v0: String(d.stated) })}
            </p>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={busy}
          onClick={() => setRows((r) => [...r, { ...draft(), added: true }])}>
          {t("Add a guest")}
        </Button>
        {rows.length > 0 && dirty && (
          <Button type="button" disabled={busy} onClick={() => void busyDo(save)}>
            {busy && <Loader2 className="size-4 animate-spin" />}{t("Save guests")}
          </Button>
        )}
        {dirty && <span className="text-xs text-amber-700">{t("Not saved yet")}</span>}
      </div>
      {err && <p className="text-xs font-medium text-rose-700">{err}</p>}

      {shot && (
        <CameraCapture
          title={shot.who !== "main" && shot.kind === "id" ? translate("Picture of the ID") : translate("Guest photo")}
          facing={shot.who !== "main" && shot.kind === "id" ? "environment" : "user"}
          onUse={(data) => void takeShot(data)}
          onClose={() => setShot(null)}
        />
      )}
      {changingGuest && (
        <ChangeGuestDialog
          reservation={reservation}
          guestName={guestName}
          guestPhone={guestPhone}
          onlineCheckIn={onlineCheckIn}
          onClose={() => setChangingGuest(false)}
          onDone={() => {
            setChangingGuest(false)
            onChanged()
          }}
        />
      )}
    </section>
  )
}

/** Fields seldom needed at the desk, one click away; what is typed stays. */
function MoreDetails({ children }: { children: ReactNode }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
        {t("More details")}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <div className={cn("mt-2 space-y-2", !open && "hidden")}>{children}</div>
    </div>
  )
}

const GENDERS = ["Male", "Female", "Other"]

function GenderSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT()
  // a profile may hold a value the desk does not offer; keep showing it
  const options = value && !GENDERS.includes(value) ? [...GENDERS, value] : GENDERS
  return (
    <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}
      aria-label={t("Gender")}>
      <option value="">{t("Gender")}</option>
      {options.map((g) => <option key={g} value={g}>{translate(g)}</option>)}
    </select>
  )
}

function PhotoButton({ has, disabled, onClick }: { has: boolean; disabled: boolean; onClick: () => void }) {
  const { t } = useT()
  return (
    <Button type="button" variant="outline" disabled={disabled} onClick={onClick}
      title={t("Take the guest's photo")}>
      {has ? <Check className="size-4 text-emerald-600" /> : <Camera className="size-4" />}
      {t("Photo")}
    </Button>
  )
}
