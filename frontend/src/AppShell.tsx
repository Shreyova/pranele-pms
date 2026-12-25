import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react"
import { PAGE_TITLE_SLOT } from "./components/ui/page-title"
import { PAGE_ACTION_SLOT } from "./components/ui/row-selection"
import {
  Building2,
  Check,
  ChevronsUpDown,
  ExternalLink,
  Globe,
  HelpCircle,
  IndianRupee,
  KeyRound,
  LayoutGrid,
  ChevronRight,
  LockKeyhole,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  Plus,
  Search,
  Settings as SettingsIcon,
  SquarePen,
  Sun,
  UserRound,
  X,
} from "lucide-react"
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
import UpdateNag from "./components/UpdateNag"
import ErrorBoundary from "./components/ErrorBoundary"
import SetupNag from "./components/SetupNag"
import { ConnectionBannerSlot } from "./components/ConnectionBanner"
import { Avatar } from "./components/ui/avatar"
import { Button } from "./components/ui/button"
import {
  appForPath,
  itemForPath,
  useConnectedApps,
  itemVisible,
  pathOf,
  railTone,
  SETTINGS_APP,
  visibleApps,
  type AppDef,
  type AppNavItem,
  type PropertyMode,
} from "./lib/apps"
import { cardLink, settingsCards } from "./lib/settingsCards"
import { firstPage, menuApps, menuItems, propertyMode, railApps } from "./lib/menu"
import ConnectedAppIcon from "./components/ConnectedAppIcon"
import {
  call,
  enabledModules,
  getSnapshot,
  getCurrentProperty,
  myProperties,
  setCurrentProperty,
  type PropertyRow,
} from "./lib/api"
import { useAuth } from "./lib/auth"
import { deskCountsOf, type DeskTab, type DeskView } from "./lib/deskList"
import { pushAlert } from "./lib/notifications"
import { subscribeRealtime } from "./lib/realtime"
import { setRental } from "./lib/rental"
import { getTheme, setTheme } from "./lib/theme"
import { setLang } from "./lib/dir"
import { useOfferedLanguages, useT } from "./lib/i18n"
import { loadLocale } from "./lib/money"
import { cn } from "./lib/utils"
import { useKiosk } from "./lib/kiosk"
import { getSiteInfo, versionLabel } from "./lib/siteInfo"
import AlertSettings from "./components/AlertSettings"
import NotificationHost from "./components/NotificationHost"
import NotificationBell from "./components/NotificationBell"
import CashierPinDialog from "./components/CashierPinDialog"
import { useCashierAuth } from "./lib/cashierAuth"


// On-demand UI kept out of the entry chunk: the booking dialog opens on
// request; the palette and help panel load right after the shell paints.
const BookingDialog = lazy(() =>
  import("./components/BookingDialog").then((m) => ({ default: m.BookingDialog })),
)
const CommandPalette = lazy(() =>
  import("./components/CommandPalette").then((m) => ({ default: m.CommandPalette })),
)
const HelpPanel = lazy(() => import("./components/HelpPanel"))
// The right-hand panel's two tabs: loaded the first time each opens
const StayDetails = lazy(() => import("./components/StayDetails"))
const ReservationDetail = lazy(() => import("./screens/ReservationDetail"))
const AgentPanelChat = lazy(() => import("./screens/Assistant"))

/** Read and write one remembered layout choice; a private window just
 *  forgets it after the visit. */
function useRemembered(key: string, on: string, initial = false) {
  const [value, setValue] = useState(() => {
    try {
      const v = localStorage.getItem(key)
      return v === null ? initial : v === on
    } catch {
      return initial
    }
  })
  const set = (next: boolean | ((v: boolean) => boolean)) =>
    setValue((v) => {
      const n = typeof next === "function" ? next(v) : next
      try {
        localStorage.setItem(key, n ? on : "off")
      } catch {
        /* private window */
      }
      return n
    })
  return [value, set] as const
}

/** A key press meant for the page, not for a field being typed in. */
function typingIn(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : words[0]?.[1] ?? ""))
    .toUpperCase()
}

/** A property's logo on a small tile; its initials when it has none, or when
 *  the picture does not load. */
