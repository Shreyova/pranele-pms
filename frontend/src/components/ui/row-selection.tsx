import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, Copy, Download, Plus } from "lucide-react"
import { Button } from "./button"
import { cn } from "../../lib/utils"
import { t as translate, useUILanguage } from "../../lib/i18n"

/** What one record did under a bulk action: `error` set means it failed. */
export type BulkOutcome = { key: string; label: string; error?: string }

/** Something a screen can do with the ticked rows. */
export type BulkAction<R> = {
  key: string
  /** Menu text, already translated. */
  label: string
  icon?: ReactNode
  /** read: export, copy, print (first in the menu). change: edits records.
   *  danger: deletes; last in the menu, in red. Default read. */
  kind?: "read" | "change" | "danger"
  /** Left out of the menu, e.g. when the user's role may not do it. */
  hidden?: boolean
  /** Asked before it runs ("Disable 8 seasons?"), already translated.
   *  change and danger actions should always ask. */
  confirm?: (rows: R[]) => string
  /** Per-record outcomes, when it acts on each record: the failed ones are
   *  listed afterwards and the rest still count as done. null = the user
   *  backed out (of a form the action opened): the ticks stay. */
  run: (rows: R[]) => void | null | BulkOutcome[] | Promise<void | null | BulkOutcome[]>
}

/** Ticked rows of a list, kept by row key. Sorting and client-side filters
 *  keep the ticks of the rows still shown; a new data set (another tab, day,
 *  search or server filter, named in `resetOn`) starts with nothing ticked.
 *  A property switch remounts the screen, which clears it too. */
export function useRowSelection<R>(rows: R[], rowKey: (r: R) => string, resetOn: unknown[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const reset = JSON.stringify(resetOn)
  useEffect(() => setPicked(new Set()), [reset])

  const selected = rows.filter((r) => picked.has(rowKey(r)))
  const isSelected = (r: R) => picked.has(rowKey(r))
  const toggle = (r: R) => {
    const k = rowKey(r)
    setPicked((p) => {
      const next = new Set(p)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }
  /** Header box state over the rows on screen (this page). */
  const state = (onScreen: R[]): "none" | "some" | "all" => {
    const n = onScreen.filter(isSelected).length
    return n === 0 ? "none" : n === onScreen.length ? "all" : "some"
  }
  /** Ticks every row on screen, or unticks them when all are ticked. */
  const toggleAll = (onScreen: R[]) => {
    const all = state(onScreen) === "all"
    setPicked((p) => {
      const next = new Set(p)
      for (const r of onScreen) {
        if (all) next.delete(rowKey(r))
        else next.add(rowKey(r))
      }
      return next
    })
  }
  const clear = () => setPicked(new Set())
  return { selected, isSelected, toggle, state, toggleAll, clear }
}

/** A tick box for a row or for the header (with the part-ticked state).
 *  Clicks stop here so a clickable row does not open. */
export function SelectBox({ checked, indeterminate = false, onChange, label }: {
  checked: boolean
  indeterminate?: boolean
  onChange: () => void
  /** Already translated, for screen readers. */
  label: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    <input
      ref={ref}
      type="checkbox"
      className="size-4 cursor-pointer align-middle accent-brand-600"
      checked={checked}
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={label}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
    />
  )
}

/** The ticked rows as a table: column headings and one line per row. */
export type RowTable<R> = (rows: R[]) => { header: string[]; rows: (string | number | null | undefined)[][] }

/** The built-in first action: the ticked rows as CSV, through the screen's
 *  own export. */
export function exportSelectedAction<R>(exportRows: (rows: R[]) => void): BulkAction<R> {
  return {
    key: "export-selected",
    label: translate("Export selected"),
    icon: <Download className="size-4" aria-hidden />,
    run: exportRows,
  }
}

/** The ticked rows on the clipboard, tab-separated, so they paste into
 *  Excel, Sheets or an email as a table. */
export function copySelectedAction<R>(table: RowTable<R>): BulkAction<R> {
  return {
    key: "copy-selected",
    label: translate("Copy to clipboard"),
    icon: <Copy className="size-4" aria-hidden />,
    run: async (rows) => {
      const t = table(rows)
      const cell = (v: unknown) => String(v ?? "").replace(/[\t\r\n]+/g, " ")
      const text = [t.header, ...t.rows].map((r) => r.map(cell).join("\t")).join("\n")
      await navigator.clipboard.writeText(text)
    },
  }
}

/** Runs `act` on each record one after another, as if done one at a time:
 *  one that fails is reported with the server's reason and the rest go on. */
export async function runEach<R>(
  rows: R[],
  describe: (r: R) => { key: string; label: string },
  act: (r: R) => Promise<unknown>,
  errorText: (e: unknown) => string = (e) => (e instanceof Error ? e.message : String(e)),
): Promise<BulkOutcome[]> {
  const out: BulkOutcome[] = []
  for (const r of rows) {
    const d = describe(r)
    try {
      await act(r)
      out.push(d)
    } catch (e) {
      out.push({ ...d, error: errorText(e) })
    }
  }
  return out
}

const ORDER = { read: 0, change: 1, danger: 2 } as const

/** Where the app shell keeps the open page's primary button (top bar). */
export const PAGE_ACTION_SLOT = "kamra-page-action"

interface AddButton {
  label: string
  /** the label on a phone, where the page's title needs the room */
  short?: string
  onClick: () => void
  disabled?: boolean
}

/** A page that adds several kinds of record: one button, a menu of kinds. */
export interface AddChoices {
  label: string
  choices: { label: string; hint?: string; onClick: () => void }[]
}

/**
 * The list's one primary button, top right, as in Frappe's list view.
 * Nothing ticked: "+ Add <record>" (when the list can add). Rows ticked:
 * "N selected · Clear" and the same button as "Actions", whose menu runs
 * on the ticked rows: read-only actions first, Delete last in red.
 */
export function PrimaryAction<R>({ selected, onClear, actions, direct, add, topBar = false }: {
  selected: R[]
  onClear: () => void
  actions: BulkAction<R>[]
  /** Actions with a button of their own, in front of the menu. */
  direct?: BulkAction<R>[]
  /** The "+ Add" side; leave out where the list adds nothing. */
  add?: AddButton | AddChoices
  /** In the app's top bar beside New booking (a page's one list), rather
   *  than where it is placed (a table among several on a page). */
  topBar?: boolean
}) {
  useUILanguage()
  // the slot is in the shell, committed before or with this page: look it up after mount
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (topBar) setSlot(document.getElementById(PAGE_ACTION_SLOT))
  }, [topBar])
  const body = <PrimaryActionBody selected={selected} onClear={onClear} actions={actions} direct={direct} add={add} />
  if (!topBar) return body
  return slot ? createPortal(body, slot) : null
}

function PrimaryActionBody<R>({ selected, onClear, actions, direct, add }: {
  selected: R[]
  onClear: () => void
  actions: BulkAction<R>[]
  direct?: BulkAction<R>[]
  add?: AddButton | AddChoices
}) {
  const n = selected.length
  const menu = actions
    .filter((a) => !a.hidden)
    .sort((a, b) => ORDER[a.kind ?? "read"] - ORDER[b.kind ?? "read"])
  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      {n > 0 ? (
        <>
          <span className="whitespace-nowrap text-sm font-medium text-zinc-700 max-sm:hidden">
            {translate("{n} selected", { n })}
          </span>
          <button type="button" onClick={onClear}
            className="rounded text-sm text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
            aria-label={translate("Clear selection")}>
            {translate("Clear")}
          </button>
          {menu.length ? <ActionsMenu rows={selected} actions={menu} direct={direct} onDone={onClear} /> : null}
        </>
      ) : add && "choices" in add ? (
        <AddMenu {...add} />
      ) : add ? (
        <Button onClick={add.onClick} disabled={add.disabled} aria-label={add.short ? add.label : undefined}>
          <Plus className="size-4" aria-hidden />
          {add.short ? (
            <>
              <span className="max-sm:hidden">{add.label}</span>
              <span className="sm:hidden" aria-hidden>{add.short}</span>
            </>
          ) : add.label}
        </Button>
      ) : null}
    </div>
  )
}

