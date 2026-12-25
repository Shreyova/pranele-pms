import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Navigate, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom"
import {
  Activity,
  BarChart3,
  BedDouble,
  Bot,
  Building2,
  CalendarRange,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  Globe,
  Landmark,
  Languages,
  LayoutGrid,
  ListTodo,
  Mail,
  Palette,
  ScrollText,
  Search,
  ShieldCheck,
  ToggleRight,
  Users,
  UtensilsCrossed,
  Webhook,
  type LucideIcon,
} from "lucide-react"

import type { ShellContext } from "../../AppShell"
import { Badge } from "../../components/ui/badge"
import { call, getCurrentProperty } from "../../lib/api"
import { InfoTip } from "../../components/InfoTip"
import { Problem } from "../../components/ui/section-card"
import { PageTitle } from "../../components/ui/page-title"
import { useT, t as translate } from "../../lib/i18n"
import { INDIA, INDIA_CURRENCY, NON_INDIA_PAGES, indiaOnly } from "../../lib/indiaOnly"
import { useLocale } from "../../lib/money"
import { serverError } from "../../lib/resource"
import { ModulesPage, StaffPage } from "./AccessPages"
import { settingsSchema, setModuleEnabled, type SettingsSchema, type SettingsModule } from "./api"
import {
  AgentAccessCard,
  AiSection,
  AppearanceCard,
  KamraVerifyCard,
  PaymentsSection,
  TIMEZONES,
  ZatcaCard,
} from "./cards"
import {
  CheckInStepsCard,
  HurdleRatesCard,
  KitchenPrintersCard,
  LaundryRatesCard,
  NightAuditScheduleCard,
  SpeedCheckCard,
} from "./pageCards"
import { EmailInboxPage } from "./EmailInboxPage"
import { LanguagesPage } from "./LanguagesPage"
import { McpAccessPage } from "./McpAccessPage"
import { ModulePage, Switch, type OptionSources } from "./ModulePage"
import { SettingsHome } from "./SettingsHome"
import { UsageReportingPage } from "./UsageReportingPage"
import { HIDE_KAMRA_OFFERS } from "../../lib/forkFlags"
import { RolesPage } from "./RolesPage"
import { WebhooksPage } from "./WebhooksPage"


/** Settings hub: the property, each module's own page, who can do what,
 *  and the integrations - with search across every setting. It opens on
 *  eight cards (SettingsHome) inside the Settings module, whose sub-menu is
 *  the side menu, so the hub draws no rail of its own. */

const MODULE_ICON: Record<string, LucideIcon> = {
  general: Building2,
  policies: ScrollText,
  privacy: ShieldCheck,
  "front-desk": BedDouble,
  housekeeping: ClipboardCheck,
  operations: ListTodo,
  fnb: UtensilsCrossed,
  events: CalendarRange,
  revenue: BarChart3,
  finance: Landmark,
  "booking-engine": Globe,
}

interface CustomPage {
  id: string
  title: string
  description: string
  group: "organisation" | "access" | "integrations" | "personal"
  icon: LucideIcon
  keywords: string
}

