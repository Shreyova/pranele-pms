/*  Housekeeping Board panels (#560), each behind its Housekeeping setting:
    - room status cases: rooms the front office and housekeeping disagree on,
      opened as a case with an owner and closed with a reason
      (kamra.housekeeping.room_discrepancies / open_ / close_room_discrepancy)
    - inspection pass rate and checkout-clean turn time by attendant and
      room type (kamra.housekeeping.hk_quality) */

import { useCallback, useEffect, useState } from "react"
import { call, getCurrentProperty } from "../lib/api"
import { serverError } from "../lib/resource"
import { useT, t as translate } from "../lib/i18n"
import { pushDone } from "../lib/notifications"
import { numberLabel } from "../lib/roomLabel"
import { cn } from "../lib/utils"
import { Button } from "./ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card"

const inputCls = "rounded-lg border border-zinc-300 bg-white px-2 py-1 text-sm"

/** The shortest note that says something about what was found. */
const MIN_REASON = 3

type Detected = { room: string; room_id: string; issue: string; front_office: string; room_board: string; housekeeping_status: string; guest_name?: string | null }
type Case = { name: string; room: string; room_number: string; issue: string; case_owner: string; opened_on: string; note?: string | null }
type Cases = { enabled: boolean; detected: Detected[]; cases: Case[] }

/** The rooms in dispute, for the board's tiles and the card under them. */
export function useRoomCases() {
  const { t } = useT()
  const [data, setData] = useState<Cases | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // who a new case goes to; empty is whoever opens it
  const [owner, setOwner] = useState("")
  // the case being closed
  const [closing, setClosing] = useState<string | null>(null)

  const load = useCallback(() => {
    call<Cases>("kamra.housekeeping.room_discrepancies", { property: getCurrentProperty() })
      .then(setData)
      .catch((e) => setError(serverError(e)))
  }, [])

  const act = async (method: string, params: Record<string, unknown>, done: string) => {
    setBusy(true)
    setError(null)
    try {
      await call(method, params)
      pushDone(done)
      setClosing(null)
    } catch (e) {
      setError(serverError(e))
    } finally {
      load()
      setBusy(false)
    }
  }

  return {
    detected: data?.enabled ? data.detected : [],
    cases: data?.enabled ? data.cases : [],
    error, busy, owner, setOwner, closing, setClosing, load,
    open: (d: Detected) =>
      act("kamra.housekeeping.open_room_discrepancy",
        { property: getCurrentProperty(), room: d.room_id, owner: owner || undefined },
        t("Case opened for {room}", { room: numberLabel(d.room, t) })),
    close: (c: Case, reason: string) =>
      act("kamra.housekeeping.close_room_discrepancy", { case: c.name, reason },
        t("Case closed for {room}", { room: numberLabel(c.room_number, t) })),
  }
}

export type RoomCases = ReturnType<typeof useRoomCases>

export const ROOM_CASES_ID = "room-status-cases"

