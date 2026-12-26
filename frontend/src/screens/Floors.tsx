import { useMemo } from "react"

import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { floorsLook } from "../components/roomsLook"
import { useAuth } from "../lib/auth"
import { floorsConfig } from "./configs"

const ADMINS = ["Hotel Admin", "System Manager"]

/** The floors of the property. An admin sets them up; the others read them. */
export default function Floors() {
  const { allowed } = useAuth()
  const canEdit = allowed("Floor", "write", ADMINS)
  const canDelete = allowed("Floor", "delete", ADMINS)
  const config = useMemo<ScreenConfig>(
    () => ({ ...floorsConfig, allowCreate: canEdit, allowDelete: canDelete }), [canEdit, canDelete])
  return <ResourceScreen config={config} look={floorsLook} readOnly={!canEdit} />
}
