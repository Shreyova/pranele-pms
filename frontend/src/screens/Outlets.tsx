import { MENU_WRITE_ROLES } from "../components/DishRecipe"
import { outletsLook } from "../components/outletsLook"
import { ResourceScreen } from "../components/ResourceScreen"
import { useAuth } from "../lib/auth"
import { outletsConfig } from "./configs"

/** Restaurants, bars and other points of sale. Front Desk reads them only. */
export default function Outlets() {
  const { allowed } = useAuth()
  const canEdit = allowed("POS Outlet", "write", MENU_WRITE_ROLES)
  return <ResourceScreen config={{ ...outletsConfig, allowCreate: canEdit }} look={outletsLook} readOnly={!canEdit} />
}
