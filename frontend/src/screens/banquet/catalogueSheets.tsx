/*  The forms behind the banquet catalogue: a menu package, a service and a
    dish. What the server refuses shows on top and the form stays open with
    what was typed; closing asks first. */

import { useEffect, useState, type ReactNode } from "react"
import { Plus, Trash2, X } from "lucide-react"
import { InfoTip } from "../../components/InfoTip"
import { Button } from "../../components/ui/button"
import { Sheet } from "../../components/ui/sheet"
import {
  getCurrentProperty,
  type BanquetDish,
  type BanquetMenu,
  type BanquetMenuCourse,
  type BanquetService,
  type RecipeRow,
} from "../../lib/api"
import { t as translate, useUILanguage } from "../../lib/i18n"
import { sellsAlcohol, taxLabel } from "../../lib/money"
import { listResource, type Row } from "../../lib/resource"
import {
  CATALOGUE_UOMS,
  ErrorNote,
  Field,
  FOOD_TYPES,
  inputCls,
  inr,
  MEAL_PERIODS,
  Select,
  SERVICE_CATEGORIES,
  SERVICE_STYLES,
} from "./shared"

export const DISH_COURSES = [
  "Welcome Drink",
  "Starters",
  "Soup",
  "Salad",
  "Main Course",
  "Breads",
  "Rice",
  "Accompaniments",
  "Live Counter",
  "Dessert",
  "Beverage",
  "Other",
]
const KITCHENS = [
  "Main Kitchen",
  "Tandoor",
  "Chinese",
  "Continental",
  "Bakery",
  "Cold Kitchen",
  "Live Counter",
  "Outsourced",
]

export interface SheetProps<T> {
  draft: Partial<T>
  busy: boolean
  error: string | null
  onClose: () => void
  onSave: (payload: Record<string, unknown>) => void
  /** left out for a new record, and for someone who may not delete */
  onDelete?: () => void
}

function CatalogueSheet({ title, name, wide, error, busy, typed, save, canSave, onSave, onDelete, onClose, children }: {
  title: string
  /** what Delete names */
  name: string
  wide?: boolean
  error: string | null
  busy: boolean
  typed: boolean
  save: string
  canSave: boolean
  onSave: () => void
  onDelete?: () => void
  onClose: () => void
  children: ReactNode
}) {
  useUILanguage()
  const close = () => { if (!typed || window.confirm(translate("Discard changes?"))) onClose() }
  return (
    <Sheet
      title={title}
      wide={wide}
      onClose={close}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onDelete ? (
            <Button variant="ghost" className="text-rose-700!" disabled={busy} onClick={onDelete}>
              <Trash2 className="size-4" aria-hidden />{translate("Delete {v0}", { v0: name })}
            </Button>
          ) : <span />}
          <div className="ms-auto flex gap-2">
            <Button variant="outline" onClick={close}>{translate("Cancel")}</Button>
            <Button disabled={busy || !canSave} onClick={onSave}>{save}</Button>
          </div>
        </div>
      }
    >
      <div role="alert"><ErrorNote error={error} /></div>
      {children}
    </Sheet>
  )
}

const RemoveLine = ({ label, onClick, className = "" }: { label: string; onClick: () => void; className?: string }) => (
  <button type="button" aria-label={label} onClick={onClick}
    className={"grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-rose-700 " + className}>
    <X className="size-4" aria-hidden />
  </button>
)

const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900">{children}</h3>
)

