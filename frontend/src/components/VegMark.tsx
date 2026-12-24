import { t } from "../lib/i18n"
import { cn } from "../lib/utils"

/** The square with a dot that menus use, and a triangle for non-veg and egg, so it is not told by colour alone. */
export function VegMark({ veg, egg = false }: { veg: boolean; egg?: boolean }) {
  const label = t(egg ? "Egg" : veg ? "Veg" : "Non-veg")
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label}
      className={cn("mt-0.5 size-4 shrink-0", egg ? "text-amber-700" : veg ? "text-emerald-700" : "text-rose-700")}>
      <title>{label}</title>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {veg && !egg ? <circle cx="8" cy="8" r="3.5" fill="currentColor" /> : <path d="M8 4.2 12 11.4H4Z" fill="currentColor" />}
    </svg>
  )
}
