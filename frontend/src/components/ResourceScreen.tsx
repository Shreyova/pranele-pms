import {
  useCallback,
  useEffect,
  useState,
  Fragment,
  Suspense,
  type ComponentType,
  type ReactNode,
} from "react"
import { useSearchParams } from "react-router-dom"
import { Columns3, Download, Eye, EyeOff, PencilLine, Search, Trash2, Check } from "lucide-react"
import { Sheet } from "./ui/sheet"
import { call, getCurrentProperty } from "../lib/api"
import {
  countResource,
  createResource,
  deleteResource,
  listResource,
  serverError,
  updateResource,
  type Row,
} from "../lib/resource"
import { frappeFetch } from "../lib/api"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card"
import { Switch } from "./ui/switch"
import ImageField from "./ImageField"
import ChoiceGroupsField from "./ChoiceGroupsField"
import TagPills from "./TagPills"
import MadeRecipe from "./MadeRecipe"
import { fmtAmount } from "../lib/money"
import { fmtUnitCost } from "../lib/stockCost"
import { formPayload, isLocked } from "../lib/formPayload"
import { useT, t as translate, useUILanguage } from "../lib/i18n"
import {
  WEEKDAYS,
  formatWeekdays,
  parseWeekdays,
  serializeWeekdays,
  weekdayLabel,
  type WeekdayCode,
} from "../lib/weekdays"
import { useAuth } from "../lib/auth"
import { downloadCsv } from "../lib/csv"
import { pushDone } from "../lib/notifications"
import { cn } from "../lib/utils"
import { LoadFailedBanner } from "./ui/load-failed"
import { HK_BADGE } from "../lib/hkTone"
import {
  PrimaryAction,
  SelectBox,
  copySelectedAction,
  exportSelectedAction,
  runEach,
  useRowSelection,
  type BulkAction,
  type BulkOutcome,
} from "./ui/row-selection"

const BACKDATE_ROLES = ["Finance", "Hotel Admin", "System Manager", "Administrator"]
/** Who may bulk-change a setup list on a server that sends no permissions. */
const ADMIN_ROLES = ["Hotel Admin", "System Manager", "Administrator"]
/** Form fields that "Edit a field" can set on many rows at once: a choice,
 *  a number, a date or an on/off - never a name, a secret or an image. */
const BULK_EDIT_TYPES = new Set<FieldSpec["type"]>([
  "select", "link", "check", "switch", "int", "float", "currency", "date",
])

function isoToday() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}


/** Keys from kamra.settings.menu_masters - property-editable master lists. */
export type MenuMasterKey =
  | "allergens"
  | "prep_stations"
  | "courses"
  | "categories"

/** Options loaded from a doctype: the value stored, the label shown. */
export interface OptionSource {
  linkDoctype: string
  /** field stored/filtered on (default: the record name) */
  valueField?: string
  /** field shown (default: the value) */
  labelField?: string
  propertyScoped?: boolean
  orderBy?: string
}

/** The Floor master as an option source: floor names in the master's order. */
export const floorSource: OptionSource = {
  linkDoctype: "Floor",
  valueField: "floor_name",
  propertyScoped: true,
  orderBy: "sort_order asc, floor_name asc",
}

export type FilterSpec = {
  field: string
  label: string
  /** static options */
  options?: string[]
  /** what each static option shows, when its value is a code (e.g. "1") */
  optionLabels?: Record<string, string>
} & Partial<Omit<OptionSource, "linkDoctype">> & { linkDoctype?: string; optionsFrom?: "Floor" }

type Opt = { value: string; label: string }

function sourceOf(f: FilterSpec): OptionSource | null {
  if (f.optionsFrom === "Floor") return floorSource
  return f.linkDoctype ? (f as OptionSource) : null
}

function loadOptions(src: OptionSource): Promise<Opt[]> {
  const vf = src.valueField ?? "name"
  const lf = src.labelField ?? vf
  return listResource(src.linkDoctype, {
    fields: Array.from(new Set([vf, lf])),
    filters: src.propertyScoped ? [["property", "=", getCurrentProperty()]] : undefined,
    limit: 500,
    orderBy: src.orderBy ?? `${lf} asc`,
  }).then((r) =>
    r.map((x) => ({ value: String(x[vf] ?? ""), label: String(x[lf] ?? x[vf] ?? "") })),
  )
}

export interface FieldSpec {
  field: string
  label: string
  type:
    | "data"
    | "int"
    | "float"
    | "currency"
    | "select"
    | "check"
    | "switch" // a 0/1 field shown as Settings' on/off switch, label left and switch right
    | "date"
    | "link"
    | "readonly"
    | "password"
    | "image"
    | "tags"
    | "weekdays"
    | "text" // several lines, e.g. one checklist step per line
    // the dish's choice groups (milk, ice, extras) as ticks; the rows live in the `modifier_groups` child table
    | "choice_groups"
    | "recipe" // an ingredient made here: its batch recipe, a child table
  options?: string[] // for select / tags (static fallback)
  /** Load options from Settings → F&B → Menu master lists */
  optionsFrom?: MenuMasterKey
  /** select options loaded from a doctype (e.g. the property's floors) */
  source?: OptionSource
  /** with `source`: offer "Add a floor" to type a value not in the list yet */
  allowNew?: string
  linkDoctype?: string // for link
  /** link options only from the current property (the target has a `property` field) */
  linkPropertyScoped?: boolean
  required?: boolean
  /** its own row, at half the form's width (the levy fields stack one under another) */
  ownRow?: boolean
  /** what a NEW row starts with, when the doctype's own default is not empty/off */
  defaultValue?: unknown
  hint?: string // for image: recommended size/format
  dependsOn?: (draft: Record<string, unknown>) => boolean
  /** Saved only when changed here, so an old value can't overwrite a newer one. */
  onlyIfChanged?: boolean
  /** Text fields: read-only while this field of the saved record is set. */
  lockedBy?: string
  /** Block dates before today unless the user may backdate (Finance / Hotel Admin). */
  notPast?: boolean
  /** link: what each record shows, when its name is an id */
  labels?: Record<string, string>
  /** what to say when a required field is empty, before asking the server */
  missing?: string
  /** On a saved record a change is stored straight away, and this is said. */
  savedText?: string
}