export function MenuSheet({ draft, busy, error, onClose, onSave, onDelete }: SheetProps<BanquetMenu>) {
  useUILanguage()
  const [m, setM] = useState<Partial<BanquetMenu>>(draft)
  const [startCourses] = useState<Partial<BanquetMenuCourse>[]>(draft.courses ?? [])
  const [courses, setCourses] = useState(startCourses)
  const set = (k: keyof BanquetMenu, v: unknown) => setM((x) => ({ ...x, [k]: v }))
  const editCourse = (i: number, patch: Partial<BanquetMenuCourse>) =>
    setCourses((cs) => cs.map((c, x) => (x === i ? { ...c, ...patch } : c)))

  return (
    <CatalogueSheet
      title={draft.name ? translate("Edit menu package") : translate("New menu package")}
      name={draft.menu_name ?? ""}
      wide
      error={error}
      busy={busy}
      typed={m !== draft || courses !== startCourses}
      save={translate("Save menu")}
      canSave={!!(m.menu_name ?? "").trim()}
      onClose={onClose}
      onDelete={onDelete}
      onSave={() =>
        onSave({
          name: draft.name ?? null,
          menu_name: m.menu_name,
          menu_code: m.menu_code ?? null,
          meal_period: m.meal_period,
          food_type: m.food_type,
          service_style: m.service_style,
          cuisine: m.cuisine ?? null,
          rate_per_pax: Number(m.rate_per_pax) || 0,
          min_pax: Number(m.min_pax) || 0,
          gst_rate: Number(m.gst_rate) || 0,
          rates_include_tax: m.rates_include_tax ? 1 : 0,
          inclusions: m.inclusions ?? null,
          exclusions: m.exclusions ?? null,
          courses: courses.filter((c) => (c.course ?? "").trim()),
        })
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={translate("Menu name")} className="sm:col-span-2">
            <input className={inputCls} placeholder={translate("Silver Veg Buffet")}
              value={m.menu_name ?? ""} onChange={(e) => set("menu_name", e.target.value)} />
          </Field>
          <Field label={translate("Code")} hint={translate("Prints on the event order")}>
            <input className={inputCls} placeholder="SVB"
              value={m.menu_code ?? ""} onChange={(e) => set("menu_code", e.target.value)} />
          </Field>
          <Field label={translate("Meal")}>
            <Select value={m.meal_period ?? "Dinner"} onChange={(v) => set("meal_period", v)} options={MEAL_PERIODS} />
          </Field>
          <Field label={translate("Food type")}>
            <Select value={m.food_type ?? "Veg"} onChange={(v) => set("food_type", v)} options={FOOD_TYPES} />
          </Field>
          <Field label={translate("Served as")}>
            <Select value={m.service_style ?? "Buffet"} onChange={(v) => set("service_style", v)} options={SERVICE_STYLES} />
          </Field>
          <Field label={translate("Cuisine")}>
            <input className={inputCls} placeholder={translate("North Indian")}
              value={m.cuisine ?? ""} onChange={(e) => set("cuisine", e.target.value)} />
          </Field>
          <Field label={translate("Rate per pax")}>
            <input type="number" className={inputCls}
              value={m.rate_per_pax ?? 0} onChange={(e) => set("rate_per_pax", e.target.value)} />
          </Field>
          <Field label={translate("Minimum pax")} hint={translate("Below this it still bills for the minimum")}>
            <input type="number" className={inputCls}
              value={m.min_pax ?? 0} onChange={(e) => set("min_pax", e.target.value)} />
          </Field>
          <Field label={translate(`${taxLabel()} %`)}>
            <input type="number" className={inputCls}
              value={m.gst_rate ?? 5} onChange={(e) => set("gst_rate", e.target.value)} />
          </Field>
        </div>

        <Toggle
          checked={Boolean(m.rates_include_tax)}
          onChange={(v) => set("rates_include_tax", v ? 1 : 0)}
          label={translate("Rates include tax")}
          hint={translate("On: the plate price already contains the tax and Kamra backs it out on quotes and bills.")}
        />

        <section className="space-y-3 border-t border-zinc-100 pt-5">
          <Heading>
            {translate("Courses")}
            <InfoTip>{translate("Priced per plate. The courses print on the event order, so the kitchen reads the same sheet the customer signed.")}</InfoTip>
          </Heading>
          {courses.length === 0 ? (
            <p className="text-sm text-zinc-500">{translate("No courses yet - Starters, Main course, Live counter, Desserts.")}</p>
          ) : (
            <ul className="space-y-2">
              {courses.map((c, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 border-b border-zinc-100 pb-2">
                  <input className={inputCls + " sm:w-40!"} placeholder={translate("Starters (Veg)")} aria-label={translate("Course")}
                    value={c.course ?? ""} onChange={(e) => editCourse(i, { course: e.target.value })} />
                  <input className={inputCls + " sm:w-auto! sm:min-w-0 sm:flex-1"} aria-label={translate("Dishes")}
                    placeholder={translate("Paneer tikka, Hara bhara kebab, Corn seekh")}
                    value={c.dishes ?? ""} onChange={(e) => editCourse(i, { dishes: e.target.value })} />
                  <label className="flex items-center gap-1.5 text-sm text-zinc-600" title={translate("0 = all served. N = the guest chooses N.")}>
                    {translate("Pick")}
                    <input type="number" min={0} className={inputCls + " w-16! tabular-nums"}
                      value={c.choice_of ?? 0} onChange={(e) => editCourse(i, { choice_of: Number(e.target.value) })} />
                  </label>
                  <label className="flex min-h-8 items-center gap-1.5 text-sm text-zinc-600">
                    <input type="checkbox" className="size-4 accent-brand-600" checked={Boolean(c.is_live_counter)}
                      onChange={(e) => editCourse(i, { is_live_counter: e.target.checked ? 1 : 0 })} />
                    {translate("Live")}
                  </label>
                  <RemoveLine className="max-sm:ms-auto" label={translate("Remove course")}
                    onClick={() => setCourses((cs) => cs.filter((_, x) => x !== i))} />
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline"
            onClick={() => setCourses((cs) => [...cs, { course: "", dishes: "", choice_of: 0, is_live_counter: 0 }])}>
            <Plus className="size-4" aria-hidden />{translate("Course")}
          </Button>
        </section>

        <div className="grid gap-3 border-t border-zinc-100 pt-5 sm:grid-cols-2">
          <Field label={translate("What the plate price covers")}>
            <textarea rows={2} className={inputCls} placeholder={translate("Crockery, service staff, two soft drinks per head")}
              value={m.inclusions ?? ""} onChange={(e) => set("inclusions", e.target.value)} />
          </Field>
          <Field label={translate("What it doesn't")}>
            <textarea rows={2} className={inputCls} placeholder={translate("Alcohol, live counters, taxes")}
              value={m.exclusions ?? ""} onChange={(e) => set("exclusions", e.target.value)} />
          </Field>
        </div>
      </div>
    </CatalogueSheet>
  )
}

export function ServiceSheet({ draft, busy, error, onClose, onSave, onDelete }: SheetProps<BanquetService>) {
  useUILanguage()
  const [s, setS] = useState<Partial<BanquetService>>(draft)
  const set = (k: keyof BanquetService, v: unknown) => setS((x) => ({ ...x, [k]: v }))

  return (
    <CatalogueSheet
      title={draft.name ? translate("Edit service") : translate("New service")}
      name={draft.item_name ?? ""}
      error={error}
      busy={busy}
      typed={s !== draft}
      save={translate("Save service")}
      canSave={!!(s.item_name ?? "").trim()}
      onClose={onClose}
      onDelete={onDelete}
      onSave={() =>
        onSave({
          name: draft.name ?? null,
          item_name: s.item_name,
          category: s.category,
          uom: s.uom,
          rate: Number(s.rate) || 0,
          gst_rate: Number(s.gst_rate) || 0,
          rates_include_tax: s.rates_include_tax ? 1 : 0,
          chargeable: s.chargeable ? 1 : 0,
          is_alcohol: s.is_alcohol ? 1 : 0,
          on_pack_list: s.on_pack_list ? 1 : 0,
          description: s.description ?? null,
          stock_qty: Math.max(0, Math.floor(Number(s.stock_qty) || 0)),
        })
      }
    >
      <div className="space-y-4">
        <Field label={translate("What is it")}>
          <input className={inputCls} placeholder={translate("LED wall 12×8")}
            value={s.item_name ?? ""} onChange={(e) => set("item_name", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={translate("Category")}>
            <Select value={s.category ?? "Audio Visual"} onChange={(v) => set("category", v)}
              options={SERVICE_CATEGORIES.filter((c) => c !== "Alcohol" || sellsAlcohol())} />
          </Field>
          <Field label={translate("Charged")}>
            <Select value={s.uom ?? "Per Event"} onChange={(v) => set("uom", v)} options={CATALOGUE_UOMS} />
          </Field>
          <Field label={translate("Rate")}>
            <input type="number" className={inputCls}
              value={s.rate ?? 0} onChange={(e) => set("rate", e.target.value)} />
          </Field>
          <Field label={translate(`${taxLabel()} %`)}>
            <input type="number" className={inputCls}
              value={s.gst_rate ?? 18} onChange={(e) => set("gst_rate", e.target.value)} />
          </Field>
        </div>
        <Field label={translate("Units owned")} hint={translate("0 = not counted. Set it and two confirmed functions can't take more than you own at once.")}>
          <input type="number" min={0} className={inputCls}
            value={s.stock_qty ?? 0} onChange={(e) => set("stock_qty", e.target.value)} />
        </Field>
        <Field label={translate("Description")}>
          <textarea rows={2} className={inputCls}
            value={s.description ?? ""} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <div className="space-y-3 border-t border-zinc-100 pt-4">
          <Toggle
            checked={Boolean(s.rates_include_tax)}
            onChange={(v) => set("rates_include_tax", v ? 1 : 0)}
            label={translate("Rates include tax")}
            hint={translate("On: the service rate already contains the tax and Kamra backs it out on quotes and bills.")}
          />
          <Toggle
            checked={Boolean(s.chargeable)}
            onChange={(v) => set("chargeable", v ? 1 : 0)}
            label={translate("Chargeable by default")}
            hint={translate("Off = thrown in as standard. It still prints on the event order and the pack list; any function can override it.")}
          />
          <Toggle
            checked={Boolean(s.on_pack_list)}
            onChange={(v) => set("on_pack_list", v ? 1 : 0)}
            label={translate("Goes on the pack list")}
            hint={translate("A physical thing someone has to carry to the hall.")}
          />
          {sellsAlcohol() && (
            <Toggle
              checked={Boolean(s.is_alcohol)}
              onChange={(v) => set("is_alcohol", v ? 1 : 0)}
              label={translate("Alcohol")}
              hint={translate("Alcohol never goes on a company or group bill - it settles separately.")}
            />
          )}
        </div>
      </div>
    </CatalogueSheet>
  )
}

/** A dish is only worth what its recipe says. The cost adds up line by line as
 *  you type, so a wrong number shows here and not at month end. */
export function DishSheet({ draft, busy, error, onClose, onSave, onDelete }: SheetProps<BanquetDish>) {
  useUILanguage()
  const [d, setD] = useState<Partial<BanquetDish>>(draft)
  const [startRecipe] = useState<(Omit<Partial<RecipeRow>, "qty"> & { qty?: number | string })[]>(draft.recipe ?? [])
  const [recipe, setRecipe] = useState(startRecipe)
  const [ingredients, setIngredients] = useState<Row[] | null>(null)
  const set = (k: keyof BanquetDish, v: unknown) => setD((x) => ({ ...x, [k]: v }))

  useEffect(() => {
    // inactive ones too: a recipe may still hold one, and it still costs
    listResource("Ingredient", {
      fields: ["name", "ingredient_name", "uom", "cost_per_unit", "is_active"],
      filters: [["property", "=", getCurrentProperty()]],
      orderBy: "ingredient_name asc",
      limit: 500,
    })
      .then(setIngredients)
      .catch(() => setIngredients([]))
  }, [])

  const part = (name?: string) => ingredients?.find((i) => i.name === name)
  const priceOf = (name?: string) => Number(part(name)?.cost_per_unit ?? 0)
  const cost = recipe.reduce((sum, r) => sum + Number(r.qty || 0) * priceOf(r.ingredient), 0)
  const editLine = (i: number, patch: (typeof recipe)[number]) =>
    setRecipe((rs) => rs.map((x, n) => (n === i ? { ...x, ...patch } : x)))

  return (
    <CatalogueSheet
      title={draft.name ? translate("Edit {v0}", { v0: String(draft.dish_name) }) : translate("New dish")}
      name={draft.dish_name ?? ""}
      wide
      error={error}
      busy={busy}
      typed={d !== draft || recipe !== startRecipe}
      save={translate("Save dish")}
      canSave={!!(d.dish_name ?? "").trim()}
      onClose={onClose}
      onDelete={onDelete}
      onSave={() =>
        onSave({
          name: draft.name ?? null,
          dish_name: d.dish_name,
          course_type: d.course_type,
          food_type: d.food_type,
          kitchen: d.kitchen,
          portion_per_pax: Number(d.portion_per_pax) || 1,
          allergens: d.allergens ?? null,
          description: d.description ?? null,
          recipe: recipe
            .filter((r) => r.ingredient && Number(r.qty) > 0)
            .map((r) => ({ ingredient: r.ingredient, qty: Number(r.qty), note: r.note ?? null })),
        })
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={translate("Dish name")} className="sm:col-span-2">
            <input className={inputCls} placeholder="Paneer Tikka"
              value={d.dish_name ?? ""} onChange={(e) => set("dish_name", e.target.value)} />
          </Field>
          <Field label={translate("Course")}>
            <Select value={d.course_type ?? "Main Course"} onChange={(v) => set("course_type", v)} options={DISH_COURSES} />
          </Field>
          <Field label={translate("Veg / non-veg")}>
            <Select value={d.food_type ?? "Veg"} onChange={(v) => set("food_type", v)}
              options={["Veg", "Non-Veg", "Jain", "Vegan", "Egg"]} />
          </Field>
          <Field label={translate("Which section cooks it")} hint={translate("Splits the event order")}>
            <Select value={d.kitchen ?? "Main Kitchen"} onChange={(v) => set("kitchen", v)} options={KITCHENS} />
          </Field>
          <Field label={translate("Portions per head")} hint={translate("0.5 means one portion feeds two")}>
            <input type="number" step="0.1" className={inputCls}
              value={d.portion_per_pax ?? 1} onChange={(e) => set("portion_per_pax", e.target.value)} />
          </Field>
          <Field label={translate("Allergens")} className="sm:col-span-2">
            <input className={inputCls} placeholder={translate("Nuts, dairy")}
              value={d.allergens ?? ""} onChange={(e) => set("allergens", e.target.value)} />
          </Field>
        </div>

        <section className="space-y-3 border-t border-zinc-100 pt-5">
          <Heading>
            {translate("Recipe - one portion")}
            <InfoTip>{translate("Quantities are per portion, in each ingredient's own unit.")}</InfoTip>
          </Heading>
          {ingredients === null ? (
            <p className="text-sm text-zinc-500">{translate("Loading…")}</p>
          ) : ingredients.length === 0 ? (
            <p className="text-sm text-amber-700 dark:text-amber-300">{translate("No ingredients on this property yet. Add them under Kitchen Inventory first - a dish can only cost what its ingredients cost.")}</p>
          ) : (
            <>
              {recipe.length === 0 ? (
                <p className="text-sm text-zinc-500">{translate("No recipe yet. Without one the dish costs nothing, and every quote built on it will look more profitable than it is.")}</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {recipe.map((r, i) => {
                    const p = part(r.ingredient)
                    const price = priceOf(r.ingredient)
                    return (
                      <li key={i} className="flex flex-wrap items-center gap-2 border-b border-zinc-100 pb-2">
                        <select className={inputCls + " sm:w-auto! sm:min-w-0 sm:flex-1"} aria-label={translate("Ingredient")}
                          value={r.ingredient ?? ""} onChange={(e) => editLine(i, { ingredient: e.target.value })}>
                          <option value="">{translate("Choose…")}</option>
                          {ingredients.filter((x) => Number(x.is_active) || x.name === r.ingredient).map((x) => (
                            <option key={x.name} value={x.name}>{String(x.ingredient_name)}</option>
                          ))}
                        </select>
                        <input type="number" min="0" step="any" inputMode="decimal" className={inputCls + " w-20! text-end tabular-nums"}
                          aria-label={p ? `${String(p.ingredient_name)} · ${translate("Quantity")}` : translate("Quantity")}
                          value={r.qty ?? ""} onChange={(e) => editLine(i, { qty: e.target.value })} />
                        <span className="min-w-24 flex-1 text-xs tabular-nums text-zinc-500 sm:w-32 sm:flex-none">
                          {p && (price > 0 ? `${inr(price)}/${String(p.uom ?? "")}`
                            : <>{String(p.uom ?? "")} <span className="text-amber-700 dark:text-amber-300">{translate("no cost")}</span></>)}
                        </span>
                        <span className="w-20 text-end tabular-nums text-zinc-900">{inr(Number(r.qty || 0) * price)}</span>
                        <RemoveLine label={translate("Remove ingredient")}
                          onClick={() => setRecipe((rs) => rs.filter((_, n) => n !== i))} />
                      </li>
                    )
                  })}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" onClick={() => setRecipe((rs) => [...rs, { ingredient: "", qty: "" }])}>
                  <Plus className="size-4" aria-hidden />{translate("Ingredient")}
                </Button>
                {recipe.length > 0 && (
                  <p className="text-sm text-zinc-600">
                    {translate("One portion costs")} <b className="ms-2 font-semibold tabular-nums text-zinc-900">{inr(cost)}</b>
                  </p>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </CatalogueSheet>
  )
}

function Toggle({ checked, onChange, label, hint }: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint: string
}) {
  return (
    <label className="flex items-start gap-2">
      <input type="checkbox" className="mt-0.5 size-4 accent-brand-600"
        checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium text-zinc-700">{label}</span>
        <span className="block text-xs text-zinc-500">{hint}</span>
      </span>
    </label>
  )
}
