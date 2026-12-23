/** The times a time dropdown offers: every half hour of the day, plus the
 * current value when it falls between them (a property standard of 12:15
 * must still show as chosen). Both as "HH:MM", in order.
 *
 * The booking screen used the browser's time box, which on a tablet opens a
 * clock face over the form - staff swiping to scroll kept landing on it. A
 * plain list is one tap and never covers the form.
 */
export function timeChoices(current?: string | null, stepMinutes = 30): string[] {
  const out: string[] = []
  for (let m = 0; m < 24 * 60; m += stepMinutes) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`)
  }
  const cur = (current || "").slice(0, 5)
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(cur) && !out.includes(cur)) {
    out.push(cur)
    out.sort()
  }
  return out
}

/** A server time ("2026-12-23 20:05:00") as "23 Dec, 8:05 PM". */
export function dayAndTime(at: string, locale?: string | string[]): string {
  const d = new Date(at.slice(0, 19).replace(" ", "T"))
  if (Number.isNaN(d.getTime())) return at
  return d.toLocaleString(locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
}

/** A guest's arrival time for the screen: "14:30" the way the language writes
 *  the time (2:30 PM), anything else ("after dinner") as they said it. */
export function arrivalTime(eta: string, locale?: string | string[]): string {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/.exec(eta.trim())
  if (!m) return eta.trim()
  return new Date(2000, 0, 1, +m[1], +m[2]).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })
}
