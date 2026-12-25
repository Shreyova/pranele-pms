/*  The Kamra navigation registry. One PMS, laid out as rail modules -
    Today, Front desk, Bookings, Guests, Rooms, F&B, Events, Revenue,
    Money and Reports, plus Settings at the rail's foot - every module's
    settings and setup in one place. The left rail moves between modules, the
    sidebar is the active module's grouped sub-menu, the /apps launcher is
    the fallback, and Search (Ctrl/Cmd+K) jumps anywhere and the sidebar
    follows. Every screen has exactly one home here. What a rental, a hotel
    and a resort each list from it is worked out in lib/menu.ts.

    Every app is open and included - Kamra is fully open source. */

import {
  Activity,
  Mail,
  Palette,
  BadgePercent,
  Bot,
  CreditCard,
  FileCheck2,
  Languages,
  ToggleRight,
  Webhook,
  Share2,
  Network,
  Inbox,
  MessageCircle,
  PhoneCall,
  BedDouble,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  PhoneIncoming,
  Clock,
  Code2,
  ExternalLink,
  FileSpreadsheet,
  HeartPulse,
  Dumbbell,
  Home,
  Landmark,
  Layers,
  LayoutGrid,
  ListChecks,
  FileX2,
  Timer,
  Package,
  PackageSearch,
  Boxes,
  Printer,
  Plus,
  Receipt,
  ScrollText,
  Settings as SettingsIcon,
  Shirt,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Tags,
  Ticket,
  Tv,
  Compass,
  TrendingUp,
  UserCog,
  Users,
  UtensilsCrossed,
  ConciergeBell,
  BarChart3,
  ChartLine,
  ShieldCheck,
  Camera,
  HelpCircle,
  Search,
  Lock,
  LayoutDashboard,
  Wallet,
  Sun,
  CalendarCheck,
  LogIn,
  LogOut,
  BookOpen,
  History,
  Banknote,
  Calculator,
  MoonStar,
  FileUp,
  DoorOpen,
  Hash,
  ListOrdered,
  HandCoins,
  CalendarClock,
  Scale,
  Link2,
} from "lucide-react"
import { useEffect, useState } from "react"

import { call } from "./api"
import { locale } from "./money"
import { HIDE_KAMRA_OFFERS } from "./forkFlags"
import { NON_INDIA_PAGES, indiaOnly } from "./indiaOnly"

import { hasPerm, type Can } from "./can"

/** "Night audit" is what most hotels call End of Day; EOD is what they type. */
const EOD_KEYWORDS = ["Night Audit", "End of day", "EOD", "Close the day", "Roll the date"]

/** Shared tile treatment for the launcher. One quiet system, not a rainbow. */
export const APP_TILE =
  "border border-zinc-200 bg-zinc-50 text-zinc-700"

/** Left-rail colour per module: a coloured icon, and for the active module
 *  a pale tile that glows in the same colour. Written out in full so
 *  Tailwind sees every class. */
export interface RailTone {
  icon: string
  active: string
}
const RAIL_GREY: RailTone = {
  icon: "text-zinc-600 dark:text-zinc-400",
  active: "bg-zinc-100 text-zinc-800 shadow-[0_0_0_1px_rgba(113,113,122,0.2),0_4px_14px_-2px_rgba(113,113,122,0.4)]",
}
export const RAIL_TONES: Record<string, RailTone> = {
  home: {
    icon: "text-amber-700 dark:text-amber-400",
    active: "bg-amber-50 text-amber-700 shadow-[0_0_0_1px_rgba(245,158,11,0.18),0_4px_14px_-2px_rgba(245,158,11,0.45)] dark:bg-amber-500/20 dark:text-amber-300",
  },
  "front-desk": {
    icon: "text-blue-600 dark:text-blue-400",
    active: "bg-blue-50 text-blue-600 shadow-[0_0_0_1px_rgba(37,99,235,0.18),0_4px_14px_-2px_rgba(37,99,235,0.45)] dark:bg-blue-500/20 dark:text-blue-300",
  },
  calendar: {
    icon: "text-blue-600 dark:text-blue-400",
    active: "bg-blue-50 text-blue-600 shadow-[0_0_0_1px_rgba(37,99,235,0.18),0_4px_14px_-2px_rgba(37,99,235,0.45)] dark:bg-blue-500/20 dark:text-blue-300",
  },
  bookings: {
    icon: "text-violet-600 dark:text-violet-400",
    active: "bg-violet-50 text-violet-600 shadow-[0_0_0_1px_rgba(124,58,237,0.18),0_4px_14px_-2px_rgba(124,58,237,0.45)] dark:bg-violet-500/20 dark:text-violet-300",
  },
  guests: {
    icon: "text-pink-600 dark:text-pink-400",
    active: "bg-pink-50 text-pink-600 shadow-[0_0_0_1px_rgba(219,39,119,0.18),0_4px_14px_-2px_rgba(219,39,119,0.45)] dark:bg-pink-500/20 dark:text-pink-300",
  },
  rooms: {
    icon: "text-teal-700 dark:text-teal-400",
    active: "bg-teal-50 text-teal-700 shadow-[0_0_0_1px_rgba(13,148,136,0.18),0_4px_14px_-2px_rgba(13,148,136,0.45)] dark:bg-teal-500/20 dark:text-teal-300",
  },
  fnb: {
    icon: "text-rose-600 dark:text-rose-400",
    active: "bg-rose-50 text-rose-600 shadow-[0_0_0_1px_rgba(225,29,72,0.18),0_4px_14px_-2px_rgba(225,29,72,0.45)] dark:bg-rose-500/20 dark:text-rose-300",
  },
  events: {
    icon: "text-indigo-600 dark:text-indigo-400",
    active: "bg-indigo-50 text-indigo-600 shadow-[0_0_0_1px_rgba(79,70,229,0.18),0_4px_14px_-2px_rgba(79,70,229,0.45)] dark:bg-indigo-500/20 dark:text-indigo-300",
  },
  revenue: {
    icon: "text-cyan-700 dark:text-cyan-400",
    active: "bg-cyan-50 text-cyan-700 shadow-[0_0_0_1px_rgba(8,145,178,0.18),0_4px_14px_-2px_rgba(8,145,178,0.45)] dark:bg-cyan-500/20 dark:text-cyan-300",
  },
  finance: {
    icon: "text-green-700 dark:text-green-400",
    active: "bg-green-50 text-green-700 shadow-[0_0_0_1px_rgba(22,163,74,0.18),0_4px_14px_-2px_rgba(22,163,74,0.45)] dark:bg-green-500/20 dark:text-green-300",
  },
  reports: {
    icon: "text-orange-600 dark:text-orange-400",
    active: "bg-orange-50 text-orange-600 shadow-[0_0_0_1px_rgba(234,88,12,0.18),0_4px_14px_-2px_rgba(234,88,12,0.45)] dark:bg-orange-500/20 dark:text-orange-300",
  },
  admin: RAIL_GREY,
}
export const railTone = (id?: string): RailTone => (id && RAIL_TONES[id]) || RAIL_GREY

