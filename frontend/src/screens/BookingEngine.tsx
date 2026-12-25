import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react"
import { Navigate, useParams } from "react-router-dom"
import {
  Building2, CircleCheck, CircleHelp, CreditCard, Eye, Image, Images, Info, MapPin, Palette, Plus,
  ScrollText, Search, Sparkles, Star, Trash2,
} from "lucide-react"

import BookingLinks from "../components/BookingLinks"
import ImageField from "../components/ImageField"
import { InfoTip } from "../components/InfoTip"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { Switch } from "../components/ui/switch"
import { PRESETS, accentHex } from "../lib/accents"
import { frappeFetch, getCurrentProperty } from "../lib/api"
import { t as translate, useOfferedLanguages, useUILanguage } from "../lib/i18n"
import { cur } from "../lib/money"
import { serverError } from "../lib/resource"
import { useLeaveGuard } from "../lib/useLeaveGuard"
import { cn } from "../lib/utils"
import { inputCls } from "./settings/ModulePage"
import { Labelled, SettingsCard, cardBody } from "./settings/SettingsCard"

type Doc = Record<string, any>
/** `hint` is already translated */
type InputProps = ComponentProps<"input"> & { hint?: ReactNode }
type Line = Record<string, string | null | undefined>

const SECTIONS = ["profile", "amenities", "photos", "policies", "payments", "faq", "seo", "links"]
const CHARGES = ["None", "First Night", "Full Stay"]
/** What an upload on Photos saves with it, without Save Changes. */
const PHOTO_FIELDS = ["logo_url", "hero_image", "brand_accent", "og_image", "gallery"]
/** The two lists, with the columns a line needs before it can be saved. */
const LISTS: Record<string, { columns: string[]; needs: string[] }> = {
  gallery: { columns: ["url", "caption"], needs: ["url"] },
  faqs: { columns: ["question", "answer"], needs: ["question", "answer"] },
}

const isVideo = (u: string) =>
  /\.(mp4|mov|webm|m4v|3gp|avi)$/i.test((u ?? "").trim())

/** The lines with something in them, without the row details Frappe adds. */
const written = (field: string, lines: Line[] | null | undefined): Line[] =>
  (lines ?? [])
    .map((l) => Object.fromEntries(LISTS[field].columns.map((c) => [c, l[c]?.trim() || null])))
    .filter((l) => Object.values(l).some(Boolean))
const complete = (field: string, l: Line) => LISTS[field].needs.every((c) => l[c]?.trim())

const same = (field: string, a: unknown, b: unknown) =>
  LISTS[field]
    ? JSON.stringify(written(field, a as Line[])) === JSON.stringify(written(field, b as Line[]))
    : String(a ?? "") === String(b ?? "")

/** "9:00:00" from the server, as a time box wants it. */
const clock = (v: unknown, unset: string) => (v ? String(v).split(":").slice(0, 2).map((x) => x.padStart(2, "0")).join(":") : unset)

/** The booking page's settings, one section at a time. The Settings menu lists
 *  the sections; what is typed in one stays while another is open, and Save
 *  Changes saves them all. */
