import { useState } from "react"

import { useT, uiDateLocale } from "../lib/i18n"
import { cn } from "../lib/utils"
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card"

/** Group rooms held but not picked up: a lighter step of the brand ramp. */
const HELD_SHADE = "color-mix(in oklab, var(--color-brand-600) 35%, var(--color-brand-50))"

/** One night on the books: kamra.dashboards.occupancy_forecast. */
export interface ForecastDay {
  date: string
  booked: number
  /** group block rooms not yet picked up (released blocks left out) */
  held: number
  available: number
  occupancy_pct: number
  occupancy_with_holds_pct: number
}

const RANGES = [14, 30, 90]

/** How full the nights ahead are: a bar a night for two weeks, a month
 *  or 90 days, with a table by week. Rooms only: the desk sees it, so no money. */
export default function OccupancyCard({ days }: { days: ForecastDay[] }) {
  const { t } = useT()
  const [range, setRange] = useState(RANGES[0])
  const shown = days.slice(0, range)
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) =>
    new Date(d + "T00:00:00").toLocaleDateString(uiDateLocale(undefined), o)
  const avg = (xs: ForecastDay[]) => {
    const rooms = xs.reduce((a, x) => a + x.booked + x.held + x.available, 0)
    return rooms ? Math.round((100 * xs.reduce((a, x) => a + x.booked, 0)) / rooms) : 0
  }
  const weeks = Array.from({ length: Math.ceil(shown.length / 7) }, (_, i) =>
    shown.slice(i * 7, i * 7 + 7),
  )
  const cols = { gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("Occupancy")}</CardTitle>
        <div role="group" aria-label={t("Occupancy")} className="flex rounded-lg bg-zinc-100 p-0.5">
          {RANGES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={range === n}
              onClick={() => setRange(n)}
              className={cn(
                "rounded-md px-2 py-1 text-xs font-medium",
                range === n ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-700",
              )}
            >
              {t("{n} days", { n })}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        <div className="text-3xl font-semibold tracking-tight tabular-nums text-zinc-900">{avg(shown)}%</div>
        <div className="text-xs text-zinc-500">{t("Average, next {n} days", { n: range })}</div>
        <div aria-hidden className="mt-1 text-end text-xs text-zinc-400">100%</div>
        <div
          role="img"
          aria-label={t("Occupancy on the books: {summary}", { summary: `${t("{n} days", { n: range })} ${avg(shown)}%` })}
          className={cn("grid h-28 border-b border-t border-zinc-200 border-t-zinc-100", range === 14 ? "gap-1.5" : "gap-px")}
          style={cols}
        >
          {shown.map((d) => (
            // the whole column answers the pointer, however short its bar
            <div
              key={d.date}
              className="flex flex-col justify-end gap-0.5 rounded-t hover:bg-zinc-100"
              title={t(
                "{date}: {booked} booked, {held} held for groups, of {total} rooms ({pct}%, {pctHolds}% with holds)",
                {
                  date: fmt(d.date, { weekday: "short", day: "numeric", month: "short" }),
                  booked: d.booked,
                  held: d.held,
                  total: d.booked + d.held + d.available,
                  pct: Math.round(d.occupancy_pct),
                  pctHolds: Math.round(d.occupancy_with_holds_pct),
                },
              )}
            >
              {d.held > 0 ? (
                <div
                  className="rounded-t"
                  style={{ height: `${d.occupancy_with_holds_pct - d.occupancy_pct}%`, background: HELD_SHADE }}
                />
              ) : null}
              <div
                className={cn("bg-brand-600", !d.held && (range === 14 ? "rounded-t" : "rounded-t-[1px]"))}
                style={{ height: `${d.occupancy_pct}%` }}
              />
            </div>
          ))}
        </div>
        <div aria-hidden className="mt-1 grid text-xs text-zinc-500" style={cols}>
          {shown.map((d, i) => (
            <div key={d.date} className={cn("whitespace-nowrap", range === 14 && "text-center")}>
              {range === 14
                ? fmt(d.date, { weekday: "narrow" })
                : range === 30
                  ? i % 7 === 0 && i < 28 ? fmt(d.date, { day: "numeric", month: "short" }) : ""
                  : i === 0 || d.date.endsWith("-01") ? fmt(d.date, { month: "short" }) : ""}
            </div>
          ))}
        </div>
        {shown.some((d) => d.held > 0) ? (
          <div className="mt-2 flex gap-3 text-xs text-zinc-500">
            <span className="flex items-center gap-1">
              <span aria-hidden className="size-2 rounded-[2px] bg-brand-600" />
              {t("Booked")}
            </span>
            <span className="flex items-center gap-1">
              <span aria-hidden className="size-2 rounded-[2px]" style={{ background: HELD_SHADE }} />
              {t("Held for groups")}
            </span>
          </div>
        ) : null}
        <details className="mt-2 text-xs text-zinc-500">
          <summary className="cursor-pointer select-none">{t("By week")}</summary>
          <table className="mt-1 w-full tabular-nums">
            <thead>
              <tr className="text-zinc-400">
                <th className="py-0.5 text-start font-medium">{t("Week of")}</th>
                <th className="py-0.5 text-end font-medium">{t("Room nights booked")}</th>
                <th className="py-0.5 text-end font-medium">{t("Held for groups")}</th>
                <th className="py-0.5 text-end font-medium">{t("Occ %")}</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w[0].date} className="text-zinc-700">
                  <td className="py-0.5">{fmt(w[0].date, { day: "numeric", month: "short" })}</td>
                  <td className="py-0.5 text-end">{w.reduce((a, x) => a + x.booked, 0)}</td>
                  <td className="py-0.5 text-end">{w.reduce((a, x) => a + x.held, 0)}</td>
                  <td className="py-0.5 text-end">{avg(w)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </CardContent>
    </Card>
  )
}
