import { CircleCheck, CircleDashed, CircleSlash, CircleX } from "lucide-react"
import type { ListLook } from "./ResourceScreen"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"

const text = (v: unknown) => (v == null ? "" : String(v))
const provider = (row: Row) => <Badge>{text(row.provider)}</Badge>
/** "23 Dec, 21:40" */
const pushed = (row: Row) => (row.last_push ? `${shortDay(row.last_push)}, ${text(row.last_push).slice(11, 16)}` : "")
const dash = <span className="text-zinc-500">-</span>

/** The stored text of the last push. The server starts it with OK or FAILED;
 *  anything else gets no sign. */
function Result({ row, wrap }: { row: Row; wrap?: boolean }) {
  const said = text(row.last_push_status)
  if (!said) return dash
  const failed = said.startsWith("FAILED")
  const Icon = failed ? CircleX : said.startsWith("OK") ? CircleCheck : null
  return (
    <span className="flex min-w-0 items-start gap-1.5 text-zinc-700" title={said}>
      {Icon ? <Icon className={cn("mt-[0.2rem] size-3.5 shrink-0", failed ? "text-rose-600" : "text-emerald-600")} aria-hidden /> : null}
      <span className={wrap ? "break-words" : "truncate"}>{said}</span>
    </span>
  )
}

function Active({ row }: { row: Row }) {
  const on = Number(row.active) > 0
  const Icon = on ? CircleCheck : CircleSlash
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", on ? "text-emerald-600" : "text-zinc-400")} aria-hidden />
      {t(on ? "Yes" : "No")}
    </span>
  )
}

/** Channel manager connections, drawn like All bookings. */
export const connectionsLook: ListLook = {
  nameField: "provider",
  fields: [],
  cells: [
    { key: "provider", label: "Provider", fields: ["provider"], sort: "provider", className: "whitespace-nowrap", render: provider },
    { key: "id", label: "Property ID", fields: ["external_property_id"], sort: "external_property_id", className: "whitespace-nowrap", tone: "text-zinc-900", render: (row) => text(row.external_property_id) || dash },
    { key: "push", label: "Last push", fields: ["last_push"], sort: "last_push", className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => pushed(row) || dash },
    // takes the room the other columns leave
    { key: "result", label: "Result", fields: ["last_push_status"], sort: "last_push_status", className: "w-full max-w-0 min-w-32", render: (row) => <Result row={row} /> },
    { key: "active", label: "Active", fields: ["active"], sort: "active", render: (row) => <Active row={row} /> },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {provider(row)}
          {shows("external_property_id") ? <span className="truncate text-zinc-900">{text(row.external_property_id)}</span> : null}
        </div>
        {shows("active") ? <span className="shrink-0 text-zinc-600">{t("Active")}: {t(Number(row.active) > 0 ? "Yes" : "No")}</span> : null}
      </div>
      {shows("last_push_status") && row.last_push_status ? <div className="mt-1.5"><Result row={row} wrap /></div> : null}
      {shows("last_push") ? (
        <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
          {row.last_push ? null : <CircleDashed className="size-3.5" aria-hidden />}
          {t("Last push")}: {pushed(row) || t("Never")}
        </div>
      ) : null}
    </>
  ),
}