const CUSTOM_PAGES: CustomPage[] = [
  { id: "languages", title: "Languages", group: "organisation", icon: Languages,
    description: "Which languages sign-in, the staff app and guest pages offer.",
    keywords: "language idioma español arabic portuguese rtl enable disable locale translation" },
  { id: "staff", title: "Staff & access", group: "access", icon: Users,
    description: "Who can sign in, what each person can do and which properties they reach.",
    keywords: "users people invite roles permissions deactivate cashier pin reset team employees matrix rights" },
  { id: "roles", title: "Roles & permissions", group: "access", icon: ShieldCheck,
    description: "What each role may do, and your own roles.",
    keywords: "role permission rbac rights matrix concierge custom role approve void who can agent ai" },
  { id: "modules", title: "Modules", group: "access", icon: ToggleRight,
    description: "Switch off the parts of Kamra this property doesn't run.",
    keywords: "apps enable disable switch off restaurant banquets events housekeeping" },
  { id: "payments", title: "Payments", group: "integrations", icon: CreditCard,
    description: "The payment-link gateway for advances and folio settlement.",
    keywords: "razorpay cashfree gateway payment link keys webhook" },
  { id: "ai", title: "AI assistant", group: "integrations", icon: Bot,
    description: "Bring your own AI key for Pranele Agent in the console.",
    keywords: "openai gemini groq openrouter key model llm kamra agent chat" },
  { id: "claude", title: "AI access (MCP)", group: "access", icon: LayoutGrid,
    description: "Who may connect Claude or another AI client, what it may do here, and the live connections.",
    keywords: "mcp claude chatgpt n8n desktop connector oauth agent ai access read manage permissions roles block tools disconnect" },
  { id: "email", title: "Email inbox", group: "integrations", icon: Mail,
    description: "Connect the hotel's mailbox so guest emails land in the Guest inbox, linked to the guest and their stay.",
    keywords: "email mailbox imap smtp gmail outlook reservations inbox guest reply chatwoot" },
  { id: "webhooks", title: "Webhooks", group: "integrations", icon: Webhook,
    description: "Send bookings, check-ins, folio postings and the night audit to another system as signed events.",
    keywords: "webhook integration events api door lock pos crm data warehouse signature delivery log resend" },
  { id: "verify", title: "Kamra Verify", group: "integrations", icon: FileCheck2,
    description: "Tax ID and guest ID checks through Kamra Connect.",
    keywords: "gstin aadhaar passport verify connect wallet" },
  { id: "zatca", title: "ZATCA e-invoicing", group: "integrations", icon: FileCheck2,
    description: "Saudi Arabia (FATOORA): seller details for every invoice XML.",
    keywords: "saudi vat fatoora e-invoice qr xml" },
  { id: "usage", title: "Usage reporting", group: "organisation", icon: Activity,
    description: "The anonymous daily heartbeat to kamrapms.com, and an optional property registration.",
    keywords: "telemetry heartbeat analytics privacy anonymous usage statistics register showcase opt out do not track" },
  { id: "appearance", title: "Appearance", group: "personal", icon: Palette,
    description: "Theme and language for this browser.",
    keywords: "dark mode theme language arabic rtl spanish español idioma es" },
]

interface NavEntry {
  id: string
  title: string
  description: string
  group: string
  icon: LucideIcon
  off?: boolean
}

interface SearchHit {
  /** where it opens */
  to: string
  pageTitle: string
  label: string
  sub?: string
  key?: string
}

