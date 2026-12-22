import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { call, getCurrentProperty } from "../lib/api"
import { serverError } from "../lib/resource"
import { Badge } from "../components/ui/badge"
import { Printer } from "lucide-react"
import { fmtAmount } from "../lib/money"
import {
  PrimaryAction,
  SelectBox,
  copySelectedAction,
  exportSelectedAction,
  useRowSelection,
} from "../components/ui/row-selection"
import { downloadCsv } from "../lib/csv"
import { t as translate, useUILanguage } from "../lib/i18n"

const inr = (n: unknown) =>
  fmtAmount(n ?? 0)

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

export default function FolioHistory() {
  useUILanguage()
  const [q, setQ] = useState("")
  const [status, setStatus] = useState("")
  const [fromDate, setFromDate] = useState("") // closed on, "" = any day
  const [toDate, setToDate] = useState("")
  const [rows, setRows] = useState<FolioRow[]>([])
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const out = await call<{ folios: FolioRow[] }>(
        "kamra.ledger.folio_history",
        {
          property: getCurrentProperty(),
          query: q || undefined,
          status: status || undefined,
          from_date: fromDate || undefined,
          to_date: (fromDate && toDate) || undefined,
        },
      )
      setRows(out.folios)
    } catch (e) {
      setErr(serverError(e))
    }
  }, [q, status, fromDate, toDate])

  useEffect(() => {
    void load()
  }, [load])

  const selection = useRowSelection<FolioRow>(rows, (r) => r.name, [q, status, fromDate, toDate])
  const headState = selection.state(rows)
  const tableOf = (list: FolioRow[]) => ({
    header: [translate("Guest"), translate("Reservation"), translate("Invoice"), translate("Status"), translate("Total"), translate("Balance"), translate("Closed on"), translate("Reprints")],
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
      label: translate("Batch print"),
      icon: <Printer className="size-4" aria-hidden />,
      kind: "change" as const,
      confirm: (list: FolioRow[]) => translate("Record a reprint for {n} folios?", { n: list.length }),
      run: async (list: FolioRow[]) => {
        try {
          await call("kamra.ledger.batch_print_folios", { folios: JSON.stringify(list.map((r) => r.name)) })
          await load()
        } catch (e) {
          setErr(serverError(e))
        }
      },
    },
  ]

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">{translate("Billing")}</p>
          <h1 className="text-2xl font-semibold">{translate("Past bills")}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
            placeholder={translate("Search guest / invoice")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{translate("All")}</option>
            <option value="Open">{translate("Open")}</option>
            <option value="Closed">{translate("Closed")}</option>
          </select>
          <label className="flex items-center gap-1 text-xs text-zinc-500">
            {translate("Closed from")}
            <input
              type="date"
              className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-1 text-xs text-zinc-500">
            {translate("To")}
            <input
              type="date"
              className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
              value={toDate}
              min={fromDate || undefined}
              disabled={!fromDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </label>
        </div>
      </div>
      {err ? <p className="text-sm text-rose-600">{translate(err)}</p> : null}
      <PrimaryAction selected={selection.selected} onClear={selection.clear} actions={listActions} topBar />
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-xs uppercase text-zinc-400">
            <tr>
              <th className="w-8 px-3 py-2">
                <SelectBox checked={headState === "all"} indeterminate={headState === "some"}
                  onChange={() => selection.toggleAll(rows)} label={translate("Select all")} />
              </th>

              <th className="px-3 py-2">{translate("Guest")}</th>
              <th className="px-3 py-2">{translate("Invoice")}</th>
              <th className="px-3 py-2">{translate("Status")}</th>
              <th className="px-3 py-2">{translate("Total")}</th>
              <th className="px-3 py-2">{translate("Balance")}</th>
              <th className="px-3 py-2">{translate("Reprints")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-zinc-50">
<td className="px-3 py-2">
                  <SelectBox checked={selection.isSelected(r)} onChange={() => selection.toggle(r)}
                    label={translate("Select {name}", { name: r.guest_name || r.name })} />
                </td>
                <td className="px-3 py-2">
                  <Link
                    to={`/billing/${r.name}`}
                    className="font-medium text-brand-700 hover:underline"
                  >
                    {r.guest_name || r.name}
                  </Link>
                  <div className="text-xs text-zinc-400">{r.reservation}</div>
                </td>
                <td className="px-3 py-2 font-mono text-xs">
                  {r.invoice_number || "-"}
                </td>
                <td className="px-3 py-2">
                  <Badge tone={r.status === "Open" ? "green" : "zinc"}>
                    {translate(r.status)}
                  </Badge>
                </td>
                <td className="px-3 py-2 tabular-nums">{inr(r.grand_total)}</td>
                <td className="px-3 py-2 tabular-nums">{inr(r.balance)}</td>
                <td className="px-3 py-2">{r.reprints}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
