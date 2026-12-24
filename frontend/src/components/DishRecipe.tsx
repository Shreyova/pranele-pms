/*  What one dish is made from, in the dish's own form: its ingredient lines, what
    a portion costs and what is left of the price. The lines are saved with the
    rest of the form. An item that tracks its own stock has a fixed recipe of one. */

import { useCallback, useEffect, useState } from "react"
import { Plus, X } from "lucide-react"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { t as translate, useUILanguage } from "../lib/i18n"
import { cur } from "../lib/money"
import { fmtCost, recipeTotals, type CostIngredient } from "../lib/recipeCost"
import { serverError } from "../lib/resource"
import { cn } from "../lib/utils"
import { TrackStockForm, TrackedStock } from "./TrackStock"
import { Button } from "./ui/button"

interface Line { name?: string; ingredient: string; qty: number | string; note?: string | null }
interface Part extends CostIngredient { uom: string; is_active: 0 | 1 }
interface Saved {
  recipe: { ingredient: string; ingredient_name?: string; uom?: string; qty: number; qty_on_hand?: number | null }[]
  /** the menu price before tax and charges, only for people who see costs */
  price?: number
  stock_ingredient?: string | null
  stock_name?: string
  stock_uom?: string
  stock_on_hand?: number
}

export const MENU_WRITE_ROLES = ["Finance", "F&B Manager", "Hotel Admin", "System Manager", "Administrator"]
const box = "rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"

