import { useEffect, useMemo, useState } from "react"

import { handoversLook } from "../components/handoversLook"
import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useLocale } from "../lib/money"
import { todayPlus } from "../lib/stay"
import { shiftsConfig } from "./configs"

const WRITES = ["Front Desk", "Night Auditor", "Hotel Admin", "System Manager"]

/** What one shift leaves for the next. Finance reads it only. */
export default function ShiftHandover() {
  useLocale() // draws again once the currency is known
  const { allowed } = useAuth()
  const canEdit = allowed("Shift Handover", "write", WRITES)
  const canDelete = allowed("Shift Handover", "delete", ["Hotel Admin", "System Manager"])
  // after midnight the shift still belongs to the business date
  const [day, setDay] = useState(() => todayPlus(0))
  useEffect(() => {
    if (!canEdit) return
    call<{ business_date: string }>("kamra.cashier.my_till", { property: getCurrentProperty() })
      .then((r) => { if (r.business_date) setDay(r.business_date) })
      .catch(() => {}) // the server says so when the day is wrong
  }, [canEdit])
  const config = useMemo<ScreenConfig>(() => ({
    ...shiftsConfig,
    allowCreate: canEdit,
    allowDelete: canDelete,
    form: shiftsConfig.form.map((f) => (f.field === "shift_date" ? { ...f, defaultValue: day } : f)),
  }), [canEdit, canDelete, day])
  return <ResourceScreen config={config} look={handoversLook} readOnly={!canEdit} />
}
