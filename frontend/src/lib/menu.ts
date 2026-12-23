/*  The menu a property sees. lib/apps.ts holds every page once, with who may
    open it; this file only arranges, hides and renames for a rental, a hotel
    or a resort. Nothing here grants or removes access: a page left out of the
    menu still opens from search and links. */

import { CalendarDays, Tags } from "lucide-react"

import { APP_TILE, SETTINGS_APP, type AppDef, type AppNavItem, type PropertyMode } from "./apps"

/** Which menu a property gets, from what it already stores: its kind and the
 *  modules it runs. A hotel that runs F&B or Events gets the full (resort)
 *  menu - and so does one that never chose its modules, since that means all
 *  of them, so no existing hotel loses a menu entry it uses. */
export function propertyMode(kind: string | null | undefined, modules?: string[]): PropertyMode {
  if (kind === "Short Term Rental") return "rental"
  const all = !modules?.length
  return all || modules.includes("fnb") || modules.includes("events") ? "resort" : "hotel"
}

const listed = (x: { modes?: PropertyMode[]; advanced?: boolean }, mode: PropertyMode) =>
  x.modes ? x.modes.includes(mode) : !x.advanced || mode === "resort"

/** A rental has no front desk: its Calendar module takes these pages, under
 *  the names a rental uses. */
const RENTAL_CALENDAR: { to: string; label?: string; group?: string; icon?: AppNavItem["icon"] }[] = [
  { to: "/calendar" },
  { to: "/housekeeping", label: "Turnovers" },
  { to: "/rate-calendar", label: "Prices by date", icon: Tags },
]

function withRentalCalendar(apps: AppDef[]): AppDef[] {
  const items = RENTAL_CALENDAR.flatMap((pick) => {
    const found = apps.flatMap((a) => a.items).find((i) => i.to === pick.to)
    return found ? [{ ...found, ...pick, group: "Calendar" }] : []
  })
  if (!items.length) return apps
  const taken = new Set<string | undefined>(items.map((i) => i.to))
  const rest = apps
    .map((a) => ({ ...a, items: a.items.filter((i) => !taken.has(i.to)) }))
    .filter((a) => a.items.length)
  const calendar: AppDef = {
    id: "calendar",
    name: "Calendar",
    icon: CalendarDays,
    tint: APP_TILE,
    description: "Bookings by date, turnovers and prices.",
    gate: "front-desk",
    items,
  }
  const at = rest[0]?.id === "home" ? 1 : 0
  return [...rest.slice(0, at), calendar, ...rest.slice(at)]
}

/** Daily close sits in Front desk and in Money. Show it once: in Front desk
 *  for a hotel, in Money for a rental - or in the only one of the two this
 *  person has. */
function oneDailyClose(apps: AppDef[], mode: PropertyMode): AppDef[] {
  const has = (id: string) => apps.some((a) => a.id === id && a.items.some((i) => i.to === "/end-of-day"))
  if (!has("front-desk") || !has("finance")) return apps
  const drop = mode === "rental" ? "front-desk" : "finance"
  return apps.map((a) =>
    a.id !== drop
      ? a
      : {
          ...a,
          items: a.items.filter((i) => i.to !== "/end-of-day"),
          extraPrefixes: a.extraPrefixes?.filter((p) => p !== "/end-of-day" && p !== "/night-audit"),
        })
}

/** What a rental calls these Settings pages. */
const RENTAL_SETTINGS: Record<string, string> = {
  "/rooms": "Units",
  "/settings/housekeeping": "Turnovers",
}

/** A rental has no Revenue module: its channel manager is a connection like
 *  the others in Settings. Someone with no Settings keeps it where it was. */
function withRentalConnections(apps: AppDef[]): AppDef[] {
  const page = apps.flatMap((a) => a.items).find((i) => i.to === "/channel-manager")
  if (!page || !apps.some((a) => a.id === SETTINGS_APP)) return apps
  return apps.flatMap((a) => {
    if (a.id !== SETTINGS_APP) {
      const items = a.items.filter((i) => i !== page)
      return items.length ? [{ ...a, items }] : []
    }
    const at = a.items.findIndex((i) => i.card === "connections")
    const moved: AppNavItem = { ...page, app: page.app ?? "revenue", card: "connections", group: "Integrations" }
    return [{ ...a, items: at < 0 ? [...a.items, moved] : [...a.items.slice(0, at), moved, ...a.items.slice(at)] }]
  })
}

/** The modules this person can reach (visibleApps), arranged for the
 *  property. Pages it does not list are kept, marked `tucked`, so opening
 *  one from search still finds its module and breadcrumb. */
export function menuApps(apps: AppDef[], mode: PropertyMode): AppDef[] {
  const laid = oneDailyClose(mode === "rental" ? withRentalConnections(withRentalCalendar(apps)) : apps, mode)
  return laid.map((a) => ({
    ...a,
    items: a.items.map((i) => {
      // the only Daily close this person has always shows
      const shown = i.to === "/end-of-day" || (listed(a, mode) && listed(i, mode))
      const label = a.id === SETTINGS_APP && mode === "rental" ? RENTAL_SETTINGS[i.to ?? ""] : undefined
      const named = label ? { ...i, label, keywords: [...(i.keywords ?? []), i.label] } : i
      return shown ? named : { ...named, tucked: true }
    }),
  }))
}

/** The rail: modules with something listed, and the one you are in. */
export const railApps = (apps: AppDef[], current?: string) =>
  apps.filter((a) => a.id === current || a.items.some((i) => !i.tucked))

/** One module's sub-menu: its listed pages, and the one you are on. */
export function menuItems(items: AppNavItem[], current?: AppNavItem): AppNavItem[] {
  const shown = items.filter((i) => !i.tucked || i === current)
  return shown.length ? shown : items.slice(0, 1)
}

/** Where a click on a module goes: its own home, else its first listed page. */
export const firstPage = (app: AppDef) =>
  app.home ?? (app.items.find((i) => i.to && !i.tucked) ?? app.items.find((i) => i.to))?.to