/** What this list says of itself, in English, instead of the general words. */
export interface ListWords {
  add?: string
  search?: string
  /** no records at all */
  none?: string
  /** records, but none the search and filters let through */
  noMatch?: string
  saved?: string
  /** after a field was set on several rows */
  updated?: [one: string, many: string]
}

export interface ScreenConfig {
  doctype: string
  title: string
  description?: string
  columns: {
    field: string
    label: string
    badge?: boolean
    /** Map a Check field (0/1) to Active / Disabled badges. */
    statusCheck?: boolean
    /** A cost per unit: keeps the decimals a small unit needs. */
    format?: "unitCost" | "weekdays"
    /** link: what each record shows, when its name is an id */
    labels?: Record<string, string>
    /** a coloured dot before these values */
    dots?: Record<string, string>
  }[]
  words?: ListWords
  form: FieldSpec[]
  propertyScoped?: boolean
  /** Stamp the current property on a new record without filtering the
   *  list by it (companies and travel agents: site-wide for a chain, one
   *  hotel's own where the server keeps them apart). */
  stampProperty?: boolean
  allowCreate?: boolean
  /** One record, in English, for the "+ Add <record>" button ("Room Type").
   *  Without it the button says "+ New". */
  recordName?: string
  allowDelete?: boolean
  orderBy?: string
  /** Fields searched (LIKE) by the search box. Adds a search input when set. */
  searchFields?: string[]
  /** Dropdown filters shown in the toolbar (e.g. status). */
  filters?: FilterSpec[]
  /** Always applied on top of them (e.g. only my tasks). */
  fixedFilters?: [string, string, string][]
  /** Names the fixed filters, with an × that takes them off. */
  fixedFilterChip?: { label: string; onClear: () => void }
  /** Rows per page (adds pagination when set). */
  pageSize?: number
  /** Count the records too, for "Page 2 of 4". */
  countPages?: boolean
  /** Date-range filter on this date field (adds From/To pickers). */
  dateFilter?: { field: string; label: string }
  /** Custom section rendered in the drawer below the form (existing rows only). */
  extra?: ComponentType<{ row: Row; reload: () => void }>
  /** Replace the generic edit form with a bespoke detail panel (existing rows).
   *  When set, the drawer opens wide and the panel owns its own actions. */
  detailPanel?: ComponentType<{
    row: Row
    reload: () => void
    onClose: () => void
  }>
  /** Tick boxes on the rows, with "N selected" and an Actions menu in the
   *  header (default on; false turns them off). */
  selectable?: boolean
  /** Actions on the ticked rows beyond Export and Copy. Each goes through
   *  the same server check as one record at a time, asks first, and lists
   *  the records that failed. */
  bulk?: {
    /** A 0/1 field that switches a record off (usually "disabled"): Enable and Disable. */
    toggle?: string
    /** Edit a field: set one choice, number, date or on/off form field on
     *  every ticked row; a list of field names offers only those. */
    edit?: boolean | string[]
    /** Delete, last and in red. Frappe refuses a record others point to, so
     *  only unused ones go; the rest are listed. Also needs allowDelete. */
    delete?: boolean
  }
}

const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600 " +
  "disabled:bg-zinc-50 disabled:text-zinc-400"

function parseTags(value: unknown): string[] {
  if (Array.isArray(value))
    return value.map((x) => String(x).trim()).filter(Boolean)
  return String(value ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
}

function TagsInput(props: {
  value: unknown
  onChange: (v: string) => void
  options: string[]
  t: (s: string) => string
}) {
  const selected = parseTags(props.value)
  const available = props.options.filter(
    (o) => !selected.some((s) => s.toLowerCase() === o.toLowerCase()),
  )
  const toggle = (tag: string) => {
    const next = selected.some((s) => s.toLowerCase() === tag.toLowerCase())
      ? selected.filter((s) => s.toLowerCase() !== tag.toLowerCase())
      : [...selected, tag]
    props.onChange(next.join(", "))
  }
  return (
    <TagPills
      selected={selected.map((tag) => ({ key: tag, label: props.t(tag) }))}
      available={available.map((tag) => ({ key: tag, label: props.t(tag) }))}
      onToggle={toggle}
      noneSelected={props.t("None selected")}
    />
  )
}

/** A select whose options come from a doctype; allowNew adds a typed value. */
function WeekdaysInput(props: {
  value: unknown
  onChange: (v: string) => void
  lang: string
  t: (s: string) => string
}) {
  const selected = parseWeekdays(props.value)
  const toggle = (code: WeekdayCode) => {
    const next = selected.includes(code)
      ? selected.filter((c) => c !== code)
      : [...selected, code]
    props.onChange(serializeWeekdays(next))
  }
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map((code) => {
          const active = selected.includes(code)
          return (
            <label
              key={code}
              title={weekdayLabel(code, props.lang, "long")}
              className={`inline-flex cursor-pointer select-none items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition ${
                active
                  ? "border-brand-600 bg-brand-50 font-semibold text-brand-700"
                  : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
              }`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={active}
                onChange={() => toggle(code)}
              />
              {active && <Check className="size-3 shrink-0" aria-hidden />}
              <span>{weekdayLabel(code, props.lang, "short")}</span>
            </label>
          )
        })}
      </div>
      {selected.length === 0 && (
        <p className="text-[11px] text-zinc-400">{props.t("Every day")}</p>
      )}
    </div>
  )
}