/** Roles that ran each module's settings page before the reorganisation. */
export const ADMIN_ROLES = ["Hotel Admin", "System Manager", "Administrator"]
const MONEY_ROLES = ["Finance", ...ADMIN_ROLES]
// the report builder's own gate (custom_reports.py), not one module's
const BUILDER_ROLES = [...MONEY_ROLES, "Front Desk", "Revenue Manager", "Night Auditor",
  "Housekeeping", "Housekeeping Supervisor", "F&B Manager"]
// who sees the hotel's figures (kamra.dashboards.owner_snapshot)
const FIGURE_ROLES = [...MONEY_ROLES, "Revenue Manager", "Night Auditor"]

/*  Gates: what a property switches on (Property.enabled_modules) and what a
    role is granted (Property: app_<id>). These are server-side ids and stay
    as they were; the rail modules below are only how the menu is laid out.
    Each menu item names the gate that opens it, so moving an item to
    another module never changes who can see it. */

export interface AppGate {
  id: string
  name: string
  description: string
  /** fallback only: the gate opens when the user holds Property: app_<id>
   *  (Role Permission Manager); these were its defaults */
  roles: string[]
  /** no Property: app_<id> exists and it is not a module to switch off: its
   *  roles alone open it */
  byRole?: true
}

export const APP_GATES: AppGate[] = [
  { id: "front-desk", name: "Front Desk",
    description: "Arrivals, departures, bookings and guests - the day's work.",
    roles: ["Front Desk", "Night Auditor", ...ADMIN_ROLES] },
  { id: "housekeeping", name: "Housekeeping",
    description: "Room status board, tasks, lost & found, and the phone app.",
    roles: ["Housekeeping", "Housekeeping Supervisor", "Front Desk", ...ADMIN_ROLES] },
  { id: "operations", name: "Operations",
    description: "Guest requests and ops workflows.",
    roles: ["Front Desk", ...ADMIN_ROLES] },
  { id: "fnb", name: "F&B",
    description: "Restaurant POS, kitchen display, the menu and kitchen stock.",
    roles: ["Front Desk", "Finance", "F&B Manager", ...ADMIN_ROLES] },
  { id: "events", name: "Banquets & Groups",
    description: "Function prospecting, quotations and event orders - plus room blocks and pickup.",
    roles: ["Front Desk", "Revenue Manager", ...ADMIN_ROLES] },
  { id: "revenue", name: "Revenue",
    description: "Rates, seasons, offers and the partners who sell you.",
    roles: ["Revenue Manager", ...ADMIN_ROLES] },
  { id: "finance", name: "Finance",
    description: "Cashier till, bills, ledgers, daily close and books export.",
    roles: ["Finance", "Front Desk", "Night Auditor", ...ADMIN_ROLES] },
  { id: "booking-engine", name: "Booking Engine",
    description: "Manage direct booking setup, property profile, photo gallery, FAQs, and SEO rules.",
    roles: ["Revenue Manager", ...ADMIN_ROLES] },
  { id: "admin", name: "Admin",
    description: "Settings, staff and access, rooms, audit and the Marketplace.",
    roles: ADMIN_ROLES },
  { id: "unit-owners", name: "My units",
    description: "Occupancy, bookings and revenue for the units you own.",
    roles: ["Owner"], byRole: true },
]

/** How the menu is laid out for a property - see propertyMode in menu.ts. */
export type PropertyMode = "rental" | "hotel" | "resort"

/** The eight parts of Settings - see lib/settingsCards.ts. */
export type SettingsCardId =
  | "property" | "rooms" | "team" | "guests" | "money" | "modules" | "connections" | "account"

/** One more way to reach an item: through another gate, with its own gate. */
export interface NavAccess {
  app: string
  perm?: [string, string]
  roles?: string[]
}

export interface AppNavItem {
  to?: string
  href?: string // external (Frappe Desk, HK mobile app) - opens a new tab
  label: string
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  /** the gate (APP_GATES id) that opens this item; default: the module's */
  app?: string
  roles?: string[] // per-item gate on top of the app's gate (fallback when `perm` is set)
  /** [doctype, permission type] that shows this item (Role Permission Manager) */
  perm?: [string, string]
  /** Other gates that also show this item - the page used to sit in more
   *  than one app, and everyone who could reach it there still can. */
  also?: NavAccess[]
  /** Sub-menu heading within a module (e.g. Cashier / Billing / Books). */
  group?: string
  /** The Settings card (lib/settingsCards.ts) this page is under. */
  card?: SettingsCardId
  /** Other words search (Ctrl/Cmd+K) finds this page by. */
  keywords?: string[]
  /** Drawn as a highlighted entry in the sidebar (Kamra Agent). */
  featured?: boolean
  /** An advanced page: only a resort lists it in the sub-menu. Short for
   *  modes: ["resort"]. */
  advanced?: boolean
  /** The kinds of property that list this page in the menu (default: all);
   *  none = search only. Menu only: search, links, breadcrumbs and who may
   *  open it are unchanged, and the page you are on always shows. */
  modes?: PropertyMode[]
  /** Set by menuApps (lib/menu.ts): not listed for this property. */
  tucked?: boolean
  /** Listed only where the property has it, as the Settings hub lists
   *  the page: "verify" with Kamra Verify on, "zatca" in Saudi Arabia,
   *  "usage" where Kamra's own offers show. */
  when?: "verify" | "zatca" | "usage"
}

