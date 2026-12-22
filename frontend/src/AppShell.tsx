import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react"
import { PAGE_ACTION_SLOT } from "./components/ui/row-selection"
import {
  Building2,
  Check,
  ChevronDown,
  ChevronsUpDown,
  ExternalLink,
  Globe,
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
  Plus,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  SquarePen,
  Sun,
  UserRound,
  X,
} from "lucide-react"
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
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
  menuItems,
  railTone,
  SETTINGS_APP,
  visibleApps,
  type AppDef,
  type AppNavItem,
} from "./lib/apps"
import ConnectedAppIcon from "./components/ConnectedAppIcon"
import {
  call,
  enabledModules,
  getCurrentProperty,
  myProperties,
  setCurrentProperty,
  type PropertyRow,
} from "./lib/api"
import { useAuth } from "./lib/auth"
import { subscribeRealtime } from "./lib/realtime"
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
// Kamra Agent in the right-hand panel: loaded the first time it opens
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

export interface ShellContext {
  refreshKey: number
  canBook: boolean
  openBooking: (initial: BookingInitial) => void
  /** The property's enabled_modules (empty = all; undefined while loading) -
   *  the same filter the sidebar and MCP apply. */
  modules?: string[]
}

// fallback for Reservation: Handle Stays (kamra.api.create_booking / walk_in)
const BOOKING_ROLES = [
  "Front Desk",
  "Kamra Agent",
  "Hotel Admin",
  "System Manager",
  "Administrator",
]

