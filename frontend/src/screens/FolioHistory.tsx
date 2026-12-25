/** Past bills: every stay's bill, open or closed, last changed first. Search
 *  finds one by guest or invoice; ticked bills can be printed again together. */
import { useCallback, useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Printer } from "lucide-react"

import FolioStatus from "../components/FolioStatus"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import {
  PrimaryAction,
  SelectBox,
  copySelectedAction,
  exportSelectedAction,
  useRowSelection,
} from "../components/ui/row-selection"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { downloadCsv } from "../lib/csv"
import { useT } from "../lib/i18n"
import { fmtAmount, useLocale } from "../lib/money"
import { serverError } from "../lib/resource"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"
import { Segments, controlCls } from "./recreation/shared"

type FolioRow = {
  name: string
  guest_name: string
  reservation: string
  status: string
  invoice_number?: string
  grand_total: number
  balance: number
  closed_on?: string
  reprints: number
}

/** the most bills the server sends (folio_history) */
const MOST = 200

const cell = "px-2 py-2.5 align-top"
/** a column that a narrow page folds under the guest */
const wide = "hidden @[44rem]:table-cell"
const folded = "text-xs font-normal text-zinc-500 @[44rem]:hidden"
const figure = "whitespace-nowrap text-end tabular-nums"