function SourceSelect(props: {
  spec: FieldSpec
  value: unknown
  onChange: (v: unknown) => void
  t: (s: string) => string
}) {
  const { spec, value, onChange, t } = props
  const [opts, setOpts] = useState<Opt[]>([])
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    loadOptions(spec.source!).then(setOpts).catch(() => setOpts([]))
  }, [spec.source])
  const cur = String(value ?? "")
  if (adding)
    return (
      <div className="flex gap-2">
        <input
          autoFocus
          className={inputCls}
          value={cur}
          placeholder={t(spec.allowNew ?? "")}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="text-xs text-zinc-500 hover:text-zinc-700"
          onClick={() => setAdding(false)}
        >
          {t("Choose from list")}
        </button>
      </div>
    )
  return (
    <select
      className={inputCls}
      value={cur}
      onChange={(e) => {
        if (e.target.value === NEW) {
          onChange("")
          setAdding(true)
        } else onChange(e.target.value)
      }}
    >
      <option value="">-</option>
      {cur && !opts.some((o) => o.value === cur) && <option value={cur}>{cur}</option>}
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
      {spec.allowNew && <option value={NEW}>{t(spec.allowNew)}</option>}
    </select>
  )
}
const NEW = "__new__"

function FieldInput(props: {
  spec: FieldSpec
  value: unknown
  onChange: (v: unknown) => void
  linkOptions: Record<string, string[]>
  masterOptions: Partial<Record<MenuMasterKey, string[]>>
  /** Translate display labels; API values stay English. */
  t: (s: string) => string
  canBackdate?: boolean
  locked?: boolean
  /** the form so far and the row's name, for a field that reads them */
  draft?: Record<string, unknown>
  recordName?: string
}) {
  const lang = useUILanguage()
  const { spec, value, onChange, t, canBackdate } = props
  const masterOpts =
    (spec.optionsFrom && props.masterOptions[spec.optionsFrom]) ||
    spec.options ||
    []
  switch (spec.type) {
    case "recipe":
      return (
        <MadeRecipe value={value} onChange={onChange}
          draft={props.draft ?? {}} recordName={props.recordName} />
      )
    case "tags":
      return (
        <TagsInput
          value={value}
          onChange={(v) => onChange(v)}
          options={masterOpts}
          t={t}
        />
      )
    case "weekdays":
      return (
        <WeekdaysInput
          value={value}
          onChange={(v) => onChange(v)}
          lang={lang}
          t={t}
        />
      )
    case "select":
      if (spec.source)
        return (
          <SourceSelect spec={spec} value={value} onChange={onChange} t={t} />
        )
      return (
        <select
          className={inputCls}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">-</option>
          {masterOpts.map((o) => (
            <option key={o} value={o}>
              {t(o)}
            </option>
          ))}
        </select>
      )
    case "link":
      return (
        <select
          className={inputCls}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">-</option>
          {(props.linkOptions[spec.linkDoctype ?? ""] ?? []).map((o) => (
            <option key={o} value={o}>
              {spec.labels?.[o] ?? o}
            </option>
          ))}
        </select>
      )
    case "check":
      return (
        <input
          type="checkbox"
          className="size-4 accent-brand-600"
          checked={Boolean(Number(value ?? 0))}
          onChange={(e) => onChange(e.target.checked ? 1 : 0)}
        />
      )
    case "switch":
      return (
        <Switch
          on={Boolean(Number(value ?? 0))}
          label={spec.label}
          onToggle={() => onChange(Number(value ?? 0) ? 0 : 1)}
        />
      )
    case "date":
      return (
        <input
          type="date"
          className={inputCls}
          value={String(value ?? "")}
          min={spec.notPast && !canBackdate ? isoToday() : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    case "int":
    case "float":
    case "currency":
      return (
        <input
          type="number"
          className={inputCls}
          value={value === null || value === undefined ? "" : Number(value)}
          onChange={(e) =>
            onChange(e.target.value === "" ? null : Number(e.target.value))
          }
        />
      )
    case "text":
      return (
        <textarea
          rows={6}
          className={inputCls}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    case "readonly":
      return (
        <input className={inputCls} disabled value={String(value ?? "")} />
      )
    case "password":
      // a stored secret is never shown nor sent back: always empty on open
      return (
        <input
          type="password"
          autoComplete="new-password"
          className={inputCls}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    case "image":
      return (
        <ImageField
          hint={t(spec.hint || "JPG/PNG/WebP · under 1 MB")}
          value={String(value ?? "")}
          onChange={(url) => onChange(url)}
        />
      )
    default: {
      const optionLabels = masterOpts.map((option) => ({ value: option, label: t(option) }))
      const labelCounts = new Map<string, number>()
      for (const { label } of optionLabels) {
        labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1)
      }
      // Keep distinct original values selectable when their translations coincide.
      const suggestions = optionLabels.map((option) => ({
        ...option,
        label: (labelCounts.get(option.label) ?? 0) > 1 && option.label !== option.value
          ? `${option.label} (${option.value})`
          : option.label,
      }))
      const rawValue = String(value ?? "")
      const selected = suggestions.find((option) => option.value === rawValue)
      // a text field may suggest fixed options too, while still taking any text
      const suggests = !!spec.optionsFrom || (spec.type === "data" && !!spec.options)
      return (
        <>
          <input
            className={inputCls}
            disabled={props.locked}
            list={suggests ? `masters-${spec.field}` : undefined}
            value={selected?.label ?? rawValue}
            onChange={(e) => {
              const entered = e.target.value
              const suggestion = suggestions.find((option) => option.label === entered)
              // Store the master value; free text remains available for new categories.
              onChange(suggestion?.value ?? entered)
            }}
          />
          {suggests && suggestions.length > 0 && (
            <datalist id={`masters-${spec.field}`}>
              {suggestions.map((option) => (
                <option key={option.value} value={option.label} />
              ))}
            </datalist>
          )}
        </>
      )
    }
  }
}

function FieldWrap({ as: Tag, ...props }: {
  as: "label" | "div"; className: string; children: ReactNode
}) {
  return <Tag {...props} />
}

const BADGE_TONES: Record<string, "green" | "sky" | "amber" | "rose" | "zinc"> = {
  Confirmed: "green", "Checked In": "sky", "Checked Out": "zinc",
  Cancelled: "rose", "No Show": "rose", Waitlist: "amber",
  Requested: "amber", Held: "amber", "Pending Payment": "amber",
  Open: "amber", Closed: "zinc", Enquiry: "amber", Completed: "zinc",
  ...HK_BADGE,
  "In Progress": "sky", Done: "green",
}

const rowKeyOf = (r: Row) => String(r.name)

const cellValue = (v: unknown, t: (s: string) => string = translate) =>
  typeof v === "number"
    ? fmtAmount(v)
    : v == null || v === ""
      ? "-"
      : typeof v === "string"
        ? t(v)
        : String(v)

export function ResourceScreen({
  config,
  headerAction,
  bulkActions = [],
  add,
}: {
  config: ScreenConfig
  /** Extra control rendered in the header before Export (e.g. a bulk import). */
  headerAction?: ReactNode
  /** More entries for the Actions menu, after Export and Copy (see
   *  BulkAction); as a function, it gets the list's reload. */
  bulkActions?: BulkAction<Row>[] | ((reload: () => void) => BulkAction<Row>[])
  /** The primary "+ Add" button's own label and action, in place of the
   *  generic form (e.g. a booking dialog). */
  add?: { label: string; onClick: () => void }
}) {
  const { t, tn, lang } = useT()
  const { roles, allowed } = useAuth()
  const canBackdate = roles.some((r) => BACKDATE_ROLES.includes(r))
  const words = config.words ?? {}
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState<number | null>(null)
  // the row just saved, so it is easy to find again in the list
  const [savedRow, setSavedRow] = useState<string | null>(null)
  const [editing, setEditing] = useState<Row | "new" | null>(null)
  const [draft, setDraft] = useState<Record<string, unknown>>({})
  // the record as the form opened it, to tell what was changed (null: new)
  const [loaded, setLoaded] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [linkOptions, setLinkOptions] = useState<Record<string, string[]>>({})
  const [masterOptions, setMasterOptions] = useState<
    Partial<Record<MenuMasterKey, string[]>>
  >({})
  const [search, setSearch] = useState("")
  // Frappe-style list settings: choose which columns this table shows,
  // remembered per user per doctype.
  const colsKey = `kamra:cols:${config.doctype}`
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(colsKey) || "[]"))
    } catch {
      return new Set()
    }
  })
  const [colsOpen, setColsOpen] = useState(false)
  const toggleCol = (field: string) => {
    setHiddenCols((prev) => {
      const next = new Set(prev)
      if (next.has(field)) next.delete(field)
      else if (next.size < config.columns.length - 1) next.add(field)
      localStorage.setItem(colsKey, JSON.stringify([...next]))
      return next
    })
  }
  const visibleCols = config.columns.filter((c) => !hiddenCols.has(c.field))
  const [debounced, setDebounced] = useState("")
  // a link from another screen (a Today tile) can open the list filtered:
  // ?status=Cancelled&from=&to= (the date filter), ?on=<field>:<date> (one
  // day of any date field, e.g. on=creation:2026-12-12)
  const [urlQ] = useState(() => new URLSearchParams(window.location.search))
  const [filterVals, setFilterVals] = useState<Record<string, string>>(() =>
    Object.fromEntries((config.filters ?? [])
      .filter((f) => urlQ.get(f.field))
      .map((f) => [f.field, urlQ.get(f.field) as string])))
  const [onDay, setOnDay] = useState(() => urlQ.get("on") ?? "")
  const onFilters = (): (string | number)[][] => {
    const [field, day] = onDay.split(":")
    return field && day ? [[field, ">=", day], [field, "<=", `${day} 23:59:59.999999`]] : []
  }
  const [filterOpts, setFilterOpts] = useState<Record<string, Opt[]>>({})
  useEffect(() => {
    for (const f of config.filters ?? []) {
      const src = sourceOf(f)
      if (src)
        loadOptions(src)
          .then((o) => setFilterOpts((p) => ({ ...p, [f.field]: o })))
          .catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.doctype])
  const [dateFrom, setDateFrom] = useState(() => urlQ.get("from") ?? "")
  const [dateTo, setDateTo] = useState(() => urlQ.get("to") ?? "")
  const [page, setPage] = useState(0)

  const pageSize = config.pageSize ?? 0

  const fields = Array.from(
    new Set(["name", ...config.columns.map((c) => c.field)]),
  )

  // debounce the search box
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  // any search/filter change resets to the first page
  useEffect(() => setPage(0), [debounced, filterVals, dateFrom, dateTo, onDay])

  const load = useCallback(() => {
    const filters: (string | number)[][] = []
    if (config.propertyScoped)
      filters.push(["property", "=", getCurrentProperty()])
    for (const [field, val] of Object.entries(filterVals))
      if (val) filters.push([field, "=", val])
    if (config.dateFilter?.field) {
      if (dateFrom) filters.push([config.dateFilter.field, ">=", dateFrom])
      if (dateTo) filters.push([config.dateFilter.field, "<=", dateTo])
    }
    filters.push(...onFilters(), ...(config.fixedFilters ?? []))
    const orFilters =
      debounced && config.searchFields?.length
        ? config.searchFields.map((f) => [f, "like", `%${debounced}%`])
        : undefined
    listResource(config.doctype, {
      fields,
      filters: filters.length ? filters : undefined,
      orFilters,
      orderBy: config.orderBy,
      limit: pageSize || 100,
      start: pageSize ? page * pageSize : 0,
    })
      .then((r) => {
        setRows(r)
        setError(null)
      })
      .catch((e) => setError(serverError(e)))
      .finally(() => setLoading(false))
    if (config.countPages)
      countResource(config.doctype, { filters, orFilters })
        .then(setTotal)
        .catch(() => setTotal(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.doctype, debounced, filterVals, page, dateFrom, dateTo, onDay])

  useEffect(load, [load])

  const narrowed = !!(debounced || dateFrom || dateTo || onDay || Object.values(filterVals).some(Boolean))
  const clearFilters = () => {
    setSearch("")
    setDebounced("")
    setFilterVals({})
    setDateFrom("")
    setDateTo("")
    setOnDay("")
  }

  const selectable = config.selectable !== false
  const selection = useRowSelection<Row>(rows, rowKeyOf, [
    config.doctype, debounced, filterVals, dateFrom, dateTo, page,
  ])
  const headState = selection.state(rows)

  // ?open=<name> - a link from another record opens that row's panel
  const [searchParams, setSearchParams] = useSearchParams()
  const openParam = searchParams.get("open")
  useEffect(() => {
    if (!openParam) return
    openEdit({ name: openParam })
    setSearchParams(
      (p) => {
        p.delete("open")
        return p
      },
      { replace: true },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openParam])

  async function exportCsv() {
    const filters: (string | number)[][] = []
    if (config.propertyScoped)
      filters.push(["property", "=", getCurrentProperty()])
    for (const [field, val] of Object.entries(filterVals))
      if (val) filters.push([field, "=", val])
    if (config.dateFilter?.field) {
      if (dateFrom) filters.push([config.dateFilter.field, ">=", dateFrom])
      if (dateTo) filters.push([config.dateFilter.field, "<=", dateTo])
    }
    filters.push(...onFilters(), ...(config.fixedFilters ?? []))
    const orFilters =
      debounced && config.searchFields?.length
        ? config.searchFields.map((f) => [f, "like", `%${debounced}%`])
        : undefined
    const all = await listResource(config.doctype, {
      fields,
      filters: filters.length ? filters : undefined,
      orFilters,
      orderBy: config.orderBy,
      limit: 2000,
    })
    writeCsv(all)
  }

  function writeCsv(all: Row[]) {
    const cols = visibleCols
    downloadCsv(
      `${config.doctype.toLowerCase().replace(/ /g, "-")}-${new Date().toISOString().slice(0, 10)}`,
      cols.map((c) => c.label),
      all.map((r) => cols.map((c) => r[c.field] as string | number | null)),
    )
  }

  // the ticked rows as the table shows them, for Copy to clipboard
  const asTable = (list: Row[]) => ({
    header: visibleCols.map((c) => t(c.label)),
    rows: list.map((r) => visibleCols.map((c) => cellValue(r[c.field], t))),
  })

  // -- bulk actions on the ticked rows (config.bulk) ----------------------
  const [bulkEdit, setBulkEdit] = useState<{
    rows: Row[]
    done: (out: BulkOutcome[] | null) => void
  } | null>(null)
  const editOnly = Array.isArray(config.bulk?.edit) ? config.bulk.edit : null
  const editable = config.form.filter((f) =>
    BULK_EDIT_TYPES.has(f.type) && !f.dependsOn && (!editOnly || editOnly.includes(f.field)))
  const [editField, setEditField] = useState("")
  const [editValue, setEditValue] = useState<unknown>(null)
  const canWrite = allowed(config.doctype, "write", ADMIN_ROLES)
  const canDelete = allowed(config.doctype, "delete", ADMIN_ROLES)
  const describe = (r: Row) => ({
    key: String(r.name),
    label: String(r[config.columns[0]?.field] ?? r.name),
  })
  const eachRow = async (list: Row[], act: (r: Row) => Promise<unknown>) => {
    const out = await runEach(list, describe, act, serverError)
    load()
    return out
  }
  const toggleField = config.bulk?.toggle
  const builtIn: BulkAction<Row>[] = []
  if (toggleField) {
    for (const on of [true, false]) {
      builtIn.push({
        key: on ? "enable" : "disable",
        label: on ? t("Enable") : t("Disable"),
        icon: on ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />,
        kind: "change",
        hidden: !canWrite,
        confirm: (list) => on
          ? t("Enable {n} selected?", { n: list.length })
          : t("Disable {n} selected? They stay on the list and can be enabled again.", { n: list.length }),
        run: (list) => eachRow(list, (r) => updateResource(config.doctype, r.name, { [toggleField]: on ? 0 : 1 })),
      })
    }
  }
  if (config.bulk?.edit && editable.length) {
    builtIn.push({
      key: "edit",
      label: t("Edit"),
      icon: <PencilLine className="size-4" aria-hidden />,
      kind: "change",
      hidden: !canWrite,
      // the form asks first: its Save names the count
      run: (list) => new Promise<BulkOutcome[] | null>((done) => {
        setEditField(editable[0].field)
        setEditValue(null)
        setBulkEdit({ rows: list, done })
      }),
    })
  }
  if (config.bulk?.delete && config.allowDelete !== false) {
    builtIn.push({
      key: "delete",
      label: t("Delete"),
      icon: <Trash2 className="size-4" aria-hidden />,
      kind: "danger",
      hidden: !canDelete,
      confirm: (list) => t("Delete {n} selected? Only records nothing else uses are deleted; the others stay and are listed.", { n: list.length }),
      run: (list) => eachRow(list, (r) => deleteResource(config.doctype, r.name)),
    })
  }
  const closeBulkEdit = (out: BulkOutcome[] | null) => {
    bulkEdit?.done(out)
    setBulkEdit(null)
  }
  async function saveBulkEdit() {
    if (!bulkEdit) return
    setBusy(true)
    try {
      const out = await eachRow(bulkEdit.rows, (r) =>
        updateResource(config.doctype, r.name, { [editField]: editValue ?? null }))
      closeBulkEdit(out)
      const n = out.filter((o) => !o.error).length
      if (words.updated && n) pushDone(tn(n, ...words.updated))
    } finally {
      setBusy(false)
    }
  }
  const editSpec = editable.find((f) => f.field === editField)

  const addButton = add ?? (config.allowCreate !== false
    ? {
        label: words.add ? t(words.add) : config.recordName ? t("Add {thing}", { thing: t(config.recordName) }) : t("New"),
        onClick: () => openEdit("new"),
      }
    : undefined)

  // load link options and menu master lists once per screen
  useEffect(() => {
    const links = config.form.filter((f) => f.type === "link" && f.linkDoctype)
    links.forEach((f) => {
      listResource(f.linkDoctype!, {
        fields: ["name"],
        filters: f.linkPropertyScoped
          ? [["property", "=", getCurrentProperty()]]
          : undefined,
        limit: 100,
        orderBy: "name asc",
      }).then((r) =>
        setLinkOptions((prev) => ({
          ...prev,
          [f.linkDoctype!]: r.map((x) => x.name),
        })),
      )
    })
    if (config.form.some((f) => f.optionsFrom)) {
      call<Record<MenuMasterKey, string[]>>("kamra.settings.menu_masters", {
        property: getCurrentProperty(),
      })
        .then(setMasterOptions)
        .catch(() => setMasterOptions({}))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.doctype])

  function openEdit(row: Row | "new") {
    setEditing(row)
    setError(null)
    if (row === "new") {
      // ponytail: transaction dates default to today when notPast is set
      const defaults: Record<string, unknown> = {}
      for (const spec of config.form) {
        if (spec.type === "date" && spec.notPast) defaults[spec.field] = isoToday()
        if (spec.defaultValue !== undefined) defaults[spec.field] = spec.defaultValue
      }
      setDraft(defaults)
      setLoaded(null)
      return
    }
    // List rows only carry column fields - fetch the full document so
    // form extras (location, slugs, etc.) aren't blank and can't wipe DB values.
    const secrets = config.form.filter((f) => f.type === "password").map((f) => f.field)
    const withoutSecrets = (doc: Row) => {
      const copy: Record<string, unknown> = { ...doc }
      for (const field of secrets) delete copy[field]
      return copy
    }
    setDraft(withoutSecrets(row))
    setLoaded(withoutSecrets(row))
    frappeFetch<{ data: Row }>(
      `/api/resource/${encodeURIComponent(config.doctype)}/${encodeURIComponent(row.name)}`,
    )
      .then((r) => {
        setDraft(withoutSecrets(r.data))
        setLoaded(withoutSecrets(r.data))
      })
      .catch((e) => setError(serverError(e)))
  }

  /** A field that stores itself: the rest of the form waits for Save. */
  async function saveField(spec: FieldSpec, value: unknown) {
    if (!editing || editing === "new") return
    const before = draft[spec.field]
    setDraft((d) => ({ ...d, [spec.field]: value }))
    setBusy(true)
    setError(null)
    try {
      await updateResource(config.doctype, editing.name, { [spec.field]: value ?? null })
      setLoaded((l) => (l ? { ...l, [spec.field]: value } : l))
      setSavedRow(editing.name)
      pushDone(t(spec.savedText!))
      load()
    } catch (e) {
      setDraft((d) => ({ ...d, [spec.field]: before }))
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    const empty = config.form.find((f) =>
      f.required && f.missing && !draft[f.field] && (f.dependsOn ? f.dependsOn(draft) : true))
    if (empty) return setError(empty.missing!)
    setBusy(true)
    try {
      const payload = formPayload(config.form, draft, editing === "new" ? null : loaded)
      if (config.propertyScoped) payload.property = getCurrentProperty()
      // a new record belongs to the hotel it was made at (the server keeps
      // it to that hotel only where hotels of different owners share a site)
      else if (config.stampProperty && editing === "new") payload.property = getCurrentProperty()
      if (editing === "new") {
        const made = await createResource(config.doctype, payload)
        setSavedRow(made.data.name)
      } else if (editing) {
        await updateResource(config.doctype, editing.name, payload)
        setSavedRow(editing.name)
      }
      if (words.saved) pushDone(t(words.saved))
      setEditing(null)
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (editing === "new" || !editing) return
    setBusy(true)
    try {
      await deleteResource(config.doctype, editing.name)
      setEditing(null)
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex-wrap gap-x-4 gap-y-2">
        {/* the title and description take the room the buttons leave and wrap inside it, so a long description
            never squeezes the buttons (a button's label stays on one line); on a phone the buttons drop below */}
        <div className="min-w-0 flex-1 basis-56">
          <CardTitle>{t(config.title)}</CardTitle>
          {config.description && (
            <p className="mt-0.5 text-xs text-zinc-400">
              {t(config.description)}
            </p>
          )}
        </div>
        <div className="flex max-w-full flex-none flex-wrap items-center gap-2">
          {headerAction}
          <button
            onClick={exportCsv}
            title={t("Download the current view as CSV (Excel-ready)")}
            aria-label={t("Export as CSV")}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-sm text-zinc-500 hover:bg-zinc-50 hover:text-zinc-700"
          >
            <Download className="size-4" aria-hidden />
            {t("Export")}
          </button>
          <div className="relative">
            <button
              onClick={() => setColsOpen((o) => !o)}
              title={t("Choose which columns this table shows")}
              aria-label={t("Configure table columns")}
              aria-expanded={colsOpen}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-sm text-zinc-500 hover:bg-zinc-50 hover:text-zinc-700"
            >
              <Columns3 className="size-4" aria-hidden />
              {t("Columns")}
            </button>
            {colsOpen && (
              <div className="absolute end-0 z-30 mt-1 w-56 rounded-xl border border-zinc-200 bg-white p-2 shadow-xl">
                {config.columns.map((c) => (
                  <label
                    key={c.field}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-50"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={!hiddenCols.has(c.field)}
                      onChange={() => toggleCol(c.field)}
                    />
                    {t(c.label)}
                  </label>
                ))}
                <button
                  className="mt-1 w-full rounded-lg px-2 py-1 text-left text-xs text-zinc-400 hover:text-zinc-600"
                  onClick={() => setColsOpen(false)}
                >
                  {t("Done")}
                </button>
              </div>
            )}
          </div>
          <PrimaryAction
            selected={selectable ? selection.selected : []}
            onClear={selection.clear}
            actions={[exportSelectedAction<Row>(writeCsv), copySelectedAction<Row>(asTable), ...builtIn,
              ...(typeof bulkActions === "function" ? bulkActions(load) : bulkActions)]}
            add={addButton}
            topBar
          />
        </div>
      </CardHeader>
      <CardContent>
        {error && !editing && <LoadFailedBanner error={error} onRetry={load} />}
        <div className="mb-4 flex flex-wrap items-center gap-2 empty:hidden">
            {config.fixedFilterChip && (
              <button type="button" onClick={config.fixedFilterChip.onClear}
                className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 hover:bg-brand-100">
                {t(config.fixedFilterChip.label)}{" "}
                <span aria-hidden>×</span>
                <span className="sr-only">{t("Clear filter")}</span>
              </button>
            )}
            {config.searchFields?.length ? (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-zinc-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(words.search ?? "Search…")}
                  aria-label={t(words.search ?? "Search…")}
                  className="w-56 rounded-lg border border-zinc-300 bg-white py-1.5 pl-8 pr-3 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
                />
              </div>
            ) : null}
            {config.filters?.map((f) => (
              <select
                key={f.field}
                value={filterVals[f.field] ?? ""}
                onChange={(e) =>
                  setFilterVals((v) => ({ ...v, [f.field]: e.target.value }))
                }
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
              >
                <option value="">{t("{label}: all", { label: t(f.label) })}</option>
                {f.options
                  ? f.options.map((o) => (
                      <option key={o} value={o}>
                        {t(f.optionLabels?.[o] ?? o)}
                      </option>
                    ))
                  : (filterOpts[f.field] ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
              </select>
            ))}
            {onDay && (
              <button type="button" onClick={() => setOnDay("")}
                className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 hover:bg-brand-100">
                {onDay.startsWith("creation:")
                  ? t("Booked on {date}", { date: onDay.split(":")[1] })
                  : onDay.startsWith("cancelled_on:")
                    ? t("Cancelled on {date}", { date: onDay.split(":")[1] })
                    : onDay}{" "}
                <span aria-hidden>×</span>
                <span className="sr-only">{t("Clear filter")}</span>
              </button>
            )}
            {config.dateFilter && (
              // phones: the range takes the whole row and the two date boxes
              // share it, instead of pushing the page wider than the screen
              <div className="flex w-full min-w-0 items-center gap-1.5 text-sm text-zinc-500 sm:w-auto">
                <span className="shrink-0 text-xs">{t(config.dateFilter.label)}</span>
                <input
                  type="date"
                  aria-label={(`${t(config.dateFilter.label)} ${t("from")}`)}
                  className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm sm:flex-none"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
                <span className="shrink-0 text-xs">{t("to")}</span>
                <input
                  type="date"
                  aria-label={(`${t(config.dateFilter.label)} ${t("to")}`)}
                  className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm sm:flex-none"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
                {(dateFrom || dateTo) && (
                  <button
                    className="text-xs text-zinc-400 hover:text-zinc-600"
                    onClick={() => {
                      setDateFrom("")
                      setDateTo("")
                    }}
                  >
                    {t("Clear")}
                  </button>
                )}
              </div>
            )}
          </div>
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
                {selectable && (
                  <th className="w-9 py-2 pr-2">
                    <SelectBox
                      checked={headState === "all"}
                      indeterminate={headState === "some"}
                      onChange={() => selection.toggleAll(rows)}
                      label={t("Select all")}
                    />
                  </th>
                )}
                {visibleCols.map((c, i) => (
                  <th
                    key={c.field}
                    className={
                      "py-2 pr-4" + (i === 0 ? " w-[22%]" : "")
                    }
                  >
                    {t(c.label)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((row) => (
                <tr
                  key={row.name}
                  className={cn("cursor-pointer hover:bg-zinc-50", row.name === savedRow && "bg-brand-50/60")}
                  onClick={() => openEdit(row)}
                >
                  {selectable && (
                    <td className="py-2.5 pr-2" onClick={(e) => e.stopPropagation()}>
                      <SelectBox
                        checked={selection.isSelected(row)}
                        onChange={() => selection.toggle(row)}
                        label={t("Select {name}", {
                          name: String(row[config.columns[0]?.field] ?? row.name),
                        })}
                      />
                    </td>
                  )}
                  {visibleCols.map((c) => (
                    <td
                      key={c.field}
                      className={
                        "truncate py-2.5 pr-4" +
                        (typeof row[c.field] === "number"
                          ? " text-right tabular-nums"
                          : "")
                      }
                    >
                      {c.statusCheck ? (
                        <Badge tone={row[c.field] ? "zinc" : "green"}>
                          {t(row[c.field] ? "Disabled" : "Active")}
                        </Badge>
                      ) : c.badge && row[c.field] ? (
                        <Badge
                          tone={BADGE_TONES[String(row[c.field])] ?? "zinc"}
                        >
                          {t(String(row[c.field]))}
                        </Badge>
                      ) : c.format === "unitCost" && typeof row[c.field] === "number" ? (
                        fmtUnitCost(row[c.field])
                      ) : c.format === "weekdays" ? (
                        formatWeekdays(row[c.field], lang, t("Every day"))
                      ) : c.labels ? (
                        c.labels[String(row[c.field])] ?? cellValue(row[c.field])
                      ) : (
                        <>
                          {c.dots?.[String(row[c.field])] ? (
                            <span className={cn("me-1.5 inline-block size-2 rounded-full", c.dots[String(row[c.field])])} aria-hidden />
                          ) : null}
                          {cellValue(row[c.field], t)}
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && loading
                ? [0, 1, 2, 3, 4].map((i) => (
                    <tr key={i} aria-hidden>
                      <td colSpan={visibleCols.length + (selectable ? 1 : 0)} className="py-2.5">
                        <div className="h-5 animate-pulse rounded bg-zinc-100" />
                      </td>
                    </tr>
                  ))
                : null}
              {rows.length === 0 && !loading && !error && (
                <tr>
                  <td
                    colSpan={visibleCols.length + (selectable ? 1 : 0)}
                    className="py-6 text-center text-sm text-zinc-500"
                  >
                    {narrowed ? t(words.noMatch ?? "Nothing matches.") : t(words.none ?? "Nothing here yet.")}
                    {narrowed ? (
                      <button type="button" onClick={clearFilters}
                        className="ms-2 font-medium text-brand-700 hover:underline">
                        {t("Clear filters")}
                      </button>
                    ) : words.add && addButton ? (
                      <button type="button" onClick={addButton.onClick}
                        className="ms-2 font-medium text-brand-700 hover:underline">
                        {addButton.label}
                      </button>
                    ) : null}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pageSize > 0 && (page > 0 || rows.length >= pageSize) && (
          <div className="mt-3 flex items-center justify-between text-sm text-zinc-500">
            <span>
              {total === null
                ? t("Page {n}", { n: page + 1 })
                : t("Page {n} of {m}", { n: page + 1, m: Math.max(1, Math.ceil(total / pageSize)) })}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                {t("Prev")}
              </Button>
              <Button
                variant="outline"
                disabled={rows.length < pageSize}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("Next")}
              </Button>
            </div>
          </div>
        )}
      </CardContent>

      {editing && (() => {
        const useDetail = editing !== "new" && !!config.detailPanel
        return (
        <Sheet
          wide
          title={
            editing === "new"
              ? (lang !== "en") ? t("New record in {section}", { section: t(config.title) }) : t("New {thing}", {
                  thing: t(config.title.replace(/s$/, "")),
                })
              : String(editing.name)
          }
          description={(useDetail ? undefined : config.description ? t(config.description) : undefined)}
          onClose={() => setEditing(null)}
          footer={
            useDetail ? undefined : (
            <div className="flex items-center justify-between">
              {editing !== "new" && config.allowDelete !== false ? (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={remove}
                  aria-label={t("Delete")}
                >
                  <Trash2 className="size-4 text-rose-500" aria-hidden />
                  {t("Delete")}
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setEditing(null)}>
                  {t("Cancel")}
                </Button>
                <Button disabled={busy} onClick={save}>
                  {busy ? t("Saving…") : t("Save")}
                </Button>
              </div>
            </div>
            )
          }
        >
          {useDetail && config.detailPanel ? (
            <Suspense fallback={<p className="text-sm text-zinc-400">{t("Loading…")}</p>}>
              <config.detailPanel
                row={editing}
                reload={load}
                onClose={() => setEditing(null)}
              />
            </Suspense>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                {config.form.filter(spec => spec.dependsOn ? spec.dependsOn(draft) : true).map((spec) => {
                  const node = spec.type === "choice_groups" ? (
                    // a row of ticks, not one input: no <label> around it, or a click on any pill would hit the first
                    <div className="block sm:col-span-2">
                      <span className="mb-1.5 block text-sm font-medium text-zinc-600">{t(spec.label)}</span>
                      <ChoiceGroupsField
                        outlet={typeof draft.outlet === "string" ? draft.outlet : undefined}
                        value={draft[spec.field]}
                        onChange={(rows) => setDraft((d) => ({ ...d, [spec.field]: rows }))}
                      />
                      {spec.hint && (
                        <span className="mt-1 block text-xs leading-relaxed text-zinc-400">{t(spec.hint)}</span>
                      )}
                    </div>
                  ) : spec.type === "switch" ? (
                    <div className="block">
                      <div className="flex items-center justify-between gap-4 border-y border-zinc-100 py-3">
                        <span className="text-sm text-zinc-800">{t(spec.label)}</span>
                        <FieldInput
                          spec={spec}
                          value={draft[spec.field]}
                          onChange={(v) => setDraft((d) => ({ ...d, [spec.field]: v }))}
                          linkOptions={linkOptions}
                          masterOptions={masterOptions}
                          t={t}
                          canBackdate={canBackdate}
                        />
                      </div>
                      {spec.hint && (
                        <span className="mt-1 block text-xs leading-relaxed text-zinc-400">
                          {t(spec.hint)}
                        </span>
                      )}
                    </div>
                  ) : (
                    // a field of several inputs cannot sit inside one <label>
                    <FieldWrap
                      as={spec.type === "recipe" ? "div" : "label"}
                      className={
                        "block" +
                        (spec.type === "check" || spec.type === "tags" || spec.type === "recipe"
                          ? " sm:col-span-2"
                          : "")
                      }
                    >
                      <span className="mb-1.5 block text-sm font-medium text-zinc-600">
                        {t(spec.label)}
                        {spec.required && <span className="text-rose-500"> *</span>}
                      </span>
                      <FieldInput
                        spec={spec}
                        value={draft[spec.field]}
                        onChange={(v) =>
                          spec.savedText && editing !== "new"
                            ? void saveField(spec, v)
                            : setDraft((d) => ({ ...d, [spec.field]: v }))
                        }
                        linkOptions={linkOptions}
                        masterOptions={masterOptions}
                        t={t}
                        canBackdate={canBackdate}
                        locked={isLocked(spec, loaded)}
                        draft={draft}
                        recordName={editing === "new" ? undefined : String(editing.name)}
                      />
                      {spec.hint && spec.type !== "image" && (
                        <span className="mt-1 block text-xs leading-relaxed text-zinc-400">
                          {t(spec.hint)}
                        </span>
                      )}
                    </FieldWrap>
                  )
                  return spec.ownRow ? (
                    <div key={spec.field} className="sm:col-span-2">
                      <div className="sm:w-[calc(50%-0.625rem)]">{node}</div>
                    </div>
                  ) : (
                    <Fragment key={spec.field}>{node}</Fragment>
                  )
                })}
              </div>
              {editing !== "new" && config.extra && (
                <Suspense fallback={null}>
                  <config.extra row={editing} reload={load} />
                </Suspense>
              )}
              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {translate(error)}
                </div>
              )}
            </div>
          )}
        </Sheet>
        )
      })()}

      {bulkEdit && editSpec && (
        <Sheet
          title={t("Edit {n} selected", { n: bulkEdit.rows.length })}
          description={t("Sets one field to the same value on every ticked row.")}
          onClose={() => closeBulkEdit(null)}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => closeBulkEdit(null)}>
                {t("Cancel")}
              </Button>
              <Button disabled={busy} onClick={() => void saveBulkEdit()}>
                {busy ? t("Saving…") : t("Update {n}", { n: bulkEdit.rows.length })}
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-zinc-700">{t("Field")}</span>
              <select
                className={inputCls}
                value={editField}
                onChange={(e) => {
                  setEditField(e.target.value)
                  setEditValue(null)
                }}
              >
                {editable.map((f) => (
                  <option key={f.field} value={f.field}>{t(f.label)}</option>
                ))}
              </select>
            </label>
            <div className="text-sm">
              <span className="mb-1 block font-medium text-zinc-700">{t("New value")}</span>
              <FieldInput
                key={editSpec.field}
                spec={editSpec}
                value={editValue}
                onChange={setEditValue}
                linkOptions={linkOptions}
                masterOptions={masterOptions}
                t={t}
                canBackdate={canBackdate}
              />
            </div>
          </div>
        </Sheet>
      )}
    </Card>
  )
}
