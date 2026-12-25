import { ChevronDown, ChevronUp, ChevronsUp, CircleCheck, CircleDot, Equal, TriangleAlert, Clock, type LucideIcon } from "lucide-react"

import { useT } from "../lib/i18n"
import { span, ticketOpen, type Ticket } from "../lib/tickets"
import { cn } from "../lib/utils"

const PRIORITY: Record<string, [LucideIcon, string]> = {
  Urgent: [ChevronsUp, "text-rose-600"],
  High: [ChevronUp, "text-amber-600"],
  Medium: [Equal, "text-sky-600"],
  Low: [ChevronDown, "text-zinc-500"],
}

/** How urgent, by its sign and its name. */
export function TicketPriority({ priority }: { priority: string }) {
  const { t } = useT()
  const [Icon, tone] = PRIORITY[priority] ?? PRIORITY.Medium
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Icon className={cn("size-4 shrink-0", tone)} aria-hidden />
      {t(priority)}
    </span>
  )
}

export function TicketStatus({ status }: { status: string }) {
  const { t } = useT()
  const [Icon, tone] = !ticketOpen(status) ? [CircleCheck, "text-emerald-600"] as const
    : status === "Open" ? [Clock, "text-amber-600"] as const : [CircleDot, "text-brand-600"] as const
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
      {t(status)}
    </span>
  )
}

/** The time left, or how late it is; for a solved one, only that it was late. */
export function TicketTime({ ticket }: { ticket: Pick<Ticket, "status" | "overdue" | "breached" | "minutes_left"> }) {
  const { t } = useT()
  const late = (text: string) => (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-rose-700">
      <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
      {text}
    </span>
  )
  if (!ticketOpen(ticket.status)) return ticket.breached ? late(t("SLA breached")) : <>-</>
  if (ticket.overdue) return late(t("overdue by {t}", { t: span(ticket.minutes_left) }))
  return ticket.minutes_left == null ? <>-</> : <span className="whitespace-nowrap">{t("{t} left", { t: span(ticket.minutes_left) })}</span>
}
