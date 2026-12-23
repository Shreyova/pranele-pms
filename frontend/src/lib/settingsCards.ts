/*  Settings in eight parts. The Settings home shows them as cards and the
    side menu lists the same eight names; every page keeps its own gate in
    lib/apps.ts, so a card holds only the pages this person may open, and a
    card with none is not shown. */

import {
  BedDouble,
  Globe,
  Home,
  LayoutGrid,
  MessageCircle,
  Settings,
  Users,
  Wallet,
} from "lucide-react"

import type { AppNavItem, SettingsCardId } from "./apps"

export interface SettingsCard {
  id: SettingsCardId
  name: string
  /** what is in it, for someone who runs the property */
  about: string
  /** the same for a rental, where the card lists fewer pages */
  aboutRental?: string
  icon: AppNavItem["icon"]
  /** the icon tile's colours, in full so Tailwind sees every class */
  tone: string
  /** the faint band behind the card's name */
  band: string
}

export const SETTINGS_CARDS: SettingsCard[] = [
  { id: "property", name: "Property", icon: Home,
    about: "Name, address, check-in times, stay policies and privacy",
    tone: "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300",
    band: "bg-blue-50/70 dark:bg-blue-500/10" },
  { id: "rooms", name: "Rooms and rates", icon: BedDouble,
    about: "Floors, room types, rooms, rate plans, seasons and meal plans",
    aboutRental: "Units, turnovers, seasons and long-stay discounts",
    tone: "bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300",
    band: "bg-violet-50/70 dark:bg-violet-500/10" },
  { id: "team", name: "Team", icon: Users,
    about: "People, roles, what each role can do and cashier PINs",
    tone: "bg-pink-100 text-pink-600 dark:bg-pink-500/20 dark:text-pink-300",
    band: "bg-pink-50/70 dark:bg-pink-500/10" },
  { id: "guests", name: "Guests and messages", icon: MessageCircle,
    about: "Guest requests, message channels and the email inbox",
    tone: "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
    band: "bg-teal-50/70 dark:bg-teal-500/10" },
  { id: "money", name: "Money", icon: Wallet,
    about: "Taxes, fees, payment methods, gateways and cashier controls",
    tone: "bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300",
    band: "bg-green-50/70 dark:bg-green-500/10" },
  { id: "modules", name: "Modules", icon: LayoutGrid,
    about: "Turn parts of the app on or off, and set up F&B and Events",
    aboutRental: "Turn parts of the app on or off",
    tone: "bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300",
    band: "bg-orange-50/70 dark:bg-orange-500/10" },
  { id: "connections", name: "Connections", icon: Globe,
    about: "Booking website, channel room mapping, Marketplace and AI access",
    tone: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
    band: "bg-amber-50/70 dark:bg-amber-500/10" },
  { id: "account", name: "Account", icon: Settings,
    about: "Languages, appearance, import data and add a property",
    tone: "bg-zinc-200 text-zinc-600",
    band: "bg-zinc-100/70" },
]

/** The Settings home, with this card brought into view. */
export const cardLink = (id: SettingsCardId) => `/settings?card=${id}`

export interface OpenCard extends SettingsCard {
  /** the pages in it this person may open, in menu order */
  pages: AppNavItem[]
  /** they have all of it that matters, so `about` is true for them;
   *  otherwise its list of pages says it */
  whole: boolean
}

/** The cards this person has, from the Settings pages they may open. */
export function settingsCards(items: AppNavItem[]): OpenCard[] {
  // only whoever runs the property may switch its modules
  const whole = items.some((i) => i.to === "/settings/modules")
  return SETTINGS_CARDS.flatMap((card) => {
    const pages = items.filter((i) => i.card === card.id)
    return pages.some((i) => i.to) ? [{ ...card, pages, whole }] : []
  })
}
