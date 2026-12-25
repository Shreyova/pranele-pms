import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { Bot, ChevronDown } from "lucide-react"

import { InfoTip } from "../components/InfoTip"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { fmtWhen, prettyAction } from "../lib/activity"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { useRealtime } from "../lib/realtime"
import { serverError } from "../lib/resource"
import { cn } from "../lib/utils"

interface SignInRow {
  name: string
  creation: string
  user: string
  full_name: string
  operation: "Login" | "Logout"
  status: string
}

interface ActivityRow {
  name: string
  creation: string
  actor: string | null
  agent_name: string | null
  action_type: string
  action_channel: string
  approval_status: string
  approver: string | null
  reference_doctype: string | null
  reference_name: string | null
  rationale: string
  minutes_saved: number
}

interface ActivityDetail extends ActivityRow {
  executed_at: string | null
  property: string
  autonomy: string | null
  before_snapshot: unknown
  after_snapshot: unknown
}

/** Roles that may see staff sign-ins (Frappe's Login / Logout records). */
const SIGN_IN_ROLES = ["Hotel Admin", "Finance", "System Manager", "Administrator"]
const PAGE = 50

const STATUS_TONE: Record<string, "zinc" | "sky" | "amber" | "rose" | "green"> = {
  Executed: "green",
  Suggested: "sky",
  Pending: "amber",
  Approved: "green",
  Rejected: "rose",
  Expired: "zinc",
}

const shortUser = (user: string | null) => (user ?? "system").split("@")[0]

const th = "px-3 py-2.5 text-start font-medium first:ps-5 last:pe-5"
const td = "px-3 py-2.5 align-top first:ps-5 last:pe-5"
const note = "px-5 py-10 text-center text-sm text-zinc-600"

/** The complete ledger - every action anyone took, human or AI. Admin view. */
export default function Activity() {
  const { t } = useT()
  const property = getCurrentProperty()
  const { allowed } = useAuth()
  const [kind, setKind] = useState("")
  const canSeeSignIns = allowed("Agent Action Log", "view_sign_ins", SIGN_IN_ROLES)
  return (
    <div className="space-y-4">
      <PageTitle>{t("Activity Log")}</PageTitle>
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
          aria-label={t("Filter by who acted")}
        >
          <option value="">{t("Everyone")}</option>
          <option value="human">{t("People only")}</option>
          <option value="agent">{t("AI only")}</option>
          {canSeeSignIns && <option value="signins">{t("Staff sign-ins")}</option>}
        </select>
        <InfoTip label="Activity Log">
          {t("Everything that happened on the property, by people and by AI.")}{" "}
          {kind === "signins"
            ? t("Who signed in to and out of Kamra, newest first.")
            : t("Every action on the property, newest first - who did it and what changed.")}
        </InfoTip>
      </div>
      {/* a new filter starts again from page 1 */}
      {kind === "signins"
        ? <SignIns property={property} />
        : <Actions key={kind} property={property} kind={kind} />}
    </div>
  )
}

/** The table, with the pages under it. */
function Paged({ page, more, onPage, children }: {
  page: number
  more: boolean
  onPage: (page: number) => void
  children: ReactNode
}) {
  const { t } = useT()
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
      <div className="overflow-x-auto">{children}</div>
      <div className="flex items-center justify-between border-t border-zinc-200 px-5 py-2.5 text-sm text-zinc-600">
        <span>{t("Page {n}", { n: page + 1 })}</span>
        <div className="flex gap-2">
          <Button variant="outline" disabled={page === 0} onClick={() => onPage(page - 1)}>{t("Prev")}</Button>
          <Button variant="outline" disabled={!more} onClick={() => onPage(page + 1)}>{t("Next")}</Button>
        </div>
      </div>
    </div>
  )
}

