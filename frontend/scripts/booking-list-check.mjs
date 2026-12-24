#!/usr/bin/env node
/** The bookings list (src/lib/bookingList.ts): how it writes a date, how a
 *  heading sorts it, and what a filter sends to the server. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const load = (file, req) => {
  const code = ts.transpileModule(fs.readFileSync(new URL(`../src/lib/${file}.ts`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const mod = {}
  new Function("exports", "require", code)(mod, req)
  return mod
}
const { dayMonth, sortOf, nextSort, orderOf, choiceFilter } = load("bookingList", () => load("stay"))

// the year shows only when it is another one
assert.equal(dayMonth("2026-12-20", "en-GB", 2026), "20 Dec")
assert.equal(dayMonth("2027-01-02", "en-GB", 2026), "2 Jan 2027")
assert.equal(dayMonth("not a date", "en-GB", 2026), "not a date")

// the newest arrival first, until a heading is clicked; a second click turns it round
const start = sortOf("check_in_date desc")
assert.deepEqual(start, { field: "check_in_date", dir: "desc" })
assert.equal(sortOf(undefined), null)
assert.deepEqual(nextSort(start, "check_in_date"), { field: "check_in_date", dir: "asc" })
assert.deepEqual(nextSort(start, "guest_name"), { field: "guest_name", dir: "asc" })
assert.deepEqual(nextSort(nextSort(start, "guest_name"), "guest_name"), { field: "guest_name", dir: "desc" })

// ties keep one order from page to page
assert.equal(orderOf(start), "check_in_date desc, name desc")
assert.equal(orderOf({ field: "name", dir: "asc" }), "name asc")
assert.equal(orderOf({ field: "category", dir: "asc" }, "ingredient_name asc"), "category asc, ingredient_name asc, name desc")
assert.equal(orderOf({ field: "ingredient_name", dir: "desc" }, "ingredient_name asc"), "ingredient_name desc, name desc")

// one status, or several
assert.deepEqual(choiceFilter("status", "No Show"), ["status", "=", "No Show"])
assert.deepEqual(choiceFilter("status", "Confirmed,Checked In"), ["status", "in", "Confirmed,Checked In"])

console.log("booking list: dates, sorting and filters are right")
