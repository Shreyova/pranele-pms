import { t } from "./i18n"

export const TICKET_CATEGORIES = [
  "Housekeeping", "Room Service", "Maintenance", "Front Desk",
  "Concierge", "Complaint", "Other",
]
export const TICKET_PRIORITIES = ["Low", "Medium", "High", "Urgent"]

export interface Ticket {
  name: string
  subject: string
  category: string
  priority: string
  status: string
  source: string
  room: string | null
  /** the first ticket of a problem raised for several rooms at once */
  linked_to?: string | null
  /** how many other tickets share this problem */
  linked_count?: number
  guest_name: string | null
  due_by: string
  breached: 0 | 1
  overdue: boolean
  creation: string
  assigned_to_user: string | null
  assigned_to_name: string | null
  resolved_by: string | null
  resolved_by_name: string | null
  age_hours: number
  minutes_left: number | null
  reopened_count?: number
}

export interface TicketEvent {
  kind: string
  by: string | null
  by_name: string | null
  at: string
  from_value: string | null
  to_value: string | null
  from_name?: string | null
  to_name?: string | null
  note: string | null
}

export interface TicketDetail extends Ticket {
  description: string | null
  resolution_note: string | null
  assigned_by_name: string | null
  assigned_at: string | null
  first_response_at: string | null
  response_minutes: number | null
  resolve_minutes: number | null
  resolved_on: string | null
  events: TicketEvent[]
  linked: { name: string; room: string | null; status: string; assigned_to_user: string | null }[]
}

export interface Staff {
  user: string
  name: string
}

export const ticketOpen = (status: string) => status === "Open" || status === "In Progress"

/** "45 min", "5.4 h" or "1.1 d", whether left or past. */
export function span(mins: number | null | undefined): string {
  if (mins == null) return "-"
  const a = Math.abs(mins)
  if (a < 60) return t("{n} min", { n: a })
  if (a < 1440) return `${(a / 60).toFixed(1)} h`
  return `${(a / 1440).toFixed(1)} d`
}

export const roomNo = (r: string) => r.split("-").pop() ?? ""

/** Who has an open one, who solved the others. */
export const ticketHolder = (r: Ticket) =>
  ticketOpen(r.status) ? r.assigned_to_name || r.assigned_to_user || t("Unassigned")
    : t("solved by {who}", { who: r.resolved_by_name || t("not recorded") })
