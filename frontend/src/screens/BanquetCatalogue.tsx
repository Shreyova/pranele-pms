/*  What the property sells at a function.

    Menu packages are priced per plate and carry their courses, so the event
    order can print what the kitchen actually cooks. Services are everything
    else - the LED wall, the DJ, the podium, the stage, the decor, the bar -
    priced per event, hour, day, pax or unit. Dishes are the buy side: each
    costs the sum of its recipe, from the restaurant's ingredient master.

    A service's `chargeable` flag is the default, not the rule: the podium
    and the house mics are usually free, and any function can override it
    either way. Free items still print on the event order and the pack
    list, because someone still has to carry them. */

import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Calculator, Search, Trash2 } from "lucide-react"

import {
  banquet,
  type BanquetCatalogue as Cat,
  type BanquetDish,
  type BanquetMenu,
  type BanquetService,
} from "../lib/api"
import { InfoTip } from "../components/InfoTip"
import { VegMark } from "../components/VegMark"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { PrimaryAction } from "../components/ui/row-selection"
import { useAuth } from "../lib/auth"
import { t as translate, tn, useUILanguage } from "../lib/i18n"
import { sellsAlcohol, taxLabel, useLocale } from "../lib/money"
import { pushDone } from "../lib/notifications"
import { serverError } from "../lib/resource"
import { cn } from "../lib/utils"
import { DISH_COURSES, DishSheet, MenuSheet, ServiceSheet } from "./banquet/catalogueSheets"
import { Empty, ErrorNote, inputCls, inr, PackagePrice } from "./banquet/shared"

const EDIT_ROLES = [
  "Front Desk",
  "Revenue Manager",
  "Finance",
  "Hotel Admin",
  "System Manager",
  "Administrator",
]

const TABS = [
  ["menus", "Menus", "The menus and services every quote is built from."],
  ["services", "Services", "Everything that isn't food: AV, decor, entertainment, furniture, staffing, bar."],
  ["dishes", "Dishes", "Recomputes every dish as the sum of its recipe: each ingredient's quantity per portion times that ingredient's current cost per unit."],
  ["packages", "Packages & templates", "Build the lines on a function sheet, then use Save for reuse on its Quote step. Save again under the same name to change one."],
] as const
type Tab = (typeof TABS)[number][0]

const NEW = [["menus", "New menu"], ["services", "New service"], ["dishes", "New dish"]] as const

type Draft =
  | { kind: "menu"; of: Partial<BanquetMenu> }
  | { kind: "service"; of: Partial<BanquetService> }
  | { kind: "dish"; of: Partial<BanquetDish> }

const blank: Record<Exclude<Tab, "packages">, () => Draft> = {
  menus: () => ({ kind: "menu", of: {
    menu_name: "", meal_period: "Dinner", food_type: "Veg", service_style: "Buffet",
    rate_per_pax: 0, gst_rate: 5, courses: [],
  } }),
  services: () => ({ kind: "service", of: {
    item_name: "", category: "Audio Visual", uom: "Per Event", rate: 0, gst_rate: 18,
    chargeable: 1, on_pack_list: 1, is_alcohol: 0,
  } }),
  dishes: () => ({ kind: "dish", of: {
    dish_name: "", course_type: "Main Course", food_type: "Veg", kitchen: "Main Kitchen",
    portion_per_pax: 1, recipe: [],
  } }),
}

const HEAD = "border-b border-zinc-200 text-xs text-zinc-500 [&>th]:px-2 [&>th]:py-2.5 [&>th]:text-start [&>th]:font-medium"
const ROW = "[&>td]:px-2 [&>td]:py-2"
const WIDE = "hidden whitespace-nowrap @[45rem]:table-cell"