function PropertyTile({ property, className }: { property: PropertyRow; className: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  const logo = property.logo_url
  if (logo && logo !== broken)
    return (
      <img
        src={logo}
        alt=""
        onError={() => setBroken(logo)}
        className="size-7 shrink-0 rounded-lg border border-zinc-200 bg-white object-contain"
      />
    )
  return (
    <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg text-xs font-semibold", className)}>
      {initials(property.property_name)}
    </span>
  )
}

export interface BookingInitial {
  room_type?: string
  /** a specific room (a vacant tape chart cell); used while room_type matches */
  room?: string
  room_number?: string
  date?: string
  guest?: string
  guest_name?: string
  phone?: string
  stays?: number
  adults?: number
  children?: number
  walkIn?: boolean
  /** nights asked for (an enquiry being booked) */
  nights?: number
  /** booking this Room Enquiry: linked to the booking once it is saved */
  enquiry?: string
}

/** How many guests each Front desk list and saved view holds, by the query
 *  its menu link carries. */
export type DeskCounts = Record<DeskTab | `arrivals&view=${DeskView}`, number>

export interface AgentAsk {
  prompt: string
  property: string
}

export interface ShellContext {
  refreshKey: number
  canBook: boolean
  openBooking: (initial: BookingInitial) => void
  /** The property's enabled_modules (empty = all; undefined while loading) -
   *  the same filter the sidebar and MCP apply. */
  modules?: string[]
  /** Which menu this property gets - and so what it calls things. */
  mode: PropertyMode
  /** Show a booking in the right-hand Details panel. */
  openDetails: (reservation: string) => void
  /** Put a question in the agent's box in that panel, for the person to read
   *  and send. Missing where the panel has no agent. */
  askAgent?: (ask: AgentAsk) => void
  /** Close that panel. */
  closeDetails: () => void
  /** Something changed: every screen and the panel read again. */
  refresh: () => void
  /** The desk list open now tells the side menu how many it holds. */
  showDeskCounts: (counts: DeskCounts) => void
  /** The side menu is folded away, so a page keeps its own way around. */
  menuCollapsed: boolean
  /** The booking that panel shows now, to mark its row. */
  detailsFor: string | null
  /** The Settings pages this person may open here; undefined while loading. */
  settingsPages?: AppNavItem[]
}

// fallback for Reservation: Handle Stays (kamra.api.create_booking / walk_in)
const BOOKING_ROLES = [
  "Front Desk",
  "Kamra Agent",
  "Hotel Admin",
  "System Manager",
  "Administrator",
]

const isMac = /Mac|iP(hone|ad|od)/.test(navigator.platform)

function SearchShortcut({ rental }: { rental: boolean }) {
  const { t } = useT()
  const combo = isMac ? "⌘K" : "Ctrl+K"
  return (
    <button
      onClick={() => window.dispatchEvent(new Event("kamra:open-palette"))}
      title={t("Search: find a guest or booking, or jump anywhere - press {combo}", { combo: isMac ? "⌘ Command" : "Ctrl" + " + K" })}
      aria-label={t("Open search")}
      className="flex h-8 w-full items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 text-sm text-zinc-500 hover:border-zinc-300 hover:text-zinc-700"
    >
      <Search className="size-4 shrink-0" aria-hidden />
      <span className="truncate whitespace-nowrap">
        {rental ? t("Search guests, units, bookings or type a command") : t("Search guests, rooms, bookings or type a command")}
      </span>
      <kbd className="ml-auto hidden rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-zinc-500 md:inline">
        {combo}
      </kbd>
    </button>
  )
}

/** The agent's mark, on its button and its tab. */
function AgentOrb() {
  return (
    <span
      className="size-3.5 shrink-0 rounded-full bg-[conic-gradient(from_210deg,#2563eb,#7c3aed,#db2777,#f59e0b,#2563eb)]"
      aria-hidden
    />
  )
}

function PanelTab({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={cn(
        "-mb-px inline-flex items-center gap-1.5 border-b-2 px-2.5 text-sm font-medium",
        on ? "border-brand-600 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800",
      )}
    >
      {children}
    </button>
  )
}

/** The property card at the top left: which hotel this screen shows, and
 *  the way to switch to another. One property still gets the card (and,
 *  for admins, "Add a property"), so it never reads as dead text. */
function PropertySwitcher({
  properties,
  current,
  onSwitch,
  canAdd,
  canSeeAll,
  allActive,
  mode,
}: {
  properties: PropertyRow[]
  current: string
  onSwitch: (name: string) => void
  canAdd: boolean
  /** offer "All properties": the combined Today and Reservations page */
  canSeeAll: boolean
  /** that page is open now */
  allActive: boolean
  /** which menu the open property gets; undefined until it is known */
  mode?: PropertyMode
}) {
  const { t, tn } = useT()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const ref = useRef<HTMLDivElement>(null)
  const here = properties.find((p) => p.name === current) ?? properties[0]

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("mousedown", onDown)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("mousedown", onDown)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])
  useEffect(() => {
    if (!open) setQuery("")
  }, [open])

  if (!here) return null
  // "Hotel · 14 rooms" under the name; the city where that is not known yet
  const kind = mode && { rental: t("Rental"), hotel: t("Hotel"), resort: t("Resort") }[mode]
  const size = here.rooms === undefined ? "" : mode === "rental"
    ? tn(here.rooms, "{n} unit", "{n} units")
    : tn(here.rooms, "{n} room", "{n} rooms")
  const subtitle = kind ? [kind, size].filter(Boolean).join(" · ") : here.city
  const q = query.trim().toLowerCase()
  const shown = q
    ? properties.filter((p) => `${p.property_name} ${p.city ?? ""}`.toLowerCase().includes(q))
    : properties
  const pick = (name: string) => {
    setOpen(false)
    if (allActive ? name !== "__all__" : name !== current) onSwitch(name)
  }

  return (
    // below sm the menu hangs off the header (the nearest positioned box),
    // so it spans the screen instead of running off the right edge
    <div className="min-w-0 sm:relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("Property: {name}. Switch property", { name: here.property_name })}
        title={t("Switch property")}
        className="flex min-w-0 max-w-full items-center gap-2 rounded-lg px-1.5 py-1 text-start hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-brand-600 sm:max-w-[16rem]"
      >
        {allActive ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-600 text-white">
            <Building2 className="size-4" aria-hidden />
          </span>
        ) : (
          <PropertyTile property={here} className="bg-brand-600 text-white" />
        )}
        {/* phones: the name truncates (and goes below 360px, leaving the
            initials); the kind and the chevron come back from sm */}
        <span className="hidden min-w-0 flex-1 min-[360px]:block">
          <span className="block truncate text-sm font-semibold leading-tight text-zinc-900">
            {allActive ? t("All properties") : here.property_name}
          </span>
          {subtitle && !allActive ? (
            <span className="hidden truncate text-xs leading-tight text-zinc-500 sm:block">{subtitle}</span>
          ) : null}
        </span>
        <ChevronsUpDown className="hidden size-4 shrink-0 text-zinc-400 sm:block" aria-hidden />
      </button>
      {open && (
        <div className="absolute start-0 top-full z-50 mt-1.5 w-72 rounded-xl max-sm:inset-x-3 max-sm:w-auto border border-zinc-200 bg-white p-1.5 shadow-lg ring-1 ring-black/5">
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">
            {t("Properties")}
          </p>
          {properties.length > 6 ? (
            <div className="px-1 pb-1.5">
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("Find a property")}
                aria-label={t("Find a property")}
                className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
              />
            </div>
          ) : null}
          <ul role="listbox" aria-label={t("Properties")} className="max-h-72 overflow-y-auto">
            {canSeeAll && !q ? (
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={allActive}
                  onClick={() => pick("__all__")}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm",
                    allActive ? "bg-brand-50 text-brand-800" : "text-zinc-700 hover:bg-zinc-50",
                  )}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-zinc-100 text-zinc-600">
                    <Building2 className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{t("All properties")}</span>
                  {allActive ? <Check className="size-4 shrink-0 text-brand-600" aria-hidden /> : null}
                </button>
              </li>
            ) : null}
            {shown.map((p) => {
              const active = !allActive && p.name === here.name
              return (
                <li key={p.name}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => pick(p.name)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-sm",
                      active ? "bg-brand-50 text-brand-800" : "text-zinc-700 hover:bg-zinc-50",
                    )}
                  >
                    <PropertyTile property={p} className="bg-zinc-100 text-zinc-600" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.property_name}</span>
                      {p.city ? <span className="block truncate text-xs text-zinc-500">{p.city}</span> : null}
                    </span>
                    {active ? <Check className="size-4 shrink-0 text-brand-600" aria-hidden /> : null}
                  </button>
                </li>
              )
            })}
            {shown.length === 0 ? (
              <li className="px-2.5 py-2 text-sm text-zinc-500">{t("No property matches.")}</li>
            ) : null}
          </ul>
          {canAdd ? (
            <>
              <div className="my-1 border-t border-zinc-100" />
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  navigate("/setup")
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50"
              >
                <Plus className="size-4 shrink-0 text-zinc-500" aria-hidden />
                {t("Add a property")}
              </button>
            </>
          ) : null}
        </div>
      )}
    </div>
  )
}

