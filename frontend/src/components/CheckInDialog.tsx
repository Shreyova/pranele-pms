import { useCallback, useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react"
import {
  Check,
  ChevronDown,
  CircleCheck,
  KeyRound,
  Loader2,
  MessageCircle,
  Printer,
  Star,
  Wifi,
} from "lucide-react"
import { amendStayPreview, call, newIdempotencyKey, type RepricePreview } from "../lib/api"
import { serverError } from "../lib/resource"
import { toFullPath } from "../lib/routing"
import { fmtMoney, sellsAlcohol, useLocale } from "../lib/money"
import { useCashierAuth } from "../lib/cashierAuth"
import { cardArgs, cardProblem, isCard } from "../lib/cardNetwork"
import { uiDateLocale, useT, t as translateUI, useUILanguage } from "../lib/i18n"
import { pushDone } from "../lib/notifications"
import { useRental } from "../lib/rental"
import { isMaskedContact } from "../lib/phone"
import { arrivalTime } from "../lib/timeChoices"
import { cn } from "../lib/utils"
import { Button } from "./ui/button"
import { Badge } from "./ui/badge"
import { Sheet } from "./ui/sheet"
import { IdDocumentField } from "./IdDocumentField"
import CheckInGuests, { type GuestOccupant } from "./CheckInGuests"
import NationalityList from "./NationalityList"
import OtaAccountOffer, { type OtaOffer } from "./OtaAccountOffer"
import { normalizeNationality } from "../lib/nationalities"
import { ROOM_STEP, guestPays, holdsCheckIn, settled, sheetParts, takingNow } from "../lib/checkinSheet"
import { stayDates } from "./EnquiryClashWarning"
import type { IdRead } from "./IdScan"
import { CardNetworkPicker } from "./CardNetworkPicker"
import { SignaturePad } from "./SignaturePad"
import DepositPanel, { type DepositState } from "./DepositPanel"
import SecurityDepositPanel, { type SecurityDepositState } from "./SecurityDepositPanel"
import RoomChangeDialog from "./RoomChangeDialog"
import TillCard, { type TillState } from "./TillCard"
import { StepFlowFooter } from "./StepFlow"
import { HK_TONE } from "../lib/hkTone"


/* Check-in on one sheet: the guest, the room and the payment, then every
   other step (Settings > Front desk > Check-in steps) under More, in the
   property's order. One button at the bottom saves them all, takes the
   payment and checks the guest in. A section with nothing left to do starts
   folded to one line. Only the room blocks check-in; the rest can be
   finished later. */

type StepState = "done" | "skipped" | "todo" | "blocked"

interface Step {
  step_key: string
  step_type: string
  title: string
  instruction: string
  prompt_to_guest: string
  is_blocking: 0 | 1
  relevant: 0 | 1
  state: StepState
  done_by?: string | null
  done_at?: string | null
}

interface Room {
  name: string
  room_number: string
  housekeeping_status: string
  /** when its open cleaning is due, while it is not ready */
  ready_by: string | null
}

interface Flow {
  reservation: {
    name: string
    status: string
    guest: string | null
    guest_name: string
    room_type: string
    check_in_date: string
    check_out_date: string
    nights: number
    adults: number
    children: number
    vip: 0 | 1
    blacklisted?: 0 | 1
    blacklist_reason?: string
    source: string
    special_requests: string
  }
  guest: {
    name: string | null
    full_name: string
    phone: string | null
    email: string | null
    nationality: string | null
    id_type: string | null
    id_number: string | null
    id_on_file: boolean
    /** what the profile already holds: warnings for the desk, never a block */
    id_status: "none" | "valid" | "expiring" | "expired"
    id_expiry_date: string | null
    id_used_count: number
    address: string
    has_photo: boolean
    gender: string | null
    date_of_birth: string | null
    /** age on this stay: typed at the desk, else from the date of birth */
    age: number | null
    /** nationality is not the property country's own: record the visa / entry doc */
    foreign: boolean
    home_nationality: string[]
    visa_type: string | null
    visa_number: string | null
    visa_expiry_date: string | null
    visa_status: "none" | "valid" | "expiring" | "expired"
    visa_on_file: boolean
    /** false under Verify & Discard — profile uploads of ID/visa photos are refused */
    keeps_id_images: boolean
  }
  vocabulary: {
    id_types: string[]
    visa_types: string[]
    visa_section: string
    visa_hint: string
    visa_number_label: string
    visa_photo_label: string
  }
  steps: Step[]
  /** Hard blockers only (room). */
  missing_required: string[]
  /** Soft-required steps still open — warn, allow check-in, backfill later. */
  pending_backfill: { step: string; title: string; tip: string }[]
  rooms: Room[]
  /** booked to arrive after today: check-in moves the arrival to this date */
  early_arrival_to: string | null
  /** the night audit is overdue: a supervisor approves the check-in */
  audit_block: {
    business_date: string
    can_approve: boolean
    approvers: { user: string; full_name: string }[]
  } | null
  /** a blacklisted guest: a Hotel Admin approves the stay, with a reason */
  blacklist_block: { approved_by: string | null; can_approve: boolean } | null
  request_presets: { key: string; label: string; priced?: boolean }[]
  ids: {
    ok: boolean
    missing: string[]
    online: boolean
    precheckin_status: string
    precheckin_on: string | null
    occupants: GuestOccupant[]
  }
  billing: {
    payer: string
    source: string
    channel: string | null
    ota_ref: string | null
    pay_at_hotel: 0 | 1
    company: string | null
    company_name: string | null
    billing_rules: { charge_type: string; pay_by: string }[]
    group_booking: string | null
    group_name: string | null
    stay_total: number
    advance_paid: number
    balance_due: number
    options: string[]
    /** the OTA collected the room and no company is set: bill the room to its account */
    ota_offer: OtaOffer | null
  }
  room: {
    room: string | null
    room_number: string | null
    housekeeping_status: string | null
    ready_by: string | null
    entire_place: string[] | null
    room_type_name: string | null
    assigned_by: string | null
    assigned_at: string | null
  }
  deposit: {
    applies: boolean
    satisfied: boolean
    security: SecurityDepositState
    advance: DepositState
    security_due: number
    advance_due: number
  }
  grc: { signed: boolean }
  keys: {
    count: number
    cards: string
    issued_by: string | null
    adapter: string
    adapter_label: string
    /** a rental: how the guest gets in; empty for a hotel */
    access_instructions?: string
    manual: boolean
  }
  stay_info: {
    guest_wifi_name: string
    guest_wifi_password: string
    breakfast_hours: string
    emergency_number: string
    guest_info_note: string
    checkout_time: string
    configured: boolean
  }
  room_charges: { allowed: boolean; recommend_block: boolean; outlets: boolean }
  /** the operator's till: the deposit step takes money */
  till: TillState
  records: Record<string, { state: string; by: string; at: string; note?: string }>
  /** the present time by the server's clock: what Check in records */
  now: string
  /** "HH:MM" the guest is due out */
  check_out_by: string
  key_result?: { ok: boolean; manual: boolean; message: string } | null
}

/* Built-in step texts, translated here; a property that rewrote a step's
   wording in its SOP gets its own words instead. */
/** Marks a string for the i18n catalog (scripts/i18n-extract.mjs picks up
 *  translate("...")); the text is translated where it is shown, with t(). */
const translate = (s: string) => s

const BUILT_IN: Record<string, { title: string; instruction: string }> = {
  guest_ids: {
    title: translate("Guest and IDs"),
    instruction:
      translate("Check the guest's name and phone, then the ID for the guest and everyone staying. If they checked in online, review what they sent."),
  },
  billing_check: {
    title: translate("Who pays"),
    instruction:
      translate("Confirm who pays for the room and the extras: the OTA, the guest, the company or the group."),
  },
  assign_room: {
    title: translate("Room"),
    instruction:
      translate("Give a clean, empty room of the booked type, or keep the room already assigned."),
  },
  security_deposit: {
    title: translate("Deposit and advance"),
    instruction:
      translate("Take the security deposit (or waive it with a reason) and any advance the booking still owes."),
  },
  registration_card: {
    title: translate("Registration card"),
    instruction: translate("Show or print the registration card and have the guest sign it."),
  },
  keys: { title: translate("Keys"), instruction: translate("Make the room keys and note how many you gave.") },
  stay_info: {
    title: translate("Wi-Fi and stay info"),
    instruction:
      translate("Tell the guest the Wi-Fi, breakfast and check-out times. Print it or send it on WhatsApp."),
  },
  guest_requests: {
    title: translate("Anything needed?"),
    instruction: translate("Ask if they need anything: an extra bed, a wake-up call, an airport drop."),
  },
  room_charges: {
    title: translate("Charges to the room"),
    instruction:
      translate("Decide if the guest can charge the restaurant, laundry and minibar to the room."),
  },
}

/** What a rental calls the steps named after the room. */
const UNIT_TITLE: Record<string, string> = {
  assign_room: translate("Unit"),
  room_charges: translate("Charges to the unit"),
}

/** The names of the main parts, where the property kept the step's own. */
const PART_TITLE: Record<string, string> = {
  guest_ids: translate("Guest details"),
  billing_check: translate("Payment"),
}

/** Not the property country's own nationality ("Indian" / "IND"); blank is not foreign.
 *  An empty home list (generic pack / no country) never marks anyone foreign.
 *  Both sides are tidied first, so "india" typed at the desk is home, not foreign. */
function isForeign(nationality: string, home: string[]): boolean {
  const n = normalizeNationality(nationality).toLowerCase()
  if (!n || home.length === 0) return false
  return !home.some((h) => normalizeNationality(h).toLowerCase() === n)
}

const PAYER_LABEL: Record<string, string> = {
  "OTA prepaid": translate("OTA has paid the room"),
  "OTA, guest pays here": translate("OTA booking, guest pays here"),
  Guest: translate("Guest pays"),
  Company: translate("Company pays"),
  Group: translate("Group account pays"),
}

/** Not a section of its own: the keys sit with the room. */
const NOT_SECTIONS = new Set(["keys"])
/** Good to do, never a must: they start folded, so the sheet stays short. */
const START_FOLDED = new Set(["stay_info", "guest_requests"])

const REQUEST_LABEL: Record<string, string> = {
  extra_bed: translate("Extra bed"),
  wake_up_call: translate("Wake-up call"),
  airport_drop: translate("Airport drop"),
  dietary: translate("Dietary needs"),
  special_occasion: translate("Special occasion"),
}
/** Logged as the reason of a step left open. */
const LATER = "Backfill after check-in"

const hkTone: Record<string, string> = HK_TONE

const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base sm:text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

const who = (u?: string | null) => (u ?? "").split("@")[0]
const when = (d?: string | null) => (d ? d.replace("T", " ").slice(0, 16) : "")

function Choice(props: {
  selected: boolean
  onClick: () => void
  title: string
  hint?: string
  disabled?: boolean
}) {
  useUILanguage()
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      aria-pressed={props.selected}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-start transition",
        "disabled:cursor-not-allowed disabled:opacity-50",
        props.selected
          ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100"
          : "border-zinc-200 bg-white hover:border-brand-300",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
          props.selected ? "border-brand-600 bg-brand-600 text-white" : "border-zinc-300",
        )}
      >
        {props.selected && <Check className="size-3" />}
      </span>
      <span>
        <span className="block text-sm font-semibold text-zinc-900">{translateUI(props.title)}</span>
        {props.hint && <span className="block text-xs text-zinc-500">{translateUI(props.hint)}</span>}
      </span>
    </button>
  )
}

