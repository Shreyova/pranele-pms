import {
  BarChart3,
  BookOpen,
  ChartLine,
  ClipboardCheck,
  FileSpreadsheet,
  FileX2,
  History,
  LayoutDashboard,
  MoonStar,
  ScrollText,
  Smartphone,
  Timer,
  TrendingUp,
  type LucideIcon,
} from "lucide-react"

import { openGates, type PropertyMode } from "./apps"
import { hasPerm } from "./can"

/** Every report, by area. Each sits in the app that owns it, so a person is
 *  offered only what their roles, the property's modules and its kind let
 *  them open; the page behind each link checks again. */

export interface ReportLink {
  to: string
  label: string
  blurb: string
  icon: LucideIcon
  app?: string
  roles?: string[]
  /** [doctype, permission type] the page behind it needs (roles = fallback) */
  perm?: [string, string]
  /** the kinds of property that use it; all when left out */
  modes?: PropertyMode[]
  /** the menu's own rule (AppNavItem.advanced): only a resort lists it, the
   *  search still finds it */
  advanced?: boolean
}

export interface ReportSection {
  title: string
  /** the icon's colours, and the faint wash of its tiles */
  tone: string
  wash: string
  items: ReportLink[]
}

const MONEY_ROLES = ["Finance", "Hotel Admin", "System Manager", "Administrator"]
// the report builder's own gate (custom_reports.py), not one app's
const BUILDER_ROLES = [...MONEY_ROLES, "Front Desk", "Revenue Manager", "Night Auditor",
  "Housekeeping", "Housekeeping Supervisor", "F&B Manager"]

// who sees the hotel's figures (kamra.dashboards.owner_snapshot)
const FIGURE_ROLES = [...MONEY_ROLES, "Revenue Manager", "Night Auditor"]

export const REPORT_SECTIONS: ReportSection[] = [
  {
    title: "Your reports",
    tone: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
    wash: "bg-blue-50/50 dark:bg-blue-500/5",
    items: [
      { to: "/reports/packs", label: "Department packs", blurb: "Front Office, Housekeeping, F&B, Engineering, Laundry and Hotel Manager — one page each, with week-over-week comparison, emailed weekly.", icon: ClipboardCheck, roles: BUILDER_ROLES, modes: ["hotel", "resort"] },
      { to: "/reports/custom", label: "Custom reports", blurb: "Build a report from arrivals, payments, POS and more; save it, share it, email it on a schedule.", icon: FileSpreadsheet, roles: BUILDER_ROLES },
    ],
  },
  {
    title: "Daily",
    tone: "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300",
    wash: "bg-orange-50/50 dark:bg-orange-500/5",
    items: [
      { to: "/owner", label: "Owner view", blurb: "Today, yesterday or the month on your phone: revenue, occupancy, money owed, the next 7 days and the last night audits.", icon: Smartphone,
        perm: ["Property", "view_flash"], roles: FIGURE_ROLES },
      { to: "/reports/flash", label: "Manager flash", blurb: "Occupancy, ADR, RevPAR, revenue and collections for a day, with the month to date.", icon: ChartLine, app: "finance",
        perm: ["Property", "view_flash"], roles: FIGURE_ROLES },
      { to: "/end-of-day", label: "Daily close history", blurb: "Each closed business date and its audit pack.", icon: MoonStar, app: "finance" },
      { to: "/cashier/shift-report", label: "Shift report", blurb: "What each till took, by payment mode.", icon: ScrollText, app: "finance" },
    ],
  },
  {
    title: "Revenue",
    tone: "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300",
    wash: "bg-cyan-50/50 dark:bg-cyan-500/5",
    items: [
      { to: "/dashboard", label: "Revenue dashboard", blurb: "Today and month to date by department, or the whole portfolio.", icon: LayoutDashboard, app: "revenue" },
      { to: "/revenue-reports", label: "Revenue reports", blurb: "Pickup, pace, source and segment mix.", icon: TrendingUp, app: "revenue" },
      { to: "/pos-dashboard", label: "F&B dashboard", blurb: "Outlet sales, covers and top items.", icon: BarChart3, app: "fnb" },
      { to: "/banquet-registers", label: "Banquet registers", blurb: "Functions, quotations, enquiries, receipts and sales.", icon: ScrollText, app: "events" },
    ],
  },
  {
    title: "Finance",
    tone: "bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300",
    wash: "bg-green-50/50 dark:bg-green-500/5",
    items: [
      { to: "/ledgers", label: "Ledgers", blurb: "Guest, city ledger, deposit and AR aging.", icon: BookOpen, app: "finance", advanced: true },
      { to: "/folio-history", label: "Past bills", blurb: "Closed bills and invoices.", icon: History, app: "finance" },
      { to: "/voids-allowances", label: "Voids and allowances", blurb: "Every void and allowance, with who and why.", icon: FileX2, app: "finance",
        perm: ["Folio", "audit_voids"], roles: MONEY_ROLES },
      { to: "/accounting-export", label: "Accounting export", blurb: "Books for your accounting software.", icon: FileSpreadsheet, app: "finance", advanced: true,
        perm: ["Folio Ledger Entry", "export_books"], roles: [...MONEY_ROLES, "Kamra Agent"] },
    ],
  },
  {
    title: "Operations",
    tone: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
    wash: "bg-violet-50/50 dark:bg-violet-500/5",
    items: [
      { to: "/ops-sla", label: "SLA report", blurb: "Guest requests against their response times.", icon: Timer, app: "operations", modes: ["hotel", "resort"] },
      { to: "/housekeeping", label: "Housekeeping tasks", blurb: "Open, overdue and finished room tasks.", icon: ClipboardCheck, app: "housekeeping" },
    ],
  },
]

/** The reports this person gets here; an area with none is left out. */
export function reportSections({ roles, can, modules, mode }: {
  roles: string[]
  can: Parameters<typeof hasPerm>[0]
  modules?: string[]
  mode: PropertyMode
}): ReportSection[] {
  const apps = openGates(roles, modules, can)
  return REPORT_SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter(
      (r) => (!r.app || apps.has(r.app)) &&
        (!r.modes || r.modes.includes(mode)) &&
        (!r.advanced || mode === "resort") &&
        (r.perm ? hasPerm(can, roles, r.perm[0], r.perm[1], r.roles)
          : !r.roles || r.roles.some((x) => roles.includes(x))),
    ),
  })).filter((s) => s.items.length)
}
