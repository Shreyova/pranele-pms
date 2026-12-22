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
  icon: AppNavItem["icon"]
  /** the icon tile's colours, in full so Tailwind sees every class */
  tone: string
}

export const SETTINGS_CARDS: SettingsCard[] = [
  { id: "property", name: "Property", icon: Home,
    about: "Name, address, check-in times, stay policies and privacy",
    tone: "bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300" },
  { id: "rooms", name: "Rooms and rates", icon: BedDouble,
    about: "Floors, room types, rooms, rate plans, seasons and meal plans",
    tone: "bg-violet-50 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300" },
  { id: "team", name: "Team", icon: Users,
    about: "People, roles, what each role can do and cashier PINs",
    tone: "bg-pink-50 text-pink-600 dark:bg-pink-500/20 dark:text-pink-300" },
  { id: "guests", name: "Guests and messages", icon: MessageCircle,
    about: "Guest requests, message channels and the email inbox",
    tone: "bg-teal-50 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300" },
  { id: "money", name: "Money", icon: Wallet,
    about: "Taxes, fees, payment methods, gateways and cashier controls",
    tone: "bg-green-50 text-green-700 dark:bg-green-500/20 dark:text-green-300" },
  { id: "modules", name: "Modules", icon: LayoutGrid,
    about: "Turn parts of the app on or off, and set up F&B and Events",
    tone: "bg-orange-50 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300" },
  { id: "connections", name: "Connections", icon: Globe,
    about: "Booking website, channel room mapping, Marketplace and AI access",
    tone: "bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" },
  { id: "account", name: "Account", icon: Settings,
    about: "Languages, appearance, import data and add a property",
    tone: "bg-zinc-100 text-zinc-600" },
]

export interface OpenCard extends SettingsCard {
  /** the pages in it this person may open, in menu order */
  pages: AppNavItem[]
  /** where a click on the card goes */
  to: string
  /** they have all of it that matters, so `about` is true for them;
   *  otherwise name the pages they do have */
  whole: boolean
}

/** The cards this person has, from the Settings pages they may open. */
export function settingsCards(items: AppNavItem[]): OpenCard[] {
  // only whoever runs the property may switch its modules
  const whole = items.some((i) => i.to === "/settings/modules")
  return SETTINGS_CARDS.flatMap((card) => {
    const pages = items.filter((i) => i.card === card.id)
    const first = pages.find((i) => i.to)
    return first ? [{ ...card, pages, to: first.to!, whole }] : []
  })
}