export default function BookingEngine() {
  useUILanguage()
  const offered = useOfferedLanguages()
  const property = getCurrentProperty()
  const { section = "profile" } = useParams()

  const [saved, setSaved] = useState<Doc | null>(null)
  const [edits, setEdits] = useState<Doc>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<"idle" | "saved" | string>("idle")
  // an upload ends long after the page was drawn: it reads what is typed now
  const latest = useRef<Doc>({})
  const url = `/api/resource/Property/${encodeURIComponent(property)}`

  const load = useCallback(() => {
    setLoadError(null)
    frappeFetch<{ data: Doc }>(url)
      .then((r) => setSaved(r.data))
      .catch((e) => setLoadError(serverError(e)))
  }, [url])
  useEffect(load, [load])
  // "saved" was about the section it was pressed on; what was refused stays
  useEffect(() => setState((s) => (s === "saved" ? "idle" : s)), [section])

  const changed = useMemo(
    () => (saved ? Object.keys(edits).filter((k) => !same(k, edits[k], saved[k])) : []),
    [edits, saved],
  )
  useLeaveGuard(changed.length > 0, { keeps: "/booking-settings" })

  const title = <PageTitle>{translate("Booking Engine Console")}</PageTitle>
  if (!SECTIONS.includes(section)) return <Navigate to="/booking-settings/profile" replace />
  if (!saved)
    return (
      <>
        {title}
        {loadError
          ? <LoadFailedBanner error={loadError} onRetry={load} />
          : <p className="py-20 text-center text-sm text-zinc-600">{translate("Loading Booking Engine Settings…")}</p>}
      </>
    )

  const doc: Doc = { ...saved, ...edits }

  const put = (next: Doc) => {
    latest.current = next
    setEdits(next)
  }
  const update = (name: string, value: unknown) => {
    setState("idle")
    put({ ...latest.current, [name]: value })
  }
  const lines = (field: string): Line[] => latest.current[field] ?? saved[field] ?? []
  const addLine = (field: string) =>
    update(field, [...lines(field), Object.fromEntries(LISTS[field].columns.map((c) => [c, ""]))])
  const changeLine = (field: string, at: number, patch: Line) =>
    update(field, lines(field).map((l, i) => (i === at ? { ...l, ...patch } : l)))
  const removeLine = (field: string, at: number) =>
    update(field, lines(field).filter((_, i) => i !== at))

  /** Saves only what was changed, so nothing another page saved meanwhile is
   *  put back. A line that is half filled in stays on the page, unsaved. */
  async function save(only?: string[]) {
    const sent = latest.current
    const fields = Object.keys(sent).filter((k) => (!only || only.includes(k)) && !same(k, sent[k], saved![k]))
    setBusy(true)
    setState("idle")
    try {
      const payload = Object.fromEntries(fields.map((k) => [
        k, LISTS[k] ? written(k, sent[k]).filter((l) => complete(k, l)) : sent[k],
      ]))
      const res = await frappeFetch<{ data: Doc }>(url, { method: "PUT", body: JSON.stringify(payload) })
      setSaved(res.data)
      put(Object.fromEntries(Object.entries(latest.current).filter(([k, v]) =>
        !fields.includes(k) || v !== sent[k] || (LISTS[k] && written(k, v).some((l) => !complete(k, l))))))
      setState("saved")
    } catch (e) {
      setState(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const text = (name: string, label: string, { hint, ...input }: InputProps = {}) => {
    return (
      <Labelled label={translate(label)} hint={hint}>
        <input className={inputCls} value={doc[name] ?? ""} onChange={(e) => update(name, e.target.value)} {...input} />
      </Labelled>
    )
  }
  const number = (name: string, label: string, props: InputProps = {}) =>
    text(name, label, {
      type: "number",
      onChange: (e) => update(name, e.target.value === "" ? null : Number(e.target.value)),
      ...props,
    })
  const area = (name: string, label: string, rows: number, placeholder?: string) => (
    <Labelled label={translate(label)}>
      <textarea rows={rows} className={inputCls} placeholder={placeholder}
        value={doc[name] ?? ""} onChange={(e) => update(name, e.target.value)} />
    </Labelled>
  )
  const charge = (name: string, label: string) => (
    <Labelled label={translate(label)}>
      <select className={inputCls} value={doc[name] ?? "First Night"} onChange={(e) => update(name, e.target.value)}>
        {CHARGES.map((o) => <option key={o} value={o}>{translate(o)}</option>)}
      </select>
    </Labelled>
  )
  const picture = (name: string, label: string, hint: string, more: { accept?: string; attach?: boolean } = {}) => (
    <div>
      <span className="mb-1 block text-sm font-medium text-zinc-800">{translate(label)}</span>
      <ImageField
        hint={translate(hint)}
        accept={more.accept}
        value={doc[name] ?? ""}
        attach={more.attach ? { doctype: "Property", docname: property, fieldname: name } : undefined}
        onChange={(v) => update(name, v)}
        onUploaded={more.attach ? () => void save(PHOTO_FIELDS) : undefined}
      />
    </div>
  )

  const live = Boolean(Number(doc.booking_engine_enabled ?? 0))
  const tip = "Customize settings visible on the booking flow."
  const pair = "grid grid-cols-1 gap-4 sm:grid-cols-2"
  const three = "grid grid-cols-1 gap-4 sm:grid-cols-3"
  const languageOffered = offered.some((l) => l.code === (doc.booking_language ?? ""))
  const photos = ((doc.gallery ?? []) as Line[]).filter((g) => g.url?.trim())

  return (
    <div className="space-y-5">
      {title}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <InfoTip label="Booking Engine Console">{translate("Configure your direct-booking page settings.")}</InfoTip>
        <div className="ms-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2.5 text-sm">
            <span className="font-medium text-zinc-800">{translate("Engine Live")}</span>
            <span className="text-xs text-zinc-600" aria-hidden>{live ? translate("On") : translate("Off")}</span>
            <Switch on={live} label="Engine Live" onToggle={() => update("booking_engine_enabled", live ? 0 : 1)} />
          </div>
          <a
            href={saved.page_slug ? `/book?property=${encodeURIComponent(saved.page_slug)}` : "/book"}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
          >
            <Eye className="size-4" aria-hidden />{translate("Preview Page")}
          </a>
        </div>
      </div>

      {section === "profile" && (
        <>
          <SettingsCard id="be-profile" icon={Building2} title="Hotel Profile" tip={tip}>
            <div className={cn(cardBody, "space-y-4")}>
              <div className={pair}>
                {text("property_name", "Property Name")}
                {text("legal_name", "Legal Name")}
              </div>
              {area("showcase_description", "About (Description)", 3)}
              <div className={three}>
                {text("phone", "Phone")}
                {text("email", "Email", { type: "email" })}
                {text("website", "Website")}
              </div>
            </div>
          </SettingsCard>

          <SettingsCard id="be-location" icon={MapPin} tone={1} title="Location & Map">
            <div className={cn(cardBody, "space-y-4")}>
              <div className={pair}>
                {text("address_line", "Address Line")}
                <div className="grid grid-cols-2 gap-4">
                  {text("city", "City")}
                  {text("state", "State")}
                </div>
              </div>
              <div className={three}>
                {text("country", "Country")}
                {text("pincode", "PIN Code")}
                <Labelled label={translate("Category")}>
                  <select className={inputCls} value={doc.star_category ?? ""} onChange={(e) => update("star_category", e.target.value)}>
                    {["", "1 Star", "2 Star", "3 Star", "4 Star", "5 Star", "Boutique", "Homestay"].map((c) => (
                      <option key={c} value={c}>{c ? translate(c) : translate("None")}</option>
                    ))}
                  </select>
                </Labelled>
              </div>
              <div className={pair}>
                {number("latitude", "Latitude", { step: "any" })}
                {number("longitude", "Longitude", { step: "any" })}
              </div>
              {area("driving_directions", "Driving Directions", 2)}
              {doc.latitude && doc.longitude ? (
                <div>
                  <span className="mb-1 block text-sm font-medium text-zinc-800">{translate("Map Preview")}</span>
                  <iframe
                    title={translate("Embedded Location Map")}
                    width="100%"
                    height="220"
                    src={`https://maps.google.com/maps?q=${doc.latitude},${doc.longitude}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                    className="rounded-lg border border-zinc-200"
                  />
                </div>
              ) : null}
            </div>
          </SettingsCard>

          <SettingsCard id="be-reviews" icon={Star} tone={3} title="Reviews">
            <div className={cardBody}>
              <div className={pair}>
                {text("google_reviews_url", "Google Reviews URL")}
                {text("tripadvisor_url", "TripAdvisor URL")}
              </div>
            </div>
          </SettingsCard>
        </>
      )}

      {section === "amenities" && (
        <SettingsCard id="be-amenities" icon={Sparkles} title="Amenities" tip={tip}>
          <div className={cardBody}>
            {area("property_amenities", "Property-level Amenities (one per line)", 8,
              translate("Swimming Pool\nFree Parking\nComplimentary Wi-Fi\nFine-dining Restaurant\nSpa & Wellness"))}
          </div>
        </SettingsCard>
      )}

      {section === "photos" && (
        <>
          <SettingsCard id="be-photos" icon={Image} title="Photos" tip={tip}>
            <div className={cn(cardBody, "space-y-4")}>
              {picture("logo_url", "Logo",
                "Square, 512×512px · PNG or SVG with a transparent background. Shown on the booking page and invoices. Uploads save automatically.",
                { accept: "image/png,image/svg+xml,image/webp", attach: true })}
              {picture("hero_image", "Hero showcase image",
                "1920×1080px (16:9 landscape) · JPG or WebP, under 2 MB. Uploads save automatically.", { attach: true })}
            </div>
          </SettingsCard>

          <SettingsCard id="be-accent" icon={Palette} tone={2} title="Booking page accent">
            <div className={cardBody}>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  aria-label={translate("Accent colour")}
                  className="size-10 cursor-pointer rounded-lg border border-zinc-300 bg-white p-0.5"
                  value={accentHex(doc.brand_accent)}
                  onChange={(e) => update("brand_accent", e.target.value)}
                />
                <input
                  aria-label={translate("Accent colour")}
                  className={cn(inputCls, "!w-32 font-mono")}
                  placeholder="#0f6b54"
                  value={doc.brand_accent ?? ""}
                  onChange={(e) => update("brand_accent", e.target.value)}
                />
                <span className="text-xs text-zinc-600">{translate("or a quick preset:")}</span>
                {PRESETS.map((p) => {
                  const on = accentHex(doc.brand_accent).toLowerCase() === p.hex
                  return (
                    <button
                      key={p.name}
                      type="button"
                      title={translate(p.name)}
                      aria-label={translate(p.name)}
                      aria-pressed={on}
                      className={cn("size-7 rounded-full border-2", on ? "border-zinc-800" : "border-white shadow")}
                      style={{ background: p.hex }}
                      onClick={() => update("brand_accent", p.hex)}
                    />
                  )
                })}
              </div>
              <p className="text-xs text-zinc-600">{translate("Buttons, links and highlights on the guest page take this colour - pick any hex to match the hotel's branding.")}</p>
            </div>
          </SettingsCard>

          <SettingsCard
            id="be-gallery"
            icon={Images}
            tone={1}
            title="Photo & Video Gallery"
            tip="Images 1600×900px (16:9) JPG/WebP, or a video (MP4, up to ~10 MB)"
            action={<Button variant="outline" onClick={() => addLine("gallery")}><Plus className="size-4" aria-hidden />{translate(" Add Photo / Video")}</Button>}
          >
            <div className={cardBody}>
              {!(doc.gallery ?? []).length && <p className="text-zinc-600">{translate("No photos or videos yet.")}</p>}
              {((doc.gallery ?? []) as Line[]).map((photo, i) => (
                <div key={i} className="flex flex-wrap items-start gap-2 max-sm:rounded-lg max-sm:border max-sm:border-zinc-200 max-sm:p-2">
                  <div className="min-w-0 flex-1 max-sm:basis-full">
                    <ImageField
                      hint=""
                      accept="image/*,video/*"
                      placeholder={translate("Upload, or paste an image/video URL")}
                      value={photo.url ?? ""}
                      onChange={(v) => changeLine("gallery", i, { url: v })}
                      onUploaded={() => void save(PHOTO_FIELDS)}
                    />
                  </div>
                  <input
                    className={cn(inputCls, "min-w-0 flex-1 sm:max-w-48")}
                    aria-label={translate("Caption")}
                    placeholder={translate("Caption")}
                    value={photo.caption ?? ""}
                    onChange={(e) => changeLine("gallery", i, { caption: e.target.value })}
                  />
                  <button
                    type="button"
                    aria-label={translate("Remove photo")}
                    title={translate("Remove photo")}
                    onClick={() => removeLine("gallery", i)}
                    className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
              {photos.length > 0 && (
                <div className="flex gap-3 overflow-x-auto pt-2">
                  {photos.map((g, i) => (
                    <div key={i} className="size-20 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
                      {isVideo(g.url!)
                        ? <video src={g.url!} muted playsInline controls className="size-full object-cover" />
                        : <img src={g.url!} alt={g.caption ?? ""} className="size-full object-cover" />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SettingsCard>
        </>
      )}

      {section === "policies" && (
        <SettingsCard id="be-policies" icon={ScrollText} title="Policies" tip={tip}>
          <div className={cardBody}>
            <div className={pair}>
              {text("checkin_time", "Check-in Time", { type: "time", value: clock(doc.checkin_time, "14:00") })}
              {text("checkout_time", "Check-out Time", { type: "time", value: clock(doc.checkout_time, "11:00") })}
              {number("free_cancel_days", "Free cancellation window (days before arrival)", { min: 0 })}
              {charge("cancellation_fee", "Late cancellation fee basis")}
              {charge("no_show_charge", "No-show charge basis")}
              {number("deposit_pct", "Deposit expected (%)", { min: 0, max: 100 })}
            </div>
          </div>
          <div className={cn(cardBody, "space-y-4")}>
            {area("house_rules", "House Rules", 2, translate("No loud music after 10 PM. Swimming pool requires proper swimwear."))}
            {area("pets_policy", "Pets Policy", 2, translate("Pets allowed on request. Charges may apply."))}
            {area("children_policy", "Children & Occupancy Policy", 2, translate("Children under 5 stay free using existing beds."))}
            {area("extra_bed_policy", "Extra Bed Policy", 2,
              translate("Extra bed available for select rooms at {v0}1,000 per night.", { v0: String(cur()) }))}
          </div>
        </SettingsCard>
      )}

      {section === "payments" && (
        <SettingsCard id="be-payments" icon={CreditCard} title="Payments" tip={tip}>
          <div className={cn(cardBody, "space-y-4")}>
            <p className="text-zinc-600">{translate("What guests pay online when booking on your public page. Existing bookings keep the terms they were made under - a change here only affects new bookings.")}</p>
            <div className={pair}>
              <Labelled label={translate("Collect on booking")}>
                <select className={inputCls} value={doc.booking_payment_mode ?? "Pay at hotel"}
                  onChange={(e) => update("booking_payment_mode", e.target.value)}>
                  {["Pay at hotel", "Advance percent", "Registration fee", "Full online"].map((o) => (
                    <option key={o} value={o}>{translate(o)}</option>
                  ))}
                </select>
              </Labelled>
              {doc.booking_payment_mode === "Advance percent" &&
                number("advance_percent", "Advance percentage", {
                  min: 0, max: 100, hint: translate("Collected upfront; the rest is paid at the hotel."),
                })}
              {doc.booking_payment_mode === "Registration fee" && (
                <Labelled label={`${translate("Registration fee (")}${cur()})`}>
                  <input type="number" min={0} className={inputCls} value={doc.registration_fee ?? ""}
                    onChange={(e) => update("registration_fee", e.target.value === "" ? null : Number(e.target.value))} />
                </Labelled>
              )}
            </div>
            <p className="flex items-start gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs leading-relaxed text-zinc-700">
              <Info className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
              {translate("Online collection uses the payment gateway set under Settings → Payments, where your country offers one (India: Razorpay or Cashfree). Until a gateway is connected, the advance is recorded as due and settled at the desk.")}
            </p>
          </div>
        </SettingsCard>
      )}

      {section === "faq" && (
        <SettingsCard
          id="be-faq"
          icon={CircleHelp}
          title="FAQ Directory"
          tip={tip}
          action={<Button variant="outline" onClick={() => addLine("faqs")}><Plus className="size-4" aria-hidden />{translate(" Add FAQ")}</Button>}
        >
          {!(doc.faqs ?? []).length && <p className={cn(cardBody, "text-zinc-600")}>{translate("No questions yet.")}</p>}
          {((doc.faqs ?? []) as Line[]).map((faq, i) => (
            <div key={i} className="flex items-start gap-3 px-5 py-4">
              <div className="min-w-0 flex-1 space-y-3">
                <Labelled label={translate("Question")}>
                  <input className={inputCls} placeholder={translate("What is check-in time?")}
                    value={faq.question ?? ""} onChange={(e) => changeLine("faqs", i, { question: e.target.value })} />
                </Labelled>
                <Labelled label={translate("Answer")}>
                  <textarea rows={2} className={inputCls}
                    placeholder={translate("Standard check-in is at 2:00 PM, and checkout is 11:00 AM.")}
                    value={faq.answer ?? ""} onChange={(e) => changeLine("faqs", i, { answer: e.target.value })} />
                </Labelled>
              </div>
              <button
                type="button"
                aria-label={translate("Delete FAQ")}
                title={translate("Delete FAQ")}
                onClick={() => removeLine("faqs", i)}
                className="mt-6 rounded-lg p-2 text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
          ))}
        </SettingsCard>
      )}

      {section === "seo" && (
        <SettingsCard id="be-seo" icon={Search} title="SEO" tip={tip}>
          <div className={cn(cardBody, "space-y-4")}>
            {text("meta_title", "Meta Title", { placeholder: translate("Grand Kamra Palace | Luxury Stay in Udaipur") })}
            {area("meta_description", "Meta Description", 3,
              translate("Book directly for best rates at Grand Kamra Palace, Udaipur. Located right on Lake Pichola with luxury amenities, rooftop pool, and five-star dine-in options."))}
            <Labelled
              label={translate("Booking engine language")}
              hint={
                <>
                  {doc.booking_language && !languageOffered && (
                    <span className="mb-1 block text-amber-800">{translate("This property's booking language is switched off, so guests follow their browser until you pick another.")}</span>
                  )}
                  {translate("What guests see first on the booking page and self check-in. They can still switch. Your own screen language does not change.")}
                </>
              }
            >
              <select className={inputCls} value={languageOffered ? (doc.booking_language ?? "") : ""}
                onChange={(e) => update("booking_language", e.target.value)}>
                <option value="">{translate("Guest's browser language")}</option>
                {offered.map((l) => <option key={l.code} value={l.code}>{l.nativeLabel}</option>)}
              </select>
            </Labelled>
            <div className={pair}>
              {picture("og_image", "OG image (share card)",
                "Exactly 1200×630px · JPG or PNG. What WhatsApp, Google and social previews show.")}
              {text("page_slug", "Page Slug Prefix", {
                placeholder: translate("e.g. grand-kamra-palace"),
                hint: translate("Used when several properties share one site: guests reach this property at /book?property=your-slug or /stay/your-slug. Room types have their own /stay/listing-slug."),
              })}
            </div>
          </div>
          <div className={cardBody}>
            <p className="text-xs text-zinc-600">{translate("Visit and booking tracking. Guests are asked to accept before either tracker loads. Leave blank to turn it off.")}</p>
            <div className={pair}>
              {text("ga4_measurement_id", "GA4 measurement ID", { placeholder: translate("e.g. G-XXXXXXXXXX") })}
              {text("meta_pixel_id", "Meta Pixel ID", { placeholder: translate("e.g. 123456789012345") })}
            </div>
          </div>
        </SettingsCard>
      )}

      {section === "links" && <BookingLinks property={property} slug={saved.page_slug} />}

      {/* Booking links has nothing of its own to save */}
      {(section !== "links" || changed.length > 0 || state !== "idle") && (
        <div className="sticky bottom-4 z-30 flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
          <span role="status" className="min-w-0 flex-1 text-sm text-zinc-700">
            {state === "saved" ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                <CircleCheck className="size-4" aria-hidden />{translate("Settings Saved Successfully")}
              </span>
            ) : state !== "idle" ? (
              <span className="font-medium text-rose-700">{translate(state)}</span>
            ) : changed.length === 1 ? (
              translate("1 unsaved change")
            ) : changed.length ? (
              translate("{n} unsaved changes", { n: changed.length })
            ) : null}
          </span>
          <Button disabled={busy || !changed.length} onClick={() => void save()}>
            {busy ? translate("Saving…") : translate("Save Changes")}
          </Button>
        </div>
      )}
    </div>
  )
}