/** Setup a short-term rental seldom needs: its Settings leaves it to search. */
const NOT_RENTAL: PropertyMode[] = ["hotel", "resort"]

export interface AppDef {
  id: string
  name: string
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  /** @deprecated kept for callers; all apps share APP_TILE */
  tint: string
  description: string
  /** the gate most of this module's items sit behind */
  gate: string
  /** The kinds of property with this module on the rail (default: all). */
  modes?: PropertyMode[]
  /** where a click on the module goes, when that is not its first page */
  home?: string
  items: AppNavItem[]
  /** extra route prefixes that belong to this module (detail pages etc.) */
  extraPrefixes?: string[]
  /** its pages (and its prefixes) open in this module whichever module
   *  you came from - a drill-in does not keep you where you were */
  claims?: boolean
}

/** The rail module that holds every module's settings and setup. */
export const SETTINGS_APP = "admin"

const DESK = import.meta.env.PROD ? "" : "http://localhost:8000"

/*  The rail, top to bottom. Every screen has exactly one home; Settings
    last (the rail draws it at its foot). */
export const APPS: AppDef[] = [
  {
    id: "home",
    name: "Today",
    icon: Sun,
    tint: APP_TILE,
    description: "Today's board and the Pranele Agent.",
    gate: "front-desk",
    items: [
      { to: "/", label: "Briefing", icon: Sun, group: "Today",
        keywords: ["Today", "Home", "Morning", "Day board"] },
      { to: "/housekeeping?mine=1", label: "My tasks", icon: ListChecks, group: "Today", app: "housekeeping",
        keywords: ["My rooms", "Assigned to me", "To do"] },
      { to: "/assistant", label: "Pranele Agent", icon: Sparkles, featured: true, group: "Today",
        // the right-side panel (Ctrl/Cmd+J) is the everyday way in
        modes: [],
        keywords: ["AI", "Assistant", "Copilot", "Ask"] },
    ],
    extraPrefixes: ["/agents"],
  },
  {
    id: "front-desk",
    name: "Front desk",
    icon: ConciergeBell,
    tint: APP_TILE,
    description: "Arrivals, departures, bookings and guests - the day's work.",
    gate: "front-desk",
    modes: ["hotel", "resort"],
    items: [
      { to: "/in-house?tab=arrivals", label: "Arrivals", icon: LogIn, group: "Desk",
        keywords: ["Due in", "Check in", "Expected today"] },
      { to: "/in-house?tab=in-house", label: "Who's in", icon: BedDouble, group: "Desk",
        keywords: ["In House", "In-house guests", "Who is in", "Staying"] },
      { to: "/in-house?tab=departures", label: "Departures", icon: LogOut, group: "Desk",
        keywords: ["Due out", "Check out", "Leaving today"] },
      { to: "/tape", label: "Room plan", icon: LayoutGrid, group: "Desk", perm: ["Room", "view_tape"],
        keywords: ["Tape Chart", "Room chart", "Stay chart"] },
      { to: "/calendar", label: "Calendar", icon: CalendarDays, group: "Desk", perm: ["Room", "view_tape"] },
      // today's arrivals and one reservation list across the user's hotels
      { to: "/all-properties", label: "All properties", icon: Building2, group: "Desk", advanced: true,
        perm: ["Unit Owner", "read"], roles: ADMIN_ROLES,
        keywords: ["Owner", "Portfolio", "Arrivals", "Reservations"] },
      // Daily close - also in Money (Billing). This entry is for whoever
      // opens Front Desk; Money's is for whoever opens Money, so
      // together they reach the same people as the old finance + also
      // front-desk entry, and a Finance-only user gets no Front Desk.
      { to: "/end-of-day", label: "Daily close", icon: MoonStar, group: "Close the day", app: "front-desk",
        keywords: EOD_KEYWORDS },
      // two fixed views of Arrivals (lib/deskList)
      { to: "/in-house?tab=arrivals&view=vip", label: "VIP arrivals", icon: Star, group: "Saved views" },
      { to: "/in-house?tab=arrivals&view=late", label: "Late arrivals", icon: Clock, group: "Saved views" },
    ],
    // the night audit's wizard and pack stay in Front Desk or Finance,
    // whichever you came from (both list Night Audit)
    extraPrefixes: ["/grc", "/in-house", "/arrivals", "/departures", "/end-of-day", "/night-audit"],
  },
  {
    id: "bookings",
    name: "Bookings",
    icon: CalendarCheck,
    tint: APP_TILE,
    description: "Reservations, central reservations, room blocks and groups.",
    gate: "front-desk",
    items: [
      { to: "/reservations", label: "All bookings", icon: ClipboardList, group: "Reservations",
        keywords: ["Reservations"] },
      { to: "/enquiries", label: "Enquiries", icon: PhoneIncoming, group: "Reservations", app: "front-desk",
        perm: ["Room Enquiry", "read"],
        keywords: ["Enquiry", "Inquiry", "Leads", "Call back", "Not booked yet"] },
      { to: "/crs", label: "Central reservations", icon: Search, group: "Reservations", advanced: true,
        perm: ["Itinerary", "view_trips"] },
      { to: "/room-blocks", label: "Room blocks", icon: Lock, group: "Reservations", advanced: true,
        perm: ["Room Block", "manage_blocks"] },
      { to: "/groups", label: "Group bookings", icon: Users, modes: ["hotel", "resort"], group: "Group bookings",
        perm: ["Group Booking", "book_group"],
        // was also "Groups & Blocks" in Banquets & Groups, with no extra gate
        also: [{ app: "events" }],
        keywords: ["Group Booking", "Groups", "Group bookings", "Rooming list", "Blocks", "Groups & Blocks"] },
    ],
    extraPrefixes: ["/cancelled", "/trip", "/group-quote"],
  },
  {
    id: "guests",
    name: "Guests",
    icon: Users,
    tint: APP_TILE,
    description: "Guest requests and ops workflows.",
    gate: "operations",
    items: [
      { to: "/guests", label: "All guests", icon: Users, group: "Guests", app: "front-desk",
        perm: ["Guest", "handle_guests"],
        keywords: ["Guest History", "Guests", "Guest profiles", "Past guests"] },
      { to: "/recreation", label: "Recreation", icon: Dumbbell, group: "Guests", app: "front-desk",
        advanced: true,
        keywords: ["Gym", "Pool", "Spa", "Membership", "Walk-in"] },
      { to: "/tickets", label: "Guest requests", icon: Ticket, group: "Guest requests",
        keywords: ["Guest Requests (Tickets)", "tickets", "service ticket", "complaint", "sla", "request"] },
      { to: "/whatsapp", label: "Messages", icon: MessageCircle, group: "Guest requests",
        keywords: ["WhatsApp"] },
      { to: "/channel-inbox", label: "Channel inbox", icon: Inbox, group: "Guest requests", advanced: true,
        keywords: ["reviews", "OTA messages", "Booking.com messages", "Airbnb messages", "guest reviews"] },
    ],
  },
  {
    id: "rooms",
    name: "Rooms",
    icon: BedDouble,
    tint: APP_TILE,
    description: "Room status board, tasks, lost & found, and the phone app.",
    gate: "housekeeping",
    modes: ["hotel", "resort"],
    items: [
      { to: "/room-board", label: "Room board", icon: DoorOpen, group: "Room status",
        app: "front-desk",
        // the Housekeeping copy was for supervisors and the desk only
        also: [{ app: "housekeeping", perm: ["Room", "view_board"],
          roles: ["Housekeeping Supervisor", "Front Desk", ...ADMIN_ROLES] }],
        keywords: ["Rooms", "Room status", "Out of order", "Room history", "Who cleaned", "Room insights"] },
      // the board is oversight - supervisors and the desk; attendants work
      // from their task list and the phone app
      { to: "/housekeeping-board", label: "Housekeeping board", icon: LayoutGrid, group: "Room status",
        perm: ["Room", "view_board"],
        keywords: ["Room status", "Dirty rooms", "Assign rooms", "HK board"],
        roles: ["Housekeeping Supervisor", "Front Desk", ...ADMIN_ROLES] },
      // the hotel at a glance on the desk's screen or a TV; opens full screen
      { href: "/pranele/status-wall", label: "Status Wall", icon: Tv, group: "Room status", advanced: true,
        app: "front-desk", perm: ["Room", "view_board"],
        also: [{ app: "operations", perm: ["Room", "view_board"] },
          { app: "housekeeping", perm: ["Room", "view_board"],
            roles: ["Housekeeping Supervisor", "Front Desk", ...ADMIN_ROLES] }],
        keywords: ["Hotel status", "TV", "Wall screen", "Live board"] },
      { to: "/housekeeping", label: "Cleaning tasks", icon: ListChecks, group: "Housekeeping",
        keywords: ["Tasks"] },
      // the admin's list per room: housekeeping views it and ticks a room once
      // a guest has checked in; only Settings > Room Assets changes it
      { to: "/hk-room-assets", label: "Room Assets", icon: Boxes, group: "Housekeeping", advanced: true,
        perm: ["Housekeeping Task", "do_housekeeping"],
        keywords: ["Room items", "Check room items", "Missing items", "Asset check"] },
      { to: "/laundry", label: "Laundry", icon: Shirt, group: "Housekeeping" },
      { to: "/lost-found", label: "Lost & found", icon: PackageSearch, group: "Housekeeping", advanced: true },
      { href: "/pranele/hk", label: "Phone App", icon: Smartphone, group: "Housekeeping", advanced: true },
    ],
  },
  {
    id: "fnb",
    name: "F&B",
    icon: UtensilsCrossed,
    tint: APP_TILE,
    description: "Restaurant POS, kitchen display, the menu and kitchen stock.",
    gate: "fnb",
    modes: ["hotel", "resort"],
    items: [
      { to: "/pos-dashboard", label: "F&B Dashboard", icon: TrendingUp, group: "Overview" },
      { to: "/pos", label: "Restaurant POS", icon: UtensilsCrossed, group: "Service" },
      { to: "/kitchen", label: "Kitchen Display", icon: ConciergeBell, group: "Service" },
      { to: "/inventory", label: "Kitchen stock", icon: PackageSearch, group: "Stock", advanced: true,
        keywords: ["Kitchen Inventory"] },
    ],
  },
  {
    id: "events",
    name: "Events",
    icon: CalendarRange,
    tint: APP_TILE,
    description:
      "Function prospecting, quotations and event orders - plus room blocks and pickup.",
    gate: "events",
    modes: ["hotel", "resort"],
    items: [
      { to: "/banquet", label: "Banquets", icon: CalendarRange, group: "Functions" },
      { to: "/events", label: "All Functions", icon: ListChecks, group: "Functions", perm: ["Venue", "read"] },
      { to: "/banquet-registers", label: "Registers", icon: ScrollText, group: "Functions" },
      { to: "/banquet-diary", label: "Function Diary", icon: CalendarDays, group: "Availability" },
      { to: "/banquet-month", label: "Month Availability", icon: CalendarRange, group: "Availability" },
    ],
    extraPrefixes: ["/banquet", "/venue-calendar"],
  },
  {
    id: "revenue",
    name: "Revenue",
    icon: BarChart3,
    tint: APP_TILE,
    description: "Rates, seasons, offers and the partners who sell you.",
    gate: "revenue",
    modes: ["hotel", "resort"],
    items: [
      { to: "/dashboard", label: "Revenue Dashboard", icon: LayoutDashboard, group: "Overview",
        keywords: ["Dashboard", "KPIs", "ADR", "RevPAR", "Portfolio"] },
      { to: "/rate-calendar", label: "Rate Calendar", icon: CalendarDays, group: "Rates",
        keywords: ["bar", "best available rate", "base rate", "rack rate", "tariff", "pricing", "price by date"] },
      { to: "/rate-restrictions", label: "Stay restrictions", icon: CalendarDays, group: "Rates",
        keywords: ["min stay", "max stay", "closed to arrival", "CTA", "CTD", "stop sell", "restriction", "LOS"] },
      { to: "/vouchers", label: "Vouchers", icon: BadgePercent, group: "Offers" },
      { to: "/booking-window", label: "Early-bird and last-minute", icon: BadgePercent, group: "Offers", advanced: true,
        keywords: ["early bird", "last minute", "advance purchase", "promotion", "lead time"] },
      { to: "/channel-manager", label: "Channel Manager", icon: Share2, group: "Distribution" },
    ],
  },
  {
    id: "finance",
    name: "Money",
    icon: Wallet,
    tint: APP_TILE,
    description: "Cashier till, bills, ledgers, daily close and books export.",
    gate: "finance",
    items: [
      // Cashier
      { to: "/cashier", label: "My till", icon: Wallet, group: "Cashier" },
      { to: "/cashier/board", label: "All tills", icon: Landmark, modes: ["hotel", "resort"], group: "Cashier" },
      { to: "/cashier/sessions", label: "Till sessions", icon: Clock, modes: ["hotel", "resort"], group: "Cashier",
        keywords: ["Sessions"] },
      { to: "/cashier/petty-cash", label: "Petty Cash", icon: Banknote, group: "Cashier", advanced: true },
      { to: "/shifts", label: "Shift handover", icon: Clock, modes: ["hotel", "resort"], group: "Cashier" },
      { to: "/cashier/fx", label: "Currency Desk", icon: Calculator, group: "Cashier", advanced: true,
        perm: ["Exchange Rate", "use_currency_desk"] },
      // Billing - Night Audit is also in Front Desk (its own front-desk-gated
      // entry); Billing was also on the Front Desk menu
      { to: "/end-of-day", label: "Daily close", icon: MoonStar, group: "Billing", app: "finance",
        keywords: EOD_KEYWORDS },
      { to: "/billing", label: "Bills", icon: Receipt, group: "Billing",
        also: [{ app: "front-desk" }], keywords: ["Billing", "Folios", "Bills", "Invoices"] },
      { to: "/folio-history", label: "Past bills", icon: History, group: "Billing",
        keywords: ["Folio History"] },
      { to: "/allowances", label: "Allowances to approve", icon: ListChecks, modes: ["hotel", "resort"], group: "Billing",
        perm: ["Folio", "bill"],
        keywords: ["Allowance approval", "Write-off", "Manager approval"] },
      // Books
      { to: "/receivables", label: "Money owed to us", icon: Building2, group: "Books",
        perm: ["City Ledger Account", "view_account"],
        keywords: ["Receivables", "AR", "Accounts receivable", "City ledger", "Direct bill", "Company invoice"] },
      // company accounts - moved from Revenue, behind the Revenue gate it had there
      { to: "/companies", label: "Company accounts", icon: Building2, modes: ["hotel", "resort"], group: "Books", app: "revenue",
        keywords: ["Accounts Receivable", "Companies", "Corporate accounts", "Credit", "AR"] },
      { to: "/ledgers", label: "Books check", icon: BookOpen, group: "Books", advanced: true,
        keywords: ["Ledgers", "Trial balance", "Journal", "Reconciliation"] },
      { to: "/payables", label: "Payables", icon: HandCoins, group: "Books", advanced: true,
        keywords: ["Accounts payable", "Vendors", "Suppliers", "Supplier bills"],
        roles: MONEY_ROLES },
      { to: "/cash-forecast", label: "Cash outlook", icon: CalendarClock, group: "Books", advanced: true,
        keywords: ["Cash flow", "Working capital", "Cash forecast", "Next 5 days"],
        roles: MONEY_ROLES },
      { to: "/profit-and-loss", label: "Profit and loss", icon: Scale, group: "Books", advanced: true,
        keywords: ["P&L", "Balance sheet", "Expenses"],
        roles: MONEY_ROLES },
      { to: "/accounting-export", label: "Accounting Export", icon: FileSpreadsheet, group: "Books", advanced: true,
        perm: ["Folio Ledger Entry", "export_books"] },
      // Owners - Owner view was in Revenue (open) and Finance (by role)
      { to: "/owner", label: "Owner view", icon: Smartphone, group: "Owners", app: "revenue", modes: ["rental"],
        also: [{ app: "finance", roles: ["Finance", "Night Auditor", ...ADMIN_ROLES] }],
        keywords: ["Phone", "Mobile", "Owner", "Flash", "MTD"] },
      // Unit owners: managed from Admin, and the owner's own "My units"
      { to: "/unit-owners", label: "Unit owners", icon: Building2, group: "Owners", app: "admin", modes: ["rental"],
        also: [{ app: "unit-owners" }],
        keywords: ["Owner", "Landlord", "Owner login", "Owner portal", "My units", "Occupancy"] },
    ],
    extraPrefixes: [
      "/billing/", "/cashier/", "/ledgers", "/receivables", "/folio-history",
      "/end-of-day", "/night-audit",
      "/balance-sheet", "/allowances", "/allowance-voucher",
    ],
  },
  {
    id: "reports",
    name: "Reports",
    icon: ChartLine,
    tint: APP_TILE,
    description: "Every report in one place.",
    gate: "front-desk",
    items: [
      // Reports sat in six apps; anyone who had it in one still has it
      { to: "/reports", label: "All reports", icon: ChartLine, group: "Reports",
        also: ["housekeeping", "operations", "fnb", "revenue", "finance"].map((app) => ({ app })) },
      { to: "/reports/packs", label: "Department packs", icon: ClipboardCheck, modes: ["hotel", "resort"], group: "Your reports",
        roles: BUILDER_ROLES,
        also: ["housekeeping", "operations", "fnb", "revenue", "finance"].map((app) => ({ app, roles: BUILDER_ROLES })) },
      { to: "/reports/custom", label: "Custom reports", icon: FileSpreadsheet, group: "Your reports",
        roles: BUILDER_ROLES,
        also: ["housekeeping", "operations", "fnb", "revenue", "finance"].map((app) => ({ app, roles: BUILDER_ROLES })) },
      { to: "/reports/flash", label: "Manager flash", icon: ChartLine, group: "Daily", app: "finance",
        perm: ["Property", "view_flash"], roles: FIGURE_ROLES },
      { to: "/cashier/shift-report", label: "Shift report", icon: ScrollText, group: "Daily", app: "finance" },
      { to: "/revenue-reports", label: "Revenue reports", icon: TrendingUp, group: "Revenue", app: "revenue" },
      { to: "/voids-allowances", label: "Voids and allowances", icon: FileX2, group: "Finance", app: "finance",
        perm: ["Folio", "audit_voids"], roles: MONEY_ROLES },
      { to: "/ops-sla", label: "SLA report", icon: Timer, modes: ["hotel", "resort"], group: "Operations", app: "operations" },
      // who did what - was under Admin, behind the same gate
      { to: "/activity", label: "Activity Log", icon: ScrollText, group: "Audit", app: "admin" },
    ],
  },
  {
    // Settings: every module's settings and setup in one place, so each
    // module's own menu holds only the day's work. The rail draws it at its
    // foot as a gear. Each item keeps the gate it had in its old module, so
    // nobody gains or loses a page; the module shows for anyone who can see
    // one item in it.
    id: "admin",
    name: "Settings",
    icon: SettingsIcon,
    tint: APP_TILE,
    description: "Every module's settings and setup, in one place.",
    gate: "admin",
    // its pages and everything under them open here, whichever module you
    // came from; every settings page belongs here
    claims: true,
    home: "/settings",
    extraPrefixes: ["/settings", "/booking-settings", "/menu"],
    items: [
      // Property
      { to: "/settings/general", label: "General settings", icon: SettingsIcon, group: "Property", card: "property" },
      { to: "/settings/policies", label: "Stay policies", icon: ScrollText, group: "Property", card: "property",
        roles: ADMIN_ROLES, also: [{ app: "revenue", roles: ["Revenue Manager"] }] },
      { to: "/settings/privacy", label: "Privacy & data", icon: ShieldCheck, group: "Property", card: "property",
        roles: ADMIN_ROLES },
      { to: "/settings/front-desk", label: "Front desk settings", icon: SettingsIcon, group: "Property", card: "property",
        app: "front-desk", roles: ADMIN_ROLES },
      { to: "/finish-setup", label: "Finish setup", icon: ListChecks, group: "Property", card: "property",
        keywords: ["onboarding", "checklist", "getting started", "setup wizard"] },
      // Rooms and rates
      { to: "/floors", label: "Floors", icon: Layers, group: "Rooms and housekeeping", card: "rooms", modes: NOT_RENTAL,
        keywords: ["Floor order", "Storeys", "Levels"] },
      { to: "/room-types", label: "Room Types", icon: LayoutGrid, group: "Rooms and housekeeping", card: "rooms", modes: NOT_RENTAL,
        also: [{ app: "revenue" }] },
      { to: "/rooms", label: "Rooms", icon: BedDouble, group: "Rooms and housekeeping", card: "rooms",
        keywords: ["Add rooms", "Room setup", "Floors", "Room numbers"] },
      { to: "/room-assets", label: "Room Assets", icon: Boxes, group: "Rooms and housekeeping", card: "rooms", modes: NOT_RENTAL,
        perm: ["Property", "configure"],
        keywords: ["Room inventory", "Room items", "Asset count", "Missing items", "Checklist"] },
      { to: "/cleaning-checklists", label: "Cleaning Checklists", icon: ClipboardCheck,
        group: "Rooms and housekeeping", card: "rooms", modes: NOT_RENTAL, app: "housekeeping",
        roles: ["Housekeeping Supervisor", ...ADMIN_ROLES],
        keywords: ["Checklist", "Cleaning steps", "Room type checklist", "Inspection"] },
      { to: "/settings/housekeeping", label: "Housekeeping settings", icon: SettingsIcon,
        group: "Rooms and housekeeping", card: "rooms", app: "housekeeping",
        roles: ["Housekeeping Supervisor", ...ADMIN_ROLES] },
      { to: "/rate-plans", label: "Rate Plans", icon: Tags, group: "Revenue", card: "rooms", modes: NOT_RENTAL, app: "revenue" },
      { to: "/seasons", label: "Seasons", icon: CalendarDays, group: "Revenue", card: "rooms", app: "revenue" },
      { to: "/guardrails", label: "Guardrails", icon: ShieldCheck, group: "Revenue", card: "rooms", modes: NOT_RENTAL, app: "revenue" },
      { to: "/packages", label: "Packages", icon: Package, group: "Revenue", card: "rooms", modes: NOT_RENTAL, app: "revenue",
        keywords: ["holiday package", "pacote", "carnaval", "reveillon", "special offer", "feriado", "closed package"] },
      { to: "/long-stay", label: "Long-stay Discounts", icon: BadgePercent, group: "Revenue", card: "rooms", app: "revenue",
        keywords: ["length of stay", "LOS", "weekly", "monthly", "extended stay"] },
      { to: "/meal-plans", label: "Meal Plans", icon: UtensilsCrossed, group: "Revenue", card: "rooms", modes: NOT_RENTAL, app: "revenue" },
      { to: "/experiences", label: "Experiences", icon: Compass, group: "Revenue", card: "rooms", modes: NOT_RENTAL, app: "revenue" },
      { to: "/settings/revenue", label: "Revenue settings", icon: SettingsIcon, group: "Revenue", card: "rooms", modes: NOT_RENTAL,
        app: "revenue", roles: ["Revenue Manager", ...ADMIN_ROLES] },
      // Team
      { to: "/settings/staff", label: "Staff & Access", icon: UserCog, group: "Team", card: "team" },
      { to: "/settings/roles", label: "Roles & permissions", icon: ShieldCheck, group: "Team", card: "team", roles: ADMIN_ROLES },
      // Guests and messages
      { to: "/settings/operations", label: "Guest requests", icon: SettingsIcon,
        group: "Guests and messages", card: "guests", app: "operations", roles: ADMIN_ROLES },
      { to: "/channels", label: "Channels", icon: PhoneCall, group: "Guests and messages", card: "guests",
        app: "operations", roles: ADMIN_ROLES },
      { to: "/settings/email", label: "Email inbox", icon: Mail, group: "Guests and messages", card: "guests", roles: ADMIN_ROLES },
      // Money
      { to: "/settings/finance", label: "Finance settings", icon: SettingsIcon, group: "Money", card: "money", app: "finance",
        roles: MONEY_ROLES },
      { to: "/settings/payments", label: "Payments", icon: CreditCard, group: "Money", card: "money",
        roles: ADMIN_ROLES },
      { to: "/transaction-codes", label: "Transaction Codes", icon: Hash, group: "Money", card: "money", modes: NOT_RENTAL, app: "finance",
        keywords: ["Txn codes", "Revenue group", "Chart of accounts"],
        roles: MONEY_ROLES },
      { to: "/reason-codes", label: "Reason Codes", icon: ListOrdered, group: "Money", card: "money", modes: NOT_RENTAL, app: "finance",
        keywords: ["Void reason", "Refund reason", "Allowance"],
        roles: MONEY_ROLES },
      { to: "/settings/verify", label: "Kamra Verify", icon: FileCheck2, group: "Money", card: "money",
        roles: ADMIN_ROLES, when: "verify" },
      { to: "/settings/zatca", label: "ZATCA e-invoicing", icon: FileCheck2, group: "Money", card: "money",
        roles: ADMIN_ROLES, when: "zatca" },
      // Modules
      { to: "/settings/modules", label: "Modules", icon: ToggleRight, group: "Modules", card: "modules",
        roles: ADMIN_ROLES },
      { to: "/menu-items", label: "Menu", icon: ClipboardList, group: "F&B", card: "modules", modes: NOT_RENTAL, app: "fnb" },
      { to: "/ingredients", label: "Ingredients", icon: Boxes, group: "F&B", card: "modules", modes: NOT_RENTAL, app: "fnb",
        keywords: ["Store cupboard", "UOM", "Recipes", "Stock"] },
      { to: "/outlets", label: "Outlets", icon: Store, group: "F&B", card: "modules", modes: NOT_RENTAL, app: "fnb" },
      { to: "/printers", label: "Printers", icon: Printer, group: "F&B", card: "modules", modes: NOT_RENTAL, app: "fnb",
        keywords: ["Kitchen printers", "KOT", "Print station", "Thermal"] },
      { to: "/settings/fnb", label: "F&B settings", icon: SettingsIcon, group: "F&B", card: "modules", modes: NOT_RENTAL, app: "fnb",
        roles: ["Finance", "F&B Manager", ...ADMIN_ROLES] },
      { to: "/venues", label: "Halls & Venues", icon: Landmark, group: "Events", card: "modules", modes: NOT_RENTAL, app: "events",
        perm: ["Venue", "read"] },
      { to: "/banquet-catalogue", label: "Menus & Services", icon: UtensilsCrossed, group: "Events", card: "modules", modes: NOT_RENTAL,
        app: "events" },
      { to: "/settings/events", label: "Events settings", icon: SettingsIcon, group: "Events", card: "modules", modes: NOT_RENTAL,
        app: "events", roles: ["Revenue Manager", ...ADMIN_ROLES] },
      // Connections
      { to: "/marketplace", label: "Marketplace", icon: Store, group: "Integrations", card: "connections" },
      { to: "/ota-mappings", label: "OTA Room Mappings", icon: Network, group: "Integrations", card: "connections", app: "revenue" },
      { to: "/travel-agents", label: "Travel Agents", icon: Briefcase, group: "Integrations", card: "connections", app: "revenue" },
      { to: "/settings/claude", label: "AI access (MCP)", icon: LayoutGrid, group: "Integrations", card: "connections",
        roles: ADMIN_ROLES },
      { to: "/settings/ai", label: "AI assistant", icon: Bot, group: "Integrations", card: "connections",
        roles: ADMIN_ROLES },
      { to: "/settings/webhooks", label: "Webhooks", icon: Webhook, group: "Integrations", card: "connections",
        roles: ADMIN_ROLES },
      { to: "/developers", label: "Developers", icon: Code2, group: "Integrations", card: "connections",
        roles: ["System Manager", "Administrator"] },
      { to: "/booking-settings/profile", label: "Hotel Profile", icon: Home, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/booking-settings/amenities", label: "Amenities", icon: ClipboardList, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/booking-settings/photos", label: "Photos", icon: Camera, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/booking-settings/policies", label: "Policies", icon: ScrollText, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/booking-settings/payments", label: "Payments", icon: Receipt, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/booking-settings/faq", label: "FAQ", icon: HelpCircle, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/booking-settings/seo", label: "SEO", icon: Search, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/booking-settings/links", label: "Booking links", icon: Link2, group: "Booking Engine", card: "connections", app: "booking-engine" },
      { to: "/ical-sync", label: "Calendar sync (iCal)", icon: CalendarDays, group: "Booking Engine", card: "connections", app: "booking-engine",
        keywords: ["iCal", "Airbnb", "Vrbo", "Booking.com", "ics", "calendar link", "sync calendar", "vacation rental"] },
      { to: "/settings/booking-engine", label: "Booking engine settings", icon: SettingsIcon, group: "Booking Engine", card: "connections",
        app: "booking-engine", roles: ["Revenue Manager", ...ADMIN_ROLES] },
      // Account
      { to: "/settings/languages", label: "Languages", icon: Languages, group: "Account", card: "account",
        roles: ADMIN_ROLES },
      { to: "/settings/appearance", label: "Appearance", icon: Palette, group: "Account", card: "account" },
      { to: "/go-live", label: "Go-live Import", icon: FileUp, group: "Account", card: "account",
        keywords: ["Data import", "Import", "Migrate"] },
      { to: "/setup", label: "New Property", icon: Plus, group: "Account", card: "account",
        roles: ["System Manager", "Administrator"] },
      { to: "/settings/usage", label: "Usage reporting", icon: Activity, group: "Account", card: "account",
        roles: ADMIN_ROLES, when: "usage" },
      { to: "/health", label: "System Health", icon: HeartPulse, group: "Account", card: "account" },
      { href: `${DESK}/app/build`, label: "Frappe Desk", icon: ExternalLink, group: "Account", card: "account",
        roles: ["Administrator", "System Manager"] },
    ],
  },
]

/** The path of a menu link, without its query ("/in-house?tab=arrivals"). */
export const pathOf = (to: string) => to.split("?")[0]

/** Does the address carry everything the link's query asks for? A link with
 *  no query always does. */
function queryMet(to: string, search: string): boolean {
  const want = to.split("?")[1]
  if (!want) return true
  const have = new URLSearchParams(search)
  return [...new URLSearchParams(want)].every(([k, v]) => have.get(k) === v)
}

/** Which module owns a path? Longest matching item route wins; "/" only exact.
 *  Pass the user's visible modules so the page opens inside one they can
 *  actually see, and the address's query for pages listed more than once
 *  (a tab, or "my" tasks). */
export function appForPath(pathname: string, among: AppDef[] = APPS, keep?: string, search = ""): AppDef {
  const pool = among.length ? among : APPS
  // The module you are in stays put for a drill-in (a folio, a GRC, a
  // guest) it has no menu page for. Only another module's own menu page
  // switches modules.
  const under = (p: string) =>
    p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p.endsWith("/") ? p : p + "/")
  const prefixesOf = (a: AppDef) => [
    ...a.items.filter((i) => i.to && queryMet(i.to, search)).map((i) => pathOf(i.to!)),
    ...(a.extraPrefixes ?? []),
  ]
  const owns = (a: AppDef) => prefixesOf(a).some(under)
  // Settings claims its pages and everything under them, from anywhere
  const claimer = pool.find((a) => a.claims && owns(a))
  if (claimer) return claimer
  // a link that names its view ("my tasks") beats the plain page's module
  const named = pool.find((a) =>
    a.items.some((i) => i.to?.includes("?") && pathOf(i.to) === pathname && queryMet(i.to, search)))
  if (named) return named
  const kept = keep ? pool.find((a) => a.id === keep) : undefined
  if (kept) {
    if (owns(kept)) return kept
    const menuApp = pool.find((a) =>
      a.items.some((i) => i.to && pathOf(i.to) === pathname && queryMet(i.to, search)))
    // a page the menu lists only by tab (/in-house), opened without one
    const tabbed = pool.find((a) => a.items.some((i) => i.to && pathOf(i.to) === pathname))
    return menuApp ?? tabbed ?? kept
  }
  let best: { app: AppDef; len: number } | null = null
  for (const app of pool) {
    for (const p of prefixesOf(app)) {
      const hit =
        p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p + "/") || pathname.startsWith(p)
      if (hit && (!best || p.length > best.len))
        best = { app, len: p.length }
    }
  }
  return best?.app ?? pool[0] ?? APPS[0]
}

