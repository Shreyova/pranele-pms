import { useMemo } from "react"

import { roomTypesLook } from "../components/ratesLook"
import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { useAuth } from "../lib/auth"
import { useLinkNames, type LinkSpecs } from "../lib/linkNames"
import { roomTypesConfig } from "./configs"

const ADMINS = ["Hotel Admin", "System Manager"]
const LINKS: LinkSpecs = { parent_room_type: { doctype: "Room Type", name: "room_type_name" } }

/** The kinds of room, what they cost and how many they sleep. A revenue
 *  manager edits them; only an admin deletes. */
export default function RoomTypes() {
  const { allowed } = useAuth()
  const names = useLinkNames(LINKS)
  const canEdit = allowed("Room Type", "write", ["Revenue Manager", ...ADMINS])
  const canDelete = allowed("Room Type", "delete", ADMINS)
  const config = useMemo<ScreenConfig>(() => ({
    ...roomTypesConfig,
    allowCreate: canEdit,
    allowDelete: canDelete,
    form: roomTypesConfig.form.map((f) => (f.field === "parent_room_type" ? { ...f, labels: names.parent_room_type } : f)),
  }), [canEdit, canDelete, names])
  return <ResourceScreen config={config} look={roomTypesLook} readOnly={!canEdit} />
}
