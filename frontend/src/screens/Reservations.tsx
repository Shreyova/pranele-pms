import { useNavigate, useOutletContext } from "react-router-dom"
import { Printer } from "lucide-react"
import type { ShellContext } from "../AppShell"
import { ResourceScreen } from "../components/ResourceScreen"
import { bookingsLook } from "../components/bookingsLook"
import { Button } from "../components/ui/button"
import { useT } from "../lib/i18n"
import type { Row } from "../lib/resource"
import { reservationsConfig } from "./configs"

/** All bookings, each opening in the side panel. Registration cards print
 *  for the rows in view, or for the ticked ones from Actions. New bookings
 *  come from the top bar's New booking. */
export default function Reservations() {
  const { t } = useT()
  const navigate = useNavigate()
  const { openDetails, detailsFor, refreshKey, mode } = useOutletContext<ShellContext>()
  const print = (rows: Row[]) =>
    navigate(`/grc/print?names=${rows.map((r) => encodeURIComponent(r.name)).join(",")}`)
  const label = t("Print registration cards")
  return (
    <ResourceScreen
      config={reservationsConfig}
      look={bookingsLook}
      onOpen={openDetails}
      openRow={detailsFor}
      refreshKey={refreshKey}
      rental={mode === "rental"}
      viewActions={(rows) => (
        <Button variant="outline" disabled={!rows.length} onClick={() => print(rows)}>
          <Printer className="size-4" aria-hidden />
          {label}
        </Button>
      )}
      bulkActions={[{ key: "print-grc", label, icon: <Printer className="size-4" aria-hidden />, run: print }]}
    />
  )
}
