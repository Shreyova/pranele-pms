/** What the Check out button reads, one plain fact each. */
export interface CheckoutFacts {
  /** Front Desk or Hotel Admin */
  mayCheckOut: boolean
  /** room items not checked yet, and no reason given to go without */
  roomUnchecked: boolean
  /** leaving before the booked date, not shortened yet */
  leavingEarly: boolean
  /** the property's policy bills every night, so they may stay on the bill */
  mayKeepNights: boolean
  keepNights: boolean
  /** a late check-out fee is typed but not on the bill */
  lateFeeTyped: boolean
  /** a company pays part of the bill, and the guest has agreed */
  companyPays: boolean
  companyOk: boolean
  creditBlocked: boolean
  mayOverrideCredit: boolean
  overrideReason: boolean
  /** nothing owed either way, or a manager let the group go */
  settled: boolean
  tillOpen: boolean
  /** the server's own yes for this stay as it stands */
  serverSaysYes: boolean
}

export type CheckoutWait =
  | "role" | "room" | "early" | "late_fee" | "company" | "override"
  | "till" | "settle" | "blocked"

/** The first thing Check out still waits for, or null when it can go. The
 *  server checks everything again; this only says it before the click. */
export function checkoutWaitsFor(f: CheckoutFacts): CheckoutWait | null {
  if (!f.mayCheckOut) return "role"
  if (f.roomUnchecked) return "room"
  if (f.leavingEarly && !(f.mayKeepNights && f.keepNights)) return "early"
  if (f.lateFeeTyped) return "late_fee"
  if (f.companyPays && !f.companyOk) return "company"
  if (f.creditBlocked && f.mayOverrideCredit && !f.overrideReason) return "override"
  if (!f.settled) return f.tillOpen ? "settle" : "till"
  return f.serverSaysYes ? null : "blocked"
}

/** Can one press take what is owed and check the guest out? Only when the
 *  money is all it still waits for: nothing to give back, and no other reason from the server. */
export function takesAndLeaves(wait: CheckoutWait | null, f: {
  owed: number
  refund: number
  otherProblems: number
}): boolean {
  return wait === "settle" && f.owed > 0 && f.refund <= 0 && f.otherProblems === 0
}
