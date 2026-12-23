#!/usr/bin/env node
/** The availability calendar (src/lib/availabilityGrid.ts, src/lib/stay.ts):
 *  the colour of a night, the arrow keys, and a page of exactly 14 days in
 *  every time zone. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const load = (path) => {
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const mod = {}
  new Function("exports", code)(mod)
  return mod
}
const { level, nextSpot } = load("../src/lib/availabilityGrid.ts")
const { shiftDate } = load("../src/lib/stay.ts")

assert.equal(level(0, 10), "none")
assert.equal(level(-1, 10), "none")
assert.equal(level(1, 2), "few")
assert.equal(level(2, 10), "few")
assert.equal(level(3, 10), "plenty")
assert.equal(level(3, 12), "few")
// a villa of one: free is its last one
assert.equal(level(1, 1), "few")

const at = { row: 1, col: 5 }
assert.deepEqual(nextSpot("ArrowRight", at, 3, 14), { row: 1, col: 6 })
assert.deepEqual(nextSpot("ArrowRight", at, 3, 14, true), { row: 1, col: 4 })
assert.deepEqual(nextSpot("ArrowDown", at, 3, 14), { row: 2, col: 5 })
assert.deepEqual(nextSpot("ArrowDown", { row: 2, col: 5 }, 3, 14), { row: 2, col: 5 })
assert.deepEqual(nextSpot("ArrowUp", { row: 0, col: 5 }, 3, 14), { row: 0, col: 5 })
assert.deepEqual(nextSpot("ArrowLeft", { row: 0, col: 0 }, 3, 14), { row: 0, col: 0 })
assert.deepEqual(nextSpot("End", at, 3, 14), { row: 1, col: 13 })
assert.equal(nextSpot("Enter", at, 3, 14), null)

for (const tz of ["Asia/Kolkata", "UTC", "America/Los_Angeles", "Pacific/Auckland"]) {
  process.env.TZ = tz
  assert.equal(shiftDate("2026-12-23", 14), "2027-01-06", tz)
  assert.equal(shiftDate("2027-01-06", -14), "2026-12-23", tz)
}
console.log("availability-grid: ok")
