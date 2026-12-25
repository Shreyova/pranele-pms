/*  Allowances to approve: what the desk (or an AI agent) asked to write
    off, waiting for a manager, and what was approved or rejected. The
    approver is set in Settings -> Finance -> Cashier controls. */

import { useCallback, useState } from "react"
import { Link } from "react-router-dom"
import AllowanceRequests from "../components/AllowanceRequests"
import { InfoTip } from "../components/InfoTip"
import { PageTitle } from "../components/ui/page-title"
import { getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { useLocale } from "../lib/money"
import { Segments } from "./recreation/shared"

type Tab = "Pending" | "Approved" | "Rejected"

export default function AllowanceApprovals() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  const [tab, setTab] = useState<Tab>("Pending")
  const [waiting, setWaiting] = useState<number | null>(null)
  const counted = useCallback((n: number) => { if (tab === "Pending") setWaiting(n) }, [tab])
  return (
    <>
      <PageTitle>{t("Allowances to approve")}</PageTitle>
      <div className="max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Segments value={tab} onChange={setTab} options={[
              ["Pending", waiting ? `${t("Waiting")} (${waiting})` : t("Waiting")],
              ["Approved", t("Approved")],
              ["Rejected", t("Rejected")],
            ]} />
            <InfoTip label={t("Allowances to approve")}>
              {t("Nothing is taken off a bill until a manager approves it. A rejection is kept with who and why.")}
            </InfoTip>
          </div>
          <Link to="/billing" className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50">
            {t("Billing")}
          </Link>
        </div>
        <AllowanceRequests key={tab} property={getCurrentProperty()} status={tab} onLoaded={counted} showStay />
      </div>
    </>
  )
}
