import type { ListLook } from "./ResourceScreen"
import YesNo from "./YesNo"
import { Badge } from "./ui/badge"
import { t } from "../lib/i18n"
import { cur } from "../lib/money"
import type { Row } from "../lib/resource"
import { fmtUnitCost } from "../lib/stockCost"

const text = (v: unknown) => (v == null ? "" : String(v))
const name = (row: Row) => (
  <span className="inline-flex flex-wrap items-center gap-x-2">
    <span className="font-medium text-zinc-900">{text(row.ingredient_name)}</span>
    {Number(row.is_made) > 0 ? <span className="text-xs text-zinc-500">{t("Made here")}</span> : null}
  </span>
)
const unit = (row: Row) => <Badge>{text(row.uom)}</Badge>
/** One without a cost leaves every dish it is in without one, so it says so. */
const cost = (row: Row) => (Number(row.cost_per_unit) > 0
  ? `${cur()}${fmtUnitCost(row.cost_per_unit)}`
  : <span className="text-xs text-amber-700 dark:text-amber-300">{t("no cost")}</span>)
const active = (row: Row) => <YesNo on={Number(row.is_active) > 0} />

/** Ingredients, drawn like All bookings. */
export const ingredientsLook: ListLook = {
  nameField: "ingredient_name",
  fields: ["is_made"],
  then: "ingredient_name asc",
  cells: [
    { key: "name", label: "Ingredient", fields: ["ingredient_name"], sort: "ingredient_name", className: "w-1/3", render: name },
    { key: "category", label: "Category", fields: ["category"], sort: "category", className: "whitespace-nowrap", tone: "text-zinc-600", render: (row) => t(text(row.category)) || "-" },
    { key: "unit", label: "Unit", fields: ["uom"], sort: "uom", className: "whitespace-nowrap", render: unit },
    { key: "cost", label: "Cost / unit", fields: ["cost_per_unit"], sort: "cost_per_unit", end: true, className: "whitespace-nowrap", tone: "text-zinc-900", render: cost },
    { key: "active", label: "Active", fields: ["is_active"], sort: "is_active", className: "ps-8 whitespace-nowrap", render: active },
  ],
  phone: (row, shows) => (
    <>
      <div className="flex items-start justify-between gap-3">
        {name(row)}
        {shows("cost_per_unit") ? <span className="tabular-nums text-zinc-900">{cost(row)}</span> : null}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-zinc-500">
        {shows("category") && row.category ? <span>{t(text(row.category))}</span> : null}
        {shows("uom") ? unit(row) : null}
        {shows("is_active") && !(Number(row.is_active) > 0) ? <span>{t("Inactive")}</span> : null}
      </div>
    </>
  ),
}
