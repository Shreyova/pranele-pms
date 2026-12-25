import { useMemo } from "react"

import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { roomBlocksLook } from "../components/roomBlocksLook"
import { useAuth } from "../lib/auth"
import { useLinkNames, type LinkSpecs } from "../lib/linkNames"
import { useRental } from "../lib/rental"
import { roomBlocksConfig } from "./configs"

const LINKS: LinkSpecs = { room: { doctype: "Room", name: "room_number" } }

/** Rooms held out of sale. The desk holds and releases; only an admin deletes. */
export default function RoomBlocks() {
  const { allowed } = useAuth()
  const rental = useRental()
  const names = useLinkNames(LINKS)
  const canEdit = allowed("Room Block", "write", ["Front Desk", "Hotel Admin", "System Manager"])
  const canDelete = allowed("Room Block", "delete", ["Hotel Admin", "System Manager"])
  const config = useMemo<ScreenConfig>(() => ({
    ...roomBlocksConfig,
    title: rental ? "Unit Blocks" : roomBlocksConfig.title,
    recordName: rental ? "Unit Block" : roomBlocksConfig.recordName,
    allowCreate: canEdit,
    allowDelete: canDelete,
    form: roomBlocksConfig.form.map((f) =>
      (f.field === "room" ? { ...f, ...(rental ? { label: "Unit", missing: "Choose a unit" } : {}), labels: names.room } : f)),
  }), [rental, canEdit, canDelete, names])
  return <ResourceScreen config={config} look={roomBlocksLook} rental={rental} readOnly={!canEdit} />
}