export default function BanquetCatalogue() {
  useUILanguage()
  useLocale()
  const { allowed } = useAuth()
  const canEdit = allowed("Banquet Menu", "edit_catalogue", EDIT_ROLES)
  // editing is the desk's; deleting is a manager's
  const canDelete = allowed("Banquet Menu", "delete_catalogue", ["Finance", "Hotel Admin", "System Manager", "Administrator"])
  const canSell = allowed("Venue Booking", "manage_functions", ["Front Desk", "Revenue Manager", "Kamra Agent", "Hotel Admin", "System Manager", "Administrator"])
  const [cat, setCat] = useState<Cat | null>(null)
  const [dishes, setDishes] = useState<BanquetDish[] | null>(null)
  const [tab, setTab] = useState<Tab>("menus")
  const [query, setQuery] = useState("")
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)

  const load = useCallback(() => {
    Promise.all([banquet.catalogue().then(setCat), banquet.dishes().then(setDishes)])
      .then(() => setLoadError(null))
      .catch((e) => setLoadError(serverError(e)))
  }, [])
  useEffect(load, [load])

  /** Runs one change. The form closes only when the server took it. */
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setError(null)
    try {
      await work()
      setDraft(null)
      pushDone(done)
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }
  const open = (d: Draft) => { setError(null); setDraft(d) }
  const save = (work: (payload: Record<string, unknown>) => Promise<unknown>) =>
    (payload: Record<string, unknown>) => void act(() => work(payload), translate("Saved"))
  const remove = (name: string, work: () => Promise<unknown>) => {
    if (window.confirm(translate("Delete {name}?", { name }))) void act(work, translate("Deleted"))
  }
  const sheet = { busy, error, onClose: () => { setError(null); setDraft(null) } }

  const has = (...words: (string | null | undefined)[]) =>
    words.join(" ").toLowerCase().includes(query.trim().toLowerCase())
  const menus = (cat?.menus ?? []).filter((m) => has(m.menu_name, m.menu_code, translate(m.meal_period), m.cuisine))
  const services = (cat?.services ?? []).filter((s) => has(s.item_name, s.category, translate(s.category)))
  const shownDishes = (dishes ?? []).filter((d) => has(d.dish_name, d.course_type, d.kitchen, d.allergens))
  const packages = (cat?.packages ?? []).filter((p) => has(p.package_name))
  const templates = (cat?.templates ?? []).filter((x) => has(x.template_name, x.event_type))
  const count: Record<Tab, number | undefined> = {
    menus: cat?.menus.length,
    services: cat?.services.length,
    dishes: dishes?.length,
    packages: cat ? cat.packages.length + cat.templates.length : undefined,
  }
  const [, , about] = TABS.find(([id]) => id === tab)!
  const waiting = tab === "dishes" ? !dishes : !cat
  /** What an empty tab says: still loading, nothing found, or nothing yet. */
  const nothing = (none: string) => (
    <Empty>{waiting ? (loadError ? "" : translate("Loading…")) : query.trim() ? translate("Nothing matches.") : none}</Empty>
  )

  return (
    <div className="space-y-4">
      <PageTitle>{translate("Banquet catalogue")}</PageTitle>
      {canEdit && (
        <PrimaryAction selected={[]} onClear={() => {}} actions={[]} topBar
          add={{ label: translate("New"), choices: NEW.map(([id, label]) => ({
            label: translate(label),
            // on its own tab, so what was added shows once the form closes
            onClick: () => { setTab(id); open(blank[id]()) },
          })) }} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full overflow-x-auto rounded-xl bg-zinc-100 p-1">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setError(null); setTab(id) }}
              className={cn("h-8 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition",
                tab === id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
              {translate(label)} {count[id] !== undefined && <span className="tabular-nums">({count[id]})</span>}
            </button>
          ))}
        </div>
        <div className="flex flex-1 items-center gap-3 max-sm:basis-full">
          <InfoTip className="ms-1 max-sm:order-2" key={tab}>{translate(about)}</InfoTip>
          <div className="relative flex-1 sm:ms-auto sm:max-w-56">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" aria-hidden />
            <input className={inputCls + " ps-8!"} placeholder={translate("Search…")} aria-label={translate("Search…")}
              value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
      </div>

      {loadError && <LoadFailedBanner error={loadError} onRetry={load} />}
      {!draft && <ErrorNote error={error} />}

      {tab === "menus" && (menus.length === 0
        ? nothing(translate("No menu packages yet - add the ones you actually sell."))
        : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {menus.map((m) => (
              <MenuCard key={m.name} m={m} onEdit={canEdit ? () => open({ kind: "menu", of: m }) : undefined} />
            ))}
          </ul>
        ))}

      {tab === "services" && (services.length === 0
        ? nothing(translate("Nothing here yet - projectors, LED walls, DJ, podium, stage, decor, bar."))
        : <ServiceList services={services} onEdit={canEdit ? (s) => open({ kind: "service", of: s }) : undefined} />)}

      {tab === "dishes" && (
        <DishLibrary
          dishes={shownDishes}
          all={dishes ?? []}
          canEdit={canEdit}
          busy={busy}
          onChanged={load}
          onEdit={canEdit ? (d) => open({ kind: "dish", of: d }) : undefined}
          empty={nothing(translate("No dishes yet. Add them here, give each one a recipe, and every menu built from them knows what it costs to serve."))}
        />
      )}

      {tab === "packages" && (
        <div className="space-y-6">
          <section>
            <h2 className="mb-1 text-sm font-semibold text-zinc-900">{translate("Catering packages")}</h2>
            {packages.length === 0 ? nothing(translate("No packages yet.")) : (
              <ul className="divide-y divide-zinc-100 border-y border-zinc-200">
                {packages.map((p) => (
                  <li key={p.name} className="flex items-center gap-3 px-2 py-2 text-sm">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="min-w-0 flex-1 max-sm:basis-full">
                        <p className="font-medium text-zinc-900">{p.package_name}</p>
                        <p className="text-xs text-zinc-500">{p.lines.map((l) => l.item_name).join(" · ")}</p>
                      </div>
                      <PackagePrice p={p} />
                    </div>
                    {canDelete && (
                      <DeleteButton name={p.package_name} busy={busy}
                        onClick={() => remove(p.package_name, () => banquet.deletePackage(p.name))} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-1 text-sm font-semibold text-zinc-900">{translate("Event templates")}</h2>
            {templates.length === 0 ? nothing(translate("No templates yet.")) : (
              <ul className="divide-y divide-zinc-100 border-y border-zinc-200">
                {templates.map((x) => (
                  <li key={x.name} className="flex items-center gap-3 px-2 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-zinc-900">{x.template_name}</p>
                      <p className="text-xs text-zinc-500">
                        {[
                          x.event_type && translate(x.event_type),
                          x.setup.attendees && translate("{pax} pax", { pax: String(x.setup.attendees) }),
                          tn(x.lines, "{n} line", "{n} lines"),
                          tn(x.tasks, "{n} task", "{n} tasks"),
                        ].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {canSell && (
                      <DeleteButton name={x.template_name} busy={busy}
                        onClick={() => remove(x.template_name, () => banquet.deleteTemplate(x.name))} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {draft?.kind === "menu" && (
        <MenuSheet {...sheet} draft={draft.of} onSave={save(banquet.saveMenu)}
          onDelete={canDelete && draft.of.name
            ? () => remove(draft.of.menu_name ?? "", () => banquet.deleteMenu(draft.of.name!)) : undefined} />
      )}
      {draft?.kind === "service" && (
        <ServiceSheet {...sheet} draft={draft.of} onSave={save(banquet.saveService)}
          onDelete={canDelete && draft.of.name
            ? () => remove(draft.of.item_name ?? "", () => banquet.deleteService(draft.of.name!)) : undefined} />
      )}
      {draft?.kind === "dish" && (
        <DishSheet {...sheet} draft={draft.of} onSave={save(banquet.saveDish)}
          onDelete={canDelete && draft.of.name
            ? () => remove(draft.of.dish_name ?? "", () => banquet.deleteDish(draft.of.name!)) : undefined} />
      )}
    </div>
  )
}

const DeleteButton = ({ name, busy, onClick }: { name: string; busy: boolean; onClick: () => void }) => (
  <button type="button" disabled={busy} onClick={onClick} aria-label={translate("Delete {v0}", { v0: name })}
    className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-rose-700">
    <Trash2 className="size-4" aria-hidden />
  </button>
)

/** The record's name in a row: a button for someone who may edit it. */
const Name = ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => onClick ? (
  <button type="button" className="text-start font-medium text-zinc-900"
    onClick={(e) => { e.stopPropagation(); onClick() }}>{children}</button>
) : <span className="font-medium text-zinc-900">{children}</span>

function MenuCard({ m, onEdit }: { m: BanquetMenu; onEdit?: () => void }) {
  return (
    <li className="flex flex-col rounded-xl border border-zinc-200 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-zinc-900">
            {m.menu_name}
            {m.menu_code && <span className="ms-2 text-xs font-normal text-zinc-500">{m.menu_code}</span>}
          </h2>
          <p className="text-xs text-zinc-500">
            {translate(m.meal_period)} · {translate(m.food_type)} · {translate(m.service_style)}
            {m.cuisine ? ` · ${m.cuisine}` : ""}
            {m.min_pax ? translate(" · min {v0} pax", { v0: String(m.min_pax) }) : ""}
          </p>
        </div>
        <div className="shrink-0 text-end">
          <p className="font-medium tabular-nums text-zinc-900">
            {inr(m.rate_per_pax)}<span className="text-xs font-normal text-zinc-500">{translate("/pax")}</span>
          </p>
          <p className="text-xs text-zinc-500">
            {taxLabel()} {m.gst_rate}%{m.rates_include_tax ? ` · ${translate("incl.")}` : ""}
          </p>
        </div>
      </div>
      {m.courses.length > 0 && (
        <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 text-sm">
          {m.courses.map((c) => (
            <div key={c.name} className="contents">
              <dt className="text-zinc-500">{translate(c.course)}</dt>
              <dd className="text-zinc-700">{c.dishes}</dd>
            </div>
          ))}
        </dl>
      )}
      {onEdit && (
        <div className="mt-auto flex justify-end pt-3">
          <Button variant="outline" onClick={onEdit} aria-label={translate("Edit {v0}", { v0: m.menu_name })}>
            {translate("Edit")}
          </Button>
        </div>
      )}
    </li>
  )
}

/** Charged or given free, and what else the desk must know of it. */
const ServiceMarks = ({ s }: { s: BanquetService }) => (
  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
    <Badge tone={s.chargeable ? "zinc" : "green"}>{translate(s.chargeable ? "Chargeable" : "Complimentary")}</Badge>
    {s.is_alcohol && sellsAlcohol()
      ? <span className="text-xs text-amber-700 dark:text-amber-300">{translate("alcohol")}</span> : null}
    {s.on_pack_list ? <span className="text-xs text-zinc-500">{translate("packed")}</span> : null}
  </span>
)

function ServiceList({ services, onEdit }: { services: BanquetService[]; onEdit?: (s: BanquetService) => void }) {
  return (
    <div className="@container overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className={HEAD}>
            <th>{translate("Item")}</th>
            <th className={WIDE}>{translate("Category")}</th>
            <th className={WIDE}>{translate("Charged")}</th>
            <th className="text-end!">{translate("Rate")}</th>
            <th className={cn("text-end!", WIDE)}>{taxLabel()}</th>
            <th className={cn("ps-6!", WIDE)}>{translate("By default")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {services.map((s) => (
            <tr key={s.name} onClick={onEdit && (() => onEdit(s))} className={cn(ROW, onEdit && "cursor-pointer hover:bg-zinc-50")}>
              <td>
                <Name onClick={onEdit && (() => onEdit(s))}>{s.item_name}</Name>
                {s.description && <p className="text-xs text-zinc-500">{s.description}</p>}
                <div className="mt-1 @[45rem]:hidden"><ServiceMarks s={s} /></div>
              </td>
              <td className={cn("text-zinc-600", WIDE)}>{translate(s.category)}</td>
              <td className={cn("text-zinc-600", WIDE)}>{translate(s.uom)}</td>
              <td className="whitespace-nowrap text-end tabular-nums text-zinc-900">{inr(s.rate)}</td>
              <td className={cn("text-end tabular-nums text-zinc-600", WIDE)}>
                {s.gst_rate}%{s.rates_include_tax ? ` (${translate("incl.")})` : ""}
              </td>
              <td className={cn("ps-6!", WIDE)}>
                <ServiceMarks s={s} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The buy side. A dish with no recipe is free, and so is the margin it
 *  reports - which is exactly how a banquet ends up losing money on paper
 *  it thought it made. Recipes here cost from the same ingredient master
 *  the restaurant uses, so one price change moves both kitchens. */
function DishLibrary({ dishes, all, canEdit, busy, onChanged, onEdit, empty }: {
  /** what the search leaves */
  dishes: BanquetDish[]
  all: BanquetDish[]
  canEdit: boolean
  busy: boolean
  onChanged: () => void
  onEdit?: (d: BanquetDish) => void
  empty: ReactNode
}) {
  useUILanguage()
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const uncosted = all.filter((d) => !d.recipe.length).length
  const courses = [...new Set([...DISH_COURSES, ...dishes.map((d) => d.course_type)])]
    .map((course) => ({ course, rows: dishes.filter((d) => d.course_type === course) }))
    .filter((g) => g.rows.length)

  async function recost() {
    setWorking(true)
    setError(null)
    try {
      const out = await banquet.recostDishes()
      pushDone(out.recosted
        ? tn(out.recosted, "{n} dish re-costed.", "{n} dishes re-costed.")
        : translate("Every dish already matches today's prices."))
      onChanged()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="space-y-3">
      <ErrorNote error={error} />
      {all.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-amber-700 dark:text-amber-300">
            {uncosted > 0 && tn(uncosted, "{n} dish with no recipe, so it costs nothing", "{n} dishes with no recipe, so they cost nothing")}
          </p>
          {canEdit && (
            <Button variant="outline" disabled={busy || working} onClick={recost}>
              <Calculator className="size-4" aria-hidden />{translate("Re-cost from today's ingredient prices")}
            </Button>
          )}
        </div>
      )}
      {dishes.length === 0 ? empty : (
        <div className="@container overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={HEAD}>
                <th>{translate("Dish name")}</th>
                <th className={WIDE}>{translate("Kitchen")}</th>
                <th className={cn("text-end!", WIDE)}>{translate("Portions per head")}</th>
                <th className={cn("ps-6!", WIDE)}>{translate("Recipe")}</th>
                <th className="text-end!">{translate("Cost per portion")}</th>
              </tr>
            </thead>
            {courses.map(({ course, rows }) => (
              <tbody key={course} className="divide-y divide-zinc-100">
                <tr>
                  <th colSpan={5} scope="rowgroup" className="px-2 pb-1.5 pt-5 text-start text-sm font-semibold text-zinc-900">
                    {translate(course)}
                  </th>
                </tr>
                {rows.map((d) => (
                  <tr key={d.name} onClick={onEdit && (() => onEdit(d))} className={cn(ROW, onEdit && "cursor-pointer hover:bg-zinc-50")}>
                    <td>
                      <div className="flex gap-2.5">
                        <VegMark veg={d.food_type !== "Non-Veg"} egg={d.food_type === "Egg"} />
                        <div className="min-w-0">
                          <Name onClick={onEdit && (() => onEdit(d))}>{d.dish_name}</Name>
                          {["Jain", "Vegan"].includes(d.food_type) && <span className="ms-2 text-xs text-zinc-500">{translate(d.food_type)}</span>}
                          <p className="text-xs text-zinc-500 @[45rem]:hidden">
                            {translate(d.kitchen)}{d.allergens ? ` · ${d.allergens}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className={cn("text-zinc-600", WIDE)}>{translate(d.kitchen)}{d.allergens ? ` · ${d.allergens}` : ""}</td>
                    <td className={cn("text-end tabular-nums text-zinc-600", WIDE)}>{d.portion_per_pax}</td>
                    <td className={cn("ps-6! text-zinc-600", WIDE)}>
                      {d.recipe.length ? tn(d.recipe.length, "{n} ingredient", "{n} ingredients") : "-"}
                    </td>
                    <td className="whitespace-nowrap text-end tabular-nums text-zinc-900">
                      {d.cost_per_portion ? inr(d.cost_per_portion) : (
                        <span className="text-xs text-amber-700 dark:text-amber-300">
                          {translate(d.recipe.length ? "no cost" : "no recipe")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  )
}