function Actions({ property, kind }: { property: string; kind: string }) {
  const { t } = useT()
  const [rows, setRows] = useState<ActivityRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  // the page asked for last: an answer for another one comes too late
  const asked = useRef(0)

  const load = useCallback(() => {
    const mine = ++asked.current
    call<ActivityRow[]>("kamra.agents_api.activity_feed", {
      property,
      actor_kind: kind || null,
      limit: PAGE,
      start: page * PAGE,
    })
      .then((r) => {
        if (mine !== asked.current) return
        setRows(r)
        setError(null)
      })
      .catch((e) => mine === asked.current && setError(serverError(e)))
  }, [property, kind, page])
  useEffect(load, [load])
  // the ledger is live: read it again, in place, on any change
  useRealtime(load)

  if (error && !rows) return <LoadFailedBanner error={error} onRetry={load} />
  return (
    <>
      {error && <LoadFailedBanner error={error} onRetry={load} />}
      <Paged page={page} more={rows?.length === PAGE} onPage={(p) => { setRows(null); setOpen(null); setPage(p) }}>
        {!rows ? <p className={note}>{t("Loading…")}</p> : !rows.length ? <p className={note}>{t("Nothing logged yet.")}</p> : (
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
              <tr>
                <th className={cn(th, "min-w-24")}>{t("When")}</th>
                <th className={th}>{t("Who")}</th>
                <th className={cn(th, "md:w-2/5")}>{t("What")}</th>
                <th className={cn(th, "min-w-40 max-md:hidden")}>{t("On")}</th>
                <th className={cn(th, "max-sm:hidden")}>{t("Status")}</th>
                <th className="w-10"><span className="sr-only">{t("Details")}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => {
                const status = (
                  <>
                    <Badge tone={STATUS_TONE[r.approval_status] ?? "zinc"}>{t(r.approval_status)}</Badge>
                    {r.approver && <span className="ms-1 text-xs text-zinc-600">{t("by ")}{shortUser(r.approver)}</span>}
                  </>
                )
                const shown = open === r.name
                return (
                  <Fragment key={r.name}>
                    <tr className="cursor-pointer hover:bg-zinc-50" onClick={() => setOpen(shown ? null : r.name)}>
                      <td className={cn(td, "text-xs leading-5 text-zinc-600 sm:whitespace-nowrap")}>{fmtWhen(r.creation)}</td>
                      <td className={cn(td, "font-medium text-zinc-800 sm:whitespace-nowrap")}>
                        {r.agent_name ? (
                          <span className="inline-flex items-center gap-1">
                            <Bot className="size-4 shrink-0 text-brand-600" aria-hidden />{r.agent_name}
                          </span>
                        ) : shortUser(r.actor)}
                      </td>
                      <td className={td}>
                        <span className="inline-block font-medium text-zinc-800 first-letter:uppercase">{prettyAction(r.action_type)}</span>
                        {r.rationale && <p className="text-xs leading-5 text-zinc-600">{r.rationale}</p>}
                        <p className="mt-1 sm:hidden">{status}</p>
                      </td>
                      <td className={cn(td, "break-words text-xs leading-5 text-zinc-600 max-md:hidden")}>{r.reference_name ?? "-"}</td>
                      <td className={cn(td, "whitespace-nowrap max-sm:hidden")}>{status}</td>
                      <td className="pe-4 pt-2 align-top">
                        <button
                          type="button"
                          aria-expanded={shown}
                          aria-label={t("Details")}
                          onClick={(e) => { e.stopPropagation(); setOpen(shown ? null : r.name) }}
                          className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100"
                        >
                          <ChevronDown className={cn("size-4 transition-transform", shown && "rotate-180")} aria-hidden />
                        </button>
                      </td>
                    </tr>
                    {shown && (
                      <tr className="bg-zinc-50">
                        <td colSpan={6} className="px-5 py-4"><Detail name={r.name} /></td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        )}
      </Paged>
    </>
  )
}

/** Everything one entry knows, with what changed. */
function Detail({ name }: { name: string }) {
  const { t } = useT()
  const [d, setD] = useState<ActivityDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    setError(null)
    call<ActivityDetail>("kamra.agents_api.activity_detail", { name })
      .then(setD)
      .catch((e) => setError(serverError(e)))
  }, [name])
  useEffect(load, [load])
  if (error) return <LoadFailedBanner error={error} onRetry={load} />
  if (!d) return <p className="text-xs text-zinc-600">{t("Loading…")}</p>
  const facts: [string, string][] = [
    ["Logged", fmtWhen(d.creation)],
    ["Executed", d.executed_at ? fmtWhen(d.executed_at) : "-"],
    ["Actor", d.actor ?? "system"],
    ["Agent", d.agent_name ?? "-"],
    ["Channel", d.action_channel ?? "-"],
    ["Autonomy", d.autonomy ?? "-"],
    ["Reference", d.reference_name ? `${d.reference_doctype} · ${d.reference_name}` : "-"],
    ["Minutes saved", d.minutes_saved ? String(d.minutes_saved) : "-"],
  ]
  const snapshots: [string, unknown][] = [["Before", d.before_snapshot], ["After", d.after_snapshot]]
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-zinc-600">{t(k)}</dt>
            <dd className="break-words text-zinc-800">{v}</dd>
          </div>
        ))}
      </dl>
      {d.rationale && <p className="text-zinc-800"><span className="text-zinc-600">{t("Why:")}</span> {d.rationale}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {snapshots.map(([label, snap]) => snap != null && (
          <div key={label} className="min-w-0">
            <p className="mb-1 text-xs text-zinc-600">{t(label)}</p>
            <pre dir="ltr" className="max-h-56 overflow-auto rounded-lg border border-zinc-200 bg-white p-2.5 text-xs leading-relaxed text-zinc-700">
              {typeof snap === "string" ? snap : JSON.stringify(snap, null, 2)}
            </pre>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Staff sign-ins: who signed in or out, when, and whether it worked. */
function SignIns({ property }: { property: string }) {
  const { t } = useT()
  const [rows, setRows] = useState<SignInRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const load = useCallback(() => {
    setError(null)
    call<SignInRow[]>("kamra.agents_api.staff_sign_ins", { property, limit: PAGE, start: page * PAGE })
      .then(setRows)
      .catch((e) => setError(serverError(e)))
  }, [property, page])
  useEffect(load, [load])
  if (error) return <LoadFailedBanner error={error} onRetry={load} />
  return (
    <Paged page={page} more={rows?.length === PAGE} onPage={(p) => { setRows(null); setPage(p) }}>
      {!rows ? <p className={note}>{t("Loading…")}</p> : !rows.length ? <p className={note}>{t("No sign-ins recorded yet.")}</p> : (
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
            <tr>
              <th className={cn(th, "min-w-24")}>{t("When")}</th>
              <th className={th}>{t("Who")}</th>
              <th className={th}>{t("What")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((r) => (
              <tr key={r.name}>
                <td className={cn(td, "text-xs leading-5 text-zinc-600 sm:whitespace-nowrap")}>{fmtWhen(r.creation)}</td>
                <td className={td}>
                  <span className="font-medium text-zinc-800">{r.full_name}</span>
                  <span className="block text-xs text-zinc-600">{r.user}</span>
                </td>
                <td className={cn(td, "whitespace-nowrap")}>
                  <Badge tone={r.status === "Success" ? (r.operation === "Login" ? "green" : "zinc") : "rose"}>
                    {r.status !== "Success" ? t("Sign-in failed") : r.operation === "Login" ? t("Signed in") : t("Signed out")}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Paged>
  )
}
