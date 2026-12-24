import { CircleCheck, CircleSlash, CircleX, Clock, type LucideIcon } from "lucide-react"
import { useT } from "../lib/i18n"

export type RuleStatus = "Active" | "Disabled" | "Used up" | "Expired"

const LOOK: Record<RuleStatus, [LucideIcon, string]> = {
  Active: [CircleCheck, "text-emerald-600"],
  Disabled: [CircleSlash, "text-zinc-400"],
  "Used up": [CircleX, "text-zinc-400"],
  Expired: [Clock, "text-zinc-400"],
}

/** Active or Disabled, for a list of rules that can be switched off. `ended`
 *  is why one that is still switched on no longer works. */
export default function ActiveStatus({ disabled, ended }: {
  disabled: unknown
  ended?: "Used up" | "Expired" | null
}) {
  const { t } = useT()
  const status: RuleStatus = Number(disabled) > 0 ? "Disabled" : ended ?? "Active"
  const [Icon, tone] = LOOK[status]
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={`size-3.5 shrink-0 ${tone}`} aria-hidden />
      {t(status)}
    </span>
  )
}
