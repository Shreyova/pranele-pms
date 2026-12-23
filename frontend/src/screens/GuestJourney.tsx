import { useCallback, useEffect, useState, type ReactNode } from "react"
import {
  Ban,
  BedDouble,
  Bot,
  CalendarPlus,
  Download,
  LogIn,
  LogOut,
  Merge,
  Moon,
  ShieldCheck,
  ShieldOff,
  Star,
  Tags,
  Wallet,
  XCircle,
} from "lucide-react"
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom"
import { call, getCurrentProperty, guestSearch, setGuestBlacklist, type GuestHit } from "../lib/api"
import { useAuth } from "../lib/auth"
import { serverError, updateResource } from "../lib/resource"
import type { ShellContext } from "../AppShell"
import DayCard from "../components/DayCard"
import EditableNationality from "../components/EditableNationality"
import GuestDocuments, { GuestAvatar, type GuestDocs } from "../components/GuestDocuments"
import { LoyaltyPoints } from "../components/DeskExtras"
import TaxExemptControl from "../components/TaxExemptControl"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageBack } from "../components/ui/page-title"
import { Switch } from "../components/ui/switch"
import { cn } from "../lib/utils"
import { cur, fmtAmount } from "../lib/money"
import { t as translate, tn, useUILanguage } from "../lib/i18n"
import { pushDone } from "../lib/notifications"
import { shortDay } from "../lib/shortDay"
import { todayPlus } from "../lib/stay"
import { stayNights } from "../lib/stayNights"

/** Guest profile hub - the person is the center, stays hang off them.
 * Everything the desk needs when a returning guest calls: history at a
 * glance (the stay strip), what's coming up, and the profile actions
 * (book, merge duplicates, anonymize). */

interface ResRow {
  name: string
  status: string
  source: string
  channel: string | null
  room: string | null
  room_type: string | null
  room_number: string | null
  room_type_name: string | null
  check_in_date: string
  check_out_date: string
  nights: number
  amount_after_tax: number
  company: string | null
}

interface Journey {
  guest: {
    name: string
    full_name: string
    phone: string | null
    email: string | null
    vip: 0 | 1
    nationality: string | null
    id_type: string | null
    id_number: string | null
    id_place_of_issue: string | null
    id_issue_date: string | null
    id_expiry_date: string | null
    blacklisted: 0 | 1
    blacklist_reason: string | null
    tax_exempt: 0 | 1
    tax_exempt_reason: string | null
    marketing_consent: 0 | 1
    marketing_consent_date: string | null
    marketing_consent_source: string | null
    address: string
    notes: string | null
  }
  stats: {
    bookings: number
    stays: number
    nights: number
    lifetime_value: number
    first_seen: string
  }
  documents: GuestDocs
  reservations: ResRow[]
  timeline: {
    ts: string
    type: "booking" | "check_in" | "check_out" | "cancelled" | "agent"
    title: string
    detail: string
    amount?: number
    channel?: string
    reference?: string
  }[]
}

const eventIcon = {
  booking: CalendarPlus,
  check_in: LogIn,
  check_out: LogOut,
  cancelled: XCircle,
  agent: Bot,
}

const eventTone = {
  booking: "bg-brand-50 text-brand-700 border-brand-100",
  check_in: "bg-emerald-50 text-emerald-700 border-emerald-100",
  check_out: "bg-zinc-100 text-zinc-600 border-zinc-200",
  cancelled: "bg-rose-50 text-rose-600 border-rose-100",
  agent: "bg-indigo-50 text-indigo-700 border-indigo-100",
}

const stripTone: Record<string, string> = {
  Confirmed: "bg-brand-600",
  "Checked In": "bg-emerald-500",
  "Checked Out": "bg-sky-400",
  Cancelled: "bg-rose-300",
  "No Show": "bg-rose-300",
}

const swatch = (status: string) => stripTone[status] ?? "bg-zinc-300"
const nightsOf = (r: ResRow) => stayNights(r.nights || 0, translate, tn)
const datesOf = (r: ResRow) => `${shortDay(r.check_in_date)} → ${shortDay(r.check_out_date)}`
const money = (n: number) => `${cur()}${fmtAmount(n)}`