/** Account menu: theme, language, profile, settings, sign out — keeps the top bar quiet. */
function AccountMenu({
  user,
  onSignOut,
  build,
  help,
}: {
  user: string
  onSignOut: () => void
  build: string | null
  /** how-to help is switched on here */
  help: boolean
}) {
  const { t, lang } = useT()
  const langs = useOfferedLanguages()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const { status: pinStatus, refresh: refreshPinStatus } = useCashierAuth()
  const [settingPin, setSettingPin] = useState(false)
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark"),
  )
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("mousedown", onDown)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("mousedown", onDown)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  const go = (to: string) => {
    setOpen(false)
    navigate(to)
  }

  const itemCls =
    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-zinc-700 hover:bg-zinc-50"

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("Account menu")}
        aria-expanded={open}
        aria-haspopup="menu"
        title={user}
        className="inline-flex max-w-[11rem] items-center gap-1.5 rounded-lg p-0.5 text-zinc-600 sm:px-1.5 sm:py-1 hover:bg-zinc-100 hover:text-zinc-900"
      >
        <Avatar name={user} className="size-7 text-xs" />
              </button>
      {open && (
        <div
          role="menu"
          className="absolute end-0 top-10 z-50 w-64 rounded-lg border border-zinc-200 bg-white p-1.5 shadow-lg ring-1 ring-black/5"
        >
          <p className="truncate px-2.5 py-1.5 text-xs font-medium text-zinc-500">
            {user}
          </p>
          <div className="my-1 border-t border-zinc-100" />
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => {
              setTheme(dark ? "light" : "dark")
              setDark(!dark)
            }}
          >
            {dark ? (
              <Sun className="size-4 shrink-0 text-zinc-500" aria-hidden />
            ) : (
              <Moon className="size-4 shrink-0 text-zinc-500" aria-hidden />
            )}
            <span className="min-w-0 flex-1 text-start">
              {dark ? t("Switch to light mode") : t("Switch to dark mode")}
            </span>
            {getTheme() === "system" ? (
              <span className="text-xs text-zinc-400">{t("System")}</span>
            ) : null}
          </button>
          <label className={cn(itemCls, "cursor-pointer")} title={t("Language")}>
            <Globe className="size-4 shrink-0 text-zinc-500" aria-hidden />
            <select
              aria-label={t("Language")}
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              className="min-w-0 flex-1 cursor-pointer bg-transparent text-sm text-zinc-700 outline-none"
            >
              {langs.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => go("/settings/appearance")}
          >
            <UserRound className="size-4 shrink-0 text-zinc-500" aria-hidden />
            {t("Profile")}
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => go("/settings/general")}
          >
            <SettingsIcon className="size-4 shrink-0 text-zinc-500" aria-hidden />
            {t("Settings")}
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => go("/update-password")}
          >
            <KeyRound className="size-4 shrink-0 text-zinc-500" aria-hidden />
            {t("Change password")}
          </button>
          <button type="button" role="menuitem" className={itemCls} onClick={() => go("/apps")}>
            <LayoutGrid className="size-4 shrink-0 text-zinc-500" aria-hidden />
            {t("View all apps")}
          </button>
          {help ? (
            <button
              type="button"
              role="menuitem"
              className={itemCls}
              onClick={() => {
                setOpen(false)
                window.dispatchEvent(new Event("kamra:open-help"))
              }}
            >
              <HelpCircle className="size-4 shrink-0 text-zinc-500" aria-hidden />
              {t("How-to help")}
            </button>
          ) : null}
          <AlertSettings itemClassName={itemCls} />
          {pinStatus?.approves && (
            <button
              type="button"
              role="menuitem"
              className={itemCls}
              onClick={() => {
                setOpen(false)
                setSettingPin(true)
              }}
            >
              <LockKeyhole className="size-4 shrink-0 text-zinc-500" aria-hidden />
              {t("Set my cashier PIN")}
            </button>
          )}
          <div className="my-1 border-t border-zinc-100" />
          <button
            type="button"
            role="menuitem"
            className={itemCls}
            onClick={() => {
              setOpen(false)
              onSignOut()
            }}
          >
            <LogOut className="size-4 shrink-0 text-zinc-500" aria-hidden />
            {t("Sign out")}
          </button>
          {build ? (
            <p
              className="px-2.5 pb-0.5 pt-1.5 text-xs text-zinc-400"
              title={t("The Pranele version this site is running")}
            >
              Pranele v{build}
            </p>
          ) : null}
        </div>
      )}
      {settingPin && (
        <CashierPinDialog onClose={() => setSettingPin(false)}
          onSaved={() => { setSettingPin(false); void refreshPinStatus() }} />
      )}
    </div>
  )
}

/** The left rail (L1): the modules this property and person have, each a
 *  coloured icon over a short label; the active one glows in its colour.
 *  Reports and Settings sit under a short divider, and the switch at the
 *  foot shrinks the rail to icons. */
function ModuleRail({
  apps,
  current,
  collapsed,
  onToggle,
  onReopenMenu,
  drawer = false,
}: {
  apps: AppDef[]
  current?: AppDef
  collapsed: boolean
  onToggle?: () => void
  /** the sub-menu is hidden: a click on the active module brings it back */
  onReopenMenu?: () => void
  /** inside the phone drawer: always icon + label, no collapse */
  drawer?: boolean
}) {
  const { t } = useT()
  const navigate = useNavigate()
  const connected = useConnectedApps()
  const go = (app: AppDef) => {
    if (app.id === current?.id && onReopenMenu) return onReopenMenu()
    const first = firstPage(app)
    if (first) navigate(first, { state: { app: app.id } })
  }
  // labelled: a short label under the icon, up to two lines. A word never
  // splits: the rail grows to fit the longest one, whatever the font. Collapsed:
  // icons only, the label kept for screen readers
  const stacked = drawer || !collapsed
  const label = (text: string, active = false) =>
    stacked ? (
      <span
        className={cn(
          "line-clamp-2 block max-w-28 wrap-normal text-xs leading-tight",
          active ? "font-semibold text-zinc-900" : "font-medium text-zinc-600",
        )}
      >
        {text}
      </span>
    ) : (
      <span className="sr-only">{text}</span>
    )
  const rowCls = cn(
    "group flex w-full flex-col items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-600",
    stacked ? "gap-1 px-0.5 py-1 text-center" : "py-1",
  )
  const tileCls = "flex size-8 shrink-0 items-center justify-center rounded-[10px] transition-colors"
  const moduleButton = (app: AppDef) => {
    const active = app.id === current?.id
    const tone = railTone(app.id)
    return (
      <button
        key={app.id}
        type="button"
        onClick={() => go(app)}
        title={
          active && onReopenMenu
            ? t("Show the {module} menu", { module: t(app.name) })
            : `${t(app.name)}\n${t(app.description)}`
        }
        aria-current={active ? "page" : undefined}
        className={rowCls}
      >
        <span className={cn(tileCls, active ? tone.active : cn(tone.icon, "group-hover:bg-zinc-100"))}>
          <app.icon className="size-[19px]" strokeWidth={1.75} aria-hidden />
        </span>
        {label(t(app.name), active)}
      </button>
    )
  }
  // Reports and Settings are not the day's work: they sit under a divider
  const isFoot = (a: AppDef) => a.id === "reports" || a.id === SETTINGS_APP
  const foot = apps.filter(isFoot)
  return (
    <nav aria-label={t("Modules")} className="flex min-h-0 flex-col items-center gap-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
      {apps.filter((a) => !isFoot(a)).map(moduleButton)}
      {connected.map((app) => (
        <a key={app.app_id} href={app.url} target="_blank" rel="noreferrer" title={app.name} className={rowCls}>
          <span className={cn(tileCls, "text-zinc-500 group-hover:bg-zinc-100")}>
            <span className="flex size-4 items-center justify-center">
              <ConnectedAppIcon src={app.icon} />
            </span>
          </span>
          {label(app.name)}
        </a>
      ))}
      {foot.length ? <span className="my-1 h-px w-6 shrink-0 bg-zinc-200" aria-hidden /> : null}
      {foot.map(moduleButton)}
      {onToggle && !drawer ? (
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? t("Show labels") : t("Hide labels")}
          aria-label={collapsed ? t("Show labels") : t("Hide labels")}
          aria-pressed={collapsed}
          className="mt-1 grid size-7 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4 rtl:-scale-x-100" strokeWidth={1.75} aria-hidden />
          ) : (
            <PanelLeftClose className="size-4 rtl:-scale-x-100" strokeWidth={1.75} aria-hidden />
          )}
        </button>
      ) : null}
    </nav>
  )
}

