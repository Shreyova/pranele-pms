import { useRef } from "react"
import { useOutletContext, useSearchParams } from "react-router-dom"
import type { ShellContext } from "../AppShell"
import { ResourceScreen } from "../components/ResourceScreen"
import { useBulkAssign } from "../components/BulkAssign"
import TurnoversToday from "../components/TurnoversToday"
import { PageTitle } from "../components/ui/page-title"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { housekeepingConfig } from "./configs"

/** Housekeeping tasks: the generic list, plus "Assign to" for the ticked
 *  tasks through the supervisor's own hand-over (hk_assign_task).
 *  A rental sees today's turnovers above the list.
 *  ?mine=1 ("My tasks" in the menu) lists only the ones given to you. */
export default function HousekeepingTasks() {
  const { allowed, userId } = useAuth()
  const { t } = useT()
  const { mode, refreshKey } = useOutletContext<ShellContext>()
  const [params] = useSearchParams()
  const mine = params.get("mine") === "1" && !!userId
  const rental = mode === "rental" && !mine
  const reload = useRef<() => void>(() => {})
  const assign = useBulkAssign<Row>({
    people: () =>
      call<{ user: string; full_name: string }[]>("kamra.api.hk_staff", { property: getCurrentProperty() })
        .then((r) => r.map((p) => ({ user: p.user, name: p.full_name }))),
    assign: (row, user) => call("kamra.api.hk_assign_task", { task: row.name, user }),
    describe: (row) => ({ key: row.name, label: `${row.name} · ${String(row.room ?? "")}` }),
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
                ...housekeepingConfig,
                title: "My tasks",
                description: "Cleaning and inspections assigned to you.",
                fixedFilters: [["assigned_to_user", "=", userId]],
              }
            : housekeepingConfig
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
