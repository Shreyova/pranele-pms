/** Accounting Export: the closed invoices of a period, in the columns the
 *  hotel's accounting software imports. */
import { useLayoutEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Download } from "lucide-react"

import { InfoTip } from "../components/InfoTip"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { PAGE_ACTION_SLOT } from "../components/ui/row-selection"
import { SectionCard } from "../components/ui/section-card"
import { useBooks } from "../lib/books"
import { downloadCsv } from "../lib/csv"
import { useT } from "../lib/i18n"
import { fmtMoney, useLocale } from "../lib/money"
import { todayPlus } from "../lib/stay"
import { cn } from "../lib/utils"

type Row = Record<string, unknown>
type Line = Record<string, unknown>

interface ExportData {
  rows: Row[]
  components: string[]
  tax_label: string
  tax_id_label: string
  currency: string
  totals: { invoices: number; taxable: number; total_tax: number; grand_total: number }
}

/** A column in a tool's import file: its header, which the tool looks for and is
 *  never translated, and how to pull the value. */
type Col = { header: string; pick: (r: Row, d: ExportData) => string; figure?: boolean }

const money = (v: unknown) => String(Number(v ?? 0).toFixed(2))
const compHeader = (c: string) => c.toUpperCase()

/** A column of money, by the row's key. */
const amount = (header: string, key: string): Col => ({ header, pick: (r) => money(r[key]), figure: true })

/** Item-level formats (generic, Zoho) get one row per invoice line group -
 *  each service code (SAC/HSN), GL code and tax rate on the invoice - so a bill with
 *  a room, a dinner and a laundry bag exports three codes, not the room's
 *  code three times. Voucher-level formats (Tally, ERPNext) keep one row per
 *  invoice. */
const ITEM_LEVEL = new Set(["generic", "zoho"])

function rowsFor(format: string, d: ExportData): Row[] {
  if (!ITEM_LEVEL.has(format)) return d.rows
  return d.rows.flatMap((r) => {
    const lines = (r.lines as Line[] | undefined) ?? []
    return lines.length
      ? lines.map((l) => {
          const out: Row = {
            ...r,
            item: String(l.description ?? ""),
            service_code: String(l.service_code ?? ""),
            gl_code: String(l.gl_code ?? ""),
            rate: Number(l.rate ?? 0),
            taxable: Number(l.taxable ?? 0),
            total_tax: Number(l.total_tax ?? 0),
            line_total: Number(l.total ?? 0),
          }
          for (const c of d.components) out[c] = Number(l[c] ?? 0)
          return out
        })
      : [{ ...r, item: "", rate: "", line_total: r.grand_total }]
  })
}

/** Per-tool column layouts over the same rows. Tax columns come from the
 *  localization pack (CGST/SGST for India, TAX elsewhere). */
function columnsFor(format: string, d: ExportData): Col[] {
  const taxCols: Col[] = d.components.map((c) => amount(compHeader(c), c))
  if (format === "zoho")
    return [
      { header: "Invoice Number", pick: (r) => String(r.invoice_number) },
      { header: "Invoice Date", pick: (r) => String(r.date) },
      { header: "Customer Name", pick: (r) => String(r.party) },
      { header: "GST Identification Number (GSTIN)", pick: (r) => String(r.party_tax_id) },
      { header: "Place of Supply", pick: (r) => String(r.place_of_supply) },
      { header: "Item Name", pick: (r) => String(r.item ?? "") },
      { header: "HSN/SAC", pick: (r) => String(r.service_code) },
      { header: "Item Tax %", pick: (r) => String(r.rate ?? ""), figure: true },
      amount("Item Total", "taxable"),
      ...taxCols,
      amount("Total", "grand_total"),
    ]
  if (format === "erpnext")
    return [
      { header: "Invoice No (name)", pick: (r) => String(r.invoice_number) },
      { header: "Date (posting_date)", pick: (r) => String(r.date) },
      { header: "Customer (customer)", pick: (r) => String(r.party) },
      { header: "Tax Id", pick: (r) => String(r.party_tax_id) },
      { header: "Place of Supply", pick: (r) => String(r.place_of_supply) },
      amount("Net Total (net_total)", "taxable"),
      amount("Total Taxes (total_taxes_and_charges)", "total_tax"),
      amount("Grand Total (grand_total)", "grand_total"),
    ]
  if (format === "tally")
    return [
      { header: "Voucher Type", pick: () => "Sales" },
      { header: "Voucher No", pick: (r) => String(r.invoice_number) },
      { header: "Date", pick: (r) => String(r.date) },
      { header: "Party Ledger", pick: (r) => String(r.party) },
      { header: "GSTIN", pick: (r) => String(r.party_tax_id) },
      amount("Sales Ledger Amount", "taxable"),
      ...taxCols.map((c) => ({ ...c, header: c.header + " Ledger" })),
      amount("Invoice Amount", "grand_total"),
    ]
  // generic
  return [
    { header: "Invoice", pick: (r) => String(r.invoice_number) },
    { header: "Date", pick: (r) => String(r.date) },
    { header: "Party", pick: (r) => String(r.party) },
    { header: d.tax_id_label, pick: (r) => String(r.party_tax_id) },
    { header: "Place of Supply", pick: (r) => String(r.place_of_supply) },
    { header: "Item", pick: (r) => String(r.item ?? "") },
    { header: "SAC/HSN", pick: (r) => String(r.service_code) },
    { header: "GL Code", pick: (r) => String(r.gl_code ?? "") },
    { header: `${d.tax_label} %`, pick: (r) => String(r.rate ?? ""), figure: true },
    amount("Taxable", "taxable"),
    ...taxCols,
    amount(`${d.tax_label} Total`, "total_tax"),
    amount("Line Total", "line_total"),
    amount("Invoice Total", "grand_total"),
  ]
}