/** One part of the sheet: a tick or its number, a title, and on the right
 *  what matters most. Folded it is one line; the title opens it. */
function Section(props: {
  /** its place among the main parts; none under More */
  n?: number
  id: string
  title: string
  done: boolean
  /** short status on the right of the title */
  status?: ReactNode
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section id={`ci-${props.id}`} className="scroll-mt-4 rounded-xl border border-zinc-200 bg-white">
      <button
        type="button"
        aria-expanded={props.open}
        onClick={props.onToggle}
        className="flex w-full items-center gap-2.5 rounded-xl px-4 py-3 text-start"
      >
        <span
          aria-hidden
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
            props.done ? "bg-emerald-500 text-white" : "bg-zinc-100 text-zinc-600",
          )}
        >
          {props.done ? <Check className="size-3" /> : props.n ?? <span className="size-1.5 rounded-full bg-zinc-400" />}
        </span>
        <h3 className="shrink-0 text-sm font-semibold text-zinc-900">{props.title}</h3>
        <span className="ms-auto min-w-0 truncate text-end text-sm text-zinc-500">{props.status}</span>
        <ChevronDown
          aria-hidden
          className={cn("size-4 shrink-0 text-zinc-400 transition-transform", props.open && "rotate-180")}
        />
      </button>
      {/* folded, not removed: what was typed or signed inside stays */}
      <div className={cn("space-y-3 px-4 pb-4", !props.open && "hidden")}>{props.children}</div>
    </section>
  )
}

function Row(props: { label: string; value: React.ReactNode; strong?: boolean }) {
  useUILanguage()
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-sm text-zinc-500">{translateUI(props.label)}</dt>
      <dd className={cn("text-end text-sm tabular-nums", props.strong && "font-semibold text-zinc-900")}>
        {props.value}
      </dd>
    </div>
  )
}

