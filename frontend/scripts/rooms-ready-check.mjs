#!/usr/bin/env node
/** The Rooms ready card on Today (src/lib/roomsReady.ts): each room is
 *  counted once, and an arrival waits when its own room is not ready. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const filename = new URL("../src/lib/roomsReady.ts", import.meta.url)
const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = {}
new Function("exports", code)(mod)
const { roomsReady } = mod

const room = (name, housekeeping_status, occupancy_status = "Vacant", block = null) =>
  ({ name, housekeeping_status, occupancy_status, block })
const rooms = [
  room("101", "Clean"),
  room("102", "Inspected"),
  room("103", "Dirty"),
  room("104", "Out of Order"),
  room("105", "Clean", "Vacant", { reason: "Paint", to_date: "2026-12-24" }),
  room("106", "Clean", "Occupied"),
  room("107", "Dirty", "Occupied"),
]
const got = roomsReady(rooms, [
  { room: "101" }, { room: "103" }, { room: "105" }, { room: "106" }, { room: null },
])
assert.deepEqual(got, { ready: 2, total: 7, occupied: 2, dirty: 1, outOfOrder: 2, arrivalsWaiting: 3 })
assert.equal(got.ready + got.occupied + got.dirty + got.outOfOrder, got.total, "each room counted once")
assert.deepEqual(roomsReady([], []),
  { ready: 0, total: 0, occupied: 0, dirty: 0, outOfOrder: 0, arrivalsWaiting: 0 })
console.log("rooms-ready: ok")
