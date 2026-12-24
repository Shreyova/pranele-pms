import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Hand } from "lucide-react"

import { useBulkAssign } from "../components/BulkAssign"
import { InfoTip } from "../components/InfoTip"
import NewTicketSheet from "../components/NewTicketSheet"
import TicketSheet from "../components/TicketSheet"
import { TicketPriority, TicketStatus, TicketTime } from "../components/ticketSigns"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import {
  PrimaryAction,
  SelectBox,
  copySelectedAction,
  exportSelectedAction,
  runEach,
  useRowSelection,
  type BulkAction,
} from "../components/ui/row-selection"
import { Problem } from "../components/ui/section-card"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { downloadCsv } from "../lib/csv"
import { useT } from "../lib/i18n"
import { useRealtime } from "../lib/realtime"
import { listResource, serverError } from "../lib/resource"
import { roomNo, span, TICKET_CATEGORIES, TICKET_PRIORITIES, ticketHolder, ticketOpen, type Staff, type Ticket } from "../lib/tickets"
import { cn } from "../lib/utils"

type View = "open" | "mine" | "unassigned" | "overdue" | "resolved" | "all"

interface Counts {
  open: number
  mine: number
  unassigned: number
  overdue: number
  resolved: number
  all: number
}

const VIEWS: { id: View; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "mine", label: "Mine" },
  { id: "unassigned", label: "Unassigned" },
  { id: "overdue", label: "Overdue" },
  { id: "resolved", label: "Resolved" },
  { id: "all", label: "All" },
]

const inputCls = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