/** Arrow keys, Home, End, Escape and Tab inside an open menu. */
function menuKeys(e: KeyboardEvent, buttons: (HTMLButtonElement | null)[], close: (refocus: boolean) => void) {
  const list = buttons.filter(Boolean) as HTMLButtonElement[]
  const at = list.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === "Escape") {
    e.preventDefault()
    close(true)
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault()
    const step = e.key === "ArrowDown" ? 1 : -1
    list[(at + step + list.length) % list.length]?.focus()
  } else if (e.key === "Home" || e.key === "End") {
    e.preventDefault()
    list[e.key === "Home" ? 0 : list.length - 1]?.focus()
  } else if (e.key === "Tab") {
    close(false)
  }
}

/** "+ New" with a menu. A mouse opens it by hovering; a tap, a click or the
 *  keyboard opens it too, since a phone has no hover. */
function AddMenu({ label, choices }: AddChoices) {
  // "hover" closes when the mouse leaves; "held" stays until a pick or a click away
  const [open, setOpen] = useState<false | "hover" | "held">(false)
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])
  const leaving = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(leaving.current), [])
  useEffect(() => {
    if (!open) return
    if (open === "held") items.current[0]?.focus()
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", away)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("mousedown", away)
      document.removeEventListener("keydown", esc)
    }
  }, [open])

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) button.current?.focus()
  }
  return (
    <div className="relative" ref={wrap}
      onPointerEnter={(e) => {
        window.clearTimeout(leaving.current)
        if (e.pointerType === "mouse") setOpen((o) => o || "hover")
      }}
      onPointerLeave={(e) => {
        // a moment's grace, so a slightly crooked path to the menu keeps it open
        if (e.pointerType === "mouse") {
          leaving.current = window.setTimeout(() => setOpen((o) => (o === "hover" ? false : o)), 200)
        }
      }}>
      <Button ref={button} aria-haspopup="menu" aria-expanded={!!open}
        onClick={() => setOpen((o) => (o === "held" ? false : "held"))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault()
            setOpen("held")
          }
        }}>
        <Plus className="size-4" aria-hidden />
        {label}
        <ChevronDown className="size-3.5" aria-hidden />
      </Button>
      {open ? (
        <div role="menu" aria-label={label} onKeyDown={(e) => menuKeys(e, items.current, close)}
          className="absolute end-0 top-full z-30 mt-1 w-56 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl">
          {choices.map((c, i) => (
            <button key={c.label} type="button" role="menuitem" tabIndex={-1}
              ref={(el) => { items.current[i] = el }}
              className="block w-full rounded-lg px-2.5 py-2 text-start text-sm text-zinc-700 hover:bg-zinc-50 focus:bg-zinc-100 focus:outline-none"
              onClick={() => { close(true); c.onClick() }}>
              {c.label}
              {c.hint ? <span className="block text-xs text-zinc-500">{c.hint}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function ActionsMenu<R>({ rows, actions, direct = [], onDone }: {
  rows: R[]
  actions: BulkAction<R>[]
  direct?: BulkAction<R>[]
  /** After an action that changes records: clear the ticks. */
  onDone: () => void
}) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState<BulkAction<R> | null>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<{ label: string; outcomes: BulkOutcome[]; changed: boolean } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    items.current[0]?.focus()
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", away)
    return () => document.removeEventListener("mousedown", away)
  }, [open])

  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  async function go(a: BulkAction<R>) {
    setAsking(null)
    setBusy(true)
    setFailed(null)
    try {
      const out = await a.run(rows)
      if (out === null) return
      const changed = (a.kind ?? "read") !== "read"
      // the ticks clear once the list has changed; with failures to show,
      // only when that report is closed (clearing unmounts this menu)
      if (Array.isArray(out) && out.some((o) => o.error)) setReport({ label: a.label, outcomes: out, changed })
      else if (changed) onDone()
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const closeReport = () => {
    const changed = report?.changed
    setReport(null)
    if (changed) onDone()
  }

  const pick = (a: BulkAction<R>) => {
    close()
    if (a.confirm) setAsking(a)
    else void go(a)
  }

  return (
    <div className="relative flex flex-wrap items-center gap-2" ref={wrap}>
      {direct.filter((a) => !a.hidden).map((a) => (
        <Button key={a.key} variant="outline" disabled={busy} onClick={() => pick(a)}>
          {a.icon}
          {a.label}
        </Button>
      ))}
      <Button ref={button} aria-haspopup="menu" aria-expanded={open} disabled={busy}
        onClick={() => {
          setFailed(null)
          setOpen((o) => !o)
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}>
        {translate("Actions")}
        <ChevronDown className="size-3.5" aria-hidden />
      </Button>
      {open ? (
        <div role="menu" aria-label={translate("Actions")} onKeyDown={(e) => menuKeys(e, items.current, (refocus) => (refocus ? close() : setOpen(false)))}
          className="absolute end-0 top-full z-30 mt-1 w-56 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl">
          {actions.map((a, i) => (
            <button key={a.key} type="button" role="menuitem" tabIndex={-1}
              ref={(el) => { items.current[i] = el }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-zinc-50 focus:bg-zinc-100 focus:outline-none",
                a.kind === "danger" ? "text-rose-600" : "text-zinc-700",
                i > 0 && (a.kind ?? "read") !== (actions[i - 1].kind ?? "read") && "mt-1 border-t border-zinc-100 pt-2",
              )}
              onClick={() => pick(a)}>
              {a.icon}
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="absolute end-0 top-full z-30 mt-1 w-64 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {failed}
        </p>
      ) : null}
      {asking ? (
        <Dialog title={asking.label} onClose={() => setAsking(null)}>
          <p className="text-sm text-zinc-700">{asking.confirm!(rows)}</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAsking(null)}>{translate("Cancel")}</Button>
            <Button autoFocus
              className={asking.kind === "danger" ? "bg-rose-600 hover:bg-rose-700 focus-visible:outline-rose-600" : undefined}
              onClick={() => void go(asking)}>
              {asking.label}
            </Button>
          </div>
        </Dialog>
      ) : null}
      {report ? (
        <Dialog title={report.label} onClose={closeReport}>
          <p className="text-sm text-zinc-700">
            {translate("{done} done, {failed} not done:", {
              done: report.outcomes.filter((o) => !o.error).length,
              failed: report.outcomes.filter((o) => o.error).length,
            })}
          </p>
          <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-sm">
            {report.outcomes.filter((o) => o.error).map((o) => (
              <li key={o.key} className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-rose-700">
                <span className="font-medium">{o.label}</span>: {o.error}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end">
            <Button autoFocus onClick={closeReport}>{translate("Close")}</Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  )
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])
  // on the page body: the top bar the button sits in would clip a fixed overlay
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onMouseDown={onClose}>
      <div role="alertdialog" aria-modal="true" aria-label={title}
        className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="mb-2 text-base font-semibold text-zinc-900">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}
