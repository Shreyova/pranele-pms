#!/usr/bin/env node
/** The Front desk lists (src/lib/deskList.ts): saved views, filters, saved
 *  columns, and moving through the list by keyboard. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const code = ts.transpileModule(fs.readFileSync(new URL("../src/lib/deskList.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const desk = {}
new Function("exports", code)(desk)

const stay = (name, o = {}) => ({
  name, vip: 0, late_arrival: 0, source: "Phone", channel: null, status: "Confirmed",
  room_type_name: "Deluxe", booking_type: "Individual", ...o,
})
const rows = [
  stay("A", { vip: 1 }),
  stay("B", { late_arrival: 1, source: "OTA", channel: "Booking.com" }),
  stay("C", { vip: 1, late_arrival: 1, room_type_name: "Suite" }),
  stay("D", { source: "OTA" }),
]
const names = (list) => list.map((r) => r.name).join("")

// saved views, and the same numbers beside them in the menu
assert.equal(names(rows.filter((r) => desk.inView(r, "vip"))), "AC")
assert.equal(names(rows.filter((r) => desk.inView(r, "late"))), "BC")
assert.equal(names(rows.filter((r) => desk.inView(r, null))), "ABCD")
assert.deepEqual(desk.deskCountsOf(rows, rows.slice(0, 1), []), {
  arrivals: 4, "in-house": 1, departures: 0, "arrivals&view=vip": 2, "arrivals&view=late": 2,
})

// Arrivals keeps the guests who came today, after the ones still to come
const inHouse = [
  stay("E", { status: "Checked In", check_in_date: "2026-12-26", vip: 1 }),
  stay("F", { status: "Checked In", check_in_date: "2026-12-24" }),
  stay("G", { status: "Checked In", check_in_date: "2026-12-26", late_arrival: 1 }),
]
const day = (view, until = "") => names(desk.arrivalsOf(rows, inHouse, "2026-12-26", until, view))
assert.equal(day(null), "ABCDEG")
assert.equal(day("vip"), "ACE")
assert.equal(day("late"), "BC", "a late guest who is here is not late any more")
assert.equal(names(desk.arrivalsOf([], inHouse, "2026-12-24", "2026-12-26", null)), "EFG")

// filters offer what the list holds; a single value is not a choice
const choices = desk.filterChoices(rows, {})
assert.deepEqual(choices.source, ["Booking.com", "OTA", "Phone"])
assert.deepEqual(choices.room_type, ["Deluxe", "Suite"])
assert.deepEqual([choices.status, choices.booking_type], [[], []])
assert.deepEqual(desk.filterChoices([], { source: "Phone" }).source, ["Phone"], "a set filter can always be cleared")
assert.equal(names(desk.filterRows(rows, {})), "ABCD")
assert.equal(names(desk.filterRows(rows, { source: "Phone" })), "AC")
assert.equal(names(desk.filterRows(rows, { source: "Phone", room_type: "Suite" })), "C")

// saved columns: anything unreadable shows them all
assert.deepEqual(desk.readHidden(null), [])
assert.deepEqual(desk.readHidden("{oops"), [])
assert.deepEqual(desk.readHidden('["due","gone"]'), ["due"])

// up and down stop at the ends
const list = ["A", "B", "C"]
assert.equal(desk.stepRow(list, null, 1), "A")
assert.equal(desk.stepRow(list, null, -1), "C")
assert.equal(desk.stepRow(list, "A", 1), "B")
assert.equal(desk.stepRow(list, "C", 1), "C")
assert.equal(desk.stepRow(list, "gone", 1), "A")
assert.equal(desk.stepRow([], null, 1), undefined)

console.log("desk-list-check: ok")
