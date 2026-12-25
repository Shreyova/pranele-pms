import { useState, type ReactNode } from "react"

import { Figure } from "../../components/ui/figure"
import { Stat } from "../../components/ui/stat"
import { useT } from "../../lib/i18n"
import { todayPlus } from "../../lib/stay"
import { Field, controlCls } from "../recreation/shared"

/** What the two sides of Unit owners share. */

export interface Statement {
  from_date: string
  to_date: string
  room_nights: number
  revenue: number
  commission: number
  costs: number
  payout: number
  lines?: { owner_name: string; room_number: string; room_nights: number; revenue: number
    commission_percent: number; commission: number }[]
  cost_lines?: { date: string; description: string; amount: number }[]
}

export interface Portal {
  owner_name: string
  access: string
  show_guest_contact: boolean
  occupancy_pct: number
  room_nights: number
  revenue: number
  units: { room: string; room_number: string; occupancy_status: string; revenue?: number }[]
  bookings: {
    reservation: string; room_number: string; status: string
    check_in: string; check_out: string; guest: string; phone: string | null
  }[]
  blocks: {
    name: string; room: string; room_number: string
    from_date: string; to_date: string; reason: string; mine: boolean
  }[]
  priceable_types?: { room_type: string; name: string }[]
}

export const thisMonth = () => todayPlus(0).slice(0, 7)

/** The dates a view covers: the next 30 days to begin with. A date being
 *  typed is empty until it is whole, so nothing is asked with one. */
export function useDates() {
  const [from, setFrom] = useState(todayPlus(0))
  const [to, setTo] = useState(todayPlus(30))
  return { from, to, setFrom, setTo, whole: !!from && !!to }
}

export function Dates({ from, to, setFrom, setTo }: ReturnType<typeof useDates>) {
  const { t } = useT()
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
      <label className="flex items-center gap-2">{t("From")}
        <input type="date" className={controlCls} value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <label className="flex items-center gap-2">{t("To")}
        <input type="date" className={controlCls} value={to} onChange={(e) => setTo(e.target.value)} />
      </label>
    </div>
  )
}

export function FromTo({ from, to, onFrom, onTo }: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  const { t } = useT()
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label={t("From")}><input type="date" className={dateCls} value={from} onChange={(e) => onFrom(e.target.value)} /></Field>
      <Field label={t("To")}><input type="date" className={dateCls} value={to} onChange={(e) => onTo(e.target.value)} /></Field>
    </div>
  )
}
const dateCls = `${controlCls} w-full`

/** How full the units are and what they earned. */
export function Earned({ data, revenue }: {
  data: { occupancy_pct: number; room_nights: number } | null | undefined
  revenue: ReactNode
}) {
  const { t } = useT()
  return (
    <div className="grid grid-cols-2 gap-3 @[40rem]:grid-cols-3">
      <Stat tint="bg-sky-50" label={t("Occupancy")}><Figure ready={!!data}>{data?.occupancy_pct}%</Figure></Stat>
      <Stat tint="bg-sky-50" label={t("Room nights")}><Figure ready={!!data}>{data?.room_nights}</Figure></Stat>
      <div className="col-span-2 grid @[40rem]:col-span-1">
        <Stat tint="bg-emerald-50" label={t("Room revenue")}><Figure ready={!!data}>{revenue}</Figure></Stat>
      </div>
    </div>
  )
}

/** A month's statement: what came in, what comes off, and what is paid out. */
export function StatementFigures({ of, money }: {
  of: { revenue: number | null; commission: number | null; costs: number | null; payout: number | null } | null | undefined
  money: (n: number | null | undefined) => ReactNode
}) {
  const { t } = useT()
  const show = (n: number | null | undefined) => <Figure ready={!!of}>{money(n)}</Figure>
  return (
    <div className="grid grid-cols-2 gap-3 @[40rem]:grid-cols-4">
      <Stat tint="bg-zinc-100" label={t("Room revenue")}>{show(of?.revenue)}</Stat>
      <Stat tint="bg-zinc-100" label={t("Commission")}>{show(of?.commission)}</Stat>
      <Stat tint="bg-zinc-100" label={t("Costs")}>{show(of?.costs)}</Stat>
      <Stat tint="bg-emerald-50" label={t("Payout")}>{show(of?.payout)}</Stat>
    </div>
  )
}
