import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate, useOutletContext, useSearchParams } from "react-router-dom"

import type { ShellContext } from "../AppShell"
import { ListSwitch } from "../components/ListControls"
import { ratePlansLook, roomTypesLook } from "../components/ratesLook"
import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { getCurrentProperty } from "../lib/api"
import { visibleApps } from "../lib/apps"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { useLinkNames, type LinkSpecs } from "../lib/linkNames"
import { countResource } from "../lib/resource"
import { ratePlansConfig, roomTypesConfig } from "./configs"

const ADMINS = ["Hotel Admin", "System Manager"]
const REVENUE = ["Revenue Manager", ...ADMINS]
const LINKS: LinkSpecs = { parent_room_type: { doctype: "Room Type", name: "room_type_name" } }

/** Settings > Room types and rates: the kinds of room with what they cost,
 *  and the plans they are sold on. A revenue manager edits both; only an
 *  admin deletes a room type. */
export default function RoomTypes() {
  const { t } = useT()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { allowed, roles, can } = useAuth()
  const { modules } = useOutletContext<ShellContext>()
  // rate plans belong to Revenue, like Guardrails: they show where it does
  const hasPlans = visibleApps(roles, modules, can).some((a) => a.items.some((i) => i.to === "/guardrails"))
  const plans = hasPlans && params.get("tab") === "plans"
  const names = useLinkNames(LINKS)
  const [stamp, setStamp] = useState(0)
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    for (const doctype of ["Room Type", "Rate Plan"])
      countResource(doctype, { filters: [["property", "=", getCurrentProperty()]] })
        .then((n) => setCounts((was) => ({ ...was, [doctype]: n })))
        .catch(() => {})
  }, [stamp])
  const changed = useCallback(() => setStamp((n) => n + 1), [])

  const doctype = plans ? "Rate Plan" : "Room Type"
  const canEdit = allowed(doctype, "write", REVENUE)
  const canDelete = allowed(doctype, "delete", plans ? REVENUE : ADMINS)
  const addsType = allowed("Room Type", "create", REVENUE)
  const addsPlan = hasPlans && allowed("Rate Plan", "create", REVENUE)
  const config = useMemo<ScreenConfig>(() => ({
    ...(plans ? ratePlansConfig : roomTypesConfig),
    ...(hasPlans ? { title: "Room types and rates" } : {}),
    allowCreate: plans ? addsPlan : addsType,
    allowDelete: canDelete,
    form: plans ? ratePlansConfig.form
      : roomTypesConfig.form.map((f) => (f.field === "parent_room_type" ? { ...f, labels: names.parent_room_type } : f)),
  }), [plans, hasPlans, addsPlan, addsType, canDelete, names])
  return (
    <ResourceScreen
      key={doctype}
      config={config}
      look={plans ? ratePlansLook : roomTypesLook}
      readOnly={!canEdit}
      onSaved={changed}
      add={addsType && addsPlan ? {
        label: t("Add"),
        choices: [
          { label: t("Room type"), hint: t("Name, prices and capacity"), onClick: () => navigate("/room-types?new=1") },
          { label: t("Rate plan"), hint: t("A sellable plan, such as non-refundable"), onClick: () => navigate("/room-types?tab=plans&new=1") },
        ],
      } : undefined}
      switcher={hasPlans ? (
        <ListSwitch label={t("Room types and rates")} lists={[
          { to: "/room-types", label: t("Room types"), count: counts["Room Type"] ?? null, current: !plans },
          { to: "/room-types?tab=plans", label: t("Rate plans"), count: counts["Rate Plan"] ?? null, current: plans },
        ]} />
      ) : <span />}
    />
  )
}
