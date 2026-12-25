import { useMemo } from "react"

import { channelsLook, companiesLook, roomMappingsLook, travelAgentsLook } from "../components/partnersLook"
import { ResourceScreen, type ListLook, type ScreenConfig } from "../components/ResourceScreen"
import { useAuth } from "../lib/auth"
import { useLinkNames, type LinkSpecs } from "../lib/linkNames"
import { channelConnectionsConfig, channelRoomMappingsConfig, companiesConfig, travelAgentsConfig } from "./configs"

const ADMINS = ["Hotel Admin", "System Manager"]
const REVENUE = ["Revenue Manager", ...ADMINS]
const NONE: LinkSpecs = {}

const LISTS: Record<
  "companies" | "travel-agents" | "channels" | "ota-mappings",
  { config: ScreenConfig; look: ListLook; edits: string[]; links: LinkSpecs }
> = {
  companies: { config: companiesConfig, look: companiesLook, edits: ["Finance", ...ADMINS], links: NONE },
  "travel-agents": { config: travelAgentsConfig, look: travelAgentsLook, edits: REVENUE, links: NONE },
  channels: { config: channelConnectionsConfig, look: channelsLook, edits: ADMINS, links: NONE },
  "ota-mappings": {
    config: channelRoomMappingsConfig, look: roomMappingsLook, edits: REVENUE,
    links: {
      connection: { doctype: "Channel Manager Connection", name: "provider" },
      room_type: { doctype: "Room Type", name: "room_type_name" },
      rate_plan: { doctype: "Rate Plan", name: "rate_plan_name" },
    },
  },
}

/** Who the hotel works with: companies it bills, agents it pays commission,
 *  its phone and message lines, and the ids its channel manager uses. */
export default function Partners({ list }: { list: keyof typeof LISTS }) {
  const { allowed } = useAuth()
  const { config, look, edits, links } = LISTS[list]
  const names = useLinkNames(links)
  const canEdit = allowed(config.doctype, "write", edits)
  const canDelete = allowed(config.doctype, "delete", edits)
  const mine = useMemo<ScreenConfig>(() => ({
    ...config,
    allowCreate: canEdit,
    allowDelete: canDelete,
    form: config.form.map((f) => {
      const called = names[f.field]
      if (!called) return f
      // two connections can have the same provider, so its id stays beside it
      const labels = f.field === "connection"
        ? Object.fromEntries(Object.entries(called).map(([id, name]) => [id, `${name} (${id})`]))
        : called
      return { ...f, labels }
    }),
  }), [config, canEdit, canDelete, names])
  return <ResourceScreen key={list} config={mine} look={look} readOnly={!canEdit} />
}
