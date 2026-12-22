import type { BoardRoom, RoomPermissions, RoomsBoard } from "./rooms"

/** Where a room is between two guests:
 *  leaving   the last guest is still in it
 *  clean     empty and dirty, nobody has started
 *  cleaning  somebody has
 *  inspect   cleaned, waiting for the supervisor
 *  ready     the next guest can come in
 *  held      out of service, with a guest due in it today */
export type TurnoverStage = "leaving" | "clean" | "cleaning" | "inspect" | "ready" | "held"

export type TurnoverAction = "check_out" | "mark_clean" | "pass" | "check_in" | null

export interface Turnover {
  room: BoardRoom
  stage: TurnoverStage
  /** when the guest in it leaves today, HH:MM; null once they have left */
  out: string | null
  /** they were due out before today */
  overdue: boolean
  /** when the next guest arrives today; null if nobody does */
  in: string | null
  /** minutes between the two, when both are clock times: 0 or less means
   *  the guests overlap */
  gap: number | null
  action: TurnoverAction
}

/** "14:30" in minutes; null for what a guest typed freely ("evening"). */
export function minutesOf(time: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time ?? "")
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null
}

function stageOf(r: BoardRoom, inspect: boolean): TurnoverStage {
  if (r.stay) return "leaving"
  if (r.block || r.housekeeping_status === "Out of Order") return "held"
  const started = r.turnover?.status === "In Progress"
  if (r.housekeeping_status === "Dirty") return started && r.turnover?.type !== "Inspection" ? "cleaning" : "clean"
  if (inspect && r.housekeeping_status === "Clean") return "inspect"
  return "ready"
}

function actionOf(r: BoardRoom, stage: TurnoverStage, can: RoomPermissions): TurnoverAction {
  if (stage === "leaving") return can.desk ? "check_out" : null
  if (stage === "ready") return can.desk && r.arrival ? "check_in" : null
  if (stage === "held" || !can.supervise) return null
  return stage === "inspect" ? "pass" : "mark_clean"
}

/** Today's turnovers: every room a guest leaves or arrives in today, or
 *  that still has to be readied after the last one. The next to be needed
 *  comes first; rooms that are ready come last. A room out of service is
 *  left out, unless a guest leaves or arrives in it. */
export function turnovers(board: RoomsBoard): Turnover[] {
  const inspect = !!board.requires_inspection
  const rows = board.rooms.flatMap((r): Turnover[] => {
    const leaving = !!r.stay?.departing_today
    // somebody stays on in it, whatever its status says
    if (r.stay && !leaving) return []
    const stage = stageOf(r, inspect)
    if ((stage === "ready" || stage === "held") && !r.arrival) return []
    const out = leaving ? r.stay!.etd || board.checkout_time || null : null
    const arr = r.arrival ? r.arrival.eta || board.checkin_time || null : null
    const [a, b] = [minutesOf(out), minutesOf(arr)]
    const overdue = leaving && r.stay!.check_out_date < board.date
    return [{
      room: r, stage, out, overdue, in: arr,
      gap: a !== null && b !== null && !overdue ? b - a : null,
      action: actionOf(r, stage, board.can),
    }]
  })
  const rank = (t: Turnover) => (t.stage === "ready" ? 2 : t.room.arrival ? 0 : 1)
  const due = (t: Turnover) => minutesOf(t.in) ?? 24 * 60
  return rows.sort((x, y) =>
    rank(x) - rank(y) || due(x) - due(y) ||
    x.room.room_number.localeCompare(y.room.room_number, undefined, { numeric: true }))
}
