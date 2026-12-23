import type { ReactNode } from "react"
import { Link } from "react-router-dom"

import type { RunRow } from "../lib/eod"
import { uiDateLocale, useT } from "../lib/i18n"
import { cur, fmtAmount } from "../lib/money"
import { shortDay } from "../lib/shortDay"

const when = (at: unknown) =>
  at
    ? `${shortDay(at)}, ${new Date(String(at).replace(" ", "T").slice(0, 19))
        .toLocaleTimeString(uiDateLocale(undefined), { hour: "2-digit", minute: "2-digit" })}`
    : ""

const Flag = ({ on, children }: { on: boolean; children: ReactNode }) =>
  on ? <span className="font-medium text-amber-700 dark:text-amber-300">{children}</span> : <>{children}</>

/** One closed day: what the close posted, what it flagged, and its pack. */
export default function AuditRunRow({ run }: { run: RunRow }) {
  const { t, tn } = useT()
  const noShows = Number(run.no_shows_flagged) || 0
  const held = Number(run.late_arrivals_held) || 0
  const exceptions = Number(run.exceptions) || 0
  return (
    <li className="flex items-start justify-between gap-3 py-2.5 text-sm">
      <div className="min-w-0">
        <p>
          <span className="font-semibold text-zinc-900">{shortDay(run.business_date)}</span>
          <span className="ms-2 text-xs text-zinc-500">{t("ran {when}", { when: when(run.creation) })}</span>
        </p>
        <p className="mt-0.5 text-[13px] text-zinc-500">
          {tn(Number(run.room_charges_posted) || 0, "{n} night", "{n} nights")}
          {` · ${cur()}${fmtAmount(run.amount_posted ?? 0)} · `}
          {tn(Number(run.folios_opened) || 0, "{n} bill", "{n} bills")}
          {" · "}
          <Flag on={noShows > 0}>{tn(noShows, "{n} no-show", "{n} no-shows")}</Flag>
          {held ? <>{" · "}{t("{n} late arrival(s) held", { n: held })}</> : null}
          {exceptions ? <>{" · "}<Flag on>{t("{n} exception(s)", { n: exceptions })}</Flag></> : null}
        </p>
      </div>
      {run.has_pack ? (
        <Link to={`/end-of-day/pack/${encodeURIComponent(run.name)}`}
          className="shrink-0 text-[13px] font-medium text-brand-700 hover:underline">
          {t("View audit pack")}
        </Link>
      ) : (
        <span className="shrink-0 text-[13px] text-zinc-400">{t("No pack")}</span>
      )}
    </li>
  )
}