/** The menu item a path shows, within one module: exact route first (the
 *  one whose query matches, the fuller query winning, else the first), then the longest item route
 *  the path sits under (a folio under Bills). */
export function itemForPath(pathname: string, app: AppDef | undefined, search = ""): AppNavItem | undefined {
  if (!app) return undefined
  const items = app.items.filter((i) => i.to)
  const exact = items.filter((i) => pathOf(i.to!) === pathname)
  if (exact.length)
    return exact.filter((i) => i.to!.includes("?") && queryMet(i.to!, search))
      .sort((a, b) => b.to!.length - a.to!.length)[0] ??
      exact.find((i) => !i.to!.includes("?")) ?? exact[0]
  let best: AppNavItem | undefined
  for (const i of items) {
    if (i.to === "/" || i.to!.includes("?")) continue
    if (pathname.startsWith(i.to! + "/") && (!best || i.to!.length > best.to!.length)) best = i
  }
  return best
}

/** The Property permission type that opens a gate: app_front_desk, ... */
export const appPerm = (id: string) => `app_${id.replace(/-/g, "_")}`

/** The gates this user can open: their roles must allow it AND the
 *  property must actually run it. Roles alone were never enough - Front
 *  Desk unlocks both F&B and Banquets, so a serviced-apartment operator
 *  had no way to not see them. */
