import { useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"

import { call, frappeFetch, getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { HkTaskMediaPanel } from "./HkMedia"
import { Badge } from "./ui/badge"

/** Under a task's form: who has it, when it is due and how its inspection
 *  went (only what is set), then its cleaning photos. */
export default function HkTaskPanel({ row, reload }: { row: Row; reload: () => void }) {
  const { t } = useT()
  const [task, setTask] = useState<Row | null>(null)
  const [staff, setStaff] = useState<Record<string, string>>({})
  useEffect(() => {
    frappeFetch<{ data: Row }>(`/api/resource/Housekeeping%20Task/${encodeURIComponent(row.name)}`)
      .then((r) => setTask(r.data))
      .catch(() => {})
    // names are the supervisor's to list; others see the sign-in
    call<{ user: string; full_name: string }[]>("kamra.api.hk_staff", { property: getCurrentProperty() })
      .then((r) => setStaff(Object.fromEntries(r.map((p) => [p.user, p.full_name]))))
      .catch(() => {})
  }, [row.name])

  const text = (field: string) => String(task?.[field] ?? "")
  const time = (field: string) => text(field).slice(0, 16)
  const facts: [string, ReactNode][] = task
    ? ([
        ["Assigned to", staff[text("assigned_to_user")] ?? text("assigned_to_user")],
        ["Assignment", text("assignment_status") && t(text("assignment_status"))],
        ["Due by", (time("due_by") || Number(task.breached)) ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            {time("due_by")}
            {Number(task.breached) ? <Badge tone="rose">{t("Overdue")}</Badge> : null}
          </span>
        ) : ""],
        ["Reservation", text("reservation") && (
          <Link className="font-medium text-brand-700 hover:underline"
            to={`/reservations?open=${encodeURIComponent(text("reservation"))}`}>
            {text("reservation")}
          </Link>
        )],
        ["Completed on", time("completed_on")],
        ["Inspection result", text("inspection_result") && t(text("inspection_result"))],
        ["Why it failed", text("fail_reason")],
        ["Last reject reason", text("reject_reason")],
      ] as [string, ReactNode][]).filter(([, v]) => v)
    : []

  return (
    <div className="space-y-5">
      {facts.length ? (
        <dl className="grid gap-x-5 gap-y-3 border-t border-zinc-100 pt-4 text-sm sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-zinc-500">{t(label)}</dt>
              <dd className="mt-0.5 break-words text-zinc-800">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <HkTaskMediaPanel row={row} reload={reload} />
    </div>
  )
}
