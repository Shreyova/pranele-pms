import type { ReactNode } from "react"
import {
  AlarmClock,
  BedDouble,
  Bell,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  CalendarX,
  Clock,
  Coins,
  CreditCard,
  DoorOpen,
  Dumbbell,
  Gauge,
  Handshake,
  Info,
  KeyRound,
  ListChecks,
  ListTodo,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Moon,
  Package,
  Percent,
  Phone,
  PlugZap,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  Trash2,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react"

import { InfoTip } from "../../components/InfoTip"
import { useT } from "../../lib/i18n"
import { cn } from "../../lib/utils"

/** The sign of each section kamra.settings sends; a new one gets the sliders. */
export const SECTION_ICON: Record<string, LucideIcon> = {
  identity: Building2,
  location: MapPin,
  contact: Phone,
  agent_engines: Bot,
  times: Clock,
  cancellation: CalendarX,
  deposits: Wallet,
  rate_changes: RefreshCw,
  retention: Trash2,
  arrivals: LogIn,
  guest_messages: MessageSquare,
  recreation_members: Dumbbell,
  door_locks: KeyRound,
  guest_info: Info,
  guest_alerts: Bell,
  after_stay: Handshake,
  room_at_booking: BedDouble,
  holds: Timer,
  noshow: Moon,
  nightaudit: AlarmClock,
  auditchecks: ListChecks,
  dayview: CalendarClock,
  checkout: LogOut,
  sla: Timer,
  turnover: DoorOpen,
  quality: ShieldCheck,
  bookings: BookOpen,
  kot: Receipt,
  tables: Utensils,
  stock: Package,
  external_pos: PlugZap,
  menu_masters: ListTodo,
  margins: Percent,
  payments: CreditCard,
  tasting: Utensils,
  followup: Phone,
  inventory: Gauge,
  tax: Percent,
  payment_methods: CreditCard,
  rounding: Coins,
  fees: Receipt,
  corporate: Building2,
  credit: Handshake,
  erpnext: BookOpen,
  cashier: Wallet,
  fx: Coins,
  stock_entries: Package,
  location_search: Search,
  payment: CreditCard,
}

const TONES = [
  { tile: "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300", band: "bg-blue-50/70 dark:bg-blue-500/10" },
  { tile: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300", band: "bg-emerald-50/70 dark:bg-emerald-500/10" },
  { tile: "bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300", band: "bg-violet-50/70 dark:bg-violet-500/10" },
  { tile: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300", band: "bg-amber-50/70 dark:bg-amber-500/10" },
]

/** One section of a settings page: its sign and name on a faint band, what it
 *  is for behind the (i), and its rows under hairlines. */
export function SettingsCard({ id, icon: Icon = SlidersHorizontal, tone = 0, title, tip, action, children }: {
  id: string
  icon?: LucideIcon
  /** its place on the page: the colours take turns */
  tone?: number
  title: string
  tip?: string
  /** its own buttons, at the end of the band */
  action?: ReactNode
  children: ReactNode
}) {
  const { t } = useT()
  const { tile, band } = TONES[tone % TONES.length]
  return (
    <section aria-labelledby={id} className="rounded-xl border border-zinc-200 bg-white shadow-sm">
      <header className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-t-xl border-b border-zinc-200 px-5 py-2.5", band)}>
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", tile)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <h2 id={id} className="text-sm font-semibold text-zinc-900">{t(title)}</h2>
        {tip ? <InfoTip label={title}>{t(tip)}</InfoTip> : null}
        {action ? <div className="ms-auto flex flex-wrap gap-2">{action}</div> : null}
      </header>
      <div className="divide-y divide-zinc-100">{children}</div>
    </section>
  )
}