/** Every stay as one block, width ∝ nights - a guest's whole relationship
 * with the hotel readable in half a second. */
function StayStrip({ rows }: { rows: ResRow[] }) {
  useUILanguage()
  const ordered = [...rows].sort((a, b) =>
    a.check_in_date.localeCompare(b.check_in_date),
  )
  const legend = [
    { tone: "bg-brand-600", label: translate("upcoming") },
    { tone: "bg-emerald-500", label: translate("in-house") },
    { tone: "bg-sky-400", label: translate("stayed") },
    { tone: "bg-rose-300", label: translate("cancelled") },
  ]
  return (
    <div>
      <div className="flex h-2 items-stretch gap-[3px]" aria-hidden>
        {ordered.map((r) => (
          <span
            key={r.name}
            title={`${datesOf(r)} · ${translate(r.status)} · ${money(r.amount_after_tax)}`}
            className={cn("rounded-sm", swatch(r.status))}
            style={{ flexGrow: Math.max(1, r.nights || 1), flexBasis: 8 }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
        {legend.map((l) => (
          <span key={l.tone} className="inline-flex items-center gap-1">
            <span className={cn("size-2 rounded-sm", l.tone)} aria-hidden />{l.label}
          </span>
        ))}
      </div>
    </div>
  )
}

/** The guest's bookings, the newest first. A click opens the booking. */
function Stays({ rows, rental }: { rows: ResRow[]; rental: boolean }) {
  useUILanguage()
  const today = todayPlus(0)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{translate("Stays")}</CardTitle>
        <span className="text-xs text-zinc-500">{translate("newest first")}</span>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="py-2 text-sm text-zinc-500">{translate("No stays yet.")}</p>
        ) : (
          <>
            <StayStrip rows={rows} />
            <ul className="mt-3 divide-y divide-zinc-100">
              {rows.map((r) => (
                <li key={r.name} className="relative flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2.5 text-sm hover:bg-zinc-50">
                  <span className={cn("size-2.5 shrink-0 rounded-sm", swatch(r.status))} aria-hidden />
                  <div className="min-w-0 flex-1 basis-56">
                    {/* the link covers the row, so all of it opens the booking */}
                    <Link to={`/reservations?open=${encodeURIComponent(r.name)}`}
                      title={translate("Open {v0}", { v0: r.name })}
                      className="font-medium text-zinc-900 after:absolute after:inset-0">
                      {datesOf(r)} · {translate(r.status)} · <span className="tabular-nums">{money(r.amount_after_tax)}</span>
                    </Link>
                    <div className="text-xs text-zinc-500">
                      {[
                        r.room_type_name && (rental ? translate("Unit type: {type}", { type: r.room_type_name }) : r.room_type_name),
                        r.room_number && (rental ? translate("Unit {v0}", { v0: r.room_number }) : translate("Room {v0}", { v0: r.room_number })),
                        nightsOf(r),
                      ].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  {r.company ? <Badge tone="zinc">{r.company}</Badge> : null}
                  {r.status === "Confirmed" && r.check_in_date >= today ? (
                    <Link to={`/grc/${encodeURIComponent(r.name)}`} className="relative z-10 text-xs font-medium text-brand-700 hover:underline">
                      {translate("Registration card")}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function MergePanel(props: {
  survivor: string
  survivorName: string
  onDone: () => void
  onCancel: () => void
}) {
  useUILanguage()
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<GuestHit[]>([])
  const [picked, setPicked] = useState<GuestHit | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (picked || q.trim().length < 2) {
      setHits([])
      return
    }
    const t = setTimeout(
      () =>
        guestSearch(q)
          .then((r) => setHits(r.filter((h) => h.name !== props.survivor)))
          .catch(() => setHits([])),
      250,
    )
    return () => clearTimeout(t)
  }, [q, picked, props.survivor])

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <p className="text-sm font-medium">{translate("Merge a duplicate into this profile")}</p>
      <p className="mb-2 mt-0.5 text-xs text-zinc-500">{translate("The duplicate's stays, bills and tickets move to")}{" "}
        <span className="font-medium">{props.survivorName}</span>{translate(", then the duplicate is deleted. This can't be undone.")}</p>
      <div className="relative max-w-sm">
        <input
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
          placeholder={translate("Find the duplicate by name or phone")}
          value={picked ? picked.full_name : q}
          onChange={(e) => {
            setPicked(null)
            setQ(e.target.value)
          }}
        />
        {hits.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg">
            {hits.map((h) => (
              <li key={h.name}>
                <button
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-zinc-50"
                  onClick={() => setPicked(h)}
                >
                  <span className="font-medium">{h.full_name}</span>
                  <span className="ml-auto text-xs text-zinc-400">
                    {h.phone ? `${h.phone} · ` : ""}
                    {tn(h.stays, "{n} stay", "{n} stays")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button
          disabled={!picked || busy}
          onClick={async () => {
            if (!picked) return
            setBusy(true)
            setError(null)
            try {
              await call("kamra.api.merge_guests", {
                source: picked.name,
                target: props.survivor,
              })
              pushDone(translate("{name} merged into this profile", { name: picked.full_name }))
              props.onDone()
            } catch (e) {
              setError(serverError(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy
            ? translate("Merging…")
            : picked
              ? translate("Merge {v0} into this profile", { v0: String(picked.full_name) })
              : translate("Merge")}
        </Button>
        <Button variant="outline" disabled={busy} onClick={props.onCancel}>{translate("Cancel")}</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">{translate(error)}</p>}
    </div>
  )
}

/** Who may merge, blacklist, erase or export a guest; the server checks it
 *  again (Guest: configure). */
const ADMIN_ROLES = ["Hotel Admin", "System Manager", "Administrator"]

/** Blacklist / lift the blacklist. A reason is required both ways and goes
 *  to the activity log. */
function BlacklistControl(props: {
  guest: string
  blacklisted: boolean
  onDone: () => void
}) {
  useUILanguage()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const adding = !props.blacklisted

  async function save() {
    setBusy(true)
    setErr(null)
    try {
      await setGuestBlacklist(props.guest, adding, reason.trim())
      pushDone(adding ? translate("Guest blacklisted") : translate("Removed from the blacklist"))
      setOpen(false)
      setReason("")
      props.onDone()
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  if (!open)
    return (
      <div>
        <Button
          variant="outline"
          className={cn(adding && "text-rose-600")}
          onClick={() => setOpen(true)}
        >
          {adding ? (
            <Ban className="size-4" aria-hidden />
          ) : (
            <ShieldCheck className="size-4" aria-hidden />
          )}
          {adding ? translate("Blacklist guest") : translate("Remove from blacklist")}
        </Button>
        <p className="mt-1.5 text-xs text-zinc-400">
          {adding
            ? translate("Blocks new bookings for this guest until a Hotel Admin lifts it.")
            : translate("New bookings for this guest will be allowed again.")}
        </p>
      </div>
    )

  return (
    <div className="space-y-2 rounded-lg border border-zinc-200 p-3">
      <label className="block text-sm font-medium text-zinc-700">
        {adding ? translate("Why is this guest being blacklisted?") : translate("Why is the blacklist being lifted?")}
      </label>
      <textarea
        className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
        rows={2}
        value={reason}
        autoFocus
        onChange={(e) => setReason(e.target.value)}
        placeholder={translate("Reason (required)")}
      />
      {err && <p className="text-sm text-rose-600">{translate(err)}</p>}
      <div className="flex gap-2">
        <Button
          className={cn(adding && "bg-rose-600 hover:bg-rose-700")}
          disabled={busy || !reason.trim()}
          onClick={save}
        >
          {busy ? translate("Saving…") : adding ? translate("Blacklist") : translate("Remove from blacklist")}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setOpen(false)
            setReason("")
            setErr(null)
          }}
        >{translate("Cancel")}</Button>
      </div>
    </div>
  )
}

const label = "mb-1 block text-xs font-medium text-zinc-500"

/** Notes on the guest, saved when the person leaves the box. */
function Notes({ guest, value, onSaved }: { guest: string; value: string; onSaved: () => void }) {
  useUILanguage()
  const [text, setText] = useState(value)
  const [saved, setSaved] = useState(value)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function save() {
    if (text === saved) return
    setBusy(true)
    try {
      await updateResource("Guest", guest, { guest_notes: text })
      setSaved(text)
      setError("")
      pushDone(translate("Notes saved"))
      onSaved()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <label className="block">
        <span className={label}>{translate("Notes")}</span>
        <textarea
          className="min-h-24 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
          placeholder={translate("Allergies, room preferences, how they take their chai…")}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => void save()}
        />
      </label>
      {error ? (
        <p role="alert" className="mt-1 text-sm text-rose-600">
          {translate(error)}{" "}
          <button type="button" className="font-semibold hover:underline" onClick={() => void save()}>{translate("Try again")}</button>
        </p>
      ) : (
        <p className="mt-1 text-xs text-zinc-500">
          {busy ? translate("Saving…") : translate("Saved when you leave the box.")}
        </p>
      )}
    </div>
  )
}

function Toggle({ text, note, on, disabled, onToggle }: {
  text: string; note?: string; on: boolean; disabled: boolean; onToggle: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="text-sm font-medium text-zinc-700">{text}</div>
        {note ? <p className="mt-0.5 text-xs text-zinc-500">{note}</p> : null}
      </div>
      <Switch on={on} onToggle={onToggle} disabled={disabled} label={text} />
    </div>
  )
}

const Tag = ({ tone, children }: { tone: string; children: ReactNode }) => (
  <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>{children}</span>
)

export default function GuestJourney() {
  const { name } = useParams()
  // another guest is another page: nothing half-typed carries over
  return <Profile key={name} name={name ?? ""} />
}

function Profile({ name }: { name: string }) {
  useUILanguage()
  const navigate = useNavigate()
  const { canBook, openBooking, mode } = useOutletContext<ShellContext>()
  const { allowed } = useAuth()
  const canEdit = allowed("Guest", "write", ["Front Desk", "Hotel Admin", "System Manager"])
  const isAdmin = allowed("Guest", "configure", ADMIN_ROLES)
  const [data, setData] = useState<Journey | null>(null)
  const [failed, setFailed] = useState("")
  const [error, setError] = useState("")
  const [merging, setMerging] = useState(false)
  const [confirmAnon, setConfirmAnon] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    call<Journey>("kamra.api.guest_journey", { guest: name }).then(
      (d) => {
        setData(d)
        setFailed("")
      },
      (e) => setFailed(serverError(e)),
    )
  }, [name])

  useEffect(load, [load])

  const back = <PageBack to="/guests">{translate("All guests")}</PageBack>
  if (!data)
    return (
      <>
        {back}
        {failed ? <LoadFailedBanner error={failed} onRetry={load} /> : (
          <div className="space-y-4" role="status" aria-label={translate("Loading…")}>
            {["h-14", "h-24", "h-64"].map((h) => <div key={h} className={cn("animate-pulse rounded-xl bg-zinc-100", h)} />)}
          </div>
        )}
      </>
    )

  const { guest, stats, timeline, reservations } = data
  const byName = new Map(reservations.map((r) => [r.name, r]))
  const perNight = stats.nights ? stats.lifetime_value / stats.nights : 0
  // when and how marketing consent last changed (source names are translated)
  const consentWhen = guest.marketing_consent_date
    ? { v0: shortDay(guest.marketing_consent_date), v1: translate(guest.marketing_consent_source ?? "Desk") }
    : null

  /** One action on the profile: says what was done, or why it was not. */
  async function act(what: () => Promise<unknown>, done: string) {
    setBusy(true)
    setError("")
    try {
      await what()
      pushDone(done)
      return true
    } catch (e) {
      setError(serverError(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function exportData() {
    const all = await call<Record<string, unknown>>("kamra.privacy.export_guest_data", { guest: guest.name })
    const url = URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: "application/json" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `guest-data-${guest.name}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="@container space-y-4">
      {back}

      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <GuestAvatar guestId={guest.name} has={!!data.documents?.photo} initial={guest.full_name?.slice(0, 1) ?? "G"} />
        <div className="min-w-0 flex-1 basis-56">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-zinc-900">
            {guest.full_name}
            {guest.vip ? (
              <Tag tone="bg-amber-100 text-amber-800 dark:bg-amber-400/20"><Star className="size-3 fill-current" aria-hidden />{translate("VIP")}</Tag>
            ) : null}
            {guest.blacklisted ? <Tag tone="bg-rose-100 text-rose-700">{translate("Blacklisted")}</Tag> : null}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            {[guest.phone, guest.email].filter(Boolean).join(" · ") || translate("No phone or email")}
          </p>
          {guest.address ? <p className="text-xs text-zinc-500">{guest.address}</p> : null}
        </div>
        {canBook ? (
          <Button
            onClick={() =>
              openBooking({
                guest: guest.name,
                guest_name: guest.full_name,
                phone: guest.phone ?? undefined,
                stays: stats.stays,
              })
            }
          >
            <CalendarPlus className="size-4" aria-hidden />{translate("Book a stay")}
          </Button>
        ) : null}
      </header>

      {guest.blacklisted && guest.blacklist_reason ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{guest.blacklist_reason}</p>
      ) : null}
      {failed ? <LoadFailedBanner error={failed} onRetry={load} /> : null}
      {error ? (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{translate(error)}</p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        <DayCard tint="bg-violet-50 dark:bg-violet-500/15" icon={<BedDouble className="size-4" aria-hidden />} label={translate("Stays")} value={stats.stays} />
        <DayCard tint="bg-sky-50" icon={<Moon className="size-4" aria-hidden />} label={translate("Nights")} value={stats.nights} />
        <DayCard tint="bg-emerald-50" icon={<Wallet className="size-4" aria-hidden />} label={translate("Lifetime {cur}", { cur: cur() })} value={fmtAmount(stats.lifetime_value)} />
        <DayCard tint="bg-amber-50" icon={<Tags className="size-4" aria-hidden />} label={translate("Per night")} value={money(perNight)} />
      </div>

      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-4">
          <Stays rows={reservations} rental={mode === "rental"} />

          <Card>
            <CardHeader>
              <CardTitle>{translate("Journey")}</CardTitle>
              <span className="text-xs text-zinc-500">
                {tn(timeline.length, "{n} event · newest first", "{n} events · newest first")}
              </span>
            </CardHeader>
            <CardContent>
              {timeline.length === 0 ? (
                <p className="py-2 text-sm text-zinc-500">{translate("No activity yet - their story starts with the first booking.")}</p>
              ) : (
                <ol className="relative ms-3 space-y-5 border-s border-zinc-200 pb-1">
                  {timeline.map((e, i) => {
                    const Icon = eventIcon[e.type]
                    const stay = e.reference ? byName.get(e.reference) : undefined
                    const detail = e.type === "booking" && stay
                      ? [datesOf(stay), translate("via {source}", { source: translate(stay.channel || stay.source) }), stay.company].filter(Boolean).join(" · ")
                      : e.detail
                    return (
                      <li key={i} className="relative ps-8">
                        <span
                          className={cn(
                            "absolute -start-[13px] top-0 flex size-[26px] items-center justify-center rounded-full border",
                            eventTone[e.type],
                          )}
                        >
                          <Icon className="size-3.5" aria-hidden />
                        </span>
                        <div className="flex flex-wrap items-baseline gap-x-3">
                          {e.reference && e.type !== "agent" ? (
                            <Link
                              to={`/reservations?open=${encodeURIComponent(e.reference)}`}
                              className="text-sm font-medium text-brand-700 hover:underline"
                              title={translate("Open {v0}", { v0: String(e.reference) })}
                            >
                              {translate(e.title)}
                            </Link>
                          ) : (
                            <span className="text-sm font-medium">{translate(e.title)}</span>
                          )}
                          {e.amount ? <span className="text-sm tabular-nums text-zinc-500">{money(e.amount)}</span> : null}
                          {e.channel && <Badge tone="indigo">{e.channel}</Badge>}
                          <span className="ms-auto text-xs tabular-nums text-zinc-500">
                            {shortDay(e.ts)}, {e.ts.slice(11, 16)}
                          </span>
                        </div>
                        {detail ? <p className="mt-0.5 text-sm text-zinc-500">{detail}</p> : null}
                      </li>
                    )
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {/* key on the saved values so the form resets after a save */}
          <GuestDocuments
            key={`${guest.id_type}|${guest.id_number}|${guest.id_place_of_issue}|${guest.id_issue_date}|${guest.id_expiry_date}`}
            guestId={guest.name} docs={data.documents} onSaved={load} />

          <Card>
            <CardHeader>
              <CardTitle>{translate("Notes & preferences")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Notes guest={guest.name} value={guest.notes ?? ""} onSaved={load} />
              <div className="text-sm">
                <span className={label}>{translate("Nationality")}</span>
                <EditableNationality
                  guestId={guest.name}
                  value={guest.nationality}
                  onSaved={(nationality) =>
                    setData((d) =>
                      d ? { ...d, guest: { ...d.guest, nationality } } : d,
                    )
                  }
                />
              </div>
              <Toggle
                text={translate("VIP")}
                note={translate("Shows a star beside the name on every screen.")}
                on={Boolean(guest.vip)}
                disabled={busy || !canEdit}
                onToggle={async () => {
                  const vip = guest.vip ? 0 : 1
                  if (await act(() => updateResource("Guest", guest.name, { vip }),
                    vip ? translate("Marked as VIP") : translate("VIP removed"))) load()
                }}
              />
              <Toggle
                text={translate("Offers on WhatsApp")}
                note={!consentWhen
                  ? translate("Not opted in. Booking and stay messages are not affected.")
                  : guest.marketing_consent
                    ? translate("Opted in on {v0} ({v1})", consentWhen)
                    : translate("Opted out on {v0} ({v1})", consentWhen)}
                on={Boolean(guest.marketing_consent)}
                disabled={busy || !canEdit}
                onToggle={async () => {
                  const consent = guest.marketing_consent ? 0 : 1
                  if (await act(() => call("kamra.privacy.update_marketing_consent", { guest: guest.name, consent }),
                    consent ? translate("Opted in to offers") : translate("Opted out of offers"))) load()
                }}
              />
              <LoyaltyPoints property={getCurrentProperty()} guest={guest.name} />
              <TaxExemptControl
                doctype="Guest"
                name={guest.name}
                exempt={Boolean(guest.tax_exempt)}
                reason={guest.tax_exempt_reason}
                onDone={load}
              />
            </CardContent>
          </Card>

          {isAdmin ? (
            <Card className="border-rose-200">
              <CardHeader>
                <CardTitle>{translate("Danger zone")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {merging ? (
                  <MergePanel
                    survivor={guest.name}
                    survivorName={guest.full_name}
                    onCancel={() => setMerging(false)}
                    onDone={() => {
                      setMerging(false)
                      load()
                    }}
                  />
                ) : (
                  <Button variant="outline" onClick={() => setMerging(true)}>
                    <Merge className="size-4" aria-hidden />{translate("Merge a duplicate")}
                  </Button>
                )}
                <BlacklistControl guest={guest.name} blacklisted={Boolean(guest.blacklisted)} onDone={load} />
                <div>
                  <Button
                    variant="outline"
                    className={cn("text-rose-600", confirmAnon && "ring-2 ring-rose-300")}
                    disabled={busy}
                    onBlur={() => setConfirmAnon(false)}
                    onClick={async () => {
                      if (!confirmAnon) {
                        setConfirmAnon(true)
                        return
                      }
                      if (await act(() => call("kamra.api.anonymize_guest", { guest: guest.name }), translate("Identity erased")))
                        navigate("/guests")
                    }}
                  >
                    <ShieldOff className="size-4" aria-hidden />
                    {confirmAnon
                      ? translate("Confirm - erase identity forever")
                      : translate("Anonymize profile")}
                  </Button>
                  <p className="mt-1.5 text-xs text-zinc-500">{translate("Erases name, contact, ID photos, signatures, messages and change history; stays and bills stay on the books. For data-erasure requests.")}</p>
                </div>
                <div>
                  <Button variant="outline" disabled={busy} onClick={() => void act(exportData, translate("Guest data downloaded"))}>
                    <Download className="size-4" aria-hidden />{translate("Export guest data")}
                  </Button>
                  <p className="mt-1.5 text-xs text-zinc-500">{translate("Everything held about this guest, for a data-access request.")}</p>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  )
}
