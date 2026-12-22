#!/usr/bin/env node
/** The room plan's rules (src/lib/roomPlan.ts): the colour of a stay's bar
 *  and how wide a day is. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const filename = new URL("../src/lib/roomPlan.ts", import.meta.url)
const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = {}
new Function("exports", code)(mod)
const { stayTone, dayWidth, ROOM_COL } = mod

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

console.log("room-plan: ok")