/** The fixed frame around every page: the header's height, and what is left
 *  of the window under it (less any banner above) for the side columns. */
const UNDER_HEADER = "top-[calc(3rem+env(safe-area-inset-top))]"
const COLUMN_HEIGHT = "h-[calc(100dvh-3.5rem-env(safe-area-inset-top)-var(--shell-top,0px))]"

export default function AppShell() {
  const { user, roles, can, allowed, signOut } = useAuth()
  const { t } = useT()
  const location = useLocation()
  const navigate = useNavigate()
  const [booking, setBooking] = useState<BookingInitial | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [properties, setProperties] = useState<PropertyRow[]>([])
  const [propsAsked, setPropsAsked] = useState(false)
  const [propsFailed, setPropsFailed] = useState(false)
  const [property, setProperty] = useState(getCurrentProperty())
  const [demoMode, setDemoMode] = useState(false)
  const [build, setBuild] = useState<string | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const [help, setHelp] = useState(false)

  useEffect(() => {
    getSiteInfo().then((info) => {
      setBuild(versionLabel(info))
      document.title = info.brand_name ? `${info.brand_name} · Pranele` : "Pranele"
    })
  }, [])

  // Phone drawer: close when the route changes (tap a nav link).
  useEffect(() => {
    setNavOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    if (!navOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false)
    }
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [navOpen])

  // The property list: loaded once, and again after the setup wizard (a new
  // property) - not on every page change, which refetched it each click.
  const inSetup = location.pathname === "/setup" || location.pathname.startsWith("/setup/")
  useEffect(() => {
    myProperties()
      .then((props) => {
        setProperties(props)
        setPropsFailed(false)
        if (props.length === 0) {
          // Fresh install / Frappe Cloud: force setup wizard, not empty Desk.
          if (!inSetup) navigate("/setup", { replace: true })
          return
        }
        if (!props.some((p) => p.name === getCurrentProperty())) {
          setCurrentProperty(props[0].name)
          setProperty(props[0].name)
        }
      })
      // offline: keep the list we have
      .catch(() => setPropsFailed(true))
      .finally(() => setPropsAsked(true))
  }, [inSetup])
  useEffect(() => {
    call<{ demo_mode: boolean }>("kamra.public_api.site_info")
      .then((info) => setDemoMode(info.demo_mode))
      .catch(() => setDemoMode(false))
  }, [])

  useEffect(() => subscribeRealtime(() => setRefreshKey((k) => k + 1)), [])

  // currency symbol + number locale follow the property's country pack
  useEffect(() => {
    loadLocale().then(() => setRefreshKey((k) => k + 1))
  }, [property])

  // Switching: remember it, tell every open screen and panel (the same
  // event the owner view sends), and the page below remounts on the new one.
  function switchProperty(name: string) {
    // back from the all-properties page the hotel may be the one already held
    if (name === "__all__") {
      navigate("/all-properties")
      return
    }
    if (location.pathname === "/all-properties") navigate("/")
    if (name === getCurrentProperty()) return
    setCurrentProperty(name)
    setProperty(name)
    window.dispatchEvent(new CustomEvent("kamra:property", { detail: name }))
  }
  // a screen can switch the property too (the owner view on a phone)
  useEffect(() => {
    const on = (e: Event) => {
      const name = (e as CustomEvent<string>).detail
      if (name) setProperty(name)
    }
    window.addEventListener("kamra:property", on)
    return () => window.removeEventListener("kamra:property", on)
  }, [])

  // which parts of the product this property runs - undefined until it
  // answers, so nothing flashes in and then disappears
  const [modules, setModules] = useState<string[] | undefined>(undefined)
  const [modulesAsked, setModulesAsked] = useState(false)
  const [modulesFailed, setModulesFailed] = useState(false)
  const [modulesRefused, setModulesRefused] = useState(false)
  useEffect(() => {
    const load = () =>
      enabledModules()
        .then((m) => {
          setModules(m)
          setModulesFailed(false)
        })
        .catch((e) => {
          setModules(undefined)
          setModulesFailed(true)
          // a unit owner's login may not ask; their menu doesn't depend on it
          setModulesRefused((e as { status?: number }).status === 403)
        })
        .finally(() => setModulesAsked(true))
    load()
    // Settings → Modules switches one on or off without a reload
    window.addEventListener("kamra:modules-changed", load)
    return () => window.removeEventListener("kamra:modules-changed", load)
  }, [property])

  // a rental, a hotel and a resort each get their own menu (lib/menu.ts);
  // it is drawn once both answers are in, so no entry shows and then goes
  const menuReady = propsAsked && modulesAsked
  const row = properties.find((p) => p.name === property)
  // not known what it is or runs: the standard hotel menu, and say so
  const hasMenu = visibleApps(roles, undefined, can).length > 0
  const guessed = modulesFailed || (propsFailed && !row)
  const mode = guessed ? "hotel" : propertyMode(row?.property_kind, modules)
  useEffect(() => {
    if (menuReady && guessed && !modulesRefused && hasMenu) pushAlert(t("Couldn't load property settings. Showing the standard menu."), "problem")
  }, [menuReady, guessed, modulesRefused, hasMenu])
  const rental = mode === "rental"
  useEffect(() => setRental(rental), [rental])
  const apps = menuApps(visibleApps(roles, modules, can), mode)
  // signed in, but their roles open nothing: say who can fix that. The pages
  // in the avatar menu (password, appearance) still open.
  const noModules = menuReady && !apps.length && !inSetup
    && !["/update-password", "/settings"].some((p) => location.pathname.startsWith(p))
  // the app the desk was last in, kept across reloads of a shared page
  const lastApp = useRef<string | undefined>(
    (() => {
      try {
        return sessionStorage.getItem("kamra:app") ?? undefined
      } catch {
        return undefined
      }
    })(),
  )
  // the switcher / launcher / palette name the app they open (state.app)
  const routeApp = appForPath(
    location.pathname, apps,
    (location.state as { app?: string } | null)?.app ?? lastApp.current,
    location.search,
  )
  const currentApp = apps.some((a) => a.id === routeApp.id) ? routeApp : apps[0]
  const currentId = currentApp?.id
  const rail = menuReady ? railApps(apps, currentId) : []
  useEffect(() => {
    if (!currentId || !menuReady) return
    lastApp.current = currentId
    try {
      sessionStorage.setItem("kamra:app", currentId)
    } catch {
      /* private window: the app still follows the page */
    }
  }, [currentId, menuReady])
  const floor = location.pathname === "/pos" || location.pathname === "/kitchen"
  const { on: kiosk } = useKiosk()
  const canBook = allowed("Reservation", "handle_stays", BOOKING_ROLES)

  // the module's sub-menu: the day's work only - settings and setup are all
  // in the Settings module, and pages this kind of property seldom needs are
  // left to search. The page you are on always shows.
  const pageItem = itemForPath(location.pathname, currentApp, location.search)
  const items = menuReady
    ? menuItems((currentApp?.items ?? []).filter((item) => itemVisible(item, roles, can)), pageItem)
    : []

  const settingsPages = menuReady
    ? (apps.find((a) => a.id === SETTINGS_APP)?.items ?? []).filter((i) => itemVisible(i, roles, can))
    : undefined

  // L1, the rail: tiles with labels, or tiles only (remembered)
  // The till needs the width: there both menus start folded, and opening one
  // does not change what is remembered for the other pages.
  const onTill = location.pathname === "/pos"
  const [tillRail, setTillRail] = useState(true)
  const [tillMenu, setTillMenu] = useState(true)
  const [savedRail, setSavedRail] = useRemembered("kamra:rail", "collapsed")
  const railCollapsed = onTill ? tillRail : savedRail
  const setRailCollapsed = onTill ? setTillRail : setSavedRail
  const toggleRail = () => setRailCollapsed((c) => !c)
  // L2, the module's sub-menu: shown, or hidden for more room (remembered).
  // "[" toggles it, as in the wireframe; a click on the active module, or
  // the button in the top bar, brings it back.
  const [savedMenu, setSavedMenu] = useRemembered("kamra:submenu", "collapsed")
  const menuCollapsed = onTill ? tillMenu : savedMenu
  const setMenuCollapsed = onTill ? setTillMenu : setSavedMenu
  // the panel on the right stays closed until there is something to show:
  // the booking picked on the page (Details, until you leave that list) or
  // the Kamra Agent (remembered). Both at once are two tabs. "]" closes it
  // and Ctrl/Cmd+J opens the Agent.
  const [agentOpen, setAgentOpen] = useRemembered("kamra:agent", "open")
  const [agentTab, setAgentTab] = useState(true)
  const [detailsFor, setDetailsFor] = useState<string | null>(null)
  // All bookings shows the whole booking there, and a link to one
  // (?open=<name>) opens it; the name then leaves the address
  const onBookings = location.pathname === "/reservations"
  const linkOpened = useRef(false)
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const linked = onBookings ? params.get("open") : null
    if (linked) {
      linkOpened.current = true
      setDetailsFor(linked)
      setAgentTab(false)
      params.delete("open")
      navigate({ pathname: location.pathname, search: params.toString() }, { replace: true })
    } else if (linkOpened.current) linkOpened.current = false
    else setDetailsFor(null)
  }, [property, location.pathname, location.search])
  const [agentChat, setAgentChat] = useState(0)
  const agentItem = apps
    .find((a) => a.id === "home")
    ?.items.find((i) => i.to === "/assistant")
  const onAgentPage = location.pathname.startsWith("/assistant") || location.pathname.startsWith("/agents")
  const canAgent = !!agentItem && itemVisible(agentItem, roles, can) && !onAgentPage
  const canPanel = !floor && !kiosk
  const showPanel = canPanel && (!!detailsFor || (canAgent && agentOpen))
  const onAgentTab = canAgent && agentOpen && (agentTab || !detailsFor)
  const agentShown = showPanel && onAgentTab
  const openAgent = () => {
    setAgentTab(true)
    setAgentOpen(true)
  }
  // a screen's question, about the property it shows: gone once you leave it
  const [ask, setAsk] = useState<(AgentAsk & { from: string }) | null>(null)
  const askHere = ask?.from === location.pathname ? ask : null
  const askAgent = (q: AgentAsk) => {
    setAsk({ ...q, from: location.pathname })
    openAgent()
  }
  const closePanel = () => {
    setDetailsFor(null)
    setAgentOpen(false)
  }
  const toggleAgent = () => (agentShown ? closePanel() : openAgent())
  const openDetails = (reservation: string) => {
    setDetailsFor(reservation)
    setAgentTab(false)
  }
  // the chat stays where it was while you look at Details
  const [chatUsed, setChatUsed] = useState(false)
  useEffect(() => {
    if (agentShown) setChatUsed(true)
    else if (!showPanel) setChatUsed(false)
  }, [agentShown, showPanel])
  useEffect(() => {
    if (kiosk) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j") {
        if (!canAgent || !canPanel) return
        e.preventDefault()
        toggleAgent()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typingIn(e)) return
      if (e.key === "[") {
        e.preventDefault()
        setMenuCollapsed((c) => !c)
      } else if (e.key === "]" && canPanel) {
        e.preventDefault()
        if (showPanel) closePanel()
        else if (canAgent) openAgent()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [kiosk, canAgent, canPanel, agentShown, showPanel])
  // narrower screens get the panel as an overlay: Escape closes it
  useEffect(() => {
    if (!showPanel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && window.matchMedia("(max-width: 1179px)").matches) closePanel()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [showPanel])
  // the guests in each Front desk list, beside its name in the menu. The
  // list itself reports them while it is open (for the day it shows);
  // elsewhere in Front desk they are today's.
  const [deskCounts, setDeskCounts] = useState<DeskCounts | null>(null)
  const onDeskList = location.pathname === "/in-house"
  const wantCounts = menuReady && currentId === "front-desk" && !onDeskList
  useEffect(() => setDeskCounts(null), [property])
  useEffect(() => {
    if (!wantCounts) return
    let live = true
    getSnapshot()
      .then((s) => live && setDeskCounts(deskCountsOf(s.arrivals, s.in_house, s.departures)))
      .catch(() => live && setDeskCounts(null))
    return () => {
      live = false
    }
  }, [wantCounts, property, refreshKey])
  const deskTab = (item: AppNavItem) =>
    item.to?.startsWith("/in-house?tab=") ? (item.to.split("tab=")[1] as keyof DeskCounts) : undefined
  // moving between the lists keeps the day you are looking at
  const deskDate = onDeskList ? new URLSearchParams(location.search).get("date") : null

  const shell: ShellContext = {
    refreshKey,
    canBook,
    modules,
    mode,
    openBooking: (initial) => {
      if (canBook) setBooking(initial)
    },
    openDetails,
    askAgent: canPanel && canAgent ? askAgent : undefined,
    closeDetails: closePanel,
    refresh: () => setRefreshKey((k) => k + 1),
    showDeskCounts: setDeskCounts,
    menuCollapsed,
    detailsFor: showPanel && !onAgentTab ? detailsFor : null,
    settingsPages,
  }

  // the Settings card (settingsCards) the open page is under
  const openCard = currentApp?.id === SETTINGS_APP && pageItem
    ? settingsCards(items).find((c) => c.pages.includes(pageItem))
    : undefined
  const cardPages = openCard?.pages.filter((i) => i.to) ?? []

  // Module > Group > Page, straight from the registry (pageItem, above)
  const crumbs = (() => {
    if (!currentApp) return []
    const out: { label: string; to?: string }[] = [
      { label: t(currentApp.name), to: firstPage(currentApp) },
    ]
    if (pageItem) {
      const page = t(pageItem.label)
      if (openCard && t(openCard.name) !== page) out.push({ label: t(openCard.name), to: cardLink(openCard.id) })
      const group = pageItem.group ? t(pageItem.group) : null
      if (group && group !== page && !out.some((c) => c.label === group)) out.push({ label: group })
      if (page !== out[out.length - 1].label) out.push({ label: page, to: pageItem.to })
    }
    return out
  })()
  const breadcrumb =
    crumbs.length > 1 ? (
      <nav aria-label={t("Breadcrumb")} className="hidden min-w-0 sm:block">
        <ol className="flex flex-wrap items-center gap-1 text-xs text-zinc-500">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1
            const here = last && !!c.to && pathOf(c.to) === location.pathname
            return (
              <li key={i} className="flex items-center gap-1">
                {c.to && !here ? (
                  <NavLink to={c.to} className="hover:text-brand-700 hover:underline">
                    {c.label}
                  </NavLink>
                ) : (
                  <span aria-current={here ? "page" : undefined} className={last ? "text-zinc-700" : undefined}>
                    {c.label}
                  </span>
                )}
                {!last ? <ChevronRight aria-hidden className="size-3 rtl:rotate-180" /> : null}
              </li>
            )
          })}
        </ol>
      </nav>
    ) : null

  // a long name takes a second line, so the menu can stay narrow
  const renderItem = (item: AppNavItem, plain = false) =>
    item.href ? (
      <a
        key={item.href}
        href={item.href}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
      >
        {plain ? null : <item.icon className="size-4 shrink-0" aria-hidden />}
        <span className="min-w-0 leading-snug break-words">{t(item.label)}</span>
      </a>
    ) : (
      <Link
        key={item.to}
        to={deskDate && deskTab(item) ? `${item.to}&date=${encodeURIComponent(deskDate)}` : item.to!}
        // more than one entry can lead to a page (a tab, "my" tasks): mark
        // the one the address names, not every one on its path
        aria-current={item === pageItem ? "page" : undefined}
        className={cn(
          "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium",
          item === pageItem ? "bg-brand-50 text-brand-700" : "text-zinc-600 hover:bg-zinc-100",
        )}
      >
        {plain ? null : <item.icon className="size-4 shrink-0" aria-hidden />}
        <span className="min-w-0 flex-1 leading-snug break-words">{t(item.label)}</span>
        {deskCounts && deskTab(item) ? (
          <span className={cn("text-xs tabular-nums", item === pageItem ? "text-brand-700" : "text-zinc-500")}>
            {deskCounts[deskTab(item)!]}
          </span>
        ) : null}
      </Link>
    )

  // Settings lists its eight cards by name; the one you are in shows its
  // pages under it
  const settingsMenu = () => (
    <div className="space-y-0.5">
      {settingsCards(items).map((card) => {
        const open = !!pageItem && card.pages.includes(pageItem)
        const only = card.pages.length === 1
        // on the Settings home: the card asked for
        const picked = location.pathname === "/settings" && new URLSearchParams(location.search).get("card") === card.id
        return (
          <div key={card.id}>
            <Link
              to={cardLink(card.id)}
              aria-current={(open && only) || picked ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium",
                open || picked ? "text-brand-700" : "text-zinc-600 hover:bg-zinc-100",
                ((open && only) || picked) && "bg-brand-50",
              )}
            >
              <card.icon className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 leading-snug break-words">{t(card.name)}</span>
            </Link>
            {open && !only ? (
              <div className="mb-2 ms-4 border-s border-zinc-200 ps-1.5">
                {card.pages.map((item, i) => {
                  const heading = item.group !== card.name && item.group !== card.pages[i - 1]?.group
                  return (
                    <Fragment key={item.to ?? item.href}>
                      {heading ? (
                        <div className="mt-2 mb-0.5 px-2 text-xs font-medium text-zinc-500">{t(item.group!)}</div>
                      ) : null}
                      {renderItem(item, true)}
                    </Fragment>
                  )
                })}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )

  // where that menu is hidden (a phone, or folded away) the page offers the
  // rest of its card itself
  const settingsPicker = !kiosk && cardPages.length > 1 ? (
    <select
      value={pageItem!.to}
      onChange={(e) => navigate(e.target.value)}
      aria-label={t("Settings page")}
      className={cn(
        "mb-4 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm sm:w-72 print:hidden",
        !menuCollapsed && "min-[900px]:hidden",
      )}
    >
      {cardPages.map((i) => <option key={i.to} value={i.to}>{t(i.label)}</option>)}
    </select>
  ) : null

  const navGroups = currentApp?.id === SETTINGS_APP ? settingsMenu() : (() => {
    const groups: { label?: string; items: typeof items }[] = []
    for (const item of items) {
      const g = item.group
      const last = groups[groups.length - 1]
      if (!last || last.label !== g) {
        groups.push({ label: g, items: [item] })
      } else {
        last.items.push(item)
      }
    }
    return groups.map((g, gi) => (
      <div key={g.label ?? `ungrouped-${gi}`} className={gi > 0 ? "mt-3" : undefined}>
        {/* the module's name already heads the first group */}
        {g.label && gi > 0 ? (
          <div className="mb-1 px-2 text-xs font-medium text-zinc-500">
            {t(g.label)}
          </div>
        ) : null}
        <div className="space-y-0.5">{g.items.map((item) => renderItem(item))}</div>
      </div>
    ))
  })()

  // The banner and nags above the shell push the sticky, screen-tall side
  // columns down by their height; the columns pad their foot by the same
  // amount (--shell-top) so it is never cut off below the window.
  const topRef = useRef<HTMLDivElement>(null)
  const [shellTop, setShellTop] = useState(0)
  useLayoutEffect(() => {
    const el = topRef.current
    if (!el) return
    const measure = () => setShellTop(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const navAppLabel = (drawer = false) => currentApp && menuReady ? (
    <div className="mb-2 flex min-h-7 items-center gap-2 ps-2">
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-zinc-900">
        {currentApp.home ? (
          <Link to={currentApp.home} className="hover:text-brand-700">{t(currentApp.name)}</Link>
        ) : (
          t(currentApp.name)
        )}
      </span>
      {!drawer ? (
        <button
          type="button"
          onClick={() => setMenuCollapsed(true)}
          title={t("Hide this menu for more room. Press [ to show or hide it.")}
          aria-label={t("Hide menu")}
          aria-keyshortcuts="["
          className="grid size-7 shrink-0 place-items-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
        >
          <PanelLeftClose className="size-4 rtl:-scale-x-100" aria-hidden />
        </button>
      ) : null}
    </div>
  ) : null

  const newBooking = canBook ? (
    <Button
      onClick={() => setBooking({})}
      aria-label={t("New booking")}
      className="shrink-0 justify-center whitespace-nowrap"
    >
      <Plus className="size-4" aria-hidden />
      <span>{t("New booking")}</span>
    </Button>
  ) : null

  return (
    // Floor pages (POS / Kitchen) get a bounded frame at lg+ so only pane
    // content scrolls; everything else keeps normal page flow.
    <div
      className={cn("flex min-h-screen flex-col", floor && "lg:h-screen")}
      style={{ "--shell-top": `${shellTop}px` } as React.CSSProperties}
    >
      <NotificationHost />
      <div ref={topRef}>
      <ConnectionBannerSlot />
      {demoMode && !kiosk && (
        <div className="bg-amber-500 px-4 py-1.5 text-center text-xs font-medium text-amber-950">
          {t("Shared playground, not your hotel. Data is wiped every night.")}
          {" "}
          {t("Get your own Pranele")}
        </div>
      )}
      {!kiosk && !demoMode && <UpdateNag />}
      {!kiosk && !demoMode && properties.some((p) => p.name === property) && <SetupNag />}
      </div>
      {/* The frame every page shares: the header across the top on the grey
          canvas, then the rail, the work panel (sub-menu + page) and the
          right-hand panel, each a white card. */}
      {!kiosk && (
      <header className="@container sticky top-0 z-40 flex h-[calc(3rem+env(safe-area-inset-top))] min-w-0 shrink-0 items-center gap-1.5 bg-canvas/90 px-2 pt-[env(safe-area-inset-top)] backdrop-blur print:hidden sm:gap-2 sm:px-3">
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-black/5 hover:text-zinc-800 min-[900px]:hidden dark:hover:bg-white/10"
            aria-label={t("Open menu")}
            title={t("Open menu")}
            aria-expanded={navOpen}
            onClick={() => setNavOpen(true)}
          >
            <Menu className="size-5" strokeWidth={1.75} aria-hidden />
          </button>
          <PropertySwitcher
            properties={properties}
            current={property}
            mode={menuReady ? mode : undefined}
            onSwitch={switchProperty}
            allActive={location.pathname === "/all-properties"}
            canSeeAll={properties.length > 1 && allowed("Unit Owner", "read", ["Hotel Admin", "System Manager", "Administrator"])}
            canAdd={roles.includes("System Manager") || roles.includes("Administrator")}
          />
          {/* one row, nothing painted over anything: the property card is the
              only part that shrinks (min-w-0), every icon is shrink-0 */}
          <div className="ms-auto flex shrink-0 justify-end sm:px-2 @3xl:ms-0 @3xl:min-w-0 @3xl:flex-1 @3xl:justify-center">
            <div className="hidden w-full max-w-lg @3xl:block">
              <SearchShortcut rental={rental} />
            </div>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("kamra:open-palette"))}
              aria-label={t("Open search")}
              title={t("Open search")}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 @3xl:hidden dark:hover:bg-white/10"
            >
              <Search className="size-4" aria-hidden />
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {canAgent && canPanel ? (
              <button
                type="button"
                onClick={toggleAgent}
                aria-pressed={agentShown}
                aria-label={t("Ask Pranele")}
                aria-keyshortcuts="Control+J Meta+J"
                title={agentShown ? t("Hide Pranele Agent (Ctrl+J)") : t("Ask Pranele Agent (Ctrl+J)")}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full border px-2 text-sm font-medium transition-colors @3xl:pe-2.5",
                  agentShown
                    ? "border-brand-200 bg-brand-50 text-brand-700"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300",
                )}
              >
                <AgentOrb />
                <span className="hidden whitespace-nowrap @3xl:inline">{t("Ask Pranele")}</span>
                <kbd className="hidden text-xs font-medium text-zinc-400 @3xl:inline">{isMac ? "⌘J" : "Ctrl+J"}</kbd>
              </button>
            ) : null}
            <NotificationBell property={property} />
            {user ? <AccountMenu user={user} onSignOut={signOut} build={build} help={help} /> : null}
          </div>
      </header>
      )}
      <div className={cn("flex min-h-0 flex-1", !kiosk && "gap-2 pb-2 sm:px-2 print:p-0")}>
      {!kiosk && (
      <aside
        className={cn(
          "sticky hidden shrink-0 flex-col justify-center sm:flex print:hidden",
          UNDER_HEADER, COLUMN_HEIGHT,
          railCollapsed ? "w-12" : "w-min min-w-[4.75rem]",
        )}
      >
        {rail.length ? (
          <div className="flex max-h-full min-h-0 flex-col rounded-2xl border border-zinc-200 bg-rail px-1 py-2 shadow-sm">
            <ModuleRail
              apps={rail}
              current={currentApp}
              collapsed={railCollapsed}
              onToggle={toggleRail}
              onReopenMenu={menuCollapsed ? () => setMenuCollapsed(false) : undefined}
            />
          </div>
        ) : null}
      </aside>
      )}

      {/* Phone and small tablet: the rail and the module's sub-menu side by
          side, in a left drawer. */}
      {!kiosk && navOpen && (
        <div className="fixed inset-0 z-50 min-[900px]:hidden" role="dialog" aria-modal="true" aria-label={t("Navigation")}>
          <div
            className="absolute inset-0 bg-black/40 animate-fade-in"
            onClick={() => setNavOpen(false)}
            aria-hidden
          />
          <div className="absolute inset-y-0 start-0 flex w-80 max-w-[90vw] bg-panel shadow-2xl animate-fade-in">
            <div className="flex w-min min-w-[5.25rem] shrink-0 flex-col border-e border-zinc-200 bg-canvas px-1 py-4">
              <ModuleRail apps={rail} current={currentApp} collapsed drawer />
            </div>
            <aside className="flex min-w-0 flex-1 flex-col px-3 py-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 pt-1">{navAppLabel(true)}</div>
                <button
                  type="button"
                  className="grid size-9 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100"
                  aria-label={t("Close")}
                  onClick={() => setNavOpen(false)}
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">{navGroups}</nav>
            </aside>
          </div>
        </div>
      )}

      <div className={cn(
        "flex min-w-0 flex-1",
        !kiosk && "border-zinc-200 bg-panel max-sm:border-t sm:rounded-xl sm:border sm:shadow-sm print:border-0 print:shadow-none",
      )}>
        {!kiosk && !menuCollapsed && !noModules && (
          <div className="hidden w-50 shrink-0 border-e border-zinc-200 min-[900px]:block print:hidden">
            <aside className={cn("sticky overflow-y-auto overscroll-contain px-2 py-3", UNDER_HEADER, COLUMN_HEIGHT)}>
              {navAppLabel()}
              <nav className="space-y-0.5">{navGroups}</nav>
            </aside>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
        {!kiosk && (
          <div className={cn(
            "sticky z-30 flex min-h-12 min-w-0 shrink-0 items-center gap-2 bg-panel/95 px-4 py-2 backdrop-blur sm:rounded-t-xl lg:px-6 print:hidden",
            UNDER_HEADER,
          )}>
            {menuCollapsed ? (
              <button
                type="button"
                className="hidden size-8 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 min-[900px]:grid"
                aria-label={t("Show menu")}
                title={t("Show menu ([)")}
                aria-keyshortcuts="["
                onClick={() => setMenuCollapsed(false)}
              >
                <PanelLeftOpen className="size-4 rtl:-scale-x-100" strokeWidth={1.75} aria-hidden />
              </button>
            ) : null}
            {/* the page's own title lands here; without one, the breadcrumb */}
            <div id={PAGE_TITLE_SLOT} className="peer min-w-0 empty:hidden" />
            <div className="min-w-0 peer-[:not(:empty)]:hidden">{breadcrumb}</div>
            <div className="ms-auto flex shrink-0 items-center gap-2">
              {/* the open list's primary button (+ Add / Actions) lands here, beside New booking */}
              <div id={PAGE_ACTION_SLOT} className="flex shrink-0 items-center gap-2 empty:hidden" />
              {newBooking}
            </div>
          </div>
        )}
        <main
          key={property}
          className={
            floor
              ? cn(
                  "max-w-none",
                  kiosk
                    ? "h-[100dvh] overflow-hidden p-0"
                    : "min-h-[calc(100dvh-7rem)] overflow-auto px-3 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-hidden",
                )
              : cn("w-full max-w-none px-4 pb-6 lg:px-6", kiosk ? "pt-6" : "pt-2")
          }
        >
          {settingsPicker}
          <ErrorBoundary>
          {noModules ? (
            <p className="py-16 text-center text-sm text-zinc-600">
              {t("You don't have access to any module yet. Ask your hotel admin.")}
            </p>
          ) : (
            <Outlet context={shell} />
          )}
          </ErrorBoundary>
        </main>
        </div>
      </div>

      {/* Details and Agent, on the right beside any page: a floating card on
          wide screens, an overlay on smaller ones. */}
      {showPanel && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/30 animate-fade-in min-[1180px]:hidden"
            onClick={closePanel}
            aria-hidden
          />
          <aside
            aria-label={t("Details and agent")}
            className={cn(
              "fixed inset-y-0 end-0 z-50 flex w-[22.5rem] max-w-[92vw] flex-col border-s border-zinc-200 bg-panel shadow-2xl animate-sheet-in print:hidden",
              "min-[1180px]:sticky min-[1180px]:inset-auto min-[1180px]:z-auto min-[1180px]:shrink-0 min-[1180px]:rounded-xl min-[1180px]:border min-[1180px]:shadow-sm min-[1180px]:animate-none",
              "min-[1180px]:top-[calc(3rem+env(safe-area-inset-top))] min-[1180px]:h-[calc(100dvh-3.5rem-env(safe-area-inset-top)-var(--shell-top,0px))]",
            )}
          >
            <div className="flex h-12 shrink-0 items-center gap-1 border-b border-zinc-200 px-2">
              <div role="tablist" aria-label={t("Side panel")} className="flex h-full min-w-0 flex-1 gap-1">
                {detailsFor ? (
                  <PanelTab on={!onAgentTab} onClick={() => setAgentTab(false)}>{t("Details")}</PanelTab>
                ) : null}
                {canAgent ? (
                  <PanelTab on={onAgentTab} onClick={openAgent}><AgentOrb />{t("Agent")}</PanelTab>
                ) : null}
              </div>
              {onAgentTab ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAgentChat((n) => n + 1)}
                    title={t("New chat")}
                    aria-label={t("New chat")}
                    className="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                  >
                    <SquarePen className="size-4" aria-hidden />
                  </button>
                  <NavLink
                    to="/assistant"
                    title={t("Open the full page, with your past chats")}
                    aria-label={t("Open the full page, with your past chats")}
                    className="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                  </NavLink>
                </>
              ) : null}
              <button
                type="button"
                onClick={closePanel}
                title={t("Hide the side panel (])")}
                aria-label={t("Hide the side panel")}
                aria-keyshortcuts="]"
                className="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
              >
                <PanelRightClose className="size-4 rtl:-scale-x-100" strokeWidth={1.75} aria-hidden />
              </button>
            </div>
            <ErrorBoundary>
              <Suspense fallback={null}>
                {detailsFor && !onAgentTab ? (
                  <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto">
                    {onBookings ? (
                      <div className="p-4">
                        <ReservationDetail key={detailsFor} row={{ name: detailsFor }} rental={rental}
                          reload={shell.refresh} onClose={closePanel} />
                      </div>
                    ) : (
                      <StayDetails name={detailsFor} refreshKey={refreshKey} rental={rental} canHandle={canBook}
                        onChanged={shell.refresh} />
                    )}
                  </div>
                ) : null}
                {canAgent && (onAgentTab || chatUsed) ? (
                  <div role="tabpanel" className={cn("min-h-0 flex-1", !onAgentTab && "hidden")}>
                    <AgentPanelChat key={`${property}:${agentChat}`} variant="panel" shell={shell} ask={askHere} />
                  </div>
                ) : null}
              </Suspense>
            </ErrorBoundary>
          </aside>
        </>
      )}

      {/* Never float over the till / kitchen pass in focus mode. */}
      {!kiosk && (
        <Suspense fallback={null}>
          <HelpPanel besidePanel={showPanel} onAvailable={setHelp} />
          <CommandPalette />
        </Suspense>
      )}

      {booking && canBook && (
        <Suspense fallback={null}>
          <BookingDialog
            initial={booking}
            onClose={() => setBooking(null)}
            onBooked={() => setRefreshKey((k) => k + 1)}
          />
        </Suspense>
      )}

      <span className="hidden">
        <IndianRupee className="size-3" aria-hidden />
      </span>
    </div>
    </div>
  )
}
