/*  Daily close: one card per property the user can reach, with the business
    date, whether it is ready to close and what the last close posted, then
    the history of past audits (a date range, exportable) with their packs. */

import { useCallback, useEffect, useState } from "react"
import { CheckCircle2, Download, FileText, MoonStar, TriangleAlert } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"
import { getCurrentProperty } from "../lib/api"
import { downloadCsv } from "../lib/csv"
import {
  auditHistory,
  eodOverview,
  rebuildAuditPack,
  recoverStuckBusinessDate,
  type OverviewRow,
  type RunRow,
} from "../lib/eod"
import { uiDateLocale, useT } from "../lib/i18n"
import { cur, fmtAmount } from "../lib/money"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"

const weekday = (day: string) =>
  new Date(`${day.slice(0, 10)}T00:00:00`).toLocaleDateString(uiDateLocale(undefined), { weekday: "short" })

/** "22 Dec, 03:00" */
const dayTime = (at: string) => `${shortDay(at)}, ${at.slice(11, 16)}`

export default function EndOfDay() {
  const { t } = useT()
  const navigate = useNavigate()
  const [rows, setRows] = useState<OverviewRow[] | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [histProp, setHistProp] = useState(getCurrentProperty())
  const [history, setHistory] = useState<RunRow[] | null>(null)
  const [histErr, setHistErr] = useState<string | null>(null)
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  const loadOverview = useCallback(() => {
    eodOverview().then(
      (r) => {
        // the property you are working in first
        const here = getCurrentProperty()
        setRows([...r.filter((x) => x.property === here), ...r.filter((x) => x.property !== here)])
        setLoadErr(null)
        if (r.length) setHistProp((p) => (r.some((x) => x.property === p) ? p : r[0].property))
      },
      (e) => setLoadErr(serverError(e)),
    )
  }, [])
  useEffect(loadOverview, [loadOverview])

  const limit = from || to ? 400 : 60
  const loadHistory = useCallback(() => {
    if (!histProp) return
    let stale = false
    auditHistory(histProp, limit, from, to).then(
      (r) => {
        if (stale) return
        setHistory(r)
        setHistErr(null)
      },
      (e) => { if (!stale) setHistErr(serverError(e)) },
    )
    return () => { stale = true }
  }, [histProp, from, to, limit])
  useEffect(loadHistory, [loadHistory])

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(null)
    }
  }
  const recover = (property: string) =>
    act(property, async () => {
      await recoverStuckBusinessDate(property)
      loadOverview()
    })
  const rebuild = (audit: string) =>
    act(audit, async () => {
      await rebuildAuditPack(audit)
      navigate(`/end-of-day/pack/${encodeURIComponent(audit)}`)
    })

  const shown = histErr ? [] : history ?? []
  const exportHistory = () =>
    downloadCsv(
      `night-audits-${histProp}${from ? `-from-${from}` : ""}${to ? `-to-${to}` : ""}`,
      [t("Business date"), t("Status"), t("Trigger"), t("Room nights"), t("Posted {cur}", { cur: cur() }), t("No-shows"), t("Exceptions")],
      shown.map((r) => [r.business_date, r.status, r.run_trigger || "Manual", r.room_charges_posted,
        r.amount_posted, r.no_shows_flagged, r.exceptions || 0]),
    )

  const dateInput = "rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900"
  const cell = "px-2 py-2.5"
  const wide = "hidden @[44rem]:table-cell"

  return (
    <>
      <PageTitle>{t("Daily close")}</PageTitle>
      <div className="@container space-y-4">
        {loadErr ? <LoadFailedBanner error={loadErr} onRetry={loadOverview} /> : null}
        {err ? <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(err)}</p> : null}
        <div className="grid gap-4 @[56rem]:grid-cols-2">
          {!rows && !loadErr ? (
            <div className="h-52 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
          ) : null}
          {(rows ?? []).map((r) => (
            <StatusCard key={r.property} row={r} busy={busy === r.property} onAdvance={() => void recover(r.property)} />
          ))}
        </div>

        <Card>
          <CardHeader className="flex-wrap gap-2 rounded-t-xl bg-zinc-50 pb-3 pt-3">
            <CardTitle>{t("Audit history")}</CardTitle>
            <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
              {(rows?.length ?? 0) > 1 ? (
                <select className={dateInput} value={histProp} aria-label={t("Property")}
                  onChange={(e) => setHistProp(e.target.value)}>
                  {rows!.map((r) => <option key={r.property} value={r.property}>{r.property_name}</option>)}
                </select>
              ) : null}
              <label className="flex items-center gap-1.5">
                {t("From")}
                <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={dateInput} />
              </label>
              <label className="flex items-center gap-1.5">
                {t("To")}
                <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={dateInput} />
              </label>
              <Button variant="outline" disabled={!shown.length} onClick={exportHistory}>
                <Download className="size-4" aria-hidden />
                {t("Export CSV")}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {histErr ? (
              <div className="pt-2"><LoadFailedBanner error={histErr} onRetry={() => void loadHistory()} /></div>
            ) : !history ? (
              <div className="h-40 animate-pulse rounded-lg bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
            ) : !shown.length ? (
              <p className="py-8 text-center text-sm text-zinc-500">{t("No audits found.")}</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium">
                    <th className={cell}>{t("Business date")}</th>
                    <th className={cn(cell, wide)}>{t("Status")}</th>
                    <th className={cn(cell, wide)}>{t("Trigger")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Room nights")}</th>
                    <th className={cn(cell, "!text-end")}>{t("Posted {cur}", { cur: cur() })}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("No-shows")}</th>
                    <th className={cn(cell, wide, "!text-end")}>{t("Exceptions")}</th>
                    <th className={cell}><span className="sr-only">{t("Audit pack")}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {shown.map((r) => (
                    <tr key={r.name}>
                      <td className={cn(cell, "font-medium text-zinc-900")}>
                        <span className="whitespace-nowrap">{shortDay(r.business_date)}</span>
                        <span className="block text-xs font-normal text-zinc-500 @[44rem]:hidden">
                          {[t(r.status), t(r.run_trigger || "Manual")].join(" · ")}
                        </span>
                      </td>
                      <td className={cn(cell, wide)}>
                        <Badge tone={r.status === "Completed" ? "green" : "amber"}>{t(r.status)}</Badge>
                      </td>
                      <td className={cn(cell, wide, "text-zinc-600")}>{t(r.run_trigger || "Manual")}</td>
                      <td className={cn(cell, wide, "text-end tabular-nums")}>{r.room_charges_posted}</td>
                      <td className={cn(cell, "text-end font-medium tabular-nums text-zinc-900")}>{fmtAmount(r.amount_posted ?? 0)}</td>
                      {[r.no_shows_flagged, r.exceptions || 0].map((n, i) => (
                        <td key={i} className={cn(cell, wide, "text-end tabular-nums",
                          n ? "font-medium text-amber-700 dark:text-amber-300" : "text-zinc-500")}>{n}</td>
                      ))}
                      <td className={cn(cell, "text-end")}>
                        {r.has_pack ? (
                          <Link to={`/end-of-day/pack/${encodeURIComponent(r.name)}`}
                            className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                            <FileText className="size-4" aria-hidden />
                            {t("Print")}
                          </Link>
                        ) : (
                          <button type="button" disabled={busy === r.name} onClick={() => void rebuild(r.name)}
                            className="font-medium text-brand-700 hover:underline disabled:opacity-50">
                            {busy === r.name ? t("Building…") : t("Rebuild pack")}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {shown.length >= limit ? (
              <p className="mt-2 text-xs text-zinc-500">
                {t("Showing the latest {n}. Pick From and To dates to see others.", { n: limit })}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function StatusCard({ row: r, busy, onAdvance }: { row: OverviewRow; busy: boolean; onAdvance: () => void }) {
  const { t } = useT()
  const navigate = useNavigate()
  const last = r.last_run
  const [tone, status] = r.stuck_date
    ? (["rose", t("Date stuck")] as const)
    : r.held
      ? (["amber", t("Audit held")] as const)
      : r.blockers
        ? (["amber", t("{n} blocker(s)", { n: r.blockers })] as const)
        : (["green", t("Ready")] as const)
  const Icon = tone === "green" ? CheckCircle2 : TriangleAlert
  const left = ([
    [t("Arrivals pending"), r.arrivals_pending],
    [t("Departures pending"), r.departures_pending],
    [t("Open cashiers"), r.open_cashiers],
    [t("Open POS bills"), r.open_pos_bills],
  ] as const).filter(([, n]) => n > 0)
  const stats = last
    ? [
        [t("Room nights"), last.room_charges_posted],
        [t("Posted {cur}", { cur: cur() }), fmtAmount(last.amount_posted)],
        [t("Exceptions"), last.exceptions],
        [t("Trigger"), t(last.run_trigger || "Manual")],
      ]
    : []
  return (
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-zinc-700">{r.property_name}</p>
            <p className={cn("mt-0.5 text-2xl font-semibold tracking-tight", r.stuck_date ? "text-rose-700" : "text-zinc-900")}>
              <span className="sr-only">{t("Business date")} </span>
              {weekday(r.business_date)} {shortDay(r.business_date)}
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">
              {r.next_auto_run
                ? t("next automatic audit {at}", { at: dayTime(r.next_auto_run) })
                : t("automatic audit off")}
            </p>
          </div>
          <Badge tone={tone} className="shrink-0 whitespace-nowrap">
            <Icon className="me-1 size-3" aria-hidden />
            {status}
          </Badge>
        </div>
        {r.stuck_date ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {t("The night audit already closed {d}, but the business date did not move. Advance it without posting again.", {
              d: shortDay(r.stuck_date.business_date),
            })}
          </p>
        ) : r.held ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t("The scheduled audit held the date. Clear the blockers, then close the day.")}
          </p>
        ) : null}
        {left.length ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-600">
            {left.map(([label, n]) => (
              <li key={label}>{label} <span className="font-semibold tabular-nums text-zinc-900">{n}</span></li>
            ))}
          </ul>
        ) : null}
        <div className="rounded-lg bg-zinc-50 px-3 py-2.5">
          <p className="text-xs text-zinc-500">
            {last
              ? `${t("Last closed {d}", { d: shortDay(last.business_date) })} · ${t("ran {when}", { when: dayTime(last.creation) })}`
              : t("No audit run yet")}
          </p>
          {last ? (
            <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {stats.map(([label, value]) => (
                <div key={String(label)} className="min-w-0">
                  <dt className="text-xs text-zinc-500">{label}</dt>
                  <dd className="truncate text-sm font-semibold tabular-nums text-zinc-900">{value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        <div className="mt-auto flex flex-wrap justify-end gap-2">
          {r.stuck_date ? (
            <Button variant="outline" disabled={busy} onClick={onAdvance}>{busy ? t("Saving…") : t("Advance date")}</Button>
          ) : null}
          {last?.has_pack ? (
            <Button variant="outline" onClick={() => navigate(`/end-of-day/pack/${encodeURIComponent(last.audit)}`)}>
              <FileText className="size-4" aria-hidden />
              {t("Print pack")}
            </Button>
          ) : null}
          <Button onClick={() => navigate(`/end-of-day/${encodeURIComponent(r.property)}`)}>
            <MoonStar className="size-4" aria-hidden />
            {r.blockers || r.held || r.arrivals_pending ? t("Review and close") : t("Close the day")}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
