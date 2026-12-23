import { useEffect, useRef, useState, type ReactNode } from "react"
import { Columns3, Download, Search, Star, StarOff } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { serverError, updateResource } from "../lib/resource"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { cur, fmtAmount } from "../lib/money"
import { t as translate, useT } from "../lib/i18n"
import { pushDone } from "../lib/notifications"
import { shortDay } from "../lib/shortDay"
import { todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"
import { Avatar } from "../components/ui/avatar"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import {
  SelectBox,
  PrimaryAction,
  copySelectedAction,
  runEach,
  type BulkAction,
  exportSelectedAction,
  useRowSelection,
} from "../components/ui/row-selection"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card"
import { downloadCsv } from "../lib/csv"

interface GuestRow {
  name: string
  full_name: string
  phone: string | null
  email: string | null
  vip: 0 | 1
  bookings: number
  stays: number
  nights: number
  lifetime_value: number
  last_stay: string | null
}

const PAGE = 25
/** The server sends at most this many guests at once. */
const MOST = 200

interface Column {
  id: string
  label: string
  csv: (g: GuestRow) => string | number
  className?: string
  tone?: string
  end?: boolean
  render: (g: GuestRow) => ReactNode
}

const money = (n: number) => `${cur()}${fmtAmount(n)}`

const COLUMNS: Column[] = [
  { id: "full_name", label: "Guest", csv: (g) => g.full_name, className: "w-full max-w-0 min-w-36", render: () => null },
  // a narrow list says the phone and the email under the name
  { id: "phone", label: "Phone", csv: (g) => g.phone ?? "", className: "hidden whitespace-nowrap @[48rem]:table-cell", tone: "text-zinc-600",
    render: (g) => g.phone || "-" },
  { id: "email", label: "Email", csv: (g) => g.email ?? "", className: "hidden max-w-56 truncate @[64rem]:table-cell", tone: "text-zinc-600",
    render: (g) => (g.email ? <span title={g.email}>{g.email}</span> : "-") },
  { id: "bookings", label: "Bookings", csv: (g) => g.bookings, end: true, render: (g) => g.bookings },
  { id: "stays", label: "Stays", csv: (g) => g.stays, end: true, render: (g) => g.stays },
  { id: "nights", label: "Nights", csv: (g) => g.nights, end: true, render: (g) => g.nights },
  { id: "lifetime_value", label: "Lifetime value", csv: (g) => g.lifetime_value, end: true,
    className: "whitespace-nowrap", tone: "font-medium text-zinc-900", render: (g) => fmtAmount(g.lifetime_value) },
  { id: "last_stay", label: "Last stay", csv: (g) => g.last_stay ?? "", className: "whitespace-nowrap", tone: "text-zinc-600",
    render: (g) => <LastStay g={g} /> },
]

function LastStay({ g }: { g: GuestRow }) {
  return g.last_stay ? <>{shortDay(g.last_stay)}</> : <Badge tone="zinc">{translate("never")}</Badge>
}

/** The guest, with the phone and the email where the list has no room for
 *  their columns. */
function Name({ g, on, phone }: { g: GuestRow; on: (id: string) => boolean; phone?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={g.full_name || g.name} />
      <div className="min-w-0">
        {on("full_name") ? (
          <div className="flex items-center gap-1">
            <Link to={`/guests/${encodeURIComponent(g.name)}`} onClick={(e) => e.stopPropagation()}
              className="truncate font-medium text-zinc-900 hover:underline" title={g.full_name}>
              {g.full_name}
            </Link>
            {g.vip ? <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" role="img" aria-label={translate("VIP")} /> : null}
          </div>
        ) : null}
        {on("phone") && g.phone ? <div className={cn("truncate text-xs text-zinc-500", !phone && "@[48rem]:hidden")}>{g.phone}</div> : null}
        {on("email") && g.email ? <div className={cn("truncate text-xs text-zinc-500", !phone && "@[64rem]:hidden")}>{g.email}</div> : null}
      </div>
    </div>
  )
}

const guestKey = (g: GuestRow) => g.name

// ponytail: per browser, like ResourceScreen's columns; move to Frappe user settings if desks share PCs
const COLS_KEY = "kamra:cols:Guest"

const TOOL = "flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-sm text-zinc-500 hover:bg-zinc-50 hover:text-zinc-700 disabled:opacity-50"

export default function Guests() {
  const { t } = useT()
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(COLS_KEY) || '["email"]'))
    } catch {
      return new Set(["email"])
    }
  })
  const toggleCol = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else if (next.size < COLUMNS.length - 1) next.add(id)
      try {
        localStorage.setItem(COLS_KEY, JSON.stringify([...next]))
      } catch {
        /* private window: the choice lasts for this visit */
      }
      return next
    })
  const on = (id: string) => !hidden.has(id)
  const shown = COLUMNS.filter((c) => on(c.id))
  const [rows, setRows] = useState<GuestRow[] | null>(null)
  const [error, setError] = useState("")
  const [search, setSearch] = useState("")
  // what the rows on screen were searched for
  const [asked, setAsked] = useState("")
  const [page, setPage] = useState(0)
  const navigate = useNavigate()
  const { allowed } = useAuth()
  const [reloadKey, setReloadKey] = useState(0)
  const reload = () => setReloadKey((k) => k + 1)

  useEffect(() => {
    let live = true
    const q = search.trim()
    const timer = setTimeout(() => {
      call<GuestRow[]>("kamra.api.guests_with_stats", { search: q || undefined }).then(
        (r) => {
          if (!live) return
          setRows(r)
          setAsked(q)
          setError("")
        },
        (e) => live && setError(serverError(e)),
      )
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [search, reloadKey])
  useEffect(() => setPage(0), [asked])

  // VIP on or off for the ticked guests, each saved as if edited alone
  const canEdit = allowed("Guest", "write", ["Front Desk", "Hotel Admin", "System Manager"])
  const vipAction = (vip: boolean): BulkAction<GuestRow> => ({
    key: vip ? "vip-on" : "vip-off",
    label: vip ? t("Mark as VIP") : t("Remove VIP"),
    icon: vip ? <Star className="size-4" aria-hidden /> : <StarOff className="size-4" aria-hidden />,
    kind: "change",
    hidden: !canEdit,
    confirm: (list) => vip
      ? t("Mark {n} guests as VIP?", { n: list.length })
      : t("Remove VIP from {n} guests?", { n: list.length }),
    run: async (list) => {
      const out = await runEach(list, (g) => ({ key: g.name, label: g.full_name }),
        (g) => updateResource("Guest", g.name, { vip: vip ? 1 : 0 }), serverError)
      const n = out.filter((o) => !o.error).length
      if (n) pushDone(vip ? t("Marked as VIP: {n}", { n }) : t("VIP removed: {n}", { n }))
      reload()
      return out
    },
  })

  const all = rows ?? []
  const pages = Math.max(1, Math.ceil(all.length / PAGE))
  const visible = all.slice(page * PAGE, page * PAGE + PAGE)
  const selection = useRowSelection<GuestRow>(all, guestKey, [asked, page])
  const headState = selection.state(visible)
  const tick = (g: GuestRow) => (
    <SelectBox checked={selection.isSelected(g)} onChange={() => selection.toggle(g)}
      label={t("Select {name}", { name: g.full_name })} />
  )
  const openGuest = (g: GuestRow) => navigate(`/guests/${encodeURIComponent(g.name)}`)

  function exportCsv(list: GuestRow[]) {
    downloadCsv(`guests-${todayPlus(0)}.csv`,
      shown.map((c) => t(c.label)), list.map((g) => shown.map((c) => c.csv(g))))
  }

  return (
    <>
      <PageTitle>{t("All guests")}</PageTitle>
      <OutreachReview />
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-56 text-sm text-zinc-500">
          {t("Every guest, their stays and lifetime value. Click for the full journey.")}
        </p>
        <div className="flex items-center gap-2">
          <ColumnPicker hidden={hidden} onToggle={toggleCol} />
          <button type="button" onClick={() => exportCsv(all)} disabled={!all.length} className={TOOL}
            title={t("Download the current view as CSV (Excel-ready)")}>
            <Download className="size-4" aria-hidden />
            {t("Export")}
          </button>
        </div>
      </div>
      <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-2 size-4 text-zinc-400" aria-hidden />
          <input
            className="w-60 rounded-lg border border-zinc-300 bg-white py-1.5 ps-8 pe-3 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
            placeholder={t("Name or phone…")}
            aria-label={t("Name or phone…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <PrimaryAction
          selected={selection.selected}
          onClear={selection.clear}
          direct={[vipAction(true), vipAction(false)]}
          actions={[
            exportSelectedAction<GuestRow>(exportCsv),
            copySelectedAction<GuestRow>((list) => ({
              header: shown.map((c) => t(c.label)),
              rows: list.map((g) => shown.map((c) => c.csv(g))),
            })),
          ]}
        />
      </div>
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}

      {rows === null ? (
        error ? null : (
          <div className="space-y-3" aria-hidden>
            {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-zinc-100" />)}
          </div>
        )
      ) : all.length === 0 ? (
        <p className="border-y border-zinc-100 py-10 text-center text-sm text-zinc-500">
          {asked ? t("No guests match “{q}”", { q: asked }) : t("No guests yet")}
          {asked ? (
            <button type="button" onClick={() => setSearch("")} className="ms-2 font-medium text-brand-700 hover:underline">
              {t("Clear")}
            </button>
          ) : null}
        </p>
      ) : (
        <>
          <ul className="divide-y divide-zinc-100 border-y border-zinc-100 text-sm sm:hidden">
            {visible.map((g) => (
              <li key={g.name} className="flex cursor-pointer gap-3 py-3" onClick={() => openGuest(g)}>
                <span className="pt-1.5" onClick={(e) => e.stopPropagation()}>{tick(g)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1"><Name g={g} on={on} phone /></div>
                    {on("lifetime_value") ? <span className="font-medium tabular-nums text-zinc-900">{money(g.lifetime_value)}</span> : null}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-zinc-500">
                    {["bookings", "stays", "nights"].filter(on).map((id) => {
                      const c = COLUMNS.find((x) => x.id === id)!
                      return <span key={id}>{t(c.label)} {c.csv(g)}</span>
                    })}
                    {on("last_stay") ? <span>{t("Last stay")} <LastStay g={g} /></span> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="@container hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-xs font-medium text-zinc-500">
                  <th className="w-9 py-2.5 pe-2 ps-2.5">
                    <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
                      onChange={() => selection.toggleAll(visible)} label={t("Select all")} />
                  </th>
                  {shown.map((c) => (
                    <th key={c.id} className={cn("px-2 py-2.5 font-medium", c.className, c.end ? "text-end" : "text-start")}>
                      {c.id === "lifetime_value" ? t("Lifetime {cur}", { cur: cur() }) : t(c.label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {visible.map((g) => (
                  <tr key={g.name} className="cursor-pointer hover:bg-zinc-50" onClick={() => openGuest(g)}>
                    <td className="py-2.5 pe-2 ps-2.5" onClick={(e) => e.stopPropagation()}>{tick(g)}</td>
                    {shown.map((c) => (
                      <td key={c.id} className={cn("px-2 py-2.5 tabular-nums", c.className, c.tone, c.end && "text-end")}>
                        {c.id === "full_name" ? <Name g={g} on={on} /> : c.render(g)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {all.length > PAGE ? (
            <div className="mt-3 flex items-center justify-between text-sm text-zinc-500">
              <span>{t("Page {n} of {m}", { n: page + 1, m: pages })}</span>
              <div className="flex gap-2">
                <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{t("Previous")}</Button>
                <Button variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t("Next")}</Button>
              </div>
            </div>
          ) : null}
          {all.length >= MOST ? (
            <p className="mt-3 text-xs text-zinc-500">{t("Only {n} guests are shown. Search to find the others.", { n: MOST })}</p>
          ) : null}
        </>
      )}
    </>
  )
}

function ColumnPicker({ hidden, onToggle }: { hidden: Set<string>; onToggle: (id: string) => void }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", away)
    document.addEventListener("keydown", key)
    return () => {
      document.removeEventListener("mousedown", away)
      document.removeEventListener("keydown", key)
    }
  }, [open])
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={TOOL}
        title={t("Choose which columns this table shows")}>
        <Columns3 className="size-4" aria-hidden />
        {t("Columns")}
      </button>
      {open ? (
        <div className="absolute start-0 z-30 mt-1 w-60 rounded-xl border border-zinc-200 bg-white p-2 shadow-xl sm:start-auto sm:end-0">
          <p className="px-2 pb-1 pt-1.5 text-xs text-zinc-500">{t("Choose which columns this table shows")}</p>
          {COLUMNS.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-50">
              <input type="checkbox" className="size-4 accent-brand-600" checked={!hidden.has(c.id)} onChange={() => onToggle(c.id)} />
              {t(c.label)}
            </label>
          ))}
          <button type="button" onClick={() => setOpen(false)}
            className="mt-1 w-full rounded-lg px-2 py-1.5 text-start text-sm font-medium text-brand-700 hover:bg-zinc-50">
            {t("Done")}
          </button>
        </div>
      ) : null}
    </div>
  )
}

interface OutreachDraft {
  name: string
  guest: string
  guest_name: string
  kind: "Post-stay" | "Win-back"
  repeat_guest: 0 | 1
  channel: string
  recipient: string
  message: string
}

/** Thank-you and come-back messages waiting for staff (Settings → Front Desk
 *  → After the stay → Draft for review). Hidden when there are none. */
function OutreachReview() {
  const { t } = useT()
  const navigate = useNavigate()
  const [drafts, setDrafts] = useState<OutreachDraft[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    call<OutreachDraft[]>("kamra.guest_outreach.outreach_drafts", {
      property: getCurrentProperty(),
    }).then(setDrafts, () => setDrafts([]))
  }, [])

  async function act(d: OutreachDraft, send: boolean) {
    setBusy(d.name)
    setError("")
    try {
      const r = await call<{ status: string; error?: string }>(
        send ? "kamra.guest_outreach.approve_outreach" : "kamra.guest_outreach.discard_outreach",
        { outreach: d.name },
      )
      if (r.status === "Failed") setError(t("Not sent: {reason}", { reason: r.error || "" }))
      setDrafts((all) => all.filter((x) => x.name !== d.name))
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  if (drafts.length === 0) return null
  return (
    <Card className="mb-4">
      <CardHeader>
        <div>
          <CardTitle>{t("Messages to review")}</CardTitle>
          <p className="mt-0.5 text-xs text-zinc-400">
            {t("Thank-you and come-back messages to guests who agreed to marketing. Nothing is sent until you press Send.")}
          </p>
        </div>
      </CardHeader>
      <CardContent>
        {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
        <ul className="divide-y divide-zinc-100">
          {drafts.map((d) => (
            <li key={d.name} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <button
                    className="font-medium hover:underline"
                    onClick={() => navigate(`/guests/${encodeURIComponent(d.guest)}`)}
                  >
                    {d.guest_name}
                  </button>
                  <Badge tone="zinc">{d.kind === "Post-stay" ? t("Thank-you") : t("Come-back")}</Badge>
                  {Boolean(d.repeat_guest) && <Badge tone="zinc">{t("Repeat guest")}</Badge>}
                  <span className="text-xs text-zinc-400">
                    {t(d.channel)} · {d.recipient}
                  </span>
                </div>
                <p className="mt-1 text-sm text-zinc-600">{d.message}</p>
              </div>
              <div className="flex gap-2">
                <Button disabled={busy === d.name} onClick={() => act(d, true)}>
                  {t("Send")}
                </Button>
                <Button variant="outline" disabled={busy === d.name} onClick={() => act(d, false)}>
                  {t("Discard")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
