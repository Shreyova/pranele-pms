import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"

import { ResourceScreen } from "../components/ResourceScreen"
import GroupBookingDialog from "../components/GroupBookingDialog"
import { groupsLook } from "../components/groupsLook"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { groupsConfig } from "./configs"

/** Groups & Blocks with a "New group booking" flow (?new=1 opens it). */
export default function Groups() {
  const { t } = useT()
  const { allowed } = useAuth()
  const canBook = allowed("Group Booking", "book_group", ["Front Desk", "Hotel Admin", "System Manager"])
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  useEffect(() => {
    if (canBook && params.get("new") === "1") setCreating(true)
  }, [canBook, params])
  // bumping the key remounts the list so the new group shows up
  const [reloadKey, setReloadKey] = useState(0)
  const close = () => {
    setCreating(false)
    if (params.has("new")) setParams({}, { replace: true })
  }

  return (
    <>
      <ResourceScreen
        key={reloadKey}
        config={groupsConfig}
        look={groupsLook}
        add={canBook ? { label: t("New group booking"), short: t("Group"), onClick: () => setCreating(true) } : undefined}
      />
      {creating && (
        <GroupBookingDialog
          onClose={close}
          onDone={(group) => {
            setCreating(false)
            setReloadKey((k) => k + 1)
            // ?open= opens the new group's dashboard (ResourceScreen)
            setParams(group ? { open: group } : {}, { replace: true })
          }}
        />
      )}
    </>
  )
}
