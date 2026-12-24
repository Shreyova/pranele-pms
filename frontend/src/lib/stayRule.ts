import { t as translate } from "./i18n"

/** What a Rate Restriction can ask for. */
export interface StayRule {
  stop_sell?: number | boolean
  closed_to_arrival?: number | boolean
  closed_to_departure?: number | boolean
  min_nights?: number
  max_nights?: number
  cut_off_hours?: number
  max_advance_days?: number
}

/** The same in short: "Min 2 nights", "No arrival". */
export function ruleParts(r: StayRule, t: typeof translate): string[] {
  const n = (v?: number) => v ?? 0
  return [
    r.stop_sell && t("Stop-sell"),
    r.closed_to_arrival && t("No arrival"),
    r.closed_to_departure && t("No departure"),
    n(r.min_nights) > 0 && t("Min {n} nights", { n: n(r.min_nights) }),
    n(r.max_nights) > 0 && t("Max {n} nights", { n: n(r.max_nights) }),
    n(r.cut_off_hours) > 0 && t("Cut-off {n} h", { n: n(r.cut_off_hours) }),
    n(r.max_advance_days) > 0 && t("Max {n} days ahead", { n: n(r.max_advance_days) }),
  ].filter((x): x is string => !!x)
}
export const ruleText = (r: StayRule, t: typeof translate) => ruleParts(r, t).join(" · ")