export default function SettingsHub() {
  const { t } = useT()
  const { section } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const loc = useLocale()
  const property = getCurrentProperty()
  const { settingsPages, mode } = useOutletContext<ShellContext>()

  const [schema, setSchema] = useState<SettingsSchema | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [countries, setCountries] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)
  const [q, setQ] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [toggleBusy, setToggleBusy] = useState(false)
  const [toggleError, setToggleError] = useState<string | null>(null)
  useEffect(() => setToggleError(null), [section])
  const searchRef = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    settingsSchema().then(setSchema).catch((e) => setError(serverError(e)))
  }, [])
  useEffect(() => {
    load()
    call<{ country: string }[]>("kamra.api.localization_countries")
      .then((cs) => setCountries(cs.map((c) => c.country)))
      .catch(() => setCountries([]))
  }, [load, property])

  // "/" focuses settings search, like most enterprise consoles
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) && !el.isContentEditable) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // leaving the tab with unsaved changes asks first
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onUnload)
    // and so does a click on the menu, before the link is followed
    const onLink = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a[href]")
      if (!link || link.getAttribute("target") === "_blank" || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return
      if (confirm(t("Leave without saving your changes?"))) return setDirty(false)
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener("beforeunload", onUnload)
    document.addEventListener("click", onLink, true)
    return () => {
      window.removeEventListener("beforeunload", onUnload)
      document.removeEventListener("click", onLink, true)
    }
  }, [dirty, t])

  const country = String(schema?.modules.find((m) => m.id === "general")?.values.country ?? "")
  const verifyOn = loc.integrations.verify_tax_id || loc.integrations.verify_guest_id

  const nav: NavEntry[] = useMemo(() => {
    if (!schema) return []
    const mods: NavEntry[] = schema.modules.map((m) => ({
      id: m.id, title: m.title, description: m.description, group: m.group,
      icon: MODULE_ICON[m.id] ?? LayoutGrid, off: m.toggle && !m.enabled,
    }))
    const custom = CUSTOM_PAGES.filter((p) => {
      if (p.group === "personal") return true
      if (!schema.is_admin) return false
      if (indiaOnly(country) && NON_INDIA_PAGES.has(p.id)) return false
      if (p.id === "zatca") return country === "Saudi Arabia"
      if (p.id === "verify") return verifyOn
      if (p.id === "usage") return !HIDE_KAMRA_OFFERS
      return true
    })
    return [...mods, ...custom]
  }, [schema, country, verifyOn])

  const sources: OptionSources = useMemo(
    // India-only: the country picker offers India (ModulePage keeps a
    // stored value that isn't in the list, so nothing breaks)
    () => ({ countries: indiaOnly(country) ? [INDIA] : countries, timezones: TIMEZONES }),
    [countries, country],
  )
  // India-only: the home currency is shown, not picked
  const locked = useMemo(
    () =>
      indiaOnly(country)
        ? { currency: { fallback: INDIA_CURRENCY, hint: t("Properties in India keep their accounts in INR.") } }
        : undefined,
    [country, t],
  )

  const hits: SearchHit[] = useMemo(() => {
    // split as the words are, so "no-show" finds No-show
    const terms = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    if (!terms.length || !schema) return []
    const out: SearchHit[] = []
    // every term must start a word somewhere ("pin" finds PIN, not housekeeping)
    const words = (x: string) => x.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    const has = (...xs: (string | undefined)[]) => {
      const pool = xs.flatMap((x) => (x ? [...words(x), ...words(t(x))] : []))
      return terms.every((term) => pool.some((w) => w.startsWith(term)))
    }
    for (const m of schema.modules) {
      if (has(m.title, m.description)) out.push({ to: `/settings/${m.id}`, pageTitle: m.title, label: m.title, sub: m.description })
      for (const sec of m.sections)
        for (const s of sec.settings)
          if (has(s.label, s.hint, sec.title))
            out.push({ to: `/settings/${m.id}`, pageTitle: m.title, label: s.label, sub: sec.title, key: s.key })
    }
    for (const p of CUSTOM_PAGES)
      if (nav.some((n) => n.id === p.id) && has(p.title, p.description, p.keywords))
        out.push({ to: `/settings/${p.id}`, pageTitle: p.title, label: p.title, sub: p.description })
    // the pages Settings lists that are not the hub's own (Rooms, Rate Plans)
    for (const p of settingsPages ?? [])
      if (p.to && !out.some((h) => h.to === p.to && !h.key) && has(p.label, ...(p.keywords ?? [])))
        out.push({ to: p.to, pageTitle: p.group ?? "Settings", label: p.label })
    // what is called what you typed comes first
    const named = (h: SearchHit) => [h.label, t(h.label)].some((x) => x.toLowerCase().startsWith(q.trim().toLowerCase()))
    return [...out.filter(named), ...out.filter((h) => !named(h))]
  }, [q, schema, nav, t, settingsPages])

  const go = useCallback(
    (to: string, key?: string) => {
      if (dirty && !confirm(t("Leave without saving your changes?"))) return
      setDirty(false)
      navigate(`${to}${key ? `?focus=${key}` : ""}`)
    },
    [dirty, navigate, t],
  )

  if (error)
    return <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-600">{translate(error)}</p>
  if (!schema) return <p className="py-10 text-center text-sm text-zinc-400">{t("Loading…")}</p>

  const searchBox = (
    <div className="relative sm:w-72">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
      <input
        ref={searchRef}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setSearchOpen(true)
        }}
        onFocus={() => setSearchOpen(true)}
        onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && hits[0]) {
            go(hits[0].to, hits[0].key)
            setQ("")
            searchRef.current?.blur()
          }
          if (e.key === "Escape") {
            setQ("")
            searchRef.current?.blur()
          }
        }}
        placeholder={section ? t("Search settings") : t("Filter settings…")}
        aria-label={section ? t("Search settings") : t("Filter settings…")}
        className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 ps-9 pe-8 text-sm placeholder:text-zinc-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
      />
      <kbd className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 rounded border border-zinc-200 px-1.5 text-xs text-zinc-400">/</kbd>
      {section && searchOpen && q.trim() && (
        <div className="absolute inset-x-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1 shadow-lg lg:w-96">
          {hits.length === 0 ? (
            <p className="px-3 py-3 text-sm text-zinc-400">{t("No setting matches.")}</p>
          ) : (
            hits.slice(0, 12).map((h, i) => (
              <button
                key={`${h.to}-${h.key ?? i}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  go(h.to, h.key)
                  setQ("")
                  searchRef.current?.blur()
                }}
                className="block w-full rounded-lg px-3 py-2 text-start hover:bg-zinc-50"
              >
                <span className="block text-sm font-medium text-zinc-800">{t(h.label)}</span>
                <span className="block truncate text-xs text-zinc-500">
                  {t(h.pageTitle)}
                  {h.sub && h.sub !== h.pageTitle ? ` · ${t(h.sub)}` : ""}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )

  if (!section) {
    if (!settingsPages) return <p className="py-10 text-center text-sm text-zinc-400">{t("Loading…")}</p>
    if (settingsPages.length)
      return (
        <SettingsHome
          pages={settingsPages}
          mode={mode}
          canSetType={schema.is_admin}
          filterBox={searchBox}
          q={q.trim()}
          found={hits}
          onClear={() => {
            setQ("")
            searchRef.current?.focus()
          }}
          picked={search.get("card")}
        />
      )
  }
  if (!nav.length)
    return <p className="py-10 text-center text-sm text-zinc-500">{t("Your role has no settings to manage.")}</p>

  const current = nav.find((n) => n.id === section)
  // no pages on the menu: the one the avatar menu opens (Appearance)
  if (!section || !current)
    return <Navigate to={settingsPages?.length === 0 ? `/settings/${nav[0].id}` : "/settings"} replace />

  const mod = schema.modules.find((m) => m.id === section)
  const focus = search.get("focus")

  return (
    // Full width of the shell - list and settings pages should use the desk.
    // The shell's Settings sub-menu is the one side menu.
    <div className="w-full">
      {/* page */}
      <div className="min-w-0">
        <PageHeader
          entry={current}
          module={mod}
          canToggle={schema.is_admin}
          busy={toggleBusy}
          problem={toggleError}
          searchBox={searchBox}
          onToggle={async (on) => {
            if (!mod) return
            if (!on && !confirm(t("Switch off {name} for this property?", { name: t(mod.title) }))) return
            setToggleBusy(true)
            setToggleError(null)
            try {
              await setModuleEnabled(mod.id, on)
              window.dispatchEvent(new Event("kamra:modules-changed"))
              load()
            } catch (e) {
              setToggleError(serverError(e))
            } finally {
              setToggleBusy(false)
            }
          }}
        />
        {mod ? (
          <ModulePage
            module={mod}
            sources={sources}
            locked={locked}
            focusKey={focus}
            taxIdLabel={loc.tax_id_label}
            onDirtyChange={setDirty}
            onSaved={(values) =>
              setSchema((s) =>
                s && {
                  ...s,
                  modules: s.modules.map((m) => (m.id === mod.id ? { ...m, values } : m)),
                },
              )
            }
          >
            {mod.id === "front-desk" && <CheckInStepsCard property={property} tone={mod.sections.length} />}
            {mod.id === "front-desk" && (
              <NightAuditScheduleCard
                key={["night_audit_auto", "night_audit_time", "night_audit_grace_minutes"]
                  .map((k) => String(mod.values[k])).join("|")}
                property={property}
                tone={mod.sections.length + 1}
              />
            )}
            {mod.id === "housekeeping" && <LaundryRatesCard property={property} tone={mod.sections.length} />}
            {mod.id === "revenue" && <HurdleRatesCard property={property} tone={mod.sections.length} />}
            {mod.id === "fnb" && <KitchenPrintersCard property={property} tone={mod.sections.length} />}
            {mod.id === "fnb" && <SpeedCheckCard property={property} tone={mod.sections.length + 1} />}
          </ModulePage>
        ) : (
          <CustomPageBody
            id={section}
            schema={schema}
            property={property}
            onModulesChanged={load}
          />
        )}
      </div>
    </div>
  )
}

function PageHeader({
  entry, module, canToggle, busy, problem, searchBox, onToggle,
}: {
  entry: NavEntry
  module?: SettingsModule
  canToggle: boolean
  busy: boolean
  /** why the module could not be switched */
  problem: string | null
  searchBox: ReactNode
  onToggle: (on: boolean) => void
}) {
  const { t } = useT()
  return (
    <header className="mb-5 space-y-3">
      <PageTitle>{t(entry.title)}</PageTitle>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-1.5 text-xs text-zinc-500">
          <InfoTip label={entry.title}>{t(entry.description)}</InfoTip>
          {module && (
            <>
              {t("Changed by")}
              {["Hotel Admin", ...module.editors.filter((r) => r !== "Hotel Admin")].map((r) => (
                <Badge key={r} tone="zinc">{t(r)}</Badge>
              ))}
            </>
          )}
        </div>
        {module?.toggle && (
          <label className="flex items-center gap-3 text-sm">
            <span className={module.enabled ? "text-zinc-700" : "text-zinc-500"}>
              {module.enabled ? t("Module on") : t("Module off")}
            </span>
            <Switch
              on={module.enabled}
              label={t("{name} module", { name: t(module.title) })}
              disabled={!canToggle || busy}
              onToggle={() => onToggle(!module.enabled)}
            />
          </label>
        )}
        <div className="w-full sm:w-auto">{searchBox}</div>
      </div>
      <Problem text={problem} />
      {module?.toggle && !module.enabled && (
        <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-600">
          {t("This module is off, so its apps are hidden for everyone. Settings are kept for when you switch it back on.")}
        </p>
      )}
    </header>
  )
}

function CustomPageBody({
  id, schema, property, onModulesChanged,
}: {
  id: string
  schema: SettingsSchema
  property: string
  onModulesChanged: () => void
}) {
  switch (id) {
    case "staff":
      return <StaffPage />
    case "roles":
      return <RolesPage />
    case "modules":
      return <ModulesPage modules={schema.modules} canToggle={schema.is_admin} onChanged={onModulesChanged} />
    case "payments":
      return <PaymentsSection property={property} />
    case "ai":
      return <AiSection property={property} />
    case "claude":
      return (
        <div className="space-y-4">
          <McpAccessPage />
          <AgentAccessCard />
        </div>
      )
    case "email":
      return <EmailInboxPage property={property} />
    case "webhooks":
      return <WebhooksPage property={property} />
    case "usage":
      return <UsageReportingPage />
    case "verify":
      return <KamraVerifyCard />
    case "zatca":
      return <ZatcaCard property={property} />
    case "languages":
      return <LanguagesPage />
    case "appearance":
      return <AppearanceCard />
    default:
      return null
  }
}
