/** The one step check-in cannot do without. */
export const ROOM_STEP = "assign_room"

/** What the rules below read of kamra.checkin.checkin_flow. */
export interface SheetFacts {
  reservation: { status: string }
  guest: { full_name: string; id_status: string }
  ids: { ok: boolean; missing: string[] }
  deposit: { satisfied: boolean; advance_due: number }
  grc: { signed: boolean }
  records: Record<string, { state: string } | undefined>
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

/** The desk chose to go on without the deposit. It stays owed, and taking or
 *  waiving it later still closes the step. */
export const wentWithoutDeposit = (f: SheetFacts) =>
  !f.deposit.satisfied && f.records.security_deposit?.state === "skipped"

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

/** Required, still open and not decided: Check in waits for these, and
 *  "Check in, finish later" does not. */
export function holdsCheckIn(f: SheetFacts, s: SheetStep & { is_blocking?: unknown }, d: SheetDraft): boolean {
  if (!s.is_blocking || willFinish(f, s, d)) return false
  return !(s.step_key === "security_deposit" && wentWithoutDeposit(f))
}
