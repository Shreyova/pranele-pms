import { useEffect, useState } from "react"
import { CircleCheck, TriangleAlert } from "lucide-react"

import { TicketPriority, TicketStatus } from "./ticketSigns"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Problem, SectionCard } from "./ui/section-card"
import { Sheet } from "./ui/sheet"
import { Stat } from "./ui/stat"
import { call } from "../lib/api"
import { useT } from "../lib/i18n"
import { serverError } from "../lib/resource"
import { clock } from "../lib/shortDay"
import { roomNo, span, ticketOpen, type Staff, type TicketDetail, type TicketEvent } from "../lib/tickets"
import { cn } from "../lib/utils"

const inputCls = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

/** One ticket in full: SLA, who has it, who solved it, the timeline. */
export default function TicketSheet({
  name,
  staff,
  onClose,
  onChanged,
  onOpen,
}: {
  name: string
  staff: Staff[]
  onClose: () => void
  onChanged: () => void
  onOpen: (ticket: string) => void
}) {
  const { t } = useT()
  const [d, setD] = useState<TicketDetail | null>(null)
  const [note, setNote] = useState("")
  const [resolution, setResolution] = useState("")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    call<TicketDetail>("kamra.tickets.ticket_detail", { ticket: name })
      .then(setD)
      .catch((e) => setErr(serverError(e)))
  }, [name])

  async function act(method: string, args: Record<string, unknown>, after?: () => void) {
    setBusy(true)
    setErr(null)
    try {
      setD(await call<TicketDetail>(`kamra.tickets.${method}`, { ticket: name, ...args }))
      after?.()
      onChanged()
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const isOpen = !!d && ticketOpen(d.status)
  const late = !!d && Boolean(d.breached || d.overdue)
  const eventText = (e: TicketEvent) => {
    const who = e.by_name || e.by || t("Someone")
    switch (e.kind) {
      case "Created":
        return t("{who} raised it ({source})", { who, source: e.to_value || t("Manual") })
      case "Assigned":
        return e.to_value
          ? t("{who} assigned it to {to}", { who, to: e.to_name || e.to_value })
          : t("{who} took the assignee off", { who })
      case "Status":
        return t("{who} moved it from {a} to {b}", { who, a: t(e.from_value || "-"), b: t(e.to_value || "-") })
      case "Reopened":
        return t("{who} reopened it", { who })
      case "Priority":
        return t("{who} changed priority {a} to {b}", { who, a: t(e.from_value || "-"), b: t(e.to_value || "-") })
      default:
        return t("{who} added a note", { who })
    }
  }

  const fact = "text-zinc-900"
  return (
    <Sheet wide title={d ? d.subject : name} description={d?.name} onClose={onClose}>
      {err ? <Problem text={err} /> : null}
      {!d ? (
        err ? null : <div className="h-72 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat tint="bg-zinc-100" label={t("Age")}>{span(Math.round(d.age_hours * 60))}</Stat>
            <Stat tint={d.overdue ? "bg-rose-50" : "bg-brand-50"} label={isOpen ? (d.overdue ? t("Overdue by") : t("Time left")) : t("Solved in")}>
              {span(isOpen ? d.minutes_left : d.resolve_minutes)}
            </Stat>
            <Stat tint="bg-zinc-100" label={t("First response")}>{d.response_minutes == null ? t("None yet") : span(d.response_minutes)}</Stat>
            <Stat tint={late ? "bg-rose-50" : "bg-emerald-50"} label={t("SLA")}>
              <span className="inline-flex items-center gap-1.5">
                {late ? <TriangleAlert className="size-4 text-rose-600" aria-hidden /> : <CircleCheck className="size-4 text-emerald-600" aria-hidden />}
                {late ? t("Breached") : t("Within")}
              </span>
            </Stat>
          </div>

          <SectionCard title={t("Details")} tint="bg-zinc-100">
            {d.description ? <p className="mb-3 whitespace-pre-wrap text-sm text-zinc-900">{d.description}</p> : null}
            <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2 text-sm [&>dt]:text-zinc-600">
              <dt>{t("Status")}</dt>
              <dd className={cn(fact, "flex flex-wrap items-center gap-2")}>
                <TicketStatus status={d.status} />
                {d.reopened_count ? <Badge tone="rose">{t("Reopened {n}x", { n: d.reopened_count })}</Badge> : null}
              </dd>
              <dt>{t("Priority")}</dt>
              <dd className={fact}><TicketPriority priority={d.priority} /></dd>
              <dt>{t("Category")}</dt>
              <dd className={fact}>{t(d.category)}</dd>
              <dt>{t("Room")}</dt>
              <dd className={fact}>{d.room ? roomNo(d.room) : t("No room")}</dd>
              {d.linked.length > 0 ? (
                <>
                  <dt>{t("Same problem in other rooms")}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {d.linked.map((l) => (
                      <button key={l.name} type="button" onClick={() => onOpen(l.name)}
                        className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-2 py-0.5 text-zinc-900 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-brand-600">
                        {l.room ? t("Room {n}", { n: roomNo(l.room) }) : l.name}
                        <span className="text-xs text-zinc-600"><TicketStatus status={l.status} /></span>
                      </button>
                    ))}
                  </dd>
                </>
              ) : null}
              {d.guest_name ? <><dt>{t("Guest")}</dt><dd className={fact}>{d.guest_name}</dd></> : null}
              <dt>{t("Created")}</dt>
              <dd className={cn(fact, "flex flex-wrap items-center gap-2")}>
                {clock(d.creation)}
                {d.source !== "Manual" ? <Badge tone="brand">{t(d.source)}</Badge> : null}
              </dd>
              {isOpen ? null : (
                <>
                  <dt>{t("Solved by")}</dt>
                  <dd className={fact}>
                    {d.resolved_by_name || t("not recorded (before tracking)")}
                    {d.resolved_on ? ` · ${clock(d.resolved_on)}` : ""}
                    {d.resolution_note ? <span className="block text-zinc-600">{d.resolution_note}</span> : null}
                  </dd>
                </>
              )}
              <dt>{t("Assigned to")}</dt>
              <dd>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label={t("Assigned to")} className={cn(inputCls, "w-56 max-w-full")} disabled={busy || !isOpen}
                    value={d.assigned_to_user ?? ""} onChange={(e) => act("assign_ticket", { user: e.target.value || null })}>
                    <option value="">{t("Unassigned")}</option>
                    {/* someone who no longer works here still shows */}
                    {d.assigned_to_user && !staff.some((u) => u.user === d.assigned_to_user)
                      ? <option value={d.assigned_to_user}>{d.assigned_to_name || d.assigned_to_user}</option> : null}
                    {staff.map((u) => <option key={u.user} value={u.user}>{u.name}</option>)}
                  </select>
                  {isOpen ? <Button variant="outline" disabled={busy} onClick={() => act("claim_ticket", {})}>{t("Assign to me")}</Button> : null}
                </div>
                {d.assigned_to_user && d.assigned_at ? (
                  <p className="mt-1 text-xs text-zinc-600">{t("Assigned by {who} on {when}", { who: d.assigned_by_name || "-", when: clock(d.assigned_at) })}</p>
                ) : null}
              </dd>
            </dl>
          </SectionCard>

          {isOpen ? (
            <SectionCard title={t("Move it on")} tint="bg-brand-50">
              <div className="flex flex-wrap gap-2">
                {d.status === "Open" ? <Button variant="outline" disabled={busy} onClick={() => act("start_ticket", {})}>{t("Start work")}</Button> : null}
                <input className={cn(inputCls, "min-w-48 flex-1")} aria-label={t("What was done? (kept with the ticket)")}
                  placeholder={t("What was done? (kept with the ticket)")} value={resolution} onChange={(e) => setResolution(e.target.value)} />
                <Button disabled={busy} onClick={() => act("resolve_ticket", { resolution_note: resolution }, () => setResolution(""))}>{t("Mark solved")}</Button>
              </div>
            </SectionCard>
          ) : (
            <SectionCard title={t("Came back?")} tint="bg-amber-50">
              <div className="flex flex-wrap gap-2">
                <input className={cn(inputCls, "min-w-48 flex-1")} aria-label={t("Why is it being reopened?")}
                  placeholder={t("Why is it being reopened?")} value={reason} onChange={(e) => setReason(e.target.value)} />
                <Button variant="outline" disabled={busy || reason.trim().length < 3} onClick={() => act("reopen_ticket", { reason }, () => setReason(""))}>{t("Reopen")}</Button>
              </div>
            </SectionCard>
          )}

          <SectionCard title={t("Timeline")} tint="bg-zinc-100">
            <ol className="ms-1 space-y-3 border-s border-zinc-200 ps-4">
              {d.events.map((e, i) => (
                <li key={i} className="relative text-sm">
                  <span className="absolute -start-[21px] top-1.5 size-2 rounded-full bg-zinc-400" aria-hidden />
                  <p className="text-zinc-900">{eventText(e)}</p>
                  {e.note && e.kind !== "Created" ? <p className="text-zinc-600">{e.note}</p> : null}
                  <p className="text-xs text-zinc-500">{clock(e.at)}</p>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">
              <input className={cn(inputCls, "min-w-48 flex-1")} aria-label={t("Add a note: who was called, what was tried")}
                placeholder={t("Add a note: who was called, what was tried")} value={note} onChange={(e) => setNote(e.target.value)} />
              <Button variant="outline" disabled={busy || !note.trim()} onClick={() => act("add_ticket_note", { note }, () => setNote(""))}>{t("Add note")}</Button>
            </div>
          </SectionCard>
        </div>
      )}
    </Sheet>
  )
}
