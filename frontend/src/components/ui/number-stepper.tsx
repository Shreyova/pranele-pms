import { Minus, Plus } from "lucide-react"
import { useT } from "../../lib/i18n"

const step = "grid size-8 shrink-0 place-items-center text-zinc-500 hover:bg-zinc-100 disabled:opacity-40"

/** A whole number from 0 up, typed or stepped. The buttons are for a mouse or
 *  a finger; Tab goes from one number to the next. */
export function NumberStepper({ value, onChange, label }: {
  /** "" is not counted yet */
  value: string
  onChange: (v: string) => void
  label: string
}) {
  const { t } = useT()
  const n = Number(value) || 0
  return (
    <span className="inline-flex items-center overflow-hidden rounded-lg border border-zinc-300 bg-white focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-brand-600">
      <button type="button" tabIndex={-1} className={step} disabled={!n} aria-label={`${label}: ${t("Remove one")}`}
        onClick={() => onChange(n > 1 ? String(n - 1) : "")}>
        <Minus className="size-3.5" aria-hidden />
      </button>
      <input className="h-8 w-12 bg-transparent text-center text-sm tabular-nums outline-none" inputMode="numeric"
        aria-label={label} placeholder="0" value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      <button type="button" tabIndex={-1} className={step} aria-label={`${label}: ${t("Add one")}`}
        onClick={() => onChange(String(n + 1))}>
        <Plus className="size-3.5" aria-hidden />
      </button>
    </span>
  )
}
