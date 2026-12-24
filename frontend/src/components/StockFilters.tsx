import { Search } from "lucide-react"

import { useT } from "../lib/i18n"

/** What both kitchen stock lists are narrowed by; "" is all. */
export interface StockFilter { search: string; category: string; uom: string }
export const NO_FILTER: StockFilter = { search: "", category: "", uom: "" }

type Row = { ingredient_name: string; category: string | null; uom: string }

export const filterBox = "min-h-9 max-w-[14rem] rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"

export function matches(r: Row, f: StockFilter): boolean {
  return (!f.category || r.category === f.category) && (!f.uom || r.uom === f.uom)
    && (r.ingredient_name || "").toLowerCase().includes(f.search.trim().toLowerCase())
}

/** Ingredient, category and unit, offering what the list holds. */
export default function StockFilters({ rows, value, onChange }: {
  rows: Row[]
  value: StockFilter
  onChange: (f: StockFilter) => void
}) {
  const { t } = useT()
  // a choice this list does not hold stays in view, so it can be cleared
  const options = (of: (r: Row) => string | null, chosen: string) =>
    [...new Set([...rows.map(of), chosen].filter((x): x is string => !!x))].sort()
  return (
    <>
      <div className="relative w-52 max-w-full">
        <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-zinc-400" aria-hidden />
        <input value={value.search} onChange={(e) => onChange({ ...value, search: e.target.value })}
          placeholder={t("Ingredient")} aria-label={t("Ingredient")}
          className="min-h-9 w-full rounded-lg border border-zinc-300 bg-white py-1.5 pe-3 ps-8 text-sm" />
      </div>
      <select className={filterBox} aria-label={t("Category")} value={value.category}
        onChange={(e) => onChange({ ...value, category: e.target.value })}>
        <option value="">{t("All categories")}</option>
        {options((r) => r.category, value.category).map((c) => <option key={c} value={c}>{t(c)}</option>)}
      </select>
      <select className={filterBox} aria-label={t("Unit")} value={value.uom}
        onChange={(e) => onChange({ ...value, uom: e.target.value })}>
        <option value="">{t("All units")}</option>
        {options((r) => r.uom, value.uom).map((u) => <option key={u} value={u}>{u}</option>)}
      </select>
    </>
  )
}
