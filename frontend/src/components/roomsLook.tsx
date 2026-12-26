import ActiveStatus from "./ActiveStatus"
import { card, named, num, plain } from "./ratesLook"
import type { ListLook } from "./ResourceScreen"
import { t } from "../lib/i18n"

/** The floors, drawn like All bookings, with the columns the list always had. */
export const floorsLook: ListLook = {
  nameField: "floor_name",
  fields: [],
  cells: [
    named("floor_name", "Floor"),
    plain("sort_order", "Floor order", (row) => num(row.sort_order)),
    plain("disabled", "Status", (row) => <ActiveStatus disabled={row.disabled} />),
  ],
  phone: (row, shows) => card(String(row.floor_name ?? row.name), shows("disabled") && <ActiveStatus disabled={row.disabled} />, [
    shows("sort_order") && `${t("Floor order")} ${num(row.sort_order)}`,
  ]),
}