function SearchShortcut() {
  const { t } = useT()
  const isMac = /Mac|iP(hone|ad|od)/.test(navigator.platform)
  const combo = isMac ? "⌘K" : "Ctrl+K"
  return (
    <button
      onClick={() => window.dispatchEvent(new Event("kamra:open-palette"))}
      title={t("Search: find a guest or booking, or jump anywhere - press {combo}", { combo: isMac ? "⌘ Command" : "Ctrl" + " + K" })}
      aria-label={t("Open search")}
      className="flex w-full items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-sm text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
    >
      <Search className="size-4 shrink-0" aria-hidden />
      <span className="truncate whitespace-nowrap">{t("Search guests, bookings, screens, settings…")}</span>
      <kbd className="ml-auto hidden rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-zinc-500 md:inline">
        {combo}
      </kbd>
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
}: {
  properties: PropertyRow[]
  current: string
  onSwitch: (name: string) => void
  canAdd: boolean
  /** offer "All properties": the combined Today and Reservations page */
  canSeeAll: boolean
  /** that page is open now */
  allActive: boolean
}) {
  const { t } = useT()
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
        className="flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-zinc-200 bg-white px-1.5 py-1 text-start sm:gap-2.5 sm:px-2 sm:py-1.5 shadow-xs hover:border-zinc-300 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-brand-600 sm:max-w-[16rem]"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-xs font-semibold text-white">
          {allActive ? <Building2 className="size-4" aria-hidden /> : initials(here.property_name)}
        </span>
        {/* phones: the name truncates (and goes below 360px, leaving the
            initials); the city and the chevron come back from sm */}
        <span className="hidden min-w-0 flex-1 min-[360px]:block">
          <span className="block truncate text-sm font-semibold leading-tight text-zinc-900">
            {allActive ? t("All properties") : here.property_name}
          </span>
          {here.city && !allActive ? (
            <span className="hidden truncate text-xs leading-tight text-zinc-500 sm:block">{here.city}</span>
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
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-zinc-100 text-xs font-semibold text-zinc-600">
                      {initials(p.property_name)}
                    </span>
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
}: {
  user: string
  onSignOut: () => void
  build: string | null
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
        <span className="hidden min-w-0 truncate text-xs font-medium @4xl:inline">
          {user}
        </span>
        <ChevronDown className="hidden size-3.5 shrink-0 text-zinc-400 sm:block" aria-hidden />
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

/** The left rail (L1): every module this user can reach, each a coloured
 *  tile over a short label, as in the wireframe; the active module sits on
 *  a white card with a solid tile. Its own switch at the foot shrinks it to
 *  tiles only. Connected apps and the full launcher sit at its foot. */
function ModuleRail({
  apps,
  current,
  collapsed,
  onToggle,
  onReopenMenu,
  brand,
  drawer = false,
}: {
  apps: AppDef[]
  current?: AppDef
  collapsed: boolean
  onToggle?: () => void
  /** the sub-menu is hidden: a click on the active module brings it back */
  onReopenMenu?: () => void
  brand?: React.ReactNode
  /** inside the phone drawer: always tile + small label, no collapse */
  drawer?: boolean
}) {
  const { t } = useT()
  const navigate = useNavigate()
  const connected = useConnectedApps()
  const go = (app: AppDef) => {
    if (app.id === current?.id && onReopenMenu) return onReopenMenu()
    const first = app.items.find((i) => i.to)
    if (first?.to) navigate(first.to, { state: { app: app.id } })
  }
  // labelled: the tile with a short label under it (12px, up to two
  // lines); collapsed: tiles only, the label kept for screen readers
  const stacked = drawer || !collapsed
  const label = (text: string, active = false) =>
    stacked ? (
      <span
        className={cn(
          "line-clamp-2 block max-w-full break-words text-xs leading-tight",
          active ? "font-semibold text-zinc-900" : "font-medium text-zinc-600",
        )}
      >
        {text}
      </span>
    ) : (
      <span className="sr-only">{text}</span>
    )
  const rowCls = (active: boolean) =>
    cn(
      "group flex w-full flex-col items-center justify-center rounded-xl transition-colors",
      stacked ? "gap-0.5 px-1 py-1 text-center" : "p-1",
      active ? "bg-white shadow-sm ring-1 ring-black/5" : "hover:bg-white/60",
    )
  const tileCls = "flex size-8 shrink-0 items-center justify-center rounded-xl transition-colors"
  // the quiet grey tile for the launcher and the collapse switch
  const plainTile = cn(tileCls, "text-zinc-500 group-hover:bg-white group-hover:text-zinc-800")
  // one rail entry: a module's tile with its label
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
            : t(app.name)
        }
        aria-current={active ? "page" : undefined}
        className={rowCls(active)}
      >
        <span className={cn(tileCls, active ? tone.active : tone.tile)}>
          <app.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
        </span>
        {label(t(app.name), active)}
      </button>
    )
  }
  // Settings is not a module of the day's work: it sits at the rail's foot
  const settings = apps.find((a) => a.id === SETTINGS_APP)
  return (
    <div className="flex h-full min-h-0 flex-col">
      {brand ? <div className="mb-2 shrink-0">{brand}</div> : null}
      <nav aria-label={t("Modules")} className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">
        {apps.filter((a) => a.id !== SETTINGS_APP).map(moduleButton)}
        {connected.length > 0 && <div className="my-2 border-t border-zinc-200/70" />}
        {connected.map((app) => (
          <a
            key={app.app_id}
            href={app.url}
            target="_blank"
            rel="noreferrer"
            title={app.name}
            className={rowCls(false)}
          >
            <span className={cn(tileCls, "bg-white/70 text-zinc-500")}>
              <span className="flex size-4 items-center justify-center">
                <ConnectedAppIcon src={app.icon} />
              </span>
            </span>
            {label(app.name)}
          </a>
        ))}
      </nav>
      <div className="mt-1.5 shrink-0 space-y-0.5 border-t border-zinc-200/70 pt-1.5">
        {settings ? moduleButton(settings) : null}
        <NavLink to="/apps" title={t("View all apps")} className={({ isActive }) => rowCls(isActive)}>
          <span className={plainTile}>
            <LayoutGrid className="size-[18px]" strokeWidth={1.75} aria-hidden />
          </span>
          {label(t("View all apps"))}
        </NavLink>
        {onToggle && !drawer ? (
          <button
            type="button"
            onClick={onToggle}
            title={collapsed ? t("Show labels") : t("Hide labels")}
            aria-label={collapsed ? t("Show labels") : t("Hide labels")}
            aria-pressed={collapsed}
            className={rowCls(false)}
          >
            <span className={plainTile}>
              {collapsed ? (
                <PanelLeftOpen className="size-[18px] rtl:-scale-x-100" strokeWidth={1.75} aria-hidden />
              ) : (
                <PanelLeftClose className="size-[18px] rtl:-scale-x-100" strokeWidth={1.75} aria-hidden />
              )}
            </span>
            {label(collapsed ? t("Show labels") : t("Hide labels"))}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export default function AppShell() {
  const { user, roles, can, allowed, signOut } = useAuth()
  const { t } = useT()
  const location = useLocation()
  const navigate = useNavigate()
  const [booking, setBooking] = useState<BookingInitial | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [properties, setProperties] = useState<PropertyRow[]>([])
  const [property, setProperty] = useState(getCurrentProperty())
  const [demoMode, setDemoMode] = useState(false)
  const [build, setBuild] = useState<string | null>(null)
  // co-branding: the hotel's name rides in the tab title and the brand
  // tooltip; the rail itself shows the plain-text Pranele wordmark
  const [brand, setBrand] = useState<{ name: string | null; logo: string | null }>({ name: null, logo: null })
  const [navOpen, setNavOpen] = useState(false)

  useEffect(() => {
    getSiteInfo().then((info) => {
      setBuild(versionLabel(info))
      setBrand({ name: info.brand_name ?? null, logo: info.brand_logo ?? null })
      document.title = info.brand_name ? `${info.brand_name} · Pranele` : "Pranele"
    })
  }, [])

  // Phone drawer: close when the route changes (tap a nav link).
  useEffect(() => {
    setNavOpen(false)
  }, [location.pathname])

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
      .catch(() => {
        /* offline: keep the list we have */
      })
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
  useEffect(() => {
    const load = () =>
      enabledModules()
        .then(setModules)
        .catch(() => setModules(undefined))
    load()
    // Settings → Modules switches one on or off without a reload
    window.addEventListener("kamra:modules-changed", load)
    return () => window.removeEventListener("kamra:modules-changed", load)
  }, [property])

  const apps = visibleApps(roles, modules, can)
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
  )
  const currentApp = apps.some((a) => a.id === routeApp.id) ? routeApp : apps[0]
  useEffect(() => {
    if (!currentApp) return
    lastApp.current = currentApp.id
    try {
      sessionStorage.setItem("kamra:app", currentApp.id)
    } catch {
      /* private window: the app still follows the page */
    }
  }, [currentApp])
  const floor = location.pathname === "/pos" || location.pathname === "/kitchen"
  const { on: kiosk } = useKiosk()
  const canBook = allowed("Reservation", "handle_stays", BOOKING_ROLES)

  // the module's sub-menu: the day's work only - settings and setup are
  // all in the Settings module. "Focus mode" (on by default) leaves out the
  // advanced pages; the one you are on always shows. Turning it off shows
  // every page. Stored as before under kamra:nav-all = on (all pages), so
  // focus mode is that switch turned round.
  const [showAllPages, setShowAllPages] = useRemembered("kamra:nav-all", "on")
  const focusMode = !showAllPages
  const pageItem = itemForPath(location.pathname, currentApp)
  const items = menuItems(
    (currentApp?.items ?? []).filter((item) => itemVisible(item, roles, can)),
    showAllPages,
    pageItem,
  )

  // L1, the rail: tiles with labels, or tiles only (remembered)
  const [railCollapsed, setRailCollapsed] = useRemembered("kamra:rail", "collapsed")
  const toggleRail = () => setRailCollapsed((c) => !c)
  // L2, the module's sub-menu: shown, or hidden for more room (remembered).
  // "[" toggles it, as in the wireframe; a click on the active module, or
  // the button in the top bar, brings it back.
  const [menuCollapsed, setMenuCollapsed] = useRemembered("kamra:submenu", "collapsed")
  // the Kamra Agent panel on the right (remembered); Ctrl/Cmd+J toggles it
  const [agentOpen, setAgentOpen] = useRemembered("kamra:agent", "open")
  const [agentChat, setAgentChat] = useState(0)
  const agentItem = apps
    .find((a) => a.id === "home")
    ?.items.find((i) => i.to === "/assistant")
  const onAgentPage = location.pathname.startsWith("/assistant") || location.pathname.startsWith("/agents")
  const canAgent = !!agentItem && itemVisible(agentItem, roles, can)
  const showAgent = canAgent && agentOpen && !onAgentPage && !floor && !kiosk
  useEffect(() => {
    if (kiosk) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j") {
        if (!canAgent || onAgentPage || floor) return
        e.preventDefault()
        setAgentOpen((o) => !o)
        return
      }
      if (e.key === "[" && !e.metaKey && !e.ctrlKey && !e.altKey && !typingIn(e)) {
        e.preventDefault()
        setMenuCollapsed((c) => !c)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [kiosk, canAgent, onAgentPage, floor])
  // a phone-width screen gets the panel as an overlay: Escape closes it
  useEffect(() => {
    if (!showAgent) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && window.matchMedia("(max-width: 1023px)").matches) setAgentOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [showAgent])

  // Module > Group > Page, straight from the registry (pageItem, above)
  const crumbs = (() => {
    if (!currentApp) return []
    const first = currentApp.items.find((i) => i.to && itemVisible(i, roles, can))
    const out: { label: string; to?: string }[] = [
      { label: t(currentApp.name), to: first?.to },
    ]
    if (pageItem) {
      const page = t(pageItem.label)
      const group = pageItem.group ? t(pageItem.group) : null
      if (group && group !== page && group !== out[0].label) out.push({ label: group })
      if (page !== out[out.length - 1].label) out.push({ label: page, to: pageItem.to })
    }
    return out
  })()
  const breadcrumb =
    crumbs.length > 1 ? (
      <nav aria-label={t("Breadcrumb")} className="mb-3 hidden sm:block">
        <ol className="flex flex-wrap items-center gap-1 text-xs text-zinc-500">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1
            const here = last && c.to === location.pathname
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

  const renderItem = (item: AppNavItem) =>
    item.href ? (
      <a
        key={item.href}
        href={item.href}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100"
      >
        <item.icon className="size-4 shrink-0" aria-hidden />
        <span className="truncate" title={t(item.label)}>{t(item.label)}</span>
      </a>
    ) : item.featured ? (
      <NavLink
        key={item.to}
        to={item.to!}
        className={({ isActive }) =>
          cn(
            "my-1 flex items-center gap-2.5 rounded-lg border px-2 py-1.5 text-sm font-semibold transition-colors",
            isActive
              ? "border-brand-700 bg-brand-600 text-white shadow-sm"
              : "border-brand-100 bg-gradient-to-r from-brand-50 to-white text-brand-800 hover:border-brand-200 hover:from-brand-100",
          )
        }
      >
        {({ isActive }) => (
          <>
            <span className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-md",
              isActive ? "bg-white/20 text-white" : "bg-brand-600 text-white",
            )}>
              <item.icon className="size-3.5" aria-hidden />
            </span>
            <span className="truncate" title={t(item.label)}>{t(item.label)}</span>
            <span className={cn(
              "ml-auto rounded-full px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide",
              isActive ? "bg-white/20 text-white" : "bg-brand-100 text-brand-700",
            )}>{t("AI")}</span>
          </>
        )}
      </NavLink>
    ) : (
      <NavLink
        key={item.to}
        to={item.to!}
        end={item.to === "/"}
        className={({ isActive }) =>
          cn(
            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium",
            isActive
              ? "bg-brand-50 text-brand-700"
              : "text-zinc-600 hover:bg-zinc-100",
          )
        }
      >
        <item.icon className="size-4 shrink-0" aria-hidden />
        <span className="truncate" title={t(item.label)}>{t(item.label)}</span>
      </NavLink>
    )

  const navGroups = (() => {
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
        {g.label ? (
          <div className="mb-1 px-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
            {t(g.label)}
          </div>
        ) : null}
        <div className="space-y-0.5">{g.items.map(renderItem)}</div>
      </div>
    ))
  })()

  // the brand heads the rail: the plain-text Pranele wordmark (just "P"
  // when the rail is collapsed), with the hotel's own name as its tooltip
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

  const navBrand = (
    <NavLink
      to="/"
      end
      aria-label={t("Home")}
      title={brand.name ?? "Pranele"}
      className="flex h-7 min-w-0 max-w-full items-center justify-center rounded-lg px-1 outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
    >
      <span className="truncate text-sm font-bold tracking-tight text-brand-700" aria-hidden>
        {railCollapsed ? "P" : "Pranele"}
      </span>
    </NavLink>
  )

  const navAppLabel = currentApp ? (
    <div className="mb-2 flex min-h-7 items-center gap-2 rounded-lg px-2">
      <span
        className={cn(
          "flex size-6 items-center justify-center rounded-md",
          railTone(currentApp.id).tile,
        )}
      >
        <currentApp.icon className="size-3.5" aria-hidden />
      </span>
      <span className="text-sm font-semibold text-zinc-800">
        {t(currentApp.name)}
      </span>
    </div>
  ) : null

  const navFooter = (drawer = false) => (
    <>
      <label
        title={t("Show only the pages used every day")}
        className="mt-auto flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
      >
        <input
          type="checkbox"
          role="switch"
          className="size-3.5 accent-brand-600"
          checked={focusMode}
          onChange={(e) => setShowAllPages(!e.target.checked)}
        />
        <span className="flex-1 text-start">{t("Focus mode")}</span>
      </label>
      {!drawer ? (
        <button
          type="button"
          onClick={() => setMenuCollapsed(true)}
          title={t("Hide this menu for more room. Press [ to show or hide it.")}
          aria-keyshortcuts="["
          className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
        >
          <PanelLeftClose className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden />
          <span className="flex-1 text-start">{t("Collapse")}</span>
          <kbd className="rounded border border-zinc-200 bg-white px-1.5 text-xs font-semibold text-zinc-500">[</kbd>
        </button>
      ) : null}
    </>
  )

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
      <div className="flex min-h-0 flex-1">
      {!kiosk && (
      <aside
        className={cn(
          "hidden shrink-0 flex-col border-e border-zinc-200/80 bg-rail px-1.5 pb-[calc(0.75rem+var(--shell-top,0px))] pt-3 sm:sticky sm:top-0 sm:flex sm:h-screen print:hidden",
          railCollapsed ? "w-14" : "w-[5.5rem]",
        )}
      >
        <ModuleRail
          apps={apps}
          current={currentApp}
          collapsed={railCollapsed}
          onToggle={toggleRail}
          onReopenMenu={menuCollapsed ? () => setMenuCollapsed(false) : undefined}
          brand={navBrand}
        />
      </aside>
      )}
      {!kiosk && !menuCollapsed && (
      <aside className="hidden w-56 shrink-0 flex-col border-e border-zinc-200/80 bg-panel px-3 pb-[calc(1.25rem+var(--shell-top,0px))] pt-5 sm:sticky sm:top-0 sm:flex sm:h-screen print:hidden sm:overflow-y-auto sm:overscroll-contain">
        {navAppLabel}
        <nav className="space-y-0.5">{navGroups}</nav>
        {navFooter()}
      </aside>
      )}

      {/* Phone: the rail and the module's sub-menu side by side, in a left drawer. */}
      {!kiosk && navOpen && (
        <div className="fixed inset-0 z-50 sm:hidden" role="dialog" aria-modal="true" aria-label={t("Navigation")}>
          <div
            className="absolute inset-0 bg-black/40 animate-fade-in"
            onClick={() => setNavOpen(false)}
            aria-hidden
          />
          <div className="absolute inset-y-0 start-0 flex w-80 max-w-[90vw] border-e border-zinc-200 bg-panel shadow-2xl animate-fade-in">
            <div className="w-[5.5rem] shrink-0 border-e border-zinc-200/80 bg-rail px-1.5 py-5">
              <ModuleRail apps={apps} current={currentApp} collapsed drawer brand={navBrand} />
            </div>
            <aside className="flex min-w-0 flex-1 flex-col px-3 py-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">{navAppLabel}</div>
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
              {navFooter(true)}
            </aside>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {!kiosk && (
        <header className="@container sticky top-0 z-40 flex min-w-0 items-center gap-1.5 border-b border-zinc-200/80 bg-panel/90 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur print:hidden sm:gap-2 sm:px-4">
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 sm:hidden"
            aria-label={t("Open menu")}
            title={t("Open menu")}
            aria-expanded={navOpen}
            onClick={() => setNavOpen(true)}
          >
            <Menu className="size-5" strokeWidth={1.75} aria-hidden />
          </button>
          {menuCollapsed ? (
            <button
              type="button"
              className="hidden size-8 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 sm:grid"
              aria-label={t("Show menu")}
              title={t("Show menu ([)")}
              aria-keyshortcuts="["
              onClick={() => setMenuCollapsed(false)}
            >
              <PanelLeftOpen className="size-5 rtl:-scale-x-100" strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
          <PropertySwitcher
            properties={properties}
            current={property}
            onSwitch={switchProperty}
            allActive={location.pathname === "/all-properties"}
            canSeeAll={properties.length > 1 && allowed("Unit Owner", "read", ["Hotel Admin", "System Manager", "Administrator"])}
            canAdd={roles.includes("System Manager") || roles.includes("Administrator")}
          />
          {/* the header answers to its own width, not the window's: with the
              Agent panel open the column is ~25rem narrower, so the search
              box folds to an icon and the labels drop before anything overlaps */}
          {/* one row, nothing painted over anything: the property card is the
              only part that shrinks (min-w-0), every icon is shrink-0 */}
          <div className="ms-auto flex shrink-0 justify-end sm:px-2 @5xl:ms-0 @5xl:min-w-0 @5xl:flex-1 @5xl:justify-center">
            <div className="hidden w-full max-w-md @5xl:block">
              <SearchShortcut />
            </div>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("kamra:open-palette"))}
              aria-label={t("Open search")}
              title={t("Open search")}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 sm:size-9 @5xl:hidden"
            >
              <Search className="size-4" aria-hidden />
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2 sm:ps-1 @3xl:gap-3">
            <NotificationBell property={property} />
            {canAgent && !onAgentPage && !floor ? (
              <button
                type="button"
                onClick={() => setAgentOpen((o) => !o)}
                aria-pressed={agentOpen}
                aria-keyshortcuts="Control+J Meta+J"
                title={agentOpen ? t("Hide Pranele Agent (Ctrl+J)") : t("Ask Pranele Agent (Ctrl+J)")}
                className={cn(
                  "inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-1.5 text-sm font-medium transition-colors sm:h-auto sm:px-2.5 sm:py-1.5",
                  agentOpen
                    ? "border-brand-200 bg-brand-50 text-brand-700"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
                )}
              >
                <Sparkles className="size-4" aria-hidden />
                <span className="hidden @4xl:inline">{t("Agent")}</span>
              </button>
            ) : null}
            {user ? <AccountMenu user={user} onSignOut={signOut} build={build} /> : null}
            {/* the open list's primary button (+ Add / Actions) lands here, beside New booking */}
            <div id={PAGE_ACTION_SLOT} className="flex shrink-0 items-center gap-2 empty:hidden" />
            {canBook && (
              <Button
                onClick={() => setBooking({})}
                aria-label={t("New booking")}
                className="shrink-0 justify-center max-sm:size-8 max-sm:p-0"
              >
                <Plus className="size-4" aria-hidden />
                <span className="hidden @4xl:inline">{t("New booking")}</span>
              </Button>
            )}
          </div>
        </header>
        )}

        <main
          key={property}
          className={
            floor
              ? cn(
                  "max-w-none",
                  kiosk
                    ? "h-[100dvh] overflow-hidden p-0"
                    : "min-h-[calc(100dvh-3.5rem)] overflow-auto p-3 lg:min-h-0 lg:flex-1 lg:overflow-hidden",
                )
              : "w-full max-w-none px-4 py-6 lg:px-6"
          }
        >
          {!floor && !kiosk && breadcrumb}
          <ErrorBoundary>
          <Outlet
            context={
              {
                refreshKey,
                canBook,
                modules,
                openBooking: (initial) => {
                  if (canBook) setBooking(initial)
                },
              } satisfies ShellContext
            }
          />
          </ErrorBoundary>
        </main>
      </div>

      {/* Kamra Agent, on the right beside any page: a column at lg+, an
          overlay on smaller screens. */}
      {showAgent && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/30 animate-fade-in lg:hidden"
            onClick={() => setAgentOpen(false)}
            aria-hidden
          />
          <aside
            aria-label={t("Pranele Agent")}
            className="fixed inset-y-0 end-0 z-50 flex w-[24rem] max-w-[92vw] flex-col border-s border-zinc-200/80 bg-panel shadow-2xl animate-sheet-in lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:h-screen lg:pb-[var(--shell-top,0px)] lg:max-w-none lg:shrink-0 lg:shadow-none lg:animate-none xl:w-[26rem]"
          >
            <div className="flex items-center gap-2 border-b border-zinc-200/80 px-3 py-2.5">
              <span className="grid size-7 place-items-center rounded-lg bg-brand-600 text-white">
                <Sparkles className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-900">{t("Pranele Agent")}</span>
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
              <button
                type="button"
                onClick={() => setAgentOpen(false)}
                title={t("Close")}
                aria-label={t("Close")}
                className="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <ErrorBoundary>
                <Suspense fallback={null}>
                  <AgentPanelChat
                    key={`${property}:${agentChat}`}
                    variant="panel"
                    shell={{
                      refreshKey,
                      canBook,
                      modules,
                      openBooking: (initial) => {
                        if (canBook) setBooking(initial)
                      },
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          </aside>
        </>
      )}

      {/* Never float over the till / kitchen pass in focus mode. */}
      {!kiosk && (
        <Suspense fallback={null}>
          <HelpPanel besidePanel={showAgent} />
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
