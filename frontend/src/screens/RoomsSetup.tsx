import { useEffect, useMemo, useRef, useState } from "react"
import { Check, Download, Upload } from "lucide-react"
import { useNavigate, useSearchParams } from "react-router-dom"

import { ListSwitch } from "../components/ListControls"
import { ResourceScreen, type ScreenConfig } from "../components/ResourceScreen"
import { floorsLook, roomsLook } from "../components/roomsLook"
import { Sheet } from "../components/ui/sheet"
import { Button } from "../components/ui/button"
import { Badge } from "../components/ui/badge"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useLinkNames, type LinkSpecs } from "../lib/linkNames"
import { useRental } from "../lib/rental"
import { countResource, serverError } from "../lib/resource"
import { t as translate, useUILanguage } from "../lib/i18n"
import { cn } from "../lib/utils"
import { floorsConfig, roomsConfig } from "./configs"
import AddFloors from "./AddFloors"
import { AddRooms } from "./AdminRooms"

/** Admin → Rooms: the generic room list, a numbered run on one floor
 *  (kamra.floors.add_rooms), and a spreadsheet import for a property that
 *  already has its rooms in a file (kamra.golive.*_rooms). Room types come
 *  first: they carry rates and capacity. */

const ADMINS = ["Hotel Admin", "System Manager"]

interface Issue { row: number; room: string; error: string }
interface Preview {
  ok: number; skipped: number; new: number; existing: number
  issues: Issue[]
  sample: { room_number: string; room_type: string; floor: string; existing: string | null }[]
}
interface Report { created: number; updated: number; skipped: number; issues: Issue[] }

const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

const LINKS: LinkSpecs = {
  room_type: { doctype: "Room Type", name: "room_type_name" },
  connects_to: { doctype: "Room", name: "room_number" },
}
/** What a rental calls the columns and fields. */
const RENTAL_LABELS: Record<string, string> = { Room: "Unit", "Room number": "Unit number", "Room type": "Unit type" }

type Tab = "rooms" | "floors"

/** How many rooms and floors the property has; null until they are read. */
function useCounts(stamp: number) {
  const [counts, setCounts] = useState<Record<Tab, number | null>>({ rooms: null, floors: null })
  useEffect(() => {
    const filters = [["property", "=", getCurrentProperty()]]
    for (const [tab, doctype] of [["rooms", "Room"], ["floors", "Floor"]] as const)
      countResource(doctype, { filters })
        .then((n) => setCounts((was) => ({ ...was, [tab]: n })))
        .catch(() => {})
  }, [stamp])
  return counts
}

/** Settings > Rooms and floors: the rooms and the floors of a hotel on one
 *  page. A rental has units only. */