const FORMATS = [
  ["generic", "Generic CSV"],
  ["tally", "Tally"],
  ["zoho", "Zoho Books"],
  ["erpnext", "ERPNext"],
] as const

/** how many rows the preview shows */
const FIRST = 12

const box = "h-9 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

export default function AccountingExport() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const [from, setFrom] = useState(() => todayPlus(-30))
  const [to, setTo] = useState(() => todayPlus(0))
  const [format, setFormat] = useState<string>("generic")
  const { data, current, error, retry } = useBooks<ExportData>("kamra.accounting.export_invoices", { from_date: from, to_date: to })
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSlot(document.getElementById(PAGE_ACTION_SLOT)), [])

  const cols = data ? columnsFor(format, data) : []
  const rows = data ? rowsFor(format, data) : []

  function download() {
    if (!data) return
    downloadCsv(
      `invoices-${format}-${from}-to-${to}`,
      cols.map((c) => c.header),
      rows.map((r) => cols.map((c) => c.pick(r, data))),
    )
  }

  const totals: [string, string][] = data ? [
    [t("Invoices"), String(data.totals.invoices)],
    [t("Taxable"), fmtMoney(data.totals.taxable)],
    [data.tax_label, fmtMoney(data.totals.total_tax)],
    [t("Total"), fmtMoney(data.totals.grand_total)],
  ] : []

  return (
    <>
      <PageTitle>{t("Accounting Export")}</PageTitle>
      {slot ? createPortal(
        // the file is named after the dates: not while it still holds the last ones
        <Button disabled={!current || !rows.length} onClick={download} aria-label={t("Download CSV")}>
          <Download className="size-4" aria-hidden />
          {/* on a phone the page's title needs the room */}
          <span className="max-sm:hidden">{t("Download CSV")}</span>
          <span className="sm:hidden" aria-hidden>CSV</span>
        </Button>, slot) : null}
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="block">
            <span className="mb-1 block text-zinc-600">{t("Format")}</span>
            <select className={cn(box, "min-w-40")} value={format} onChange={(e) => setFormat(e.target.value)}>
              {FORMATS.map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-zinc-600">{t("From")}</span>
            <input type="date" className={box} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-zinc-600">{t("To")}</span>
            <input type="date" className={box} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <span className="flex h-9 items-center"><InfoTip>{t("Closed invoices, ready to import into your books.")}</InfoTip></span>
        </div>

        {error ? <LoadFailedBanner error={error} onRetry={retry} /> : null}
        {!data && !error ? (
          <div className="h-72 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        ) : null}

        {data ? (
          <SectionCard title={t("Preview")} tint="bg-brand-50">
            <dl className="flex flex-wrap gap-x-6 gap-y-1 py-1 text-sm">
              {totals.map(([label, value]) => (
                <div key={label} className="flex gap-1.5">
                  <dt className="text-zinc-600">{label}</dt>
                  <dd className="font-medium tabular-nums text-zinc-900"><bdi>{value}</bdi></dd>
                </div>
              ))}
            </dl>
            {rows.length ? (
              <>
                {/* the file as it will be: left to right, and its headers as the software expects them */}
                <div dir="ltr" role="region" aria-label={t("Preview")} tabIndex={0}
                  className="mt-2 overflow-x-auto rounded-lg border border-zinc-200 focus-visible:outline-2 focus-visible:outline-brand-600">
                  <table className="w-full border-separate border-spacing-0 text-left text-sm">
                    <thead>
                      <tr className="text-xs text-zinc-600">
                        {cols.map((c, i) => (
                          <th key={c.header} scope="col" className={cn("whitespace-nowrap border-b border-zinc-200 bg-zinc-50 px-3 py-2 font-medium",
                            c.figure && "text-right", i === 0 && "sticky left-0 border-r")}>
                            {c.header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, FIRST).map((r, n) => (
                        <tr key={n} className="[&:not(:last-child)>td]:border-b">
                          {cols.map((c, i) => (
                            <td key={c.header} className={cn("whitespace-nowrap border-zinc-100 px-3 py-2 text-zinc-700",
                              c.figure && "text-right tabular-nums", i === 0 && "sticky left-0 border-r border-r-zinc-200 bg-white font-medium text-zinc-900")}>
                              {c.pick(r, data)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rows.length > FIRST ? (
                  <p className="pt-2 text-xs text-zinc-500">{t("Showing 12 of ")}{rows.length}{t(" rows - download for all.")}</p>
                ) : null}
              </>
            ) : (
              <p className="py-8 text-center text-sm text-zinc-500">{t("No closed invoices in this window.")}</p>
            )}
          </SectionCard>
        ) : null}
      </div>
    </>
  )
}