export function openGates(roles: string[], modules?: string[], can: Can = null): Set<string> {
  return new Set(
    APP_GATES.filter(
      (g) => g.byRole ? g.roles.some((r) => roles.includes(r)) :
        hasPerm(can, roles, "Property", appPerm(g.id), g.roles) &&
        (!modules?.length || modules.includes(g.id)),
    ).map((g) => g.id),
  )
}

const accessOf = (item: AppNavItem, gate: string): NavAccess[] => [
  { app: item.app ?? gate, perm: item.perm, roles: item.roles },
  ...(item.also ?? []),
]

const passes = (a: NavAccess, roles: string[], can: Can) =>
  a.perm
    ? hasPerm(can, roles, a.perm[0], a.perm[1], a.roles)
    : !a.roles || a.roles.some((r) => roles.includes(r))

/** The rail modules this user can reach, each holding only the items one
 *  of its gates opens for them. A module with nothing left is not shown -
 *  and one item is enough: Settings shows for an F&B manager who may only
 *  edit outlets and the menu. */
export function visibleApps(roles: string[], modules?: string[], can: Can = null): AppDef[] {
  const open = openGates(roles, modules, can)
  return APPS.map((a) => ({
    ...a,
    items: a.items.filter((i) =>
      shownHere(i) &&
      accessOf(i, a.gate).some((x) => open.has(x.app) && passes(x, roles, can)),
    ),
  })).filter((a) => a.items.some((i) => i.to || i.href))
}