export default function RoomsSetup() {
  useUILanguage()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { roles, allowed } = useAuth()
  const rental = useRental()
  const tab: Tab = !rental && params.get("tab") === "floors" ? "floors" : "rooms"
  const names = useLinkNames(LINKS)
  const doctype = tab === "floors" ? "Floor" : "Room"
  const canEdit = allowed(doctype, "write", tab === "floors" ? ADMINS : ["Front Desk", "Housekeeping", ...ADMINS])
  const canDelete = allowed(doctype, "delete", ADMINS)
  const canAddRoom = allowed("Room", "create", ["Front Desk", ...ADMINS])
  const canAddFloor = !rental && allowed("Floor", "create", ADMINS)
  // many rooms at once, by number or from a file: an admin's job on the server too
  const canAddMany = roles.some((r) => [...ADMINS, "Administrator"].includes(r))
  const [step, setStep] = useState<"ask" | "ask-floor" | "range" | "file" | "floors" | null>(null)
  const [stamp, setStamp] = useState(0)
  const changed = () => setStamp((n) => n + 1)
  const counts = useCounts(stamp)
  const config = useMemo<ScreenConfig>(() => {
    const label = (s: string) => (rental && RENTAL_LABELS[s]) || s
    const rights = { allowCreate: tab === "floors" ? canAddFloor : canAddRoom, allowDelete: canDelete }
    const title = rental ? "Units" : "Rooms and floors"
    if (tab === "floors") return { ...floorsConfig, ...rights, title }
    return {
      ...roomsConfig,
      ...rights,
      title,
      recordName: rental ? "Unit" : roomsConfig.recordName,
      ...(rental ? {
        words: { ...roomsConfig.words, search: "Search unit number" },
        saveWords: { save: "Save unit", close: "Save unit and close", next: "Save unit and add next" },
      } : {}),
      columns: roomsConfig.columns.map((c) => ({ ...c, label: label(c.label), labels: names[c.field] })),
      filters: roomsConfig.filters?.map((f) => ({ ...f, label: label(f.label) })),
      form: roomsConfig.form.map((f) => ({
        ...f, label: label(f.label), labels: names[f.field], linkPropertyScoped: f.type === "link" || undefined,
      })),
    }
  }, [tab, rental, canAddRoom, canAddFloor, canDelete, names])

  const addRoom = () => (canAddMany ? setStep("ask") : navigate("/rooms?new=1"))
  const choices = [
    ...(canAddRoom ? [{ label: translate("Room"), hint: canAddMany ? translate("One room, or several at once") : undefined, onClick: addRoom }] : []),
    ...(canAddFloor ? [{ label: translate("Floor"), hint: translate("One floor, or several at once"), onClick: () => setStep("ask-floor") }] : []),
  ]
  return (
    <>
      <ResourceScreen
        key={tab}
        config={config}
        look={tab === "floors" ? floorsLook : roomsLook}
        rental={rental}
        readOnly={!canEdit}
        refreshKey={stamp}
        onSaved={changed}
        add={choices.length > 1 ? { label: translate("Add"), choices }
          : rental && canAddRoom ? { label: translate("Add {thing}", { thing: translate("Unit") }), short: translate("Add"), onClick: addRoom }
            : undefined}
        switcher={rental ? <span /> : (
          <ListSwitch label={translate("Rooms and floors")} lists={[
            { to: "/rooms", label: translate("Rooms"), count: counts.rooms, current: tab === "rooms" },
            { to: "/rooms?tab=floors", label: translate("Floors"), count: counts.floors, current: tab === "floors" },
          ]} />
        )}
      />
      {step === "ask" && (
        <HowMany title={rental ? "Add a unit" : "Add a room"} choices={rental ? UNIT_WAYS : ROOM_WAYS}
          onClose={() => setStep(null)} onPick={(way) => {
            setStep(way === "one" ? null : way)
            if (way === "one") navigate("/rooms?new=1")
          }} />
      )}
      {step === "ask-floor" && (
        <HowMany title="Add a floor" choices={FLOOR_WAYS} onClose={() => setStep(null)} onPick={(way) => {
          setStep(way === "one" ? null : way)
          if (way === "one") navigate("/rooms?tab=floors&new=1")
        }} />
      )}
      {step === "floors" && (
        <AddFloors onClose={() => setStep(null)} onDone={() => {
          setStep(null)
          changed()
          navigate("/rooms?tab=floors")
        }} />
      )}
      {step === "range" && (
        <AddRooms onClose={() => setStep(null)} onDone={() => { setStep(null); changed() }} />
      )}
      {step === "file" && <RoomImport onClose={() => setStep(null)} onDone={changed} />}
    </>
  )
}

/** One way of adding: what it is called, and what it asks for. */
type Way<K extends string> = [key: K, name: string, hint: string]
const RANGE_HINT = "Enter a range of numbers, such as 401 to 410. You see a preview first."
const ROOM_WAYS: Way<"one" | "range" | "file">[] = [
  ["one", "One room", "Fill in the details of a single room."],
  ["range", "Several rooms", RANGE_HINT],
  ["file", "From a file", "Upload or paste a list of rooms. You see a preview first."],
]
const UNIT_WAYS: typeof ROOM_WAYS = [
  ["one", "One unit", "Fill in the details of a single unit."],
  ["range", "Several units", RANGE_HINT],
  ["file", "From a file", "Upload or paste a list of units. You see a preview first."],
]
const FLOOR_WAYS: Way<"one" | "floors">[] = [
  ["one", "One floor", "A name and where it sits in the order."],
  ["floors", "Several floors", "A name pattern, such as floors 4 to 8. You see a preview first."],
]