export default function FolioHistory() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const navigate = useNavigate()
  const { allowed } = useAuth()
  const prints = allowed("Folio", "bill", ["Front Desk", "Finance", "Hotel Admin", "System Manager"])
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<"" | "Open" | "Closed">("")
  const [fromDate, setFromDate] = useState("") // closed on, "" = any day
  const [toDate, setToDate] = useState("")
  const [loaded, setLoaded] = useState<FolioRow[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const latest = useRef(0)
  /** the search and filters the rows shown are for */
  const shownFor = useRef("")

  const load = useCallback(async () => {
    // an answer for the filters before these comes too late
    const mine = ++latest.current
    const asked = [q, status, fromDate, toDate].join("|")
    try {
      const out = await call<{ folios: FolioRow[] }>("kamra.ledger.folio_history", {
        property: getCurrentProperty(),
        query: q.trim() || undefined,
        status: status || undefined,
        from_date: fromDate || undefined,
        to_date: (fromDate && toDate) || undefined,
      })
      if (mine !== latest.current) return
      shownFor.current = asked
      setLoaded(out.folios)
      setFailed(null)
    } catch (e) {
      if (mine !== latest.current) return
      setFailed(serverError(e))
      // bills of another search would pass for this one's
      if (shownFor.current !== asked) setLoaded(null)
    }
  }, [q, status, fromDate, toDate])
  useEffect(() => {
    const h = setTimeout(() => void load(), q ? 250 : 0)
    return () => clearTimeout(h)
  }, [load, q])

  const rows = loaded ?? []
  const nameOf = (r: FolioRow) => r.guest_name || r.name
  const billPath = (r: FolioRow) => `/billing/${encodeURIComponent(r.name)}`
  const selection = useRowSelection<FolioRow>(rows, (r) => r.name, [q, status, fromDate, toDate])
  const headState = selection.state(rows)
  const tableOf = (list: FolioRow[]) => ({
    header: [t("Guest"), t("Reservation"), t("Invoice"), t("Status"), t("Total"), t("Balance"), t("Closed on"), t("Reprints")],
    rows: list.map((r) => [r.guest_name, r.reservation, r.invoice_number, r.status, r.grand_total, r.balance, r.closed_on, r.reprints]),
  })
  const listActions = [
    exportSelectedAction<FolioRow>((list) => {
      const { header, rows: body } = tableOf(list)
      downloadCsv(`folio-history-${new Date().toISOString().slice(0, 10)}`, header, body)
    }),
    copySelectedAction<FolioRow>(tableOf),
    {
      key: "batch-print",
      label: t("Batch print"),
      icon: <Printer className="size-4" aria-hidden />,
      kind: "change" as const,
      hidden: !prints,
      confirm: (list: FolioRow[]) => t("Record a reprint for {n} folios?", { n: list.length }),
      run: async (list: FolioRow[]) => {
        try {
          await call("kamra.ledger.batch_print_folios", { folios: JSON.stringify(list.map((r) => r.name)) })
        } catch (e) {
          throw new Error(serverError(e))
        }
        await load()
      },
    },
  ]
  const filtered = !!(q.trim() || status || fromDate)

  return (
    <>
      <PageTitle>{t("Past bills")}</PageTitle>
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={listActions} topBar />
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <input type="search" className={cn(controlCls, "w-full @[44rem]:w-60")} aria-label={t("Search guest / invoice")}
            placeholder={t("Search guest / invoice")} value={q} onChange={(e) => setQ(e.target.value)} />
          <Segments value={status} onChange={setStatus} options={[["", t("All")], ["Open", t("Open")], ["Closed", t("Closed")]]} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-zinc-500">
              {t("Closed from")}
              <input type="date" className={controlCls} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-500">
              {t("To")}
              <input type="date" className={cn(controlCls, "disabled:bg-zinc-50 disabled:text-zinc-400")} value={toDate} min={fromDate || undefined} disabled={!fromDate}
                onChange={(e) => setToDate(e.target.value)} />
            </label>
          </div>
        </div>

        {failed ? <LoadFailedBanner error={failed} onRetry={() => void load()} /> : null}
        {!loaded ? (failed ? null : (
          <div className="h-72 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        )) : !rows.length ? (
          <p className="py-10 text-center text-sm text-zinc-500">
            {filtered ? t("No bills match these filters.") : t("No bills yet - they open automatically at check-in.")}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs text-zinc-500 [&>th]:text-start [&>th]:font-medium">
                <th className={cn(cell, "w-8")}>
                  <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
                    onChange={() => selection.toggleAll(rows)} label={t("Select all")} />
                </th>
                <th className={cell}>{t("Guest")}</th>
                <th className={cn(cell, wide)}>{t("Invoice")}</th>
                <th className={cn(cell, wide)}>{t("Status")}</th>
                <th className={cn(cell, wide, "!text-end")}>{t("Total")}</th>
                <th className={cn(cell, "!text-end")}>{t("Balance")}</th>
                <th className={cn(cell, wide, "!text-end")}>{t("Reprints")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((r) => {
                const balance = Number(r.balance) || 0
                const closed = shortDay(r.closed_on)
                return (
                  <tr key={r.name} onClick={() => navigate(billPath(r))} className="cursor-pointer hover:bg-zinc-50">
                    <td className={cell} onClick={(e) => e.stopPropagation()}>
                      <SelectBox checked={selection.isSelected(r)} onChange={() => selection.toggle(r)}
                        label={t("Select {name}", { name: nameOf(r) })} />
                    </td>
                    <td className={cn(cell, "break-words")}>
                      <Link to={billPath(r)} onClick={(e) => e.stopPropagation()} className="font-medium text-brand-700 hover:underline">
                        {nameOf(r)}
                      </Link>
                      <span className="block text-xs text-zinc-500">{r.reservation}</span>
                      {r.invoice_number ? <span className={cn(folded, "block")}>{r.invoice_number}</span> : null}
                      <span className={cn(folded, "mt-1 flex flex-wrap items-center gap-x-2")}>
                        <FolioStatus status={r.status} />{closed}
                      </span>
                      {r.reprints ? <span className={cn(folded, "block")}>{t("Reprints")}: {r.reprints}</span> : null}
                    </td>
                    <td className={cn(cell, wide, "whitespace-nowrap text-zinc-600")}>{r.invoice_number || "-"}</td>
                    <td className={cn(cell, wide)}>
                      <FolioStatus status={r.status} />
                      {closed ? <span className="block ps-5 text-xs text-zinc-500">{closed}</span> : null}
                    </td>
                    <td className={cn(cell, wide, figure, "text-zinc-600")}>{fmtAmount(r.grand_total ?? 0)}</td>
                    <td className={cn(cell, figure, balance ? "font-medium text-zinc-900" : "text-zinc-500")}>
                      {/* left to right, so that the minus stays in front */}
                      <bdi dir="ltr">{fmtAmount(balance)}</bdi>
                      <span className={cn(folded, "block")}>{t("Total")}: {fmtAmount(r.grand_total ?? 0)}</span>
                    </td>
                    <td className={cn(cell, wide, figure, "text-zinc-600")}>{r.reprints}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {rows.length === MOST ? (
          <p className="text-center text-xs text-zinc-500">
            {t("Showing the latest {n}. Pick From and To dates to see others.", { n: MOST })}
          </p>
        ) : null}
      </div>
    </>
  )
}
