import type { ReactNode } from "react"
import { CircleCheck, CircleOff, ShieldCheck } from "lucide-react"

import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { cn } from "../lib/utils"

type Tone = "green" | "sky" | "amber" | "rose" | "zinc" | "indigo"
type Shows = (field: string) => boolean

const TYPES: Record<string, Tone> = { Revenue: "green", Payment: "sky", Tax: "amber", Package: "indigo" }
const CATEGORIES: Record<string, Tone> = {
  Void: "rose", Refund: "sky", "Paid Out": "amber", "Rate Change": "indigo", "POS Refund": "sky",
}

const text = (v: unknown) => (v == null || v === "" ? "-" : String(v))
const kind = (value: unknown, tones: Record<string, Tone>) =>
  (value ? <Badge tone={tones[String(value)] ?? "zinc"}>{t(String(value))}</Badge> : "-")
const tax = (row: Row) => (Number(row.default_tax_rate) ? `${Number(row.default_tax_rate)}%` : "-")

const status = (row: Row) => {
  const off = Number(row.disabled) > 0
  const Icon = off ? CircleOff : CircleCheck
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", off ? "text-zinc-500" : "text-emerald-600")} aria-hidden />
      {t(off ? "Disabled" : "Active")}
    </span>
  )
}
const supervisor = (row: Row) => (Number(row.requires_supervisor) > 0 ? (
  <Badge tone="amber">
    <ShieldCheck className="me-1 inline size-3 align-[-2px]" aria-hidden />
    {t("Requires supervisor")}
  </Badge>
) : "-")

const code = { key: "code", label: "Code", fields: ["code"], sort: "code", className: "whitespace-nowrap", tone: "font-medium text-zinc-900", render: (row: Row) => text(row.code) }
const description = { key: "description", label: "Description", fields: ["description"], sort: "description", className: "w-2/5", tone: "break-words text-zinc-900", render: (row: Row) => text(row.description) }
const state = { key: "status", label: "Status", fields: ["disabled"], sort: "disabled", className: "whitespace-nowrap", render: status }

/** What a phone shows first: the description, with its code and its kind. */
const top = (row: Row, shows: Shows, badge: ReactNode) => (
  <div className="flex items-start justify-between gap-3">
    <span className="min-w-0 break-words font-medium text-zinc-900">
      {shows("description") ? text(row.description) : text(row.code)}
    </span>
    {badge}
  </div>
)

/** Transaction Codes, drawn like All bookings. */
export const transactionCodesLook: ListLook = {
  nameField: "code",
  then: "code asc",
  fields: [],
  cells: [
    code,
    description,
    { key: "type", label: "Type", fields: ["txn_type"], sort: "txn_type", className: "whitespace-nowrap", render: (row) => kind(row.txn_type, TYPES) },
    { key: "group", label: "Group", fields: ["revenue_group"], sort: "revenue_group", tone: "text-zinc-700", render: (row) => text(row.revenue_group) },
    { key: "gl", label: "GL code", fields: ["gl_code"], sort: "gl_code", className: "whitespace-nowrap", tone: "text-zinc-700", render: (row) => text(row.gl_code) },
    { key: "tax", label: "Tax %", fields: ["default_tax_rate"], sort: "default_tax_rate", end: true, className: "whitespace-nowrap", tone: "text-zinc-700", render: tax },
    state,
  ],
  phone: (row, shows) => (
    <>
      {top(row, shows, shows("txn_type") ? kind(row.txn_type, TYPES) : null)}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
        {shows("code") && shows("description") ? <span>{text(row.code)}</span> : null}
        {shows("revenue_group") && row.revenue_group ? <span>{text(row.revenue_group)}</span> : null}
        {shows("gl_code") && row.gl_code ? <span>{t("GL code")} {text(row.gl_code)}</span> : null}
        {shows("default_tax_rate") && Number(row.default_tax_rate) ? <span>{t("Tax")} {tax(row)}</span> : null}
        {shows("disabled") ? status(row) : null}
      </div>
    </>
  ),
}

/** Reason Codes, drawn the same way. */
export const reasonCodesLook: ListLook = {
  nameField: "code",
  then: "code asc",
  fields: [],
  cells: [
    code,
    description,
    { key: "category", label: "Category", fields: ["category"], sort: "category", className: "whitespace-nowrap", render: (row) => kind(row.category, CATEGORIES) },
    { key: "supervisor", label: "Supervisor", fields: ["requires_supervisor"], sort: "requires_supervisor", className: "whitespace-nowrap", render: supervisor },
    state,
  ],
  phone: (row, shows) => (
    <>
      {top(row, shows, shows("category") ? kind(row.category, CATEGORIES) : null)}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
        {shows("code") && shows("description") ? <span>{text(row.code)}</span> : null}
        {shows("disabled") ? status(row) : null}
        {shows("requires_supervisor") && Number(row.requires_supervisor) ? supervisor(row) : null}
      </div>
    </>
  ),
}
