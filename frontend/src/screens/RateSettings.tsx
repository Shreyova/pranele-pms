import { useMemo } from "react"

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
import { useAuth } from "../lib/auth"
import { useLinkNames, type LinkSpecs } from "../lib/linkNames"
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

const NONE: LinkSpecs = {}
const ROOM_TYPES: LinkSpecs = { room_type: { doctype: "Room Type", name: "room_type_name" } }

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
  const names = useLinkNames(config.form.some((f) => f.field === "room_type") ? ROOM_TYPES : NONE)
  const mine = useMemo<ScreenConfig>(() => ({
    ...config,
    allowCreate: canEdit,
    allowDelete: canDelete,
    form: config.form.map((f) => (f.field === "room_type" ? { ...f, linkPropertyScoped: true, labels: names.room_type } : f)),
  }), [config, canEdit, canDelete, names])
  return <ResourceScreen key={list} config={mine} look={look} readOnly={!canEdit} />
}
