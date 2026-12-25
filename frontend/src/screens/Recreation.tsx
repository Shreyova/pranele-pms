import { useEffect, useState } from "react"

import { InfoTip } from "../components/InfoTip"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { fmtMoney, useLocale } from "../lib/money"
import { listResource } from "../lib/resource"
import { FacilityDesk } from "./recreation/FacilityDesk"
import { Members } from "./recreation/Members"
import { Overview } from "./recreation/Overview"
import { Plans } from "./recreation/Plans"
import { Reports } from "./recreation/Reports"
import { Schedule } from "./recreation/Schedule"
import { SpaSetup } from "./recreation/SpaSetup"
import { PrintSheet, Segments, asFound, useCall, type Desk, type Found } from "./recreation/shared"

/** Recreation desk (#632, #877): gym, pool and spa access for in-house
 *  guests, plus memberships for external customers. Paid in-house access
 *  posts to the guest folio. A membership or a complimentary visit does
 *  not. Walk-in and membership money goes in the till, with a receipt that
 *  is not a tax invoice. The check-in desk verifies a person before it
 *  admits them; the server refuses double bookings. */

const ADMIN = ["Hotel Admin", "System Manager", "Administrator"]
type Section = "overview" | "desk" | "schedule" | "members" | "plans" | "spa" | "report"

export default function Recreation() {
  const { t } = useT()
  useLocale() // the currency can arrive after the figures
  const { roles } = useAuth()
  const admin = roles.some((r) => ADMIN.includes(r))
  // Finance reads the figures; the desk, its bookings and members are not theirs
  const reader = !admin && roles.includes("Finance") && !roles.some((r) => r === "Front Desk" || r === "F&B Manager")
  const property = getCurrentProperty()
  const { data: desk, error, reload } = useCall<Desk>(reader ? null : "kamra.recreation.desk", { property })
  const [stays, setStays] = useState<Found[]>([])
  const [section, setSection] = useState<Section>("overview")
  const [member, setMember] = useState<Found | null>(null)
  const [receipt, setReceipt] = useState<string | null>(null)

  useEffect(() => {
    if (reader) return
    listResource("Reservation", {
      fields: ["name", "guest_name", "room"],
      filters: [["property", "=", property], ["status", "=", "Checked In"]],
      orderBy: "guest_name asc",
      limit: 100,
    }).then((rows) => setStays(rows.map((r) => ({
      kind: "guest", reservation: r.name, label: String(r.guest_name ?? ""), detail: r.room ? String(r.room) : null,
    })))).catch(() => {}) // typing a name still finds the guest
  }, [property, reader])

  const all: [Section, string][] = [
    ["overview", t("Overview")],
    ["desk", t("Facility desk")],
    ["schedule", t("Schedule & bookings")],
    ["members", t("Members")],
    ["plans", t("Membership plans")],
    ["spa", t("Treatments & therapists")],
    ["report", t("Reports")],
  ]
  // the cards and the people inside may have changed since the last look
  const go = (next: Section) => { setSection(next); reload() }
  const facilities = desk?.facilities ?? null
  return (
    <>
      <PageTitle>{t("Recreation")}</PageTitle>
      <div className="@container space-y-4 print:space-y-0">
        <div className={receipt ? "space-y-4 print:hidden" : "space-y-4"}>
          <div className="flex items-center gap-2 print:hidden">
            <Segments tabs={t("Recreation")} value={section} onChange={go}
              options={reader ? all.filter(([k]) => k === "overview" || k === "report") : all} />
            <InfoTip>
              {t("In-house guests can use the gym free or on the folio. External customers come in on a membership or pay cash at the desk. Cash is not a hotel invoice.")}
            </InfoTip>
          </div>
          {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
          {section === "overview" ? (
            <Overview property={property} facilities={facilities}
              onPick={reader ? undefined : (customer, label) => { setMember({ kind: "customer", customer, label, detail: null }); go("members") }} />
          ) : null}
          {desk && section === "desk" ? (
            <FacilityDesk property={property} desk={desk} stays={stays} admin={admin} reload={reload} onReceipt={setReceipt} />
          ) : null}
          {desk && section === "schedule" ? (
            <Schedule property={property} facilities={desk.facilities} people={[...stays, ...desk.customers.map(asFound)]} onReceipt={setReceipt} />
          ) : null}
          {desk && section === "members" ? (
            <Members property={property} customers={desk.customers} plans={desk.plans} admin={admin} picked={member} onPick={setMember}
              reload={reload} onReceipt={setReceipt} />
          ) : null}
          {desk && section === "plans" ? (
            <Plans property={property} plans={desk.plans} facilities={desk.facilities} admin={admin} reload={reload} />
          ) : null}
          {desk && section === "spa" ? <SpaSetup property={property} facilities={desk.facilities} admin={admin} /> : null}
          {section === "report" ? <Reports property={property} facilities={facilities} onReceipt={setReceipt} /> : null}
        </div>
        {receipt ? <Receipt name={receipt} onClose={() => setReceipt(null)} /> : null}
      </div>
    </>
  )
}

interface ReceiptData {
  number: string; who: string; item: string; date: string; amount: number; paid_by: string; note: string
  property: { property_name?: string; address?: string; city?: string }
}

/** A walk-in's or a membership's receipt, to print. Not a tax invoice. */
function Receipt({ name, onClose }: { name: string; onClose: () => void }) {
  const { t } = useT()
  const { data: r, error, reload } = useCall<ReceiptData>("kamra.recreation.receipt", { name })
  return (
    <PrintSheet title={t("Receipt")} onClose={onClose}>
      {error ? <LoadFailedBanner error={error} onRetry={reload} /> : null}
      {r ? (
        <div className="space-y-3 text-sm text-zinc-600">
          <div>
            <p className="text-base font-semibold text-zinc-900">{r.property.property_name}</p>
            <p>{[r.property.address, r.property.city].filter(Boolean).join(", ")}</p>
          </div>
          <p className="flex justify-between gap-3"><span>{t("Receipt")} {r.number}</span><span>{r.date}</span></p>
          <p className="font-medium text-zinc-900">{r.who}</p>
          <p className="flex justify-between gap-3 border-y border-zinc-200 py-2 text-zinc-900">
            <span>{r.item}</span><b className="tabular-nums">{fmtMoney(r.amount)}</b>
          </p>
          <p>{t("Paid by {v0}", { v0: t(r.paid_by) })}</p>
          <p>{r.note}</p>
        </div>
      ) : null}
    </PrintSheet>
  )
}
