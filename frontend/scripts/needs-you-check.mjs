#!/usr/bin/env node
/** Today's "Needs you now" (src/lib/needsYou.ts): which guests are listed,
 *  why, and in what order. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const code = ts.transpileModule(fs.readFileSync(new URL("../src/lib/needsYou.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = {}
new Function("exports", code)(mod)

const rooms = [
  { name: "H-1", room_type: "STD", housekeeping_status: "Clean" },
  { name: "H-2", room_type: "STD", housekeeping_status: "Dirty" },
]
const guest = (name, o = {}) => ({ name, room: "H-1", room_type: "STD", eta: null, paid_total: 0, balance_due: 0, ...o })
let in_house = []
const needs = (...arrivals) => mod.guestNeeds({ date: "2026-12-23", arrivals, in_house, rooms }).map((n) => `${n.kind}:${n.row.name}`)

assert.deepEqual(needs(), [])
assert.deepEqual(needs(guest("A")), [], "clean room, nothing to pay")
assert.deepEqual(needs(guest("A", { room: null })), ["no_room:A"])
assert.deepEqual(needs(guest("A", { room: null, room_type: "VILLA" })), [], "the whole place has no room to give")
assert.deepEqual(needs(guest("A", { room: "H-2" })), ["dirty:A"])
assert.deepEqual(needs(guest("A", { balance_due: 100 })), ["unpaid:A"])
assert.deepEqual(needs(guest("A", { balance_due: 100, paid_total: 50 })), [], "part paid is not unpaid")

// one guest can need two things; kinds in order, then the earliest first
assert.deepEqual(
  needs(
    guest("Late", { room: null, balance_due: 5, eta: "18:00" }),
    guest("NoTime", { room: null }),
    guest("Early", { room: null, eta: "09:30" }),
    guest("Dirty", { room: "H-2" }),
  ),
  ["no_room:Early", "no_room:Late", "no_room:NoTime", "dirty:Dirty", "unpaid:Late"],
)

// guests who should have left: before the arrivals, longest overdue first
in_house = [
  guest("DueToday", { check_out_date: "2026-12-23" }),
  guest("OneOver", { check_out_date: "2026-12-22", balance_due: 50 }),
  guest("ThreeOver", { check_out_date: "2026-12-20" }),
]
assert.deepEqual(needs(guest("A", { room: null })), ["overstay:ThreeOver", "overstay:OneOver", "no_room:A"])
console.log("needs-you: ok")
