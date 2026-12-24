import { ResourceScreen } from "../components/ResourceScreen"
import { venuesLook } from "../components/venuesLook"
import { ADMIN_ROLES } from "../lib/apps"
import { useAuth } from "../lib/auth"
import { venuesConfig } from "./configs"

/** The spaces functions are sold into. Front Desk edits them but can't delete one. */
export default function Venues() {
  const { allowed } = useAuth()
  const canEdit = allowed("Venue", "write", ["Front Desk", ...ADMIN_ROLES])
  const allowDelete = allowed("Venue", "delete", ADMIN_ROLES)
  return <ResourceScreen config={{ ...venuesConfig, allowCreate: canEdit, allowDelete }} look={venuesLook} readOnly={!canEdit} />
}
