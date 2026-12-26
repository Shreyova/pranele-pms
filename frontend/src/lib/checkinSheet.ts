/** The one step check-in cannot do without. */
export const ROOM_STEP = "assign_room"

/** What the rules below read of kamra.checkin.checkin_flow. */
export interface SheetFacts {
  reservation: { status: string }
  guest: { full_name: string; id_status: string }
  ids: { ok: boolean; missing: string[] }
  deposit: { satisfied: boolean; advance_due: number }
  grc: { signed: boolean }
}

interface SheetStep {
  step_key: string
  state: string
}

/** What the desk has filled in and not saved yet. */
export interface SheetDraft {
  idTyped: boolean
  signed: boolean
  /** the property's own steps, ticked */
  ticked: Record<string, boolean>
}

/** Nothing left for the desk in this section: it starts folded and ticked. */
export function settled(f: SheetFacts, s: SheetStep): boolean {
  switch (s.step_key) {
    case "guest_ids":
      return f.ids.ok && f.guest.id_status !== "expired"
    case "security_deposit":
      return f.deposit.satisfied && f.deposit.advance_due <= 0
    case "registration_card":
      return f.grc.signed || s.state === "done"
    case ROOM_STEP:
      // always in sight until the guest is in it
      return f.reservation.status === "Checked In"
    default:
      return s.state === "done"
  }
}

/** Will the Check in button finish this step, as the sheet stands now? */
export function willFinish(f: SheetFacts, s: SheetStep, d: SheetDraft): boolean {
  if (s.state === "done") return true
  switch (s.step_key) {
    case "guest_ids":
      return f.ids.ok || (d.idTyped && f.ids.missing.length === 1 && f.ids.missing[0] === f.guest.full_name)
    case "security_deposit":
      return f.deposit.satisfied
    case "registration_card":
      return d.signed || f.grc.signed
    case "billing_check":
    case "room_charges":
    case ROOM_STEP:
      return true
    default:
      return !!d.ticked[s.step_key]
  }
}

/** Required and still open: Check in waits for these, and "Check in, finish
 *  later" does not. The deposit is optional and never holds it. */
export function holdsCheckIn(f: SheetFacts, s: SheetStep & { is_blocking?: unknown }, d: SheetDraft): boolean {
  return !!s.is_blocking && s.step_key !== "security_deposit" && !willFinish(f, s, d)
}

/** The three parts of the sheet, in this order. Every other step, and any the
 *  property added, folds under More. */
export const MAIN_PARTS: readonly string[] = ["guest_ids", ROOM_STEP, "billing_check"]

export function sheetParts<S extends { step_key: string }>(sections: S[]): { main: S[]; more: S[] } {
  return {
    main: MAIN_PARTS.flatMap((k) => sections.filter((s) => s.step_key === k)),
    more: sections.filter((s) => !MAIN_PARTS.includes(s.step_key)),
  }
}

/** Does the guest settle the room at the desk, or does someone else pay it? */
export const guestPays = (payer: string) => payer === "Guest" || payer === "OTA, guest pays here"

/** What the desk is about to take with Check in: 0 when nothing, null when
 *  the amount typed is not one that can be taken. */
export function takingNow(mode: string, typed: string, balance: number): number | null {
  if (!mode) return 0
  const n = Number(typed)
  return typed.trim() && Number.isFinite(n) && n > 0 && n <= balance + 0.001 ? n : null
}
