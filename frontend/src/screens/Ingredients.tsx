import { MENU_WRITE_ROLES } from "../components/DishRecipe"
import { ingredientsLook } from "../components/ingredientsLook"
import { ResourceScreen } from "../components/ResourceScreen"
import { useAuth } from "../lib/auth"
import { ingredientsConfig } from "./configs"

/** The kitchen store cupboard. Front Desk reads it only. */
export default function Ingredients() {
  const { allowed } = useAuth()
  const canEdit = allowed("Ingredient", "write", MENU_WRITE_ROLES)
  return <ResourceScreen config={{ ...ingredientsConfig, allowCreate: canEdit }} look={ingredientsLook} readOnly={!canEdit} />
}