export default function DishRecipe({ value, onChange, draft, recordName, readOnly }: {
  /** the form's `recipe` rows; undefined until the record has loaded */
  value: unknown
  onChange: (lines: Line[]) => void
  draft: Record<string, unknown>
  /** the saved dish; none for a new one */
  recordName?: string
  readOnly?: boolean
}) {
  useUILanguage()
  const { allowed } = useAuth()
  const canTrack = !readOnly && allowed("Menu Item", "edit_menu", MENU_WRITE_ROLES)
    && allowed("Ingredient", "manage_stock", MENU_WRITE_ROLES)
  // null: this user may not see the ingredients, so the lines are shown as text
  const [parts, setParts] = useState<Part[] | null>([])
  const [saved, setSaved] = useState<Saved | null>(null)
  // the menu price the saved figures were worked out at
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [tracking, setTracking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadParts = useCallback(() => {
    // inactive ones too: a recipe may still hold one, and it still costs
    call<Part[]>("kamra.inventory.ingredients", { property: getCurrentProperty(), active_only: 0 })
      .then(setParts).catch(() => setParts(null))
  }, [])
  const loadSaved = useCallback(async () => {
    if (!recordName) return null
    try {
      const r = await call<Saved>("kamra.inventory.menu_recipe", { menu_item: recordName })
      setSaved(r)
      setError(null)
      return r
    } catch (e) {
      setError(serverError(e))
      return null
    }
  }, [recordName])
  useEffect(() => { loadParts(); void loadSaved() }, [loadParts, loadSaved])

  const ready = Array.isArray(value)
  useEffect(() => {
    if (ready && savedAt === null) setSavedAt(Number(draft.price ?? 0))
  }, [ready, savedAt, draft.price])

  // tracking is stored straight away, so the form takes over the recipe it left
  const tracked = () => {
    setTracking(false)
    loadParts()
    void loadSaved().then((r) => r && onChange(r.recipe.map(({ ingredient, qty }) => ({ ingredient, qty }))))
  }

  const lines = (ready ? value : []) as Line[]
  if (recordName && !ready && !error) return <p className="text-sm text-zinc-500">{translate("Loading…")}</p>

  if (saved?.stock_ingredient && recordName) {
    return (
      <TrackedStock menuItem={recordName} name={saved.stock_name ?? ""} uom={saved.stock_uom ?? ""}
        onHand={saved.stock_on_hand ?? 0} canChange={canTrack} onDone={tracked} />
    )
  }

  const edit = (i: number, change: Partial<Line>) =>
    onChange(lines.map((line, n) => (n === i ? { ...line, ...change } : line)))
  const savedLine = (id: string) => saved?.recipe.find((r) => r.ingredient === id)
  const fixed = readOnly || !parts

  // the price typed in the form, taken down by the same share as the saved one
  const typed = Number(draft.price ?? 0)
  const price = saved?.price === undefined || savedAt === null ? null
    : typed === savedAt ? saved.price : savedAt > 0 ? (typed * saved.price) / savedAt : null
  const totals = parts && (!recordName || saved?.price !== undefined)
    ? recipeTotals(lines, parts, price ?? 0, (part, made) => translate("{part} (in {made})", { part, made }))
    : null
  // an item can take its own stock while it has no recipe, or one that is just 1 x something
  const only = saved?.recipe.length === 1 && Number(saved.recipe[0].qty) === 1 ? saved.recipe[0].ingredient : null
  const canStart = canTrack && !!parts && !!saved && (saved.recipe.length === 0 || !!only)

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm text-rose-700">{translate(error)}</p>}
      {lines.length === 0 ? (
        <p className="text-sm text-zinc-500">{translate("No recipe")}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {lines.map((line, i) => {
            const part = parts?.find((p) => p.name === line.ingredient)
            const was = savedLine(line.ingredient)
            const name = part?.ingredient_name ?? was?.ingredient_name ?? line.ingredient
            const unit = part?.uom ?? was?.uom ?? ""
            const cost = totals?.lines[i]
            const left = was?.qty_on_hand
            return (
              <li key={line.name ?? i} className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-zinc-100 pb-2">
                {fixed ? <span className="min-w-0 flex-1 basis-40 text-zinc-800">{name}</span> : (
                  <select className={cn(box, "min-w-0 flex-1 basis-40")} value={line.ingredient} aria-label={translate("Ingredient")}
                    onChange={(e) => edit(i, { ingredient: e.target.value })}>
                    <option value="">{translate("Pick an ingredient…")}</option>
                    {(parts ?? []).filter((p) => p.is_active || p.name === line.ingredient)
                      .map((p) => <option key={p.name} value={p.name}>{p.ingredient_name}</option>)}
                  </select>
                )}
                {fixed ? <span className="tabular-nums">{line.qty}</span> : (
                  <input type="number" min="0" step="any" inputMode="decimal" className={cn(box, "w-24 tabular-nums")}
                    aria-label={line.ingredient ? `${name} · ${translate("Quantity")}` : translate("Quantity")}
                    value={line.qty} onChange={(e) => edit(i, { qty: e.target.value })} />
                )}
                <span className="w-9 truncate text-zinc-500">{unit}</span>
                <span className={cn("w-32 text-xs max-sm:flex-1 tabular-nums", left != null && left < 0 ? "text-rose-700" : "text-zinc-500")}>
                  {left == null ? null : `${translate("On hand")} ${Math.round(left * 1000) / 1000}`}
                </span>
                {totals && (
                  <span className="w-20 text-end tabular-nums text-zinc-700">
                    {cost != null ? fmtCost(cost)
                      : part && Number(line.qty) > 0 ? <span className="text-xs text-amber-700 dark:text-amber-300">{translate("no cost")}</span> : null}
                  </span>
                )}
                {!fixed && (
                  <button type="button" aria-label={translate("Remove line")}
                    onClick={() => onChange(lines.filter((_, n) => n !== i))}
                    className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-rose-700">
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {!fixed && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onChange([...lines, { ingredient: "", qty: "" }])}>
            <Plus className="size-4" aria-hidden />{translate("Add ingredient")}
          </Button>
          {canStart && !tracking && (
            <Button type="button" variant="outline" onClick={() => setTracking(true)}>
              {translate("Track this item's own stock")}
            </Button>
          )}
        </div>
      )}
      {canStart && tracking && recordName && (
        <TrackStockForm menuItem={recordName} itemName={String(draft.item_name ?? "")}
          ingredients={(parts ?? []).filter((x) => x.is_active || x.name === only)} adopt={only}
          onDone={tracked} onClose={() => setTracking(false)} />
      )}

      {totals && lines.length > 0 && (
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-lg bg-zinc-50 px-4 py-3 text-sm tabular-nums">
          <dt className="text-zinc-600">{translate("Cost per portion")}</dt>
          <dd className="text-end font-semibold text-zinc-900">
            {totals.cost === null ? "-" : `${cur()}${fmtCost(totals.cost)}`}
          </dd>
          {price !== null && (
            <>
              <dt className="text-zinc-600">{translate("Menu price")}{" "}
                <span className="text-xs text-zinc-500">{translate("before tax and service charge")}</span>
              </dt>
              <dd className="text-end text-zinc-900">{`${cur()}${fmtCost(price)}`}</dd>
              <dt className="text-zinc-600">{translate("Margin")}</dt>
              <dd className={cn("text-end font-semibold",
                totals.margin !== null && totals.margin < 0 ? "text-rose-700" : "text-zinc-900")}>
                {totals.margin === null ? "-"
                  : `${cur()}${fmtCost(totals.margin)}${totals.pct === null ? "" : ` · ${totals.pct.toFixed(1)}%`}`}
              </dd>
            </>
          )}
          {totals.missing.length > 0 && (
            <dd className="col-span-2 mt-1 text-xs text-amber-700 dark:text-amber-300">
              {translate("Add a cost for: {names}", { names: totals.missing.join(", ") })}
            </dd>
          )}
        </dl>
      )}
    </div>
  )
}
