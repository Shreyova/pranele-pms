/** Unit owners (#639). Hotel Admin links an owner to units and logins
 *  (unit-owners/Owners). The owner signs in and sees only those units
 *  (unit-owners/MyUnits). An owner can hold whole unit types. */
import { useState } from "react"

import { PageTitle } from "../components/ui/page-title"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { useLocale } from "../lib/money"
import { Segments } from "./recreation/shared"
import { MyUnits } from "./unit-owners/MyUnits"
import { Owners } from "./unit-owners/Owners"

const ADMIN = ["Hotel Admin", "System Manager", "Administrator"]

export default function UnitOwners() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const { roles } = useAuth()
  const admin = roles.some((r) => ADMIN.includes(r))
  const mine = roles.includes("Owner")
  const [tab, setTab] = useState<"desk" | "portal">("desk")

  return (
    <>
      <PageTitle>{t("Unit owners")}</PageTitle>
      <div className="@container space-y-4">
        {admin && mine ? (
          <div className="flex">
            <Segments value={tab} onChange={setTab} options={[["desk", t("Owners")], ["portal", t("My units")]]} />
          </div>
        ) : null}
        {admin && tab === "desk" ? <Owners /> : <MyUnits />}
      </div>
    </>
  )
}
