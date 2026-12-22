#!/usr/bin/env node
/** Today's turnovers (src/lib/turnovers.ts): which rooms are listed, how
 *  long there is to clean, the next step each role gets, and the order. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const code = ts.transpileModule(fs.readFileSync(new URL("../src/lib/turnovers.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = {}
new Function("exports", code)(mod)
const { turnovers, minutesOf } = mod

const today = "2026-12-22"
const owner = { supervise: true, block: true, desk: true, money: true }
const room = (room_number, hk = "Clean", o = {}) => ({
  room_number, housekeeping_status: hk, stay: null, arrival: null, block: null, task: null, turnover: null, ...o,
})
const stay = (o = {}) => ({ stay: { reservation: "R1", check_out_date: today, departing_today: true, etd: null, ...o } })
const due = (eta = null) => ({ arrival: { reservation: "R2", eta } })
const task = (type, status = "Pending") => ({ turnover: { name: "HK-1", type, status } })
const list = (rooms, o = {}) =>
  turnovers({ date: today, checkin_time: "14:00", checkout_time: "11:00", can: owner, rooms, ...o })
const one = (r, o) => list([r], o)[0]

// which rooms
assert.equal(one(room("1")), undefined, "clean and nobody due")
assert.equal(one(room("1", "Dirty", stay({ departing_today: false, check_out_date: "2026-12-25" }))), undefined, "the guest stays on")
assert.equal(one(room("1", "Dirty", { block: { name: "B" } })), undefined, "out of service, nobody due")
assert.equal(one(room("1", "Clean", { block: { name: "B" }, ...due() })).stage, "held", "out of service with a guest due")
assert.equal(one(room("1", "Out of Order", due())).action, null)

// where each one is, and the next step
for (const [r, stage, action, o] of [
  [room("1", "Clean", { ...stay(), ...due() }), "leaving", "check_out"],
  [room("1", "Dirty", { ...task("Checkout Clean"), ...due() }), "clean", "mark_clean"],
  [room("1", "Dirty"), "clean", "mark_clean"],
  [room("1", "Dirty", task("Checkout Clean", "In Progress")), "cleaning", "mark_clean"],
  [room("1", "Clean", { ...task("Inspection"), ...due() }), "inspect", "pass", { requires_inspection: true }],
  [room("1", "Clean", task("Inspection")), "inspect", "pass", { requires_inspection: true }],
  [room("1", "Ready", due()), "ready", "check_in", { requires_inspection: true }],
  [room("1", "Clean", due()), "ready", "check_in"],
]) {
  const t = one(r, o)
  assert.deepEqual([t.stage, t.action], [stage, action])
}
const cleaner = { ...owner, desk: false }
const desk = { ...owner, supervise: false }
assert.equal(one(room("1", "Clean", stay()), { can: cleaner }).action, null, "housekeeping never checks out")
assert.equal(one(room("1", "Clean", due()), { can: cleaner }).action, null)
assert.equal(one(room("1", "Dirty"), { can: desk }).action, null)

// the times: what the guests said, else the property's own
const both = (out, eta, o) => one(room("1", "Clean", { ...stay({ etd: out }), ...due(eta) }), o)
assert.deepEqual([both(null, null).out, both(null, null).in, both(null, null).gap], ["11:00", "14:00", 180])
assert.equal(both("12:30", "13:15").gap, 45)
assert.equal(both("15:00", "14:00").gap, -60, "the guests overlap")
assert.equal(both(null, "eveni").gap, null, "no clock time, no sum")
assert.equal(both(null, null, { checkin_time: undefined }).gap, null, "an older server sends no times")
assert.equal(one(room("1", "Dirty", due())).gap, null, "the last guest has already left")
const late = one(room("1", "Clean", { ...stay({ check_out_date: "2026-12-21" }), ...due() }))
assert.deepEqual([late.overdue, late.gap], [true, null])
assert.deepEqual(["9:05", "24:00", "12:60", "", null].map(minutesOf), [545, null, null, null, null])

// the order: needed first, ready last
assert.deepEqual(list([
  room("Villa 10", "Clean", due("12:00")),
  room("Villa 2", "Dirty"),
  room("Villa 9", "Dirty", due("16:00")),
  room("Villa 3", "Clean", { ...stay(), ...due("13:00") }),
  room("Villa 1", "Clean", stay()),
]).map((t) => t.room.room_number), ["Villa 3", "Villa 9", "Villa 1", "Villa 2", "Villa 10"])

console.log("turnovers: ok")
