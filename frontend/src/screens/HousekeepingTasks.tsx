import { useEffect, useMemo, useRef, useState } from "react"
import { useOutletContext, useSearchParams } from "react-router-dom"
import type { ShellContext } from "../AppShell"
import { ResourceScreen } from "../components/ResourceScreen"
import { useBulkAssign } from "../components/BulkAssign"
import TurnoversToday from "../components/TurnoversToday"
import { PageTitle } from "../components/ui/page-title"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { listResource, type Row } from "../lib/resource"
import type { ScreenConfig } from "../components/ResourceScreen"
import { housekeepingConfig } from "./configs"

/** The list's own words for one property: rooms by their number instead of
 *  their id, and called units in a rental. */
function tasksConfig(rooms: Record<string, string>, rental: boolean): ScreenConfig {
  const room = { labels: rooms, ...(rental ? { label: "Unit" } : {}) }
  return {
    ...housekeepingConfig,
    words: { ...housekeepingConfig.words, ...(rental ? { search: "Search unit" } : {}) },
    columns: housekeepingConfig.columns.map((c) => (c.field === "room" ? { ...c, ...room } : c)),
    form: housekeepingConfig.form.map((f) =>
      f.field === "room" ? { ...f, ...room, ...(rental ? { missing: "Choose a unit" } : {}) } : f),
  }
}

/** Housekeeping tasks: the generic list, plus "Assign to" for the ticked
 *  tasks through the supervisor's own hand-over (hk_assign_task).
 *  A rental sees today's turnovers above the list.
 *  ?mine=1 ("My tasks" in the menu) lists only the ones given to you. */
export default function HousekeepingTasks() {
  const { allowed, userId } = useAuth()
  const { t } = useT()
  const { mode, refreshKey } = useOutletContext<ShellContext>()
  const [params, setParams] = useSearchParams()
  const mine = params.get("mine") === "1" && !!userId
  const rental = mode === "rental" && !mine
  const [rooms, setRooms] = useState<Record<string, string>>({})
  useEffect(() => {
    listResource("Room", {
      fields: ["name", "room_number"],
      filters: [["property", "=", getCurrentProperty()]],
      limit: 1000,
    })
      .then((rs) => setRooms(Object.fromEntries(rs.map((r) => [r.name, String(r.room_number ?? r.name)]))))
      .catch(() => {})
  }, [])
  const base = useMemo(() => tasksConfig(rooms, mode === "rental"), [rooms, mode])
  const reload = useRef<() => void>(() => {})
  const assign = useBulkAssign<Row>({
    people: () =>
      call<{ user: string; full_name: string }[]>("kamra.api.hk_staff", { property: getCurrentProperty() })
        .then((r) => r.map((p) => ({ user: p.user, name: p.full_name }))),
    assign: (row, user) => call("kamra.api.hk_assign_task", { task: row.name, user }),
    describe: (row) => ({ key: row.name, label: `${row.name} · ${rooms[String(row.room)] ?? String(row.room ?? "")}` }),
    hidden: !allowed("Housekeeping Task", "supervise", ["Housekeeping Supervisor", "Hotel Admin", "System Manager"]),
    after: () => reload.current(),
  })
  return (
    <>
      {rental ? (
        <>
          <PageTitle>{t("Turnovers")}</PageTitle>
          <TurnoversToday refreshKey={refreshKey} onChanged={() => reload.current()} />
        </>
      ) : null}
      <ResourceScreen
        key={mine ? "mine" : "all"}
        config={
          mine
            ? {
                ...base,
                title: "My tasks",
                description: "Cleaning and inspections assigned to you.",
                fixedFilters: [["assigned_to_user", "=", userId]],
                fixedFilterChip: { label: "Assigned to me", onClear: () => setParams({}) },
              }
            : base
        }
        bulkActions={(load) => {
          reload.current = load
          return [assign.action]
        }}
      />
      {assign.form}
    </>
  )
}
