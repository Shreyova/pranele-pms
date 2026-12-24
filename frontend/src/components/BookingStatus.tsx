import {
  CircleCheck, CircleCheckBig, CircleDashed, CircleDot, CirclePause, CircleX, Hourglass, Inbox, UserX, Wallet,
  type LucideIcon,
} from "lucide-react"

import { useT } from "../lib/i18n"
import { cn } from "../lib/utils"

/** The bookings list covers every status, so each has its own sign; the ones
 *  not confirmed yet are all muted. Confirmed is blue and Checked In green on
 *  every page, as in StayStatus. */
const LOOK: Record<string, [LucideIcon, string]> = {
  Confirmed: [CircleDot, "text-brand-600"],
  "Checked In": [CircleCheck, "text-emerald-600"],
  "Checked Out": [CircleCheckBig, "text-zinc-400"],
  Cancelled: [CircleX, "text-rose-600"],
  "No Show": [UserX, "text-amber-600"],
  Waitlist: [Hourglass, "text-zinc-400"],
  Requested: [Inbox, "text-zinc-400"],
  Held: [CirclePause, "text-zinc-400"],
  "Pending Payment": [Wallet, "text-zinc-400"],
  // a trip of several stays
  Booked: [CircleDot, "text-brand-600"],
  "In stay": [CircleCheck, "text-emerald-600"],
  Completed: [CircleCheckBig, "text-zinc-400"],
}

export default function BookingStatus({ status, chip }: { status: string; chip?: boolean }) {
  const { t } = useT()
  const [Icon, tone] = LOOK[status] ?? [CircleDashed, "text-zinc-400"]
  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-700",
      chip && "rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium",
    )}>
      <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
      {t(status)}
    </span>
  )
}
