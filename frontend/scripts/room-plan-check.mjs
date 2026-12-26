#!/usr/bin/env node
/** The room plan's rules (src/lib/roomPlan.ts): the colour of a stay's bar
 *  how wide a day is, and an overnight stay's hours on one day. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const load = (name) => {
  const code = ts.transpileModule(fs.readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const mod = {}
  new Function("exports", "require", code)(mod, (path) => load(path.replace("./", "")))
  return mod
}
const { stayTone, dayWidth, planHome, nightSpan, ROOM_COL } = load("roomPlan")

assert.equal(stayTone({ status: "Confirmed" }), "confirmed")
assert.equal(stayTone({ status: "Checked In" }), "in_house")
assert.equal(stayTone({ status: "Confirmed", vip: 1 }), "special")
assert.equal(stayTone({ status: "Checked In", booking_type: "Group" }), "special")
assert.equal(stayTone({ status: "Confirmed", group_booking: "GRP-1" }), "special")
// an unconfirmed booking never looks confirmed, a clash is never hidden
assert.equal(stayTone({ status: "Held", vip: 1 }), "hold")
assert.equal(stayTone({ status: "Pending Payment" }), "hold")
assert.equal(stayTone({ status: "Held", vip: 1 }, true), "problem")

for (const [space, days] of [[1090, 14], [1090, 7], [1090, 1]])
  assert.ok(ROOM_COL + dayWidth(space, days) * days <= space + 0.01, `${days} days fit in ${space}`)
assert.ok(dayWidth(1090, 14) > 60, "wide screens give days more room")
assert.equal(dayWidth(350, 14), 60, "a phone scrolls sideways instead of squeezing")
assert.equal(dayWidth(1090, 30), 60, "so does a month")

// the guests leaving today show: the plan opens on their last night
assert.equal(planHome("2026-12-26", 14), "2026-12-25")
assert.equal(planHome("2027-01-01", 30), "2026-12-31")
assert.equal(planHome("2026-12-26", 1), "2026-12-26", "a one-day view opens on today")

// the hourly view: a guest leaving today is not staying over
const day = { date: "2026-12-26", start_hour: 6, end_hour: 23, checkin_time: "14:00", checkout_time: "11:00" }
const night = (over) => nightSpan({ status: "Checked In", check_in_date: "2026-12-24", check_out_date: "2026-12-28", ...over }, day)
assert.deepEqual(night({}), { from: 6, to: 24, doing: "staying", at: "" })
assert.deepEqual(night({ check_out_date: "2026-12-26" }), { from: 6, to: 11, doing: "leaving", at: "11:00" })
assert.deepEqual(night({ check_out_date: "2026-12-26", planned_check_out_time: "12:30" }), { from: 6, to: 12.5, doing: "leaving", at: "12:30" })
assert.deepEqual(night({ status: "Confirmed", check_in_date: "2026-12-26" }), { from: 14, to: 24, doing: "arriving", at: "14:00" })
assert.deepEqual(night({ check_in_date: "2026-12-26", checked_in_at: "2026-12-26 09:30:00" }), { from: 9.5, to: 24, doing: "staying", at: "" })
assert.equal(night({ check_out_date: "2026-12-26", planned_check_out_time: "05:00" }).to, 6.5, "a bar never disappears")

console.log("room-plan: ok")