export default function CheckInDialog(props: {
  reservation: string
  onDone: () => void
  onClose: () => void
}) {
  const { t, tn } = useT()
  const rental = useRental()
  const [flow, setFlow] = useState<Flow | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState<{
    room: string | null
    keys?: { message: string } | null
  } | null>(null)

  // per-step drafts
  const [details, setDetails] = useState({
    phone: "", email: "", nationality: "", id_type: "", id_number: "", age: "", gender: "",
    visa_type: "", visa_number: "", visa_expiry_date: "",
  })
  const [detailsDirty, setDetailsDirty] = useState(false)
  // what an ID scan read beyond the form's fields; saved with the details
  const [scanned, setScanned] = useState<IdRead | null>(null)
  const [payer, setPayer] = useState("")
  // set once the room is billed to the OTA's account, so the step says so
  const [otaBilled, setOtaBilled] = useState<string | null>(null)
  const [room, setRoom] = useState("")
  const [upgrade, setUpgrade] = useState(false)
  const [signature, setSignature] = useState("")
  const [onPaper, setOnPaper] = useState(false)
  const [giveKeys, setGiveKeys] = useState(false)
  const [keyCount, setKeyCount] = useState(1)
  const [keyCards, setKeyCards] = useState("")
  // the property's own steps the desk ticked
  const [ticked, setTicked] = useState<Record<string, boolean>>({})
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [moreOpen, setMoreOpen] = useState(false)
  // what the guest pays now; no mode = at check-out
  const [payMode, setPayMode] = useState("")
  const [payAmount, setPayAmount] = useState("")
  const [payRef, setPayRef] = useState("")
  const [card, setCard] = useState<{ network?: string; last4?: string }>({})
  // one key per payment: a retry after a lost response replays it
  const [payKey, setPayKey] = useState(newIdempotencyKey)
  const loc = useLocale()
  const { ensureUnlocked, status: pinStatus } = useCashierAuth()
  const [allowCharges, setAllowCharges] = useState<boolean | null>(null)
  const [chargesReason, setChargesReason] = useState("")
  const [requests, setRequests] = useState<string[]>([])
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [note, setNote] = useState("")
  const [keyMessage, setKeyMessage] = useState<string | null>(null)
  // an early arrival's new price, from the server's own preview
  const [early, setEarly] = useState<RepricePreview | null>(null)
  const [sup, setSup] = useState("")
  const [supPin, setSupPin] = useState("")
  // a Hotel Admin's reason for letting a blacklisted guest in
  const [blReason, setBlReason] = useState("")

  // a reload (an ID photo, a deposit taken) must not wipe what was typed
  const started = useRef(false)
  const dirty = useRef(false)
  dirty.current = detailsDirty
  // typed or ticked and not saved yet: closing asks first
  const touched = useRef(false)
  const saveGuests = useRef<(() => Promise<boolean>) | null>(null)

  const adopt = useCallback((f: Flow) => {
    setFlow(f)
    setError(null)
    touched.current = false
    if (f.key_result?.message) setKeyMessage(f.key_result.message)
  }, [])

  const load = useCallback(async () => {
    try {
      const f = await call<Flow>("kamra.checkin.checkin_flow", { reservation: props.reservation })
      adopt(f)
      if (!dirty.current) {
        setDetails({
          phone: f.guest.phone ?? "",
          email: f.guest.email ?? "",
          nationality: f.guest.nationality ?? "",
          id_type: f.guest.id_type ?? "",
          id_number: "",
          age: f.guest.age != null ? String(f.guest.age) : "",
          gender: f.guest.gender ?? "",
          visa_type: f.guest.visa_type ?? "",
          visa_number: f.guest.visa_number ?? "",
          visa_expiry_date: f.guest.visa_expiry_date ?? "",
        })
      }
      if (started.current) return
      started.current = true
      setPayer((f.records.billing_check as { payer?: string } | undefined)?.payer ?? f.billing.payer)
      setKeyCount(f.keys.count || Math.max(1, Math.min(f.reservation.adults || 1, 4)))
      setKeyCards(f.keys.cards || "")
      setAllowCharges(f.records.room_charges ? f.room_charges.allowed : !f.room_charges.recommend_block)
      // a hotel hands keys over at every check-in; a rental often has none
      setGiveKeys(f.keys.count > 0 || (!rental && f.reservation.status !== "Checked In"))
      setOpen(Object.fromEntries(f.steps.map((s) => [s.step_key, !settled(f, s) && !START_FOLDED.has(s.step_key)])))
    } catch (e) {
      setError(
        (e as { status?: number }).status === 403
          ? t("Checking a guest in is for Front Desk or a Hotel Admin. Your role can see the booking but not check the guest in.")
          : serverError(e),
      )
    }
  }, [props.reservation, adopt, t, rental])

  useEffect(() => {
    load()
  }, [load])

  const sections = (flow?.steps ?? []).filter((s) =>
    s.relevant && !NOT_SECTIONS.has(s.step_key) &&
    // a rental without a restaurant has nothing to charge to the unit
    !(rental && s.step_key === "room_charges" && !flow?.room_charges.outlets))
  const parts = sheetParts(sections)
  const keysStep = flow?.steps.find((s) => s.step_key === "keys" && s.relevant)
  const inHouse = flow?.reservation.status === "Checked In"
  const hasRoom = !!(flow?.room.room || flow?.room.entire_place || room)
  const titleOf = (s: Step) =>
    rental && UNIT_TITLE[s.step_key] && s.title === BUILT_IN[s.step_key].title ? t(UNIT_TITLE[s.step_key]) :
    BUILT_IN[s.step_key] && s.title === BUILT_IN[s.step_key].title ? t(PART_TITLE[s.step_key] ?? BUILT_IN[s.step_key].title) : s.title

  // booked to arrive after today: check-in moves the arrival and re-prices
  // the stay, so show the new price before the desk confirms
  const earlyTo = flow?.early_arrival_to
  const checkOut = flow?.reservation.check_out_date
  const total = flow?.billing.stay_total
  useEffect(() => {
    setEarly(null)
    if (!earlyTo || !checkOut) return
    let live = true
    amendStayPreview(props.reservation, earlyTo, checkOut)
      .then((p) => live && setEarly(p))
      .catch((e) => live && setError(serverError(e)))
    return () => {
      live = false
    }
    // a room change can move the price too
  }, [props.reservation, earlyTo, checkOut, total])

  /** One server call of the flow; throws, so a save stops where it failed. */
  async function step(method: string, args: Record<string, unknown> = {}): Promise<Flow> {
    const f = await call<Flow>(`kamra.checkin.${method}`, { reservation: props.reservation, ...args })
    adopt(f)
    return f
  }

  async function saveDetails() {
    if (!detailsDirty) return
    // an age is sent only when the desk changed it; one that just follows a
    // scanned date of birth stays with the birthday on the profile
    const shownAge = flow?.guest.age != null ? String(flow.guest.age) : ""
    const ageChanged = details.age !== shownAge &&
      !(scanned?.date_of_birth && scanned.age != null && String(scanned.age) === details.age)
    await step("save_guest_details", {
      phone: details.phone,
      email: details.email,
      nationality: normalizeNationality(details.nationality),
      id_type: details.id_type || undefined,
      id_number: details.id_number || undefined,
      date_of_birth: scanned?.date_of_birth ?? undefined,
      gender: details.gender || undefined,
      age: ageChanged ? details.age : undefined,
      id_expiry_date: scanned?.id_expiry_date ?? undefined,
      address_line: scanned?.address || undefined,
      city: scanned?.city || undefined,
      visa_type: details.visa_type,
      visa_number: details.visa_number,
      visa_expiry_date: details.visa_expiry_date || undefined,
    })
    setDetailsDirty(false)
    setScanned(null)
    // leave the masked numbers off the form so a re-save does not send bullets
    setDetails((d) => ({ ...d, id_number: "", visa_number: "" }))
  }

  async function billToOtaAccount(args: { company?: string; create?: boolean }) {
    setBusy(true)
    setError(null)
    try {
      const f = await step("bill_room_to_ota_account", { company: args.company, create: args.create ? 1 : 0 })
      setPayer("Company")
      setOtaBilled(f.billing.company_name ?? f.billing.company)
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const asked = requests.length > 0 || !!note.trim()

  /** Save one section. `final`: the guest is going up, so what is still open
   *  is noted to finish later; otherwise only what the desk filled in is kept. */
  async function saveSection(s: Step, final: boolean) {
    const key = s.step_key
    const done = s.state === "done"
    const finish = (ok: boolean, note?: string) =>
      ok ? step("complete_checkin_step", { step: key, note }) : step("skip_checkin_step", { step: key, reason: LATER })
    switch (key) {
      case "guest_ids": {
        if (saveGuests.current && !(await saveGuests.current())) {
          throw new Error(t("Check the other guests' details."))
        }
        await saveDetails()
        if (!final) return
        const f = await call<Flow>("kamra.checkin.checkin_flow", { reservation: props.reservation })
        const now = f.steps.find((x) => x.step_key === key)
        if (now?.state !== "done") await finish(f.ids.ok)
        return
      }
      case "billing_check": {
        const kept = flow?.records.billing_check as { payer?: string } | undefined
        if (final ? !done || kept?.payer !== payer : payer !== (kept?.payer ?? flow?.billing.payer)) {
          await step("confirm_billing", { payer })
        }
        return
      }
      case ROOM_STEP:
        if (room || (final && !done)) await step("assign_checkin_room", { room: room || undefined })
        setRoom("")
        return
      case "security_deposit":
        if (final && !done) await finish(!!flow?.deposit.satisfied)
        return
      case "registration_card":
        if (signature) await step("sign_registration_card", { signature })
        else if (onPaper) await step("sign_registration_card", { on_paper: 1 })
        else if (final && !done) await finish(!!flow?.grc.signed, "Signed online")
        return
      case "room_charges":
        if (final && (!done || allowCharges !== flow?.room_charges.allowed)) {
          await step("set_room_charges", {
            allowed: allowCharges === false ? 0 : 1,
            reason: chargesReason || undefined,
          })
        }
        return
      case "stay_info":
        if (!done && (ticked[key] || final)) await finish(!!ticked[key], "Told the guest")
        return
      case "guest_requests":
        if (asked) {
          await step("log_checkin_requests", {
            requests,
            note: note.trim(),
            prices: Object.fromEntries(Object.entries(prices).filter(([k, v]) => requests.includes(k) && Number(v) > 0)),
          })
          // each one is a task now: saving the sheet again must not ask twice
          setRequests([])
          setPrices({})
          setNote("")
        } else if (final && !done) await finish(false)
        return
      default:
        if (!done && (ticked[key] || final)) await finish(!!ticked[key])
    }
  }

  /** Save every section in order. False when one refuses: it opens, and the
   *  reason stays at the bottom. What was saved before it stays saved. */
  async function saveAll(final: boolean): Promise<boolean> {
    for (const s of sections) {
      try {
        await saveSection(s, final)
      } catch (e) {
        setError(e instanceof Error && !(e as { status?: number }).status ? e.message : serverError(e))
        setOpen((o) => ({ ...o, [s.step_key]: true }))
        if (parts.more.includes(s)) setMoreOpen(true)
        document.getElementById(`ci-${s.step_key}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })
        return false
      }
    }
    // ticked beforehand, so only the check-in itself or a card number typed counts
    if (keysStep && giveKeys && (final || keyCards) && (keyCount !== flow?.keys.count || keyCards !== flow?.keys.cards)) {
      try {
        await step("issue_keys", { key_count: keyCount, key_cards: keyCards || undefined })
      } catch (e) {
        setError(serverError(e))
        return false
      }
    }
    return true
  }

  async function saveAndClose() {
    setBusy(true)
    setError(null)
    const ok = await saveAll(inHouse)
    setBusy(false)
    if (ok) (inHouse ? props.onDone : props.onClose)()
  }

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      if (!(await saveAll(true))) return
      await takePayment()
      const out = await call<{ room: string | null; keys?: { message: string } }>(
        "kamra.api.check_in",
        {
          reservation: props.reservation,
          ...(early ? { early_arrival: 1, confirm_price: early.needs_confirmation ? 1 : 0 } : {}),
          ...(auditBlock && !auditBlock.can_approve ? { supervisor: sup, supervisor_pin: supPin } : {}),
          ...(blacklistBlock && !blacklistBlock.approved_by ? { blacklist_override_reason: blReason.trim() } : {}),
        },
      )
      const at = roomNumber ?? out.room
      // a door lock's message is still to be read: the sheet stays for it
      if (!flow?.keys.manual && (out.keys?.message || keyMessage)) return setFinished({ room: at, keys: out.keys ?? null })
      const name = flow?.reservation.guest_name ?? ""
      pushDone(at ? t("{name} checked in to {room}", { name, room: at }) : t("{name} is checked in", { name }))
      props.onDone()
    } catch (e) {
      // reload first: adopting the new flow clears the error
      await load()
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const balance = flow?.billing.balance_due ?? 0
  const canPay = !!flow && !inHouse && guestPays(payer) && balance > 0 && flow.deposit.advance.can_take
  const taking = canPay ? takingNow(payMode, payAmount, balance) : 0
  const payBlocked = !canPay || !payMode ? null
    : flow.till.required && !flow.till.open ? t("Open your till to take the payment.")
      : taking === null ? t("Type an amount up to {amount}.", { amount: fmtMoney(balance) })
        : t(cardProblem(payMode, card.network, card.last4)) || null

  /** Take what the guest pays now, as an advance on their bill. */
  async function takePayment() {
    if (!taking) return
    if (pinStatus?.required) await ensureUnlocked()
    await call("kamra.api.record_advance", {
      reservation: props.reservation,
      amount: taking,
      mode: payMode,
      reference: payRef.trim() || undefined,
      idempotency_key: payKey,
      ...cardArgs(payMode, card.network, card.last4),
    })
    // taken: pressing Check in again after a refusal must not take it twice
    setPayKey(newIdempotencyKey())
    setPayMode("")
    setPayRef("")
    setCard({})
  }

  /** Close, asking first when something here was typed and not saved. */
  function leave() {
    const unsaved = touched.current || detailsDirty || !!room || !!signature
    if (!unsaved || window.confirm(t("Discard changes?"))) props.onClose()
  }

  const payers = (flow?.billing.options ?? []).filter((p) =>
    p === "Guest" ||
    (p === "Company" && flow?.billing.company) ||
    (p === "Group" && flow?.billing.group_booking) ||
    (p.startsWith("OTA") && (flow?.billing.source === "OTA" || flow?.billing.ota_ref)))
  const auditBlock = flow?.audit_block ?? null
  const blacklistBlock = flow?.blacklist_block ?? null
  const picked = flow?.rooms.find((x) => x.name === room)
  const roomNumber = picked?.room_number ?? flow?.room.room_number ?? null
  const r = flow?.reservation
  const title = r ? t("Check in {name}", { name: r.guest_name }) : t("Check in")
  const description = r
    ? `${flow?.room.room_type_name ?? ""} · ${stayDates(r.check_in_date, r.check_out_date)} · ${tn(r.adults, "{n} adult", "{n} adults")}${r.children ? ` + ${r.children}` : ""}`
    : undefined

  if (finished && flow) {
    return (
      <Sheet
        medium
        title={translateUI(title)}
        description={translateUI(description)}
        onClose={props.onDone}
        footer={
          <div className="flex w-full flex-wrap items-center gap-2">
            <a
              href={toFullPath(`/grc/${flow.reservation.name}${inHouse ? "" : "?arriving=1"}`)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Printer className="size-4" aria-hidden /> {t("Print registration card")}
            </a>
            <Button className="ms-auto px-6 py-2.5 text-base" onClick={props.onDone}>
              {t("Done")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-900">
            <CircleCheck className="mt-0.5 size-6 shrink-0 text-emerald-600" aria-hidden />
            <div>
              <p className="text-lg font-semibold">
                {finished.room
                  ? t("{name} is checked in to room {room}", { name: flow.reservation.guest_name, room: finished.room })
                  : t("{name} is checked in", { name: flow.reservation.guest_name })}
              </p>
              <p className="mt-1 text-sm">
                {flow.keys.count
                  ? t("{n} key(s) handed over.", { n: flow.keys.count })
                  : t("No keys recorded.")}
              </p>
            </div>
          </div>
          {(finished.keys?.message || keyMessage) && (
            <p className="flex items-start gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-700">
              <KeyRound className="mt-0.5 size-4 shrink-0 text-zinc-500" aria-hidden />
              {translateUI(finished.keys?.message || keyMessage)}
            </p>
          )}
        </div>
      </Sheet>
    )
  }

  const needsSupervisor = !!auditBlock && !auditBlock.can_approve && !(sup && supPin.trim())
  const needsBlacklistReason = !!blacklistBlock && !blacklistBlock.approved_by && !(blacklistBlock.can_approve && blReason.trim())
  // what stays open after this check-in, as the sheet stands now
  const draft = {
    idTyped: !!details.id_type && !!details.id_number,
    signed: !!signature || onPaper,
    ticked: { ...ticked, guest_requests: asked },
  }
  const waiting = flow && !inHouse ? sections.filter((s) => holdsCheckIn(flow, s, draft)) : []
  // what stops a check-in whichever button is pressed
  const stopped = !hasRoom || (!!earlyTo && !early) || needsSupervisor || needsBlacklistReason || !!payBlocked

  function statusOf(s: Step): ReactNode {
    if (!flow) return null
    switch (s.step_key) {
      case "guest_ids":
        return flow.ids.ok
          ? [flow.guest.id_type ? t(flow.guest.id_type) : "", flow.guest.id_number].filter(Boolean).join(" ") ||
              t("Photo on file")
          : <span className="text-amber-700">{t("ID missing")}</span>
      case "billing_check":
        return balance > 0
          ? <b className="font-semibold tabular-nums text-zinc-900">{t("{amount} due", { amount: fmtMoney(balance) })}</b>
          : t("Paid")
      case ROOM_STEP:
        return roomNumber ? <b className="font-semibold text-zinc-900">{roomNumber}</b> : null
      case "security_deposit":
        return flow.deposit.satisfied ? null : t("Optional")
      case "registration_card":
        return flow.grc.signed ? null : t("Not signed")
      case "guest_requests":
        return requests.length ? requests.map((k) => t(REQUEST_LABEL[k] ?? k)).join(", ") : null
      default:
        return null
    }
  }

  /** One of the main guest's own fields. */
  const field = (k: "phone" | "email" | "nationality", label: string, type: string) => (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-zinc-500">{label}</span>
      <input
        className={inputCls}
        type={type}
        value={details[k]}
        onChange={(e) => {
          setDetails((d) => ({ ...d, [k]: e.target.value }))
          setDetailsDirty(true)
        }}
        {...(k === "nationality" && {
          // pick from the list: the default is selected, so typing replaces it
          list: "checkin-nationalities",
          autoComplete: "off",
          onFocus: (e: FocusEvent<HTMLInputElement>) => e.target.select(),
          onBlur: (e: FocusEvent<HTMLInputElement>) => {
            const tidy = normalizeNationality(e.target.value)
            if (tidy !== e.target.value) setDetails((d) => ({ ...d, nationality: tidy }))
          },
        })}
      />
    </label>
  )
  // a valid ID already on file only needs its line; a new number is under More details
  const idKept = !!flow?.guest.id_number && flow.guest.id_status !== "expired"
  const idFields = flow && (
    <>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-zinc-500">{t("ID type")}</span>
        <select
          className={inputCls}
          value={details.id_type}
          onChange={(e) => {
            setDetails((d) => ({ ...d, id_type: e.target.value }))
            setDetailsDirty(true)
          }}
        >
          <option value="">{t("Choose…")}</option>
          {flow.vocabulary.id_types.map((x) => (
            <option key={x} value={x}>{t(x)}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-zinc-500">
          {flow.guest.id_number ? t("New ID number (leave empty to keep)") : t("ID number")}
        </span>
        <input
          className={inputCls}
          value={details.id_number}
          autoComplete="off"
          onChange={(e) => {
            setDetails((d) => ({ ...d, id_number: e.target.value }))
            setDetailsDirty(true)
          }}
        />
      </label>
    </>
  )

  return (
    <Sheet
      medium
      title={translateUI(title)}
      description={translateUI(description)}
      onClose={leave}
      footer={
        <StepFlowFooter
          start={
            <>
              <Button variant="outline" disabled={busy} onClick={leave}>
                {t("Close")}
              </Button>
              {!inHouse && (
                <Button variant="ghost" disabled={busy || !flow} onClick={() => void saveAndClose()}>
                  {t("Save for later")}
                </Button>
              )}
            </>
          }
          error={error}
          busy={busy || !flow}
          onContinue={() => void (inHouse ? saveAndClose() : confirm())}
          onSecondary={waiting.length ? () => void confirm() : undefined}
          secondaryLabel={t("Check in, finish later")}
          secondaryDisabled={stopped}
          continueDisabled={!inHouse && (stopped || waiting.length > 0)}
          disabledReason={!hasRoom
            ? rental ? t("Assign a unit before check-in.") : t("Assign a room before check-in.")
            : needsBlacklistReason
              ? blacklistBlock?.can_approve ? t("Type why this blacklisted guest can check in.") : t("Ask a Hotel Admin to check this guest in.")
            : needsSupervisor
              ? t("A supervisor approves this check-in first.")
              : earlyTo && !early
                ? t("Check-in needs the new price first.")
                : payBlocked ? payBlocked
                : t("Still to do: {steps}", { steps: waiting.map(titleOf).join(", ") })}
          continueLabel={
            busy
              ? t("Saving…")
              : inHouse
                ? t("Save")
                : earlyTo
                  ? t("Move arrival and check in")
                  : taking
                    ? t("Take {amount} and check in", { amount: fmtMoney(taking) })
                  : roomNumber
                    ? rental
                      ? t("Check in to {room}", { room: roomNumber })
                      : t("Check in to room {room}", { room: roomNumber })
                    : t("Check in")
          }
        />
      }
    >
      {!flow && !error && (
        <p className="flex items-center gap-2 text-sm text-zinc-500">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {t("Loading…")}
        </p>
      )}
      {flow && r && (
        <div className="space-y-3" onChangeCapture={() => { touched.current = true }}>
          {r.blacklisted ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <p className="font-semibold">{t("This guest is blacklisted")}</p>
              {r.blacklist_reason && <p>{r.blacklist_reason}</p>}
              {blacklistBlock?.approved_by ? (
                <p>{t("Approved by {who}", { who: blacklistBlock.approved_by })}</p>
              ) : blacklistBlock && (
                <>
                  <p>{t("Only a Hotel Admin can book a blacklisted guest.")}</p>
                  {blacklistBlock.can_approve ? (
                    <label className="mt-2 block">
                      <span className="mb-1 block text-xs font-medium">{t("Reason for overriding the blacklist")}</span>
                      <input className={inputCls} value={blReason} onChange={(e) => setBlReason(e.target.value)} />
                    </label>
                  ) : (
                    <p>{t("Ask a Hotel Admin to check this guest in.")}</p>
                  )}
                </>
              )}
            </div>
          ) : null}
          {r.vip ? (
            <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-700">
              <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />
              {t("VIP guest")}
            </p>
          ) : null}
          {r.special_requests && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
              <span className="font-semibold">{t("Booking notes")}: </span>
              {r.special_requests}
            </p>
          )}
          {!inHouse && auditBlock && (
            <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              <p>
                {t("The daily close for {date} has not run. Check-in is blocked until that day is closed.", { date: auditBlock.business_date })}
              </p>
              {auditBlock.can_approve ? (
                <p className="font-medium">{t("You approve this check-in as a supervisor. It is logged.")}</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_7rem]">
                  <select className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
                    value={sup} onChange={(e) => setSup(e.target.value)} aria-label={t("Supervisor")}>
                    <option value="">{t("Supervisor…")}</option>
                    {auditBlock.approvers.map((a) => <option key={a.user} value={a.user}>{a.full_name}</option>)}
                  </select>
                  <input className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
                    type="password" inputMode="numeric" autoComplete="off" value={supPin}
                    onChange={(e) => setSupPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
                    placeholder={t("Their PIN")} aria-label={t("Supervisor PIN")} />
                  {auditBlock.approvers.length === 0 && (
                    <p className="text-xs sm:col-span-2">
                      {t("No supervisor with a cashier PIN can approve here yet. A Hotel Admin or Finance user sets a PIN first.")}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          {!inHouse && earlyTo && early && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {t("Booked to arrive {date}. Checking in now moves the arrival to {target}: {n} extra night(s), total {old} → {new}.", {
                date: r.check_in_date,
                target: earlyTo,
                n: Math.round((Date.parse(r.check_in_date) - Date.parse(earlyTo)) / 86400000),
                old: fmtMoney(early.current_amount),
                new: fmtMoney(early.new_amount),
              })}
            </p>
          )}

          {!inHouse && !auditBlock && (
            <ArrivalTime key={flow.now} now={flow.now} checkOutDate={r.check_out_date} checkOutBy={flow.check_out_by} />
          )}

          {(() => {
          const renderPart = (s: Step, n?: number) => {
            const own = !BUILT_IN[s.step_key]
            return (
              <Section
                key={s.step_key}
                n={n}
                id={s.step_key}
                title={titleOf(s)}
                done={s.state === "done" || settled(flow, s)}
                status={statusOf(s)}
                open={open[s.step_key] ?? true}
                onToggle={() => setOpen((o) => ({ ...o, [s.step_key]: !(o[s.step_key] ?? true) }))}
              >
                {s.step_key === "guest_ids" && (
                  <>
                    {flow.ids.online && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                        <p className="font-semibold">{t("Done online")}</p>
                        <p>
                          {t("The guest checked in online{when}. Check what they sent against the guest at the desk.", {
                            when: flow.ids.precheckin_on ? ` (${when(flow.ids.precheckin_on)})` : "",
                          })}
                        </p>
                      </div>
                    )}
                    <CheckInGuests
                      key={flow.ids.occupants.map((o) => o.row).join(",")}
                      saveRef={saveGuests}
                      mainDetails={
                        <>
                        {(flow.guest.id_on_file || flow.guest.id_number) && (
                          <p className="flex flex-wrap items-center gap-1.5 text-sm text-zinc-700">
                            {flow.guest.id_number
                              ? `${flow.guest.id_type ? t(flow.guest.id_type) + " · " : ""}${flow.guest.id_number}`
                              : t("Photo on file")}
                            {flow.guest.id_status === "expired" && (
                              <Badge tone="rose">{t("Expired {date}", { date: flow.guest.id_expiry_date ?? "" })}</Badge>
                            )}
                            {flow.guest.id_status === "expiring" && (
                              <Badge tone="amber">{t("Expires {date}", { date: flow.guest.id_expiry_date ?? "" })}</Badge>
                            )}
                            {flow.guest.id_used_count > 0 && (
                              <Badge tone="brand">
                                {flow.guest.id_used_count === 1
                                  ? t("Used on 1 earlier stay")
                                  : t("Used on {n} earlier stays", { n: flow.guest.id_used_count })}
                              </Badge>
                            )}
                          </p>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2">
                          {field("phone", t("Phone"), "tel")}
                          {field("nationality", t("Nationality"), "text")}
                          <NationalityList id="checkin-nationalities" />
                          {!idKept && idFields}
                        </div>
                        {(isForeign(details.nationality, flow.guest.home_nationality) || !!flow.guest.visa_type) && (
                          <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-zinc-800">{t(flow.vocabulary.visa_section)}</p>
                                <p className="text-xs text-zinc-500">
                                  {t(flow.vocabulary.visa_hint)}
                                </p>
                              </div>
                              <span className="flex flex-wrap items-center gap-1.5">
                                {flow.guest.visa_status === "expired" && (
                                  <Badge tone="rose">{t("Expired {date}", { date: flow.guest.visa_expiry_date ?? "" })}</Badge>
                                )}
                                {flow.guest.visa_status === "expiring" && (
                                  <Badge tone="amber">{t("Expires {date}", { date: flow.guest.visa_expiry_date ?? "" })}</Badge>
                                )}
                                {details.visa_expiry_date && flow.reservation.check_out_date
                                  && details.visa_expiry_date < flow.reservation.check_out_date
                                  && flow.guest.visa_status !== "expired" && (
                                  <Badge tone="amber">
                                    {t("Ends before check-out ({date})", { date: details.visa_expiry_date })}
                                  </Badge>
                                )}
                              </span>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-3">
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium text-zinc-500">{t("Visa type")}</span>
                                <select
                                  className={inputCls}
                                  value={details.visa_type}
                                  onChange={(e) => {
                                    setDetails((d) => ({ ...d, visa_type: e.target.value }))
                                    setDetailsDirty(true)
                                  }}
                                >
                                  <option value="">{t("Choose…")}</option>
                                  {(flow.vocabulary.visa_types ?? []).map((v) => (
                                    <option key={v} value={v}>{t(v)}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium text-zinc-500">
                                  {flow.guest.visa_number
                                    ? t("New visa number (leave empty to keep)")
                                    : t(flow.vocabulary.visa_number_label)}
                                </span>
                                <input
                                  className={inputCls}
                                  value={details.visa_number}
                                  autoComplete="off"
                                  onChange={(e) => {
                                    setDetails((d) => ({ ...d, visa_number: e.target.value }))
                                    setDetailsDirty(true)
                                  }}
                                />
                              </label>
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium text-zinc-500">{t("Valid until")}</span>
                                <input
                                  className={inputCls}
                                  type="date"
                                  value={details.visa_expiry_date}
                                  onChange={(e) => {
                                    setDetails((d) => ({ ...d, visa_expiry_date: e.target.value }))
                                    setDetailsDirty(true)
                                  }}
                                />
                              </label>
                            </div>
                            {flow.guest.name && flow.guest.keeps_id_images && (
                              <IdDocumentField
                                method="kamra.guest_documents.save_guest_file"
                                params={{ guest: flow.guest.name, kind: "visa" }}
                                uploaded={flow.guest.visa_on_file}
                                onUploaded={load}
                                label={t(flow.vocabulary.visa_photo_label)}
                              />
                            )}
                          </div>
                        )}
                        </>
                      }
                      mainMore={
                        <>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {field("email", t("Email"), "email")}
                            {idKept && idFields}
                          </div>
                          <IdDocumentField
                            method="kamra.api.upload_id_document"
                            params={{ reservation: r.name }}
                            uploaded={flow.guest.id_on_file}
                            onUploaded={load}
                            label={t("Photograph the guest's ID")}
                          />
                        </>
                      }
                      reservation={r.name}
                      guest={flow.guest.name}
                      guestName={flow.guest.full_name}
                      guestPhone={flow.guest.phone}
                      onlineCheckIn={["Submitted", "Verified"].includes(flow.ids.precheckin_status)}
                      guestHasPhoto={flow.guest.has_photo}
                      mainAge={details.age}
                      mainGender={details.gender}
                      onMainChange={(patch) => {
                        setDetails((d) => ({ ...d, ...patch }))
                        setDetailsDirty(true)
                      }}
                      adults={flow.reservation.adults}
                      children={flow.reservation.children}
                      occupants={flow.ids.occupants}
                      idTypes={flow.vocabulary.id_types}
                      onChanged={load}
                      onMainRead={(read) => {
                        setDetails((d) => ({
                          ...d,
                          id_type: read.id_type || d.id_type,
                          id_number: read.id_number || d.id_number,
                          nationality: read.nationality ?? d.nationality,
                          age: read.age != null ? String(read.age) : d.age,
                          gender: read.gender || d.gender,
                        }))
                        setScanned(read)
                        setDetailsDirty(true)
                      }}
                    />
                    {!flow.ids.ok && (
                      <p className="text-sm font-medium text-rose-700">
                        {t("ID still needed for: {names}.", { names: flow.ids.missing.join(", ") })}
                      </p>
                    )}
                  </>
                )}
                {s.step_key === "billing_check" && (
                  <>
                    {payers.length > 1 && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {payers.map((p) => (
                          <Choice
                            key={p}
                            selected={payer === p}
                            onClick={() => setPayer(p)}
                            title={t(PAYER_LABEL[p] ?? p)}
                            hint={
                              translateUI(p === "Company"
                                ? flow.billing.company_name ?? undefined
                                : p === "Group"
                                  ? flow.billing.group_name ?? undefined
                                  : p.startsWith("OTA")
                                    ? [flow.billing.channel, flow.billing.ota_ref].filter(Boolean).join(" · ") || undefined
                                    : undefined)
                            }
                          />
                        ))}
                    </div>
                    )}
                    <dl className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white px-4">
                      <Row label={t("Stay total")} value={fmtMoney(flow.billing.stay_total)} />
                      <Row label={t("Paid so far")} value={fmtMoney(flow.billing.advance_paid)} />
                      {flow.deposit.security.held > 0 && (
                        <Row label={t("Security deposit held")} value={fmtMoney(flow.deposit.security.held)} />
                      )}
                      <Row label={t("Left to pay")} value={fmtMoney(flow.billing.balance_due)} strong />
                    </dl>
                    {canPay && (
                      <div className="space-y-3">
                        <div role="radiogroup" aria-label={t("Payment mode")} className="flex flex-wrap gap-2">
                          {["", ...loc.payment_modes].map((m) => (
                            <button
                              key={m}
                              type="button"
                              role="radio"
                              aria-checked={payMode === m}
                              onClick={() => {
                                touched.current = true
                                setPayMode(m)
                                if (m && !payMode) setPayAmount(String(balance))
                              }}
                              className={cn(
                                "rounded-lg border px-3 py-2 text-sm font-medium",
                                payMode === m
                                  ? "border-brand-600 bg-brand-50 text-brand-800"
                                  : "border-zinc-200 bg-white text-zinc-700 hover:border-brand-300",
                              )}
                            >
                              {m ? t(m) : t("At check-out")}
                            </button>
                          ))}
                        </div>
                        {payMode && (
                          <>
                            <TillCard till={flow.till} onOpened={load} purpose={t("to take the payment")} />
                            <div className="grid gap-2 sm:grid-cols-2">
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium text-zinc-500">{t("Amount")}</span>
                                <input className={inputCls} inputMode="decimal" value={payAmount}
                                  onChange={(e) => setPayAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
                              </label>
                              {payMode !== "Cash" && (
                                <label className="block">
                                  <span className="mb-1 block text-xs font-medium text-zinc-500">{t("Reference (optional)")}</span>
                                  <input className={inputCls} value={payRef} onChange={(e) => setPayRef(e.target.value)} />
                                </label>
                              )}
                            </div>
                            {isCard(payMode) && (
                              <CardNetworkPicker network={card.network} last4={card.last4}
                                onChange={(patch) => setCard((c) => ({ ...c, ...patch }))} />
                            )}
                            <p className="text-xs text-zinc-500">{t("Recorded when you check the guest in.")}</p>
                          </>
                        )}
                      </div>
                    )}
                    {payer === "Company" && flow.billing.billing_rules.length > 0 && (
                      <div className="rounded-xl border border-zinc-200 bg-white p-4 text-sm">
                        <p className="mb-1 font-semibold text-zinc-800">{t("What the company pays")}</p>
                        <ul className="space-y-0.5 text-zinc-600">
                          {flow.billing.billing_rules.map((b) => (
                            <li key={b.charge_type}>
                              {t(b.charge_type)}: {t(b.pay_by)}
                            </li>
                          ))}
                        </ul>
                        {sellsAlcohol() && <p className="mt-1 text-xs text-zinc-400">{t("Alcohol is always paid by the guest.")}</p>}
                      </div>
                    )}
                    {payer === "Company" && otaBilled && flow.billing.company && (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                        {t("The room is billed to {account}. The guest pays only the extras.", { account: otaBilled })}
                      </p>
                    )}
                    {payer === "OTA prepaid" && flow.billing.ota_offer && (
                      <OtaAccountOffer offer={flow.billing.ota_offer} busy={busy} onBill={(a) => void billToOtaAccount(a)} />
                    )}
                    {payer === "OTA prepaid" && (
                      <p className="text-sm text-zinc-600">
                        {t("Do not take money for the room. Extras are paid by the guest.")}
                      </p>
                    )}
                  </>
                )}
                {s.step_key === "assign_room" && (
                  <>
                    {flow.room.entire_place && !flow.room.room ? (
                      <p className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-base">
                        {t("Whole place: rooms {rooms}", { rooms: flow.room.entire_place.join(", ") })}
                      </p>
                    ) : flow.room.room ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <p className="text-lg font-semibold">{flow.room.room_number ?? ""}</p>
                          <span className="text-sm text-zinc-500">{flow.room.room_type_name}</span>
                          {flow.room.housekeeping_status && (
                            <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-semibold", hkTone[flow.room.housekeeping_status] ?? "border-zinc-200 text-zinc-600")}>
                              {t(flow.room.housekeeping_status)}
                            </span>
                          )}
                          {flow.room.ready_by && <ReadyBy at={flow.room.ready_by} />}
                          {r.status === "Confirmed" && (
                            <Button variant="outline" className="ms-auto" onClick={() => setUpgrade(true)}>
                              {rental ? t("Change unit") : t("Change room or upgrade")}
                            </Button>
                          )}
                        </div>
                        {flow.room.housekeeping_status === "Dirty" && (
                          <p className="text-sm font-medium text-rose-700">
                            {rental
                              ? t("This unit is not cleaned yet. Ask housekeeping first.")
                              : t("This room is not cleaned yet. Pick a clean room, or ask housekeeping first.")}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {flow.rooms.length === 0 ? (
                          <p className="text-sm text-rose-700">
                            {t("No free room of this type for these dates. Try an upgrade to another type.")}
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {flow.rooms.map((x) => (
                              <button
                                key={x.name}
                                type="button"
                                onClick={() => setRoom(x.name)}
                                aria-pressed={room === x.name}
                                className={cn(
                                  "rounded-xl border px-3 py-2 text-start transition",
                                  room === x.name
                                    ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100"
                                    : "border-zinc-200 bg-white hover:border-brand-300",
                                )}
                              >
                                <span className="block text-lg font-semibold">{x.room_number}</span>
                                <span className={cn("mt-1 inline-block rounded-full border px-2 py-0.5 text-xs font-semibold", hkTone[x.housekeeping_status] ?? "border-zinc-200 text-zinc-600")}>
                                  {t(x.housekeeping_status || "Unknown")}
                                </span>
                                {x.ready_by && <ReadyBy at={x.ready_by} className="mt-1 block" />}
                              </button>
                            ))}
                          </div>
                        )}
                        <Button variant="outline" onClick={() => setUpgrade(true)}>
                          {t("Upgrade or another type")}
                        </Button>
                      </div>
                    )}
                    {keysStep && flow.keys.access_instructions && (
                      <div className="border-t border-zinc-100 pt-3">
                        <p className="text-sm font-medium text-zinc-800">{t("Keys or access")}</p>
                        <p className="mt-1 whitespace-pre-line rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
                          {flow.keys.access_instructions}
                        </p>
                      </div>
                    )}
                    {keysStep && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-zinc-100 pt-3">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={giveKeys}
                            onChange={(e) => setGiveKeys(e.target.checked)}
                          />
                          {rental ? t("Give keys") : t("Give room keys")}
                        </label>
                        {giveKeys && (
                          <>
                            <span className="flex items-center gap-2">
                              <Button variant="outline" className="size-8 p-0" aria-label={t("Fewer keys")}
                                disabled={keyCount <= 1} onClick={() => setKeyCount((n) => Math.max(1, n - 1))}>
                                −
                              </Button>
                              <span className="w-5 text-center text-sm font-semibold tabular-nums">{keyCount}</span>
                              <Button variant="outline" className="size-8 p-0" aria-label={t("More keys")}
                                disabled={keyCount >= 10} onClick={() => setKeyCount((n) => Math.min(10, n + 1))}>
                                +
                              </Button>
                            </span>
                            {flow.keys.manual ? (
                              <input
                                className={cn(inputCls, "min-w-40 flex-1 py-1.5")}
                                placeholder={t("Key card numbers (optional)")}
                                aria-label={t("Key card numbers (optional)")}
                                value={keyCards}
                                onChange={(e) => setKeyCards(e.target.value)}
                              />
                            ) : (
                              <span className="text-xs text-zinc-500">
                                {t("{lock} makes the keys when you check the guest in.", { lock: flow.keys.adapter_label })}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
                {s.step_key === "security_deposit" && (
                  <>
                    {!flow.deposit.satisfied && (
                      <TillCard till={flow.till} onOpened={load} purpose={t("to take the deposit")} />
                    )}
                    {flow.deposit.security.status !== "None" && (
                      <SecurityDepositPanel
                        reservation={r.name}
                        deposit={flow.deposit.security}
                        canStart
                        optional
                        onChanged={load}
                      />
                    )}
                    {flow.deposit.advance_due > 0 && (
                      <DepositPanel
                        reservation={r.name}
                        deposit={flow.deposit.advance}
                        guestPhone={flow.guest.phone}
                        onChanged={() => load()}
                      />
                    )}
                    {flow.deposit.satisfied && (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                        {flow.deposit.security.status === "Waived"
                          ? t("Security deposit waived. Continue.")
                          : t("Security deposit is taken. Continue.")}
                      </p>
                    )}
                  </>
                )}
                {s.step_key === "registration_card" && (
                  <>
                    <a
                      href={toFullPath(`/grc/${r.name}${inHouse ? "" : "?arriving=1"}`)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
                    >
                      <Printer className="size-4" aria-hidden /> {t("Open the card to show or print")}
                    </a>
                    {flow.grc.signed && !signature && (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                        {t("The guest already signed (online or earlier). Continue, or ask them to sign again below.")}
                      </p>
                    )}
                    <div>
                      <p className="mb-1 text-sm font-medium text-zinc-700">{t("Guest signs here")}</p>
                      <SignaturePad onChange={setSignature} />
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={onPaper}
                        onChange={(e) => setOnPaper(e.target.checked)}
                      />
                      {t("The guest signed the printed card")}
                    </label>
                  </>
                )}
                {s.step_key === "stay_info" && (
                  <>
                    <StayInfoCard flow={flow} />
                    {s.state !== "done" && (
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4" checked={!!ticked.stay_info}
                          onChange={(e) => setTicked((x) => ({ ...x, stay_info: e.target.checked }))} />
                        {t("Told the guest")}
                      </label>
                    )}
                  </>
                )}
                {s.step_key === "guest_requests" && (
                  <>
                    <div className="flex flex-wrap gap-2">
                      {flow.request_presets.map((p) => {
                        const on = requests.includes(p.key)
                        return (
                          <button
                            key={p.key}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              touched.current = true
                              setRequests((xs) => (on ? xs.filter((x) => x !== p.key) : [...xs, p.key]))
                            }}
                            className={cn(
                              "rounded-full border px-3 py-1.5 text-sm font-medium",
                              on ? "border-brand-500 bg-brand-50 text-brand-800" : "border-zinc-300 bg-white text-zinc-700",
                            )}
                          >
                            {on && <Check className="me-1 inline size-3.5" aria-hidden />}
                            {t(REQUEST_LABEL[p.key] ?? p.label)}
                          </button>
                        )
                      })}
                    </div>
                    {flow.request_presets.filter((p) => p.priced && requests.includes(p.key)).map((p) => (
                      <label key={p.key} className="flex items-center gap-2 text-sm">
                        <span className="w-40 text-zinc-600">{t("Price for {what}", { what: t(REQUEST_LABEL[p.key] ?? p.label) })}</span>
                        <input className={cn(inputCls, "w-36")} inputMode="decimal" placeholder={t("Free")}
                          value={prices[p.key] ?? ""}
                          onChange={(e) => setPrices((x) => ({ ...x, [p.key]: e.target.value.replace(/[^0-9.]/g, "") }))} />
                      </label>
                    ))}
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-zinc-500">{t("Anything else (optional)")}</span>
                      <textarea className={inputCls} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
                    </label>
                    <p className="text-xs text-zinc-500">
                      {t("Each request becomes a task for the right team. A price goes on the guest's bill.")}
                    </p>
                  </>
                )}
                {s.step_key === "room_charges" && (
                  <>
                    {flow.room_charges.recommend_block && (
                      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        {t("The OTA paid the room and nothing is held for extras. Blocking charges to the room is safer.")}
                      </p>
                    )}
                    <div className="grid gap-2 sm:grid-cols-2">
                    <Choice
                      selected={allowCharges === true}
                      onClick={() => setAllowCharges(true)}
                      title={rental ? t("Allow charges to the unit") : t("Allow charges to the room")}
                      hint={t("Restaurant, laundry and minibar go on the guest's bill.")}
                    />
                    <Choice
                      selected={allowCharges === false}
                      onClick={() => setAllowCharges(false)}
                      title={rental ? t("Block charges to the unit") : t("Block charges to the room")}
                      hint={rental ? t("The guest pays at the outlet.") : t("The guest pays at the outlet. Outlets cannot post to this room.")}
                    />
                    </div>
                    {allowCharges === false && (
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-zinc-500">{t("Why (optional)")}</span>
                        <input className={inputCls} value={chargesReason} onChange={(e) => setChargesReason(e.target.value)} />
                      </label>
                    )}
                  </>
                )}
                {own && (
                  <>
                    {s.instruction && <p className="text-sm text-zinc-600">{s.instruction}</p>}
                    {s.prompt_to_guest && (
                      <p className="rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-700">{s.prompt_to_guest}</p>
                    )}
                    {s.state !== "done" && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4"
                          checked={!!ticked[s.step_key]}
                          onChange={(e) => setTicked((x) => ({ ...x, [s.step_key]: e.target.checked }))}
                        />
                        {t("Done")}
                      </label>
                    )}
                  </>
                )}
                {s.done_by && s.state !== "todo" && (
                  <p className="text-xs text-zinc-400">
                    {s.state === "skipped"
                      ? t("Skipped by {who} at {when}", { who: who(s.done_by), when: when(s.done_at) })
                      : t("Done by {who} at {when}", { who: who(s.done_by), when: when(s.done_at) })}
                  </p>
                )}
              </Section>
            )
          }
          const left = waiting.filter((s) => parts.more.includes(s))
          return (
            <>
              {parts.main.map((s, i) => renderPart(s, i + 1))}
              {parts.more.length > 0 && (
                <section className="rounded-xl border border-zinc-200 bg-zinc-50/60">
                  <button
                    type="button"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((o) => !o)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-4 py-3 text-start"
                  >
                    <h3 className="shrink-0 text-sm font-semibold text-zinc-900">{t("More")}</h3>
                    <span className={cn("ms-auto min-w-0 truncate text-end text-sm", left.length ? "text-amber-700" : "text-zinc-500")}>
                      {left.length
                        ? t("Still to do: {steps}", { steps: left.map(titleOf).join(", ") })
                        : parts.more.map(titleOf).join(", ")}
                    </span>
                    <ChevronDown
                      aria-hidden
                      className={cn("size-4 shrink-0 text-zinc-400 transition-transform", moreOpen && "rotate-180")}
                    />
                  </button>
                  {/* folded, not removed, as in a section */}
                  <div className={cn("space-y-2 px-2 pb-2", !moreOpen && "hidden")}>{parts.more.map((s) => renderPart(s))}</div>
                </section>
              )}
            </>
          )
          })()}
        </div>
      )}

      {upgrade && flow && (
        <RoomChangeDialog
          reservation={flow.reservation.name}
          currentRoomNumber={flow.room.room_number}
          onClose={() => setUpgrade(false)}
          onMoved={async () => {
            setUpgrade(false)
            await load()
          }}
        />
      )}
    </Sheet>
  )
}

function StayInfoCard({ flow }: { flow: Flow }) {
  const { t } = useT()
  const info = flow.stay_info
  const lines: [string, string][] = (
    [
      [t("Wi-Fi"), info.guest_wifi_name],
      [t("Wi-Fi password"), info.guest_wifi_password],
      [t("Breakfast"), info.breakfast_hours],
      [t("Check-out time"), info.checkout_time],
      [t("Emergency number"), info.emergency_number],
      [t("Good to know"), info.guest_info_note],
    ] as [string, string][]
  ).filter(([, v]) => v)
  const text = lines.map(([k, v]) => `${k}: ${v}`).join("\n")
  const phone = isMaskedContact(flow.guest.phone) ? "" : (flow.guest.phone ?? "").replace(/[^\d]/g, "")

  function print() {
    const w = window.open("", "_blank", "width=420,height=600")
    if (!w) return
    const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c)
    w.document.write(
      `<html><head><title>${esc(t("Stay info"))}</title></head><body style="font-family:system-ui;padding:24px">` +
        `<h2>${esc(flow.reservation.guest_name)}</h2>` +
        lines.map(([k, v]) => `<p><b>${esc(k)}</b><br>${esc(v).replace(/\n/g, "<br>")}</p>`).join("") +
        `</body></html>`,
    )
    w.document.close()
    w.focus()
    w.print()
  }

  return (
    <div className="space-y-4">
      <dl className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white px-4">
        {lines.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 py-2">
            <dt className="flex items-center gap-1.5 text-sm text-zinc-500">
              {k === t("Wi-Fi") && <Wifi className="size-4" aria-hidden />}
              {translateUI(k)}
            </dt>
            <dd className="whitespace-pre-line text-end text-base font-medium text-zinc-900">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={print}>
          <Printer className="size-4" aria-hidden /> {t("Print")}
        </Button>
        {phone && (
          <a
            href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <MessageCircle className="size-4" aria-hidden /> {t("Send on WhatsApp")}
          </a>
        )}
      </div>
    </div>
  )
}

/** When a room still being cleaned is due; the day is added unless it is today. */
function ReadyBy(props: { at: string; className?: string }) {
  const { t } = useT()
  const at = new Date(props.at.replace(" ", "T"))
  const today = at.toDateString() === new Date().toDateString()
  const time = at.toLocaleString(uiDateLocale(undefined), {
    ...(today ? {} : { day: "numeric", month: "short" }), hour: "numeric", minute: "2-digit",
  })
  return <span className={cn("text-xs text-zinc-600", props.className)}>{t("Ready by {time}", { time })}</span>
}

/** The time Check in will record: the present, not the policy time. Check-out
 *  stays on the policy time whenever the guest arrives. */
function ArrivalTime(props: { now: string; checkOutDate: string; checkOutBy: string }) {
  const { t } = useT()
  const [opened] = useState(() => Date.now())
  const [passed, setPassed] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setPassed(Date.now() - opened), 10_000)
    return () => clearInterval(id)
  }, [opened])
  const locale = uiDateLocale(undefined)
  const now = new Date(new Date(props.now.replace(" ", "T")).getTime() + passed)
  const day = new Date(`${props.checkOutDate}T00:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short" })
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 px-4 py-3">
      <div>
        <dt className="text-xs text-zinc-500">{t("Check-in time")}</dt>
        <dd className="font-semibold tabular-nums">
          {now.toLocaleString(locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-zinc-500">{t("Check-out time")}</dt>
        <dd className="font-semibold tabular-nums">{`${day}, ${arrivalTime(props.checkOutBy, locale)}`}</dd>
      </div>
      <p className="col-span-2 text-xs text-zinc-500">
        {t("Check-in records the present time. If the guest came earlier, correct it on the registration card afterwards.")}
      </p>
    </dl>
  )
}