/** The first question of adding: one, or several at once. */
function HowMany<K extends string>({ title, choices, onClose, onPick }: {
  title: string
  choices: Way<K>[]
  onClose: () => void
  onPick: (way: K) => void
}) {
  const [pick, setPick] = useState<K>(choices[0][0])
  return (
    <Sheet
      centered
      title={translate(title)}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{translate("Cancel")}</Button>
          <Button onClick={() => onPick(pick)}>{translate("Continue")}</Button>
        </div>
      }
    >
      <fieldset>
        <legend className="mb-3 text-sm font-medium text-zinc-700">{translate("How many do you want to add?")}</legend>
        <div className="grid gap-2.5">
          {choices.map(([value, name, hint]) => (
            <label key={value} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4",
              pick === value ? "border-brand-600" : "border-zinc-200 hover:border-zinc-300")}>
              <input type="radio" name="how-many" className="mt-0.5 size-4 accent-brand-600" checked={pick === value}
                onChange={() => setPick(value)} />
              <span>
                <span className="block text-sm font-medium text-zinc-900">{translate(name)}</span>
                <span className="block text-sm text-zinc-500">{translate(hint)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </Sheet>
  )
}

function RoomImport({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const property = getCurrentProperty()
  const rental = useRental()
  const fileRef = useRef<HTMLInputElement>(null)
  const [csv, setCsv] = useState("")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run<T>(method: string, then: (r: T) => void) {
    setBusy(true)
    setError(null)
    try {
      then(await call<T>(method, { property, csv_text: csv }))
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  function downloadTemplate() {
    const text = "Room Number,Room Type,Floor,Notes\n101,DLX,1,Sea view\n102,DLX,1,\n201,STD,2,\n"
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }))
    a.download = "kamra-rooms.csv"
    a.click()
    URL.revokeObjectURL(a.href)
  }

  function onFile(f: File | undefined) {
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => { setCsv(String(reader.result || "")); setPreview(null) }
    reader.readAsText(f)
  }

  return (
    <Sheet
      title={translate(rental ? "Import units" : "Import rooms")}
      description={translate("One row per room: room number, room type (code or name), floor and notes. Set up the room types first. Rooms that already exist are updated, never duplicated.")}
      onClose={onClose}
      wide
      footer={
        report ? (
          <Button className="w-full" onClick={onClose}>{translate("Done")}</Button>
        ) : preview ? (
          <div className="flex gap-2">
            <Button className="flex-1" disabled={busy || preview.ok === 0}
              onClick={() => run<Report>("kamra.golive.run_rooms", (r) => { setReport(r); setPreview(null); onDone() })}>
              {translate("Import {n} rooms ({a} new, {b} updated)", { n: preview.ok, a: preview.new, b: preview.existing })}
            </Button>
            <Button variant="outline" onClick={() => setPreview(null)}>{translate("Back")}</Button>
          </div>
        ) : (
          <Button className="w-full" disabled={busy || !csv.trim()}
            onClick={() => run<Preview>("kamra.golive.preview_rooms", setPreview)}>
            {translate("Preview changes")}
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {report ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
            <p className="flex items-center gap-2 font-semibold">
              <Check className="size-5" aria-hidden />{translate("Rooms imported")}</p>
            <p className="mt-1 text-sm">
              {translate("{a} new · {b} updated · {c} skipped", { a: report.created, b: report.updated, c: report.skipped })}
            </p>
            <Issues issues={report.issues} />
          </div>
        ) : preview ? (
          <>
            <table className="w-full text-sm">
              <thead className="text-start text-xs text-zinc-500">
                <tr>
                  <th className="py-1 text-start">{translate("Room")}</th>
                  <th className="py-1 text-start">{translate("Room type")}</th>
                  <th className="py-1 text-start">{translate("Floor")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {preview.sample.map((r) => (
                  <tr key={r.room_number} className="border-t border-zinc-100">
                    <td className="py-1.5 font-medium">{r.room_number}</td>
                    <td className="py-1.5">{r.room_type}</td>
                    <td className="py-1.5">{r.floor}</td>
                    <td className="py-1.5 text-end">
                      {r.existing ? <Badge tone="sky">{translate("update")}</Badge> : <Badge tone="green">{translate("new")}</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.ok > preview.sample.length && (
              <p className="text-xs text-zinc-500">{translate("…and {n} more", { n: preview.ok - preview.sample.length })}</p>
            )}
            <Issues issues={preview.issues} />
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={downloadTemplate}>
                <Download className="mr-1 size-4" aria-hidden />{translate("Download template")}</Button>
              <Button variant="outline" onClick={() => fileRef.current?.click()}>
                <Upload className="mr-1 size-4" aria-hidden />{translate("Upload .csv")}</Button>
              <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            <textarea className={`${inputCls} h-56 font-mono text-xs`}
              placeholder={"Room Number,Room Type,Floor,Notes\n101,DLX,1,Sea view"}
              value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null) }} />
          </>
        )}
      </div>
    </Sheet>
  )
}

function Issues({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
      <p className="mb-1 font-medium">{translate("{n} row(s) skipped", { n: issues.length })}</p>
      <ul className="space-y-0.5 text-xs">
        {issues.map((i) => (
          <li key={i.row}>{translate("Row {row}", { row: i.row })}{i.room ? ` (${i.room})` : ""}: {i.error}</li>
        ))}
      </ul>
    </div>
  )
}
