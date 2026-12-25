import { useEffect, useMemo, useState } from "react"

import {
  experiencesLook,
  guardrailsLook,
  longStayLook,
  mealPlansLook,
  packagesLook,
  ratePlansLook,
  seasonsLook,
} from "../components/ratesLook"
import { ResourceScreen, type ListLook, type ScreenConfig } from "../components/ResourceScreen"
import { getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { listResource } from "../lib/resource"
import {
  experiencesConfig,
  guardrailsConfig,
  holidayPackagesConfig,
  longStayConfig,
  mealPlansConfig,
  ratePlansConfig,
  seasonsConfig,
} from "./configs"

const ADMINS = ["Hotel Admin", "System Manager"]
const REVENUE = ["Revenue Manager", ...ADMINS]

const LISTS = {
  "rate-plans": { config: ratePlansConfig, look: ratePlansLook, edits: REVENUE, deletes: REVENUE },
  seasons: { config: seasonsConfig, look: seasonsLook, edits: REVENUE, deletes: REVENUE },
  // the owner's limits: a revenue manager reads them
  guardrails: { config: guardrailsConfig, look: guardrailsLook, edits: ADMINS, deletes: ADMINS },
  "long-stay": { config: longStayConfig, look: longStayLook, edits: REVENUE, deletes: REVENUE },
  packages: { config: holidayPackagesConfig, look: packagesLook, edits: REVENUE, deletes: REVENUE },
  "meal-plans": { config: mealPlansConfig, look: mealPlansLook, edits: REVENUE, deletes: REVENUE },
  experiences: { config: experiencesConfig, look: experiencesLook, edits: REVENUE, deletes: ADMINS },
} satisfies Record<string, { config: ScreenConfig; look: ListLook; edits: string[]; deletes: string[] }>

/** What a room night costs and what is sold with it: one list per kind of
 *  rule. The room type is picked by its name, from this property's own. */
export default function RateSettings({ list }: { list: keyof typeof LISTS }) {
  const { allowed } = useAuth()
  const { config, look, edits, deletes } = LISTS[list]
  const canEdit = allowed(config.doctype, "write", edits)
  const canDelete = allowed(config.doctype, "delete", deletes)
  const byRoomType = config.form.some((f) => f.field === "room_type")
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!byRoomType) return
    listResource("Room Type", {
      fields: ["name", "room_type_name"],
      filters: [["property", "=", getCurrentProperty()]],
      limit: 500,
    })
      .then((rows) => setNames(Object.fromEntries(rows.map((r) => [r.name, String(r.room_type_name || r.name)]))))
      .catch(() => {}) // the list then shows the ids, as it did before
  }, [byRoomType])
  const mine = useMemo<ScreenConfig>(() => ({
    ...config,
    allowCreate: canEdit,
    allowDelete: canDelete,
    form: config.form.map((f) => (f.field === "room_type" ? { ...f, linkPropertyScoped: true, labels: names } : f)),
  }), [config, canEdit, canDelete, names])
  return <ResourceScreen key={list} config={mine} look={look} readOnly={!canEdit} />
}
