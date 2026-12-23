type T = (s: string) => string
type Tn = (n: number, one: string, many: string) => string

/** "2 nights", or "Day use" for a stay that leaves the day it arrives. */
export const stayNights = (nights: number, t: T, tn: Tn) =>
  nights > 0 ? tn(nights, "{n} night", "{n} nights") : t("Day use")
