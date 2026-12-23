import { CircleCheck, CircleDashed, CircleDot, CircleX, Star, Users, type LucideIcon } from "lucide-react"

import { useT } from "../lib/i18n"
import { cn } from "../lib/utils"

const LOOK: Record<string, [LucideIcon, string]> = {
  Confirmed: [CircleDot, "text-brand-600"],
  Held: [CircleDashed, "text-amber-600"],
  "Pending Payment": [CircleDashed, "text-amber-600"],
  "Checked In": [CircleCheck, "text-emerald-600"],
  "Checked Out": [CircleCheck, "text-zinc-400"],
  "No Show": [CircleX, "text-rose-600"],
  Cancelled: [CircleX, "text-zinc-400"],
}

function Pill({ icon: Icon, tone, label }: { icon: LucideIcon; tone: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
      {label}
    </span>
  )
}

/** A stay's status in the desk lists: an icon and the word, with VIP and
 *  Group beside it. */
export default function StayStatus({ status, vip, group }: { status: string; vip?: boolean; group?: boolean }) {
  const { t } = useT()
  const [icon, tone] = LOOK[status] ?? [CircleDashed, "text-zinc-400"]
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-0.5 @3xl:flex-nowrap">
      <Pill icon={icon} tone={tone} label={t(status)} />
      {vip ? <Pill icon={Star} tone="fill-current text-violet-600 dark:text-violet-400" label={t("VIP")} /> : null}
      {group ? <Pill icon={Users} tone="text-violet-600 dark:text-violet-400" label={t("Group")} /> : null}
    </span>
  )
}
