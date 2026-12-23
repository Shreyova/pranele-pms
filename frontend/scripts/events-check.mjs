#!/usr/bin/env node
/** The Events pages (src/lib/functionList.ts):
 *  - which functions wait for the guest, and which still owe money;
 *  - the window is six months from the 1st, as the server counts it;
 *  - the diary draws one bar per function, cut at the fortnight's edges, and
 *    puts two functions on one day under each other. */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const js = ts.transpileModule(fs.readFileSync(path.join(root, "src/lib/functionList.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const lib = {}
new Function("exports", js)(lib)
const { awaitingGuest, unpaid, salesWindow, hallName, functionBars } = lib

// 1. waiting and unpaid
const fn = (more) => ({
  status: "Enquiry", balance_due: 0, quote_sent_on: null, quote_emailed_on: null, customer_confirm_outcome: null, ...more,
})
assert.equal(awaitingGuest(fn()), false, "nothing was sent")
assert.equal(awaitingGuest(fn({ quote_sent_on: "2026-12-01" })), true)
assert.equal(awaitingGuest(fn({ quote_emailed_on: "2026-12-01", status: "Tentative" })), true)
assert.equal(awaitingGuest(fn({ quote_sent_on: "2026-12-01", customer_confirm_outcome: "Accepted" })), false, "answered")
assert.equal(awaitingGuest(fn({ quote_sent_on: "2026-12-01", status: "Confirmed" })), false, "already sold")
assert.equal(unpaid(fn({ balance_due: 500 })), false, "an enquiry owes nothing")
assert.equal(unpaid(fn({ balance_due: 500, status: "Confirmed" })), true)
assert.equal(unpaid(fn({ balance_due: 500, status: "Completed" })), true)
assert.equal(unpaid(fn({ balance_due: 0, status: "Confirmed" })), false)

// 2. the window
assert.deepEqual(salesWindow("2026-12-23"), { from: "2026-12-01", to: "2027-05-31" })
assert.deepEqual(salesWindow("2026-09-30"), { from: "2026-09-01", to: "2027-02-28" })

// 3. a hall by its own name
assert.equal(hallName("Palace-Garden Lawn", "Palace"), "Garden Lawn")
assert.equal(hallName("Garden Lawn", "Palace"), "Garden Lawn")
assert.equal(hallName(null, "Palace"), "")

// 4. the diary's bars
const dates = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]
const bars = functionBars([
  { id: "late", event_date: "2027-01-02", end_date: "2027-01-05" },
  { id: "early", event_date: "2026-12-28", end_date: "2026-12-31" },
  { id: "same", event_date: "2026-12-31", end_date: null },
  { id: "gone", event_date: "2026-12-20", end_date: "2026-12-29" },
  { id: "ahead", event_date: "2027-01-03", end_date: null },
], dates).map(({ item, ...b }) => ({ id: item.id, ...b }))
assert.deepEqual(bars, [
  { id: "early", start: 0, end: 1, lane: 0, before: true, after: false },
  { id: "same", start: 1, end: 1, lane: 1, before: false, after: false },
  { id: "late", start: 3, end: 3, lane: 0, before: false, after: true },
])

console.log("events checks passed")
