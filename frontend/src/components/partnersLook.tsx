import type { ReactNode } from "react"
import { MessageCircle, MessageSquare, Phone } from "lucide-react"

import type { ListLook } from "./ResourceScreen"
import YesNo from "./YesNo"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import { locale } from "../lib/money"
import type { Row } from "../lib/resource"

type Cell = ListLook["cells"][number]

const text = (v: unknown) => (v == null || v === "" ? "-" : String(v))
/** Phone numbers and codes read from the left in every language. */
const code = (v: unknown) => <bdi dir="ltr">{text(v)}</bdi>
const on = (v: unknown) => Number(v) > 0

const cell = (field: string, label: string, render: Cell["render"], more: Partial<Cell> = {}): Cell => ({
  key: field, label, fields: [field], sort: field, className: "whitespace-nowrap", tone: "text-zinc-700", render, ...more,
})
/** The column that says which record it is, and gives way when the list is narrow. */
const named = (field: string, label: string): Cell =>
  cell(field, label, (row) => text(row[field]), { className: "min-w-40", tone: "break-words font-medium text-zinc-900" })

/** One record on a phone: its name, a sign beside it, then the rest in small print. */
const card = (title: ReactNode, side: ReactNode, rest: ReactNode[]) => (
  <>
    <div className="flex items-start justify-between gap-3">
      <span className="min-w-0 break-words font-medium text-zinc-900">{title}</span>
      {side ? <span className="shrink-0">{side}</span> : null}
    </div>
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
      {rest.filter(Boolean).map((x, i) => <span key={i} className="min-w-0 break-words">{x}</span>)}
    </div>
  </>
)

/** Company accounts, drawn like All bookings. */
export const companiesLook: ListLook = {
  nameField: "company_name",
  fields: [],
  cells: [
    named("company_name", "Company"),
    { ...cell("gstin", "", (row) => code(row.gstin)), get label() { return locale().tax_id_label } },
    cell("contact_name", "Contact", (row) => text(row.contact_name), { className: undefined }),
    cell("contact_phone", "Phone", (row) => code(row.contact_phone)),
    cell("credit_allowed", "Credit", (row) => <YesNo on={on(row.credit_allowed)} />),
  ],
  phone: (row, shows) => card(text(row.company_name), null, [
    shows("credit_allowed") && <>{t("Credit")}: {t(on(row.credit_allowed) ? "Yes" : "No")}</>,
    shows("contact_name") && row.contact_name ? text(row.contact_name) : null,
    shows("contact_phone") && row.contact_phone ? code(row.contact_phone) : null,
    shows("gstin") && row.gstin ? <>{t(locale().tax_id_label)} {code(row.gstin)}</> : null,
  ]),
}

const AGENTS = { "Travel Agent": "sky", OTA: "indigo", "Tour Operator": "green", "Corporate Desk": "amber" } as const
const agentType = (row: Row) => (row.agent_type
  ? <Badge tone={AGENTS[row.agent_type as keyof typeof AGENTS] ?? "zinc"}>{t(String(row.agent_type))}</Badge> : "-")
const commission = (row: Row) => `${Number(row.commission_pct) || 0}%`

export const travelAgentsLook: ListLook = {
  nameField: "agent_name",
  fields: [],
  cells: [
    named("agent_name", "Agent"),
    cell("agent_type", "Type", agentType),
    cell("commission_pct", "Commission %", commission, { end: true, tone: "text-zinc-900" }),
    cell("contact_phone", "Phone", (row) => code(row.contact_phone), { className: "whitespace-nowrap ps-6" }),
  ],
  phone: (row, shows) => card(text(row.agent_name), shows("agent_type") && agentType(row), [
    shows("commission_pct") && <>{t("Commission %")}: {commission(row)}</>,
    shows("contact_phone") && row.contact_phone ? code(row.contact_phone) : null,
  ]),
}

const LINES = { WhatsApp: MessageCircle, Voice: Phone, SMS: MessageSquare } as const
const line = (row: Row) => {
  const Icon = LINES[row.channel as keyof typeof LINES] ?? MessageSquare
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-zinc-900">
      <Icon className="size-3.5 shrink-0 text-zinc-600" aria-hidden />
      {t(text(row.channel))}
    </span>
  )
}

export const channelsLook: ListLook = {
  nameField: "channel",
  fields: [],
  cells: [
    cell("channel", "Channel", line),
    cell("provider", "Provider", (row) => t(text(row.provider))),
    cell("phone_number", "Number", (row) => code(row.phone_number)),
    cell("active", "Active", (row) => <YesNo on={on(row.active)} />),
  ],
  phone: (row, shows) => card(line(row), null, [
    shows("provider") && t(text(row.provider)),
    shows("phone_number") && row.phone_number ? code(row.phone_number) : null,
    shows("active") && <>{t("Active")}: {t(on(row.active) ? "Yes" : "No")}</>,
  ]),
}

const connection = (row: Row) => (row.connection_provider ? `${row.connection_provider} (${row.connection})` : text(row.connection))
const roomType = (row: Row) => text(row.room_type_name || row.room_type)
const plan = (row: Row) => text(row.rate_plan_name || row.rate_plan)

export const roomMappingsLook: ListLook = {
  nameField: "external_room_id",
  fields: [
    "connection.provider as connection_provider",
    "room_type.room_type_name as room_type_name",
    "rate_plan.rate_plan_name as rate_plan_name",
  ],
  cells: [
    cell("connection", "Connection", connection),
    cell("room_type", "Room Type", roomType, { className: "min-w-32", tone: "break-words font-medium text-zinc-900" }),
    cell("external_room_id", "Provider room ID", (row) => code(row.external_room_id), { className: undefined, tone: "break-all text-zinc-700" }),
    cell("external_rate_id", "Provider rate ID", (row) => code(row.external_rate_id), { className: undefined, tone: "break-all text-zinc-700" }),
    cell("rate_plan", "Rate plan", plan, { className: undefined }),
  ],
  phone: (row, shows) => card(shows("room_type") ? roomType(row) : text(row.external_room_id), null, [
    shows("connection") && connection(row),
    shows("external_room_id") && <>{t("Provider room ID")}: {code(row.external_room_id)}</>,
    shows("external_rate_id") && row.external_rate_id ? <>{t("Provider rate ID")}: {code(row.external_rate_id)}</> : null,
    shows("rate_plan") && row.rate_plan ? plan(row) : null,
  ]),
}