export function RoomStatusCases({ rc, staff }: { rc: RoomCases; staff: { user: string; full_name: string }[] }) {
  const { t } = useT()
  if (!rc.detected.length && !rc.cases.length && !rc.error) return null
  const name = (u: string) => staff.find((s) => s.user === u)?.full_name || u

  return (
    <Card id={ROOM_CASES_ID} className="scroll-mt-4">
      <CardHeader>
        <CardTitle>{t("Room status cases")}</CardTitle>
        {rc.detected.length ? (
          <label className="flex items-center gap-2 text-sm text-zinc-500">
            {t("Owner for new cases")}
            <select className={inputCls} value={rc.owner} onChange={(e) => rc.setOwner(e.target.value)}>
              <option value="">{t("Me")}</option>
              {staff.map((s) => <option key={s.user} value={s.user}>{s.full_name}</option>)}
            </select>
          </label>
        ) : null}
      </CardHeader>
      <CardContent className="text-sm">
        {rc.error ? <p role="alert" className="pb-2 text-rose-700">{translate(rc.error)}</p> : null}
        <ul className="divide-y divide-zinc-100">
          {rc.cases.map((c) => (
            <li key={c.name} className="py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 basis-60">
                  <span className="me-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">{t("Open case")}</span>
                  <b>{c.room_number}</b> · {translate(c.issue)}
                  <span className="text-zinc-500"> · {t("Owner: {who}", { who: name(c.case_owner) })}</span>
                </span>
                {rc.closing !== c.name ? (
                  <Button variant="outline" disabled={rc.busy} onClick={() => rc.setClosing(c.name)}>
                    {t("Close case")}
                  </Button>
                ) : null}
              </div>
              {rc.closing === c.name ? (
                <CloseCase busy={rc.busy} onCancel={() => rc.setClosing(null)} onClose={(reason) => void rc.close(c, reason)} />
              ) : null}
            </li>
          ))}
          {rc.detected.map((d) => (
            <li key={d.room_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0 flex-1 basis-60">
                <b>{d.room}</b> · {translate(d.issue)}
                <span className="text-zinc-500"> · {t("Front office: {a} · Board: {b}, {c}", { a: translate(d.front_office), b: translate(d.room_board), c: translate(d.housekeeping_status) })}</span>
              </span>
              <Button variant="outline" disabled={rc.busy} onClick={() => void rc.open(d)}>
                {t("Open case")}
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function CloseCase({ busy, onCancel, onClose }: { busy: boolean; onCancel: () => void; onClose: (reason: string) => void }) {
  const { t } = useT()
  const [reason, setReason] = useState("")
  const ready = reason.trim().length >= MIN_REASON
  return (
    <form className="mt-2 space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !busy) onClose(reason.trim())
      }}>
      <label className="block text-xs font-medium text-zinc-600">
        {t("What was found (required)")}
        <textarea autoFocus rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
          className={cn(inputCls, "mt-1 block w-full font-normal text-zinc-900")} />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>{t("Cancel")}</Button>
        <Button type="submit" disabled={busy || !ready}>{t("Close case")}</Button>
      </div>
    </form>
  )
}

type QRow = { key: string | null; label: string; inspected: number; passed: number; pass_rate: number | null; cleans: number; avg_turn_minutes: number | null }

/** `version` changes when the board reloads, so the figures follow it. */
export function InspectionQuality({ version }: { version: number }) {
  const { t } = useT()
  const [data, setData] = useState<{ enabled: boolean; attendant?: QRow[]; room_type?: QRow[] } | null>(null)
  const [by, setBy] = useState<"attendant" | "room_type">("attendant")

  useEffect(() => {
    call<{ enabled: boolean; attendant?: QRow[]; room_type?: QRow[] }>("kamra.housekeeping.hk_quality", {
      property: getCurrentProperty(),
    }).then(setData).catch(() => setData(null))
  }, [version])

  const rows = data?.[by] ?? []
  if (!data?.enabled || (!data.attendant?.length && !data.room_type?.length)) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("Inspection pass rate and turn time, last 30 days")}</CardTitle>
        <div role="group" aria-label={t("Group by")} className="flex rounded-lg border border-zinc-200 bg-white p-0.5">
          {(["attendant", "room_type"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={by === v} onClick={() => setBy(v)}
              className={cn("h-8 rounded-md px-3 text-sm font-medium",
                by === v ? "bg-brand-50 text-brand-700" : "text-zinc-600 hover:bg-zinc-50")}>
              {v === "attendant" ? t("By attendant") : t("By room type")}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="py-1.5 pe-3 text-start">{by === "attendant" ? t("Attendant") : t("Room type")}</th>
              <th className="py-1.5 pe-3 text-end">{t("Inspected")}</th>
              <th className="py-1.5 pe-3 text-end">{t("Pass rate")}</th>
              <th className="py-1.5 pe-3 text-end">{t("Checkout cleans")}</th>
              <th className="py-1.5 text-end">{t("Average turn")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key ?? "-"} className="border-t border-zinc-100">
                <td className="py-1.5 pe-3">{r.label || t("Unassigned")}</td>
                <td className="py-1.5 pe-3 text-end tabular-nums">{r.inspected}</td>
                <td className="py-1.5 pe-3 text-end tabular-nums">{r.pass_rate == null ? "-" : `${r.pass_rate}%`}</td>
                <td className="py-1.5 pe-3 text-end tabular-nums">{r.cleans}</td>
                <td className="py-1.5 text-end tabular-nums">
                  {r.avg_turn_minutes == null ? "-" : t("{n} min", { n: Math.round(r.avg_turn_minutes) })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
