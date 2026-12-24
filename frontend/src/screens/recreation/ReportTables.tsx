/** Recreation reports (#877): attendance, utilisation, revenue by
 *  facility, treatment and therapist, membership sales, walk-in revenue,
 *  complimentary guest access, memberships expiring and one customer's
 *  visits. Each money line opens its receipt or the guest folio. */

import { useState } from "react"
import { Link } from "react-router-dom"

import { DataTable, type Column } from "../../components/ui/data-table"
import { LoadFailedBanner } from "../../components/ui/load-failed"
import { SectionCard } from "../../components/ui/section-card"
import { useT } from "../../lib/i18n"
import { fmtMoney } from "../../lib/money"
import { shortDay } from "../../lib/shortDay"
import { PersonPicker, Picked, controlCls, useCall, type Found } from "./shared"

type Row = Record<string, string | number | boolean | null>
interface Result { rows: Row[]; lines?: Row[]; totals: Record<string, number | null> }

const REPORTS = [
  "attendance", "utilisation", "revenue_facility", "revenue_treatment", "revenue_therapist",
  "memberships", "walk_in", "complimentary", "expiring", "history",
] as const
type Report = typeof REPORTS[number]

/** `facilities` is null for Finance: they read the reports, not one customer's visits. */
export function ReportTables({ property, facilities, from, to, onReceipt }: {
  property: string
  facilities: { name: string; facility_name: string }[] | null
  from: string
  to: string
  onReceipt: (name: string) => void
}) {
  const { t } = useT()
  const [report, setReport] = useState<Report>("attendance")
  const [facility, setFacility] = useState("")
  const [customer, setCustomer] = useState<Found | null>(null)
  const { data, error, reload } = useCall<Result>(
    report === "history" && !customer ? null : "kamra.recreation_reports.get_report", {
      property, report, from_date: from, to_date: to, facility: facility || undefined,
      customer: report === "history" ? customer?.customer : undefined,
    })

  const titles: Record<Report, string> = {
    attendance: t("Daily attendance"),
    utilisation: t("Facility utilisation"),
    revenue_facility: t("Revenue by facility"),
    revenue_treatment: t("Revenue by treatment"),
    revenue_therapist: t("Revenue by therapist"),
    memberships: t("Membership sales and renewals"),
    walk_in: t("Walk-in revenue"),
    complimentary: t("Complimentary guest access"),
    expiring: t("Memberships expiring"),
    history: t("Customer visit history"),
  }
  const money = (key: string, label: string): Column<Row> => ({
    key, label, align: "right", value: (r) => Number(r[key] ?? 0), render: (r) => fmtMoney(r[key]),
  })
  const day = (key: string, label: string): Column<Row> => ({
    key, label, value: (r) => (r[key] == null ? null : String(r[key])), render: (r) => shortDay(r[key]) || "-",
  })
  const col = (key: string, label: string, align?: "right"): Column<Row> => ({ key, label, align })
  const yes = (key: string, label: string): Column<Row> => ({
    key, label, value: (r) => (r[key] ? t("Yes") : t("No")),
  })
  const mins = (key: string, label: string): Column<Row> => ({
    key, label, align: "right", value: (r) => (r[key] == null ? null : Number(r[key])),
  })
  // the record behind a money line: its receipt, or the guest folio
  const record: Column<Row> = {
    key: "record", label: t("Record"),
    value: (r) => String(r.receipt || r.folio || r.ref || ""),
    render: (r) => r.receipt ? (
      <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => onReceipt(String(r.receipt))}>
        {t("Receipt")} {String(r.receipt)}
      </button>
    ) : r.folio ? (
      <Link className="font-medium text-brand-700 hover:underline" to={`/billing/${encodeURIComponent(String(r.folio))}`}>
        {t("Folio")} {String(r.folio)}
      </Link>
    ) : String(r.ref ?? ""),
  }
  const lineCols: Column<Row>[] = [
    day("date", t("Date")), col("facility_name", t("Facility")),
    { key: "item", label: t("Treatment"), value: (r) => String(r.treatment || r.item || "") },
    col("therapist", t("Therapist")), col("who", t("Who")),
    { key: "mode", label: t("Payment"), value: (r) => t(String(r.paid_by || r.mode || "")) },
    money("amount", t("Amount")), record,
  ]
  const groupCols = (label: string): Column<Row>[] => [
    col("label", label), col("count", t("Count"), "right"),
    money("folio", t("Folio")), money("cash", t("Cash")), money("membership", t("Membership")),
    money("amount", t("Amount")),
  ]
  const columns: Record<Report, Column<Row>[]> = {
    attendance: [day("date", t("Date")), col("facility_name", t("Facility")),
      col("visits", t("Visits"), "right"), col("guests", t("Hotel guests"), "right"),
      col("external", t("Outside customers"), "right"), mins("avg_minutes", t("Average minutes"))],
    utilisation: [col("facility_name", t("Facility")), col("capacity", t("Capacity"), "right"),
      col("open_hours", t("Open hours a day"), "right"), col("visits", t("Visits"), "right"),
      col("not_checked_out", t("Not checked out"), "right"), mins("avg_minutes", t("Average minutes")),
      col("occupied_hours", t("Hours inside"), "right"), col("available_hours", t("Hours available"), "right"),
      { key: "utilisation", label: t("Utilisation"), align: "right", value: (r) => Number(r.utilisation),
        render: (r) => `${r.utilisation}%` }],
    revenue_facility: groupCols(t("Facility")),
    revenue_treatment: groupCols(t("Treatment")),
    revenue_therapist: groupCols(t("Therapist")),
    memberships: [day("starts_on", t("Starts")), day("ends_on", t("Ends")), day("sold_on", t("Sold on")),
      col("who", t("Who")), col("plan_name", t("Plan")),
      { key: "kind", label: t("Kind"), value: (r) => t(String(r.kind)) },
      { key: "status", label: t("Status"), value: (r) => t(String(r.status)) },
      money("amount", t("Amount")), yes("paid", t("Paid")), record],
    walk_in: lineCols,
    complimentary: [day("date", t("Date")), col("facility_name", t("Facility")), col("who", t("Who")),
      col("room", t("Room")), mins("minutes", t("Minutes")), money("list_price", t("Price not charged")),
      { ...record, value: (r) => String(r.folio || r.reservation || "") }],
    expiring: [day("ends_on", t("Ends")), col("who", t("Who")), col("plan_name", t("Plan")),
      { key: "status", label: t("Status"), value: (r) => t(String(r.status)) },
      mins("visits_left", t("Visits left")), yes("renewed", t("Renewed")), col("ref", t("Membership"))],
    history: [day("date", t("Date")), col("ended_at", t("Left at")), mins("minutes", t("Minutes")),
      col("facility_name", t("Facility")), col("treatment", t("Treatment")), col("therapist", t("Therapist")),
      { key: "mode", label: t("Payment"), value: (r) => t(String(r.mode)) },
      money("amount", t("Amount")), record],
  }
  const totals = data ? Object.entries(data.totals).filter(([, v]) => v != null) : []
  const totalLabel: Record<string, string> = {
    visits: t("Visits"), guests: t("Hotel guests"), external: t("Outside customers"),
    avg_minutes: t("Average minutes"), occupied_hours: t("Hours inside"),
    available_hours: t("Hours available"), count: t("Count"), folio: t("Folio"), cash: t("Cash"),
    membership: t("Membership"), amount: t("Total"), list_price: t("Price not charged"),
    new: t("New"), renewals: t("Renewals"), new_amount: t("New"), renewal_amount: t("Renewals"),
    unpaid: t("Unpaid"), renewed: t("Renewed"),
  }
  const isMoney = (k: string) => ["folio", "cash", "membership", "amount", "list_price",
    "new_amount", "renewal_amount"].includes(k)
  const slug = `recreation-${report}-${from}-${to}`

  return (
    <SectionCard title={titles[report]} tint="bg-indigo-50">
      <div className="space-y-4 py-2 text-sm">
        <div className="flex flex-wrap gap-2">
          <select className={controlCls} value={report} aria-label={t("Report")} onChange={(e) => setReport(e.target.value as Report)}>
            {REPORTS.filter((r) => facilities || r !== "history").map((r) => <option key={r} value={r}>{titles[r]}</option>)}
          </select>
          {facilities ? (
            <select className={controlCls} value={facility} aria-label={t("Facility")} onChange={(e) => setFacility(e.target.value)}>
              <option value="">{t("All facilities")}</option>
              {facilities.map((f) => <option key={f.name} value={f.name}>{f.facility_name}</option>)}
            </select>
          ) : null}
        </div>
        {report !== "history" ? null : customer ? (
          <Picked label={t("Customer")} person={customer} onChange={() => setCustomer(null)} />
        ) : (
          <PersonPicker property={property} label={t("Customer")} placeholder={t("Search customer by name or phone")} recent={[]} onlyCustomers onPick={setCustomer} />
        )}
        {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
        {data ? (
          <>
            {totals.length ? (
              <dl className="flex flex-wrap gap-x-8 gap-y-2">
                {totals.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-[13px] text-zinc-600">{totalLabel[k] ?? k}</dt>
                    <dd className="font-semibold tabular-nums text-zinc-900">{isMoney(k) ? fmtMoney(v) : v}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <DataTable id={`recreation-${report}`} columns={columns[report]} rows={data.rows}
              rowKey={(r) => String(r.ref ?? r.label ?? r.facility ?? `${r.date}-${r.facility_name}`)}
              exportName={slug} empty={t("Nothing in this range.")} />
            {data.lines ? (
              <>
                <h3 className="font-semibold text-zinc-900">{t("Where the money came from")}</h3>
                <DataTable id="recreation-money-lines" columns={lineCols} rows={data.lines}
                  rowKey={(r) => String(r.ref)} exportName={`${slug}-lines`} />
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </SectionCard>
  )
}
