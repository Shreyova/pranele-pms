import { Link } from "react-router-dom"

import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"

/** Room plan and Room board before any room exists: where to add them, for
 *  whoever may. */
export default function NoRooms() {
  const { t } = useT()
  const { allowed } = useAuth()
  return (
    <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500">
      {t("No rooms set up yet")}
      {allowed("Room", "create", ["Hotel Admin", "System Manager", "Administrator"]) ? (
        <>
          {" · "}
          <Link to="/rooms" className="font-medium text-brand-700 hover:underline">{t("Add rooms in Settings")}</Link>
        </>
      ) : null}
    </p>
  )
}