/** Does this property have the page at all (`when`)? Read from the
 *  property's locale, which the shell reloads on a property switch; off
 *  until it answers, as the hub hides them until its schema loads. */
function shownHere(item: AppNavItem): boolean {
  if (!item.when) return true
  if (item.when === "usage") return !HIDE_KAMRA_OFFERS
  const loc = typeof locale === "function" ? locale() : undefined
  if (!loc) return false
  if (item.when === "verify")
    return !!(loc.integrations?.verify_tax_id || loc.integrations?.verify_guest_id)
  if (indiaOnly(loc.country) && NON_INDIA_PAGES.has(item.when)) return false
  return loc.country === "Saudi Arabia"
}

/** Is this menu item for this user? Its permission, else its role list -
 *  or those of any other gate it is also reached through. (visibleApps has
 *  already checked the gates themselves.) */
export function itemVisible(item: AppNavItem, roles: string[], can: Can = null): boolean {
  return accessOf(item, "").some((a) => passes(a, roles, can))
}

/** A connected app from the App Registry (kamra.apps.my_apps): an add-on on
 *  its own site, paired in Marketplace. The server already filtered it to
 *  the roles its manifest names. */
export interface ConnectedApp {
  app_id: string
  name: string
  icon?: string | null
  url: string
}

/** The connected apps this person may open. Empty until it answers, and on
 *  any error: the built-in apps never wait on it. */
export function useConnectedApps(): ConnectedApp[] {
  const [apps, setApps] = useState<ConnectedApp[]>([])
  useEffect(() => {
    let live = true
    call<ConnectedApp[]>("kamra.apps.my_apps")
      // the server only stores https addresses; never render another scheme
      // (javascript:, data:) as a link even if one slipped into the row
      .then((rows) => live && setApps((rows ?? []).filter((a) => /^https?:\/\//i.test(a.url))))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return apps
}