/** Guest requests, the most urgent deadline first. */
export default function Tickets() {
  const { t } = useT()
  const [params, setParams] = useSearchParams()
  const [loaded, setLoaded] = useState<Ticket[] | null>(null)
  const [counts, setCounts] = useState<Counts | null>(null)
  const [view, setView] = useState<View>(() => VIEWS.find((v) => v.id === params.get("view"))?.id ?? "open")
  const [category, setCategory] = useState("")
  const [priority, setPriority] = useState("")
  const [q, setQ] = useState("")
  const [older, setOlder] = useState(0)
  const [staff, setStaff] = useState<Staff[]>([])
  const [selected, setSelected] = useState<string | null>(params.get("ticket"))
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [rooms, setRooms] = useState<string[]>([])
  const rows = useMemo(() => loaded ?? [], [loaded])
  const latest = useRef(0)
  /** the tab and filters the rows shown are for */
  const shownFor = useRef("")

  const load = useCallback(() => {
    // an answer for the filters before these comes too late
    const mine = ++latest.current
    const asked = [view, category, priority, q, older].join("|")
    call<{ tickets: Ticket[]; counts: Counts }>("kamra.tickets.tickets_search", {
      property: getCurrentProperty(),
      view,
      category: category || undefined,
      priority: priority || undefined,
      q: q || undefined,
      older_than_days: older || undefined,
    })
      .then((r) => {
        if (mine !== latest.current) return
        shownFor.current = asked
        setLoaded(r.tickets)
        setCounts(r.counts)
        setFailed(null)
      })
      .catch((e) => {
        if (mine !== latest.current) return
        setFailed(serverError(e))
        // rows of another tab would pass for this one's
        if (shownFor.current !== asked) setLoaded(null)
      })
  }, [view, category, priority, q, older])

  useEffect(() => {
    const h = setTimeout(load, q ? 250 : 0)
    return () => clearTimeout(h)
  }, [load, q])
  useRealtime(load)
  useEffect(() => {
    listResource("Room", {
      fields: ["name"],
      filters: [["property", "=", getCurrentProperty()]],
      orderBy: "room_number asc",
      limit: 1000,
    })
      .then((r) => setRooms(r.map((x) => x.name)))
      .catch(() => {}) // a ticket needs no room
    call<Staff[]>("kamra.tickets.ticket_assignees", { property: getCurrentProperty() })
      .then(setStaff)
      .catch(() => setStaff([]))
  }, [])

  function openTicket(name: string | null) {
    setSelected(name)
    const next = new URLSearchParams(params)
    if (name) next.set("ticket", name)
    else next.delete("ticket")
    setParams(next, { replace: true })
  }

  async function claim(ticket: string) {
    setBusy(ticket)
    setError(null)
    try {
      await call("kamra.tickets.claim_ticket", { ticket })
      load()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  // tick tickets and act on them together, each through its one-at-a-time call
  const { allowed } = useAuth()
  const mayWork = allowed("Service Ticket", "work_requests", ["Front Desk", "Housekeeping", "Housekeeping Supervisor", "Hotel Admin", "System Manager"])
  // housekeepers work requests; the desk raises them
  const mayCreate = allowed("Service Ticket", "handle_requests", ["Front Desk", "Hotel Admin", "System Manager"])
  const selection = useRowSelection<Ticket>(rows, (r) => r.name, [view, category, priority, q, older])
  const headState = selection.state(rows)
  const describe = (r: Ticket) => ({ key: r.name, label: `${r.name} · ${r.subject}` })
  const asTable = (list: Ticket[]) => ({
    header: [t("Ticket"), t("Subject"), t("Priority"), t("Category"), t("Room"), t("Status"), t("Assigned to")],
    rows: list.map((r) => [r.name, r.subject, r.priority, r.category, r.room ? roomNo(r.room) : "",
      r.status, r.assigned_to_name || r.assigned_to_user || ""]),
  })
  const assign = useBulkAssign<Ticket>({
    people: () => Promise.resolve(staff),
    assign: (r, user) => call("kamra.tickets.assign_ticket", { ticket: r.name, user }),
    describe,
    hidden: !mayWork,
    after: load,
  })
  const ticketActions: BulkAction<Ticket>[] = [
    exportSelectedAction<Ticket>((list) => {
      const { header, rows: body } = asTable(list)
      downloadCsv(`tickets-${new Date().toISOString().slice(0, 10)}`, header, body)
    }),
    copySelectedAction<Ticket>(asTable),
    assign.action,
    {
      key: "claim",
      label: t("Take them"),
      icon: <Hand className="size-4" aria-hidden />,
      kind: "change",
      hidden: !mayWork,
      confirm: (list) => t("Take {n} tickets yourself?", { n: list.length }),
      run: async (list) => {
        const out = await runEach(list, describe, (r) => call("kamra.tickets.claim_ticket", { ticket: r.name }), serverError)
        load()
        return out
      },
    },
  ]

  const filtered = !!(category || priority || q.trim() || older)
  const take = (row: Ticket) => ticketOpen(row.status) && !row.assigned_to_user ? (
    <Button variant="outline" disabled={busy === row.name} onClick={(e) => { e.stopPropagation(); claim(row.name) }}>{t("Take it")}</Button>
  ) : null
  const box = (row: Ticket) => (
    <SelectBox checked={selection.isSelected(row)} onChange={() => selection.toggle(row)} label={t("Select {name}", { name: row.subject })} />
  )
  const all = (
    <SelectBox checked={headState === "all"} indeterminate={headState === "some"} onChange={() => selection.toggleAll(rows)} label={t("Select all")} />
  )
  /** its name, which opens it, and what tells two alike apart */
  const subject = (row: Ticket) => (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); openTicket(row.name) }}
        className="break-words rounded text-start font-medium text-zinc-900 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600">
        {row.subject}
      </button>
      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
        <span>{row.name}</span>
        {row.guest_name ? <span>{row.guest_name}</span> : null}
        <span>{t("Age")}: {span(Math.round(row.age_hours * 60))}</span>
        {row.source !== "Manual" ? <Badge tone="brand">{t(row.source)}</Badge> : null}
        {row.linked_count ? <Badge tone="sky">{t("Linked: {n} more", { n: row.linked_count })}</Badge> : null}
      </span>
    </>
  )
  const holder = (row: Ticket) => (
    <span className={ticketOpen(row.status) && !row.assigned_to_user ? "text-zinc-500" : undefined}>{ticketHolder(row)}</span>
  )
  const th = "whitespace-nowrap py-2 pe-3 font-medium"
  const td = "py-2.5 pe-3 align-top"

  return (
    <>
      <PageTitle>{t("Service Tickets")}</PageTitle>
      <PrimaryAction
        selected={selection.selected}
        onClear={selection.clear}
        actions={ticketActions}
        add={mayCreate ? { label: t("New ticket"), short: t("Ticket"), onClick: () => setCreating(true) } : undefined}
        topBar
      />
      <div className="@container space-y-3">
        <Problem text={error} />
        {failed ? <LoadFailedBanner error={failed} onRetry={load} /> : null}

        <div className="flex items-center gap-2">
          <div className="flex max-w-full overflow-x-auto rounded-xl bg-zinc-100 p-1" role="tablist" aria-label={t("Status")}>
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}
                className={cn("h-8 whitespace-nowrap rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
                  view === v.id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900")}>
                {t(v.label)}
                {counts ? <span className="ms-1.5 text-xs font-normal tabular-nums text-zinc-600">{counts[v.id]}</span> : null}
              </button>
            ))}
          </div>
          <InfoTip label={t("Service Tickets")}>{t("Guest requests with deadlines by priority - set them in Settings → Operations")}</InfoTip>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" className={cn(inputCls, "w-full @[44rem]:w-60")} aria-label={t("Search subject, room, guest, id")}
            placeholder={t("Search subject, room, guest, id")} value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={inputCls} aria-label={t("Category")} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t("All categories")}</option>
            {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </select>
          <select className={inputCls} aria-label={t("Priority")} value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">{t("Any priority")}</option>
            {TICKET_PRIORITIES.map((p) => <option key={p} value={p}>{t(p)}</option>)}
          </select>
          <select className={inputCls} aria-label={t("Age")} value={older} onChange={(e) => setOlder(Number(e.target.value))}>
            <option value={0}>{t("Any age")}</option>
            <option value={1}>{t("Open for over 1 day")}</option>
            <option value={3}>{t("Open for over 3 days")}</option>
            <option value={7}>{t("Open for over 7 days")}</option>
            <option value={30}>{t("Open for over 30 days")}</option>
          </select>
        </div>

        {!loaded ? (failed ? null : (
          <div className="h-72 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        )) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-500">
            {view === "open" && !filtered ? t("No open tickets - a quiet day at the desk.") : t("No tickets match.")}
          </p>
        ) : (
          <>
            <table className="w-full text-sm text-zinc-700 @max-[48rem]:hidden">
              <thead>
                <tr className="border-b border-zinc-200 text-start text-xs text-zinc-600 [&>th]:text-start">
                  <th className="py-2 pe-3 ps-2.5">{all}</th>
                  <th className={cn(th, "w-2/5")}>{t("Ticket")}</th>
                  <th className={th}>{t("Room")}</th>
                  <th className={th}>{t("Category")}</th>
                  <th className={th}>{t("Priority")}</th>
                  <th className={th}>{t("Who has it")}</th>
                  <th className={th}>{t("Time left")}</th>
                  <th className={th}>{t("Status")}</th>
                  <th className="py-2"><span className="sr-only">{t("Take it")}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name} onClick={() => openTicket(row.name)} className="cursor-pointer border-b border-zinc-100 hover:bg-zinc-50">
                    <td className="py-2.5 pe-3 ps-2.5 align-top" onClick={(e) => e.stopPropagation()}>{box(row)}</td>
                    <td className={td}>{subject(row)}</td>
                    <td className={td}>{row.room ? roomNo(row.room) : "-"}</td>
                    <td className={td}>{t(row.category)}</td>
                    <td className={td}><TicketPriority priority={row.priority} /></td>
                    <td className={td}>{holder(row)}</td>
                    <td className={td}><TicketTime ticket={row} /></td>
                    <td className={td}><TicketStatus status={row.status} /></td>
                    <td className="whitespace-nowrap py-1.5 text-end align-top">{take(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="@[48rem]:hidden">
              <label className="flex items-center gap-3 border-b border-zinc-200 pb-2 text-xs text-zinc-600">{all}{t("Select all")}</label>
              <ul>
                {rows.map((row) => (
                  <li key={row.name} onClick={() => openTicket(row.name)} className="flex cursor-pointer gap-3 border-b border-zinc-100 py-3 text-sm text-zinc-700">
                    <span onClick={(e) => e.stopPropagation()}>{box(row)}</span>
                    <div className="min-w-0 flex-1">
                      {subject(row)}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <TicketPriority priority={row.priority} />
                        <TicketTime ticket={row} />
                        <span>{t(row.category)}</span>
                        {row.room ? <span>{t("Room {n}", { n: roomNo(row.room) })}</span> : null}
                        <TicketStatus status={row.status} />
                        {holder(row)}
                      </div>
                    </div>
                    <span className="whitespace-nowrap">{take(row)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>

      {assign.form}
      {selected ? (
        <TicketSheet key={selected} name={selected} staff={staff} onClose={() => openTicket(null)} onChanged={load} onOpen={openTicket} />
      ) : null}
      {creating ? (
        <NewTicketSheet rooms={rooms} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load() }} />
      ) : null}
    </>
  )
}
