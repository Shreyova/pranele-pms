import { useMemo } from "react"

import { lostFoundLook } from "../components/lostFoundLook"
import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { useAuth } from "../lib/auth"
import { todayPlus } from "../lib/stay"
import { lostFoundConfig } from "./configs"

const WRITES = ["Front Desk", "Housekeeping", "Housekeeping Supervisor", "Hotel Admin", "System Manager"]

/** What was found, is missing or got damaged. Housekeeping logs; the desk may also delete. */
export default function LostFound() {
  const { allowed } = useAuth()
  const canEdit = allowed("Lost And Found Item", "write", WRITES)
  const canDelete = allowed("Lost And Found Item", "delete", ["Front Desk", "Hotel Admin", "System Manager"])
  const config = useMemo<ScreenConfig>(() => ({
    ...lostFoundConfig,
    allowCreate: canEdit,
    allowDelete: canDelete,
    // logged today unless it is an older one, as on the phone
    form: lostFoundConfig.form.map((f) => (f.field === "found_on" ? { ...f, defaultValue: todayPlus(0) } : f)),
  }), [canEdit, canDelete])
  return <ResourceScreen config={config} look={lostFoundLook} readOnly={!canEdit} />
}
