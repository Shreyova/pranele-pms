/** Today's turnovers for a rental: a card per room a guest leaves or arrives
 *  in today, or that is still to be cleaned, with the time there is to do it
 *  and the next step. Reads rooms_board; every step is one the rooms and
 *  housekeeping screens already have. */

import { ArrowRight, SprayCan } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { hkUpdateTask, setHousekeepingStatus } from "../lib/api"
import { useT } from "../lib/i18n"
import { serverError } from "../lib/resource"
import { getRoomsBoard, type RoomsBoard } from "../lib/rooms"
import { turnovers, type Turnover, type TurnoverAction, type TurnoverStage } from "../lib/turnovers"
import CheckInDialog from "./CheckInDialog"
import CheckOutDialog from "./CheckOutDialog"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"

const STAGE: Record<TurnoverStage, { label: string; badge: "amber" | "rose" | "sky" | "green" | "zinc"; card: string }> = {
  leaving: { label: "Guest leaving", badge: "sky", card: "border-blue-200 bg-blue-50/50 dark:border-blue-500/30 dark:bg-blue-500/10" },
  clean: { label: "To clean", badge: "rose", card: "border-rose-200 bg-rose-50/50 dark:border-rose-500/30 dark:bg-rose-500/10" },
  cleaning: { label: "Being cleaned", badge: "amber", card: "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/10" },
  inspect: { label: "Awaiting inspection", badge: "amber", card: "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/10" },
  ready: { label: "Ready", badge: "green", card: "border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-500/10" },
  held: { label: "Out of service", badge: "zinc", card: "border-zinc-300 bg-zinc-50" },
}

const ACTION: Record<Exclude<TurnoverAction, null>, string> = {
  check_out: "Check out",
  mark_clean: "Mark clean",
  pass: "Mark ready",
  check_in: "Check in",
}

export default function TurnoversToday({ refreshKey, onChanged }: {
  refreshKey: number
  /** a cleaning task changed: the list under the cards reloads */
  onChanged: () => void
}) {
  const { t } = useT()
  const [board, setBoard] = useState<RoomsBoard | null>(null)
  // not everyone who cleans may see the rooms: they keep the task list
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [checkingOut, setCheckingOut] = useState<string | null>(null)
  const [checkingIn, setCheckingIn] = useState<string | null>(null)

  const load = useCallback(() => {
    getRoomsBoard()
      .then((b) => {
        setBoard(b)
        setError(null)
      })
      .catch((e) => {
        if (/not permitted/i.test(serverError(e))) setHidden(true)
        else setError(serverError(e))
      })
  }, [])
  useEffect(load, [load, refreshKey])
  const changed = () => {
    load()
    onChanged()
  }

  async function act({ room, action }: Turnover) {
    if (action === "check_out" && room.stay) return setCheckingOut(room.stay.reservation)
    if (action === "check_in" && room.arrival) return setCheckingIn(room.arrival.reservation)
    const task = room.turnover
    setSaving(room.name)
    setError(null)
    try {
      // finish the task itself where there is one: the room follows it, and
      // its checklist and inspection rules hold
      if (action === "mark_clean")
        await (task?.type === "Checkout Clean" ? hkUpdateTask(task.name, "Done") : setHousekeepingStatus(room.name, "Clean"))
      if (action === "pass")
        await (task?.type === "Inspection" ? hkUpdateTask(task.name, "Verified") : setHousekeepingStatus(room.name, "Ready"))
      changed()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setSaving(null)
    }
  }

  if (hidden) return null
  const rows = board ? turnovers(board) : []
  const todo = rows.filter((r) => r.stage !== "ready").length

  /** the time there is between the two guests */
  const gapText = ({ gap }: Turnover) => {
    if (gap === null) return null
    if (gap <= 0) return t("No time to clean")
    const [h, m] = [Math.floor(gap / 60), gap % 60]
    return t("{time} to clean", { time: [h ? t("{n}h", { n: h }) : "", m ? t("{n}m", { n: m }) : ""].filter(Boolean).join(" ") })
  }

  return (
    <section className="mb-6">
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="text-base font-semibold text-zinc-900">{t("Turnovers today")}</h2>
        {board && rows.length > 0 ? (
          <span className="text-sm text-zinc-500">
            {todo ? t("{n} still to do", { n: todo }) : t("All ready")}
          </span>
        ) : null}
      </div>
      {error ? <p className="mb-3 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</p> : null}
      {!board ? (
        !error && <p className="text-sm text-zinc-400">{t("Loading…")}</p>
      ) : !rows.length ? (
        <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">
          {t("No one leaves or arrives today, and every room is clean.")}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => {
            const { room, stage, action } = row
            const s = STAGE[stage]
            const gap = gapText(row)
            return (
              <li key={room.name} className={`flex min-w-0 flex-col gap-2 rounded-xl border p-3.5 ${s.card}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-zinc-900">{room.room_number}</div>
                    <div className="truncate text-xs text-zinc-500">{room.room_type_name}</div>
                  </div>
                  <Badge tone={s.badge} className="shrink-0">{t(s.label)}</Badge>
                </div>
                <dl className="space-y-1 text-sm text-zinc-700">
                  {room.stay ? (
                    <div className="flex items-baseline gap-2">
                      <dt className="w-9 shrink-0 text-xs text-zinc-500">{t("Out")}</dt>
                      <dd className="min-w-0 flex-1 truncate">{room.stay.guest_name}</dd>
                      <dd className={row.overdue ? "shrink-0 font-medium text-rose-700" : "shrink-0 tabular-nums"}>
                        {row.overdue ? t("Overdue") : row.out}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex items-baseline gap-2">
                    <dt className="w-9 shrink-0 text-xs text-zinc-500">{t("In")}</dt>
                    <dd className={room.arrival ? "min-w-0 flex-1 truncate" : "min-w-0 flex-1 text-zinc-500"}>
                      {room.arrival ? room.arrival.guest_name : t("No one today")}
                    </dd>
                    <dd className="shrink-0 tabular-nums">{row.in}</dd>
                  </div>
                </dl>
                <div className="mt-auto flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                  {gap ? (
                    <span className={row.gap! <= 0 ? "inline-flex items-center gap-1 font-medium text-rose-700" : "inline-flex items-center gap-1 font-medium"}>
                      <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden />{gap}
                    </span>
                  ) : null}
                  {room.turnover ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <SprayCan className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{room.turnover.assignee ?? t("Not assigned")}</span>
                    </span>
                  ) : null}
                </div>
                {action ? (
                  <Button
                    variant="outline"
                    className="w-full justify-center"
                    disabled={saving === room.name}
                    aria-label={`${t(ACTION[action])} · ${room.room_number}`}
                    onClick={() => void act(row)}
                  >
                    {t(ACTION[action])}
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      {checkingOut ? (
        <CheckOutDialog
          reservation={checkingOut}
          onClose={() => setCheckingOut(null)}
          onDone={() => {
            setCheckingOut(null)
            changed()
          }}
          onOpenReservation={setCheckingOut}
        />
      ) : null}
      {checkingIn ? (
        <CheckInDialog
          reservation={checkingIn}
          onClose={() => setCheckingIn(null)}
          onDone={() => {
            setCheckingIn(null)
            changed()
          }}
        />
      ) : null}
    </section>
  )
}
