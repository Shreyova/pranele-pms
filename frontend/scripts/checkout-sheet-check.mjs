#!/usr/bin/env node
/** The check-out sheet's rules (src/lib/checkoutSheet.ts): when Check out
 *  is on, and the first thing it waits for when it is off. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const filename = new URL("../src/lib/checkoutSheet.ts", import.meta.url)
const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = {}
new Function("exports", code)(mod)

// a paid bill, an open till, the guest alone
const waits = (o = {}) => mod.checkoutWaitsFor({
  mayCheckOut: true, roomUnchecked: false,
  leavingEarly: false, mayKeepNights: false, keepNights: false, lateFeeTyped: false,
  companyPays: false, companyOk: false,
  creditBlocked: false, mayOverrideCredit: false, overrideReason: false,
  settled: true, tillOpen: true, serverSaysYes: true, ...o,
})

assert.equal(waits(), null, "a paid bill can go")
assert.equal(waits({ mayCheckOut: false }), "role")
assert.equal(waits({ roomUnchecked: true }), "room")

// leaving early: shorten, or keep the nights only where the policy allows it
assert.equal(waits({ leavingEarly: true }), "early")
assert.equal(waits({ leavingEarly: true, keepNights: true }), "early", "keeping nights needs the policy")
assert.equal(waits({ leavingEarly: true, mayKeepNights: true }), "early", "the desk has to choose")
assert.equal(waits({ leavingEarly: true, mayKeepNights: true, keepNights: true }), null)

// money never slips through
assert.equal(waits({ lateFeeTyped: true }), "late_fee", "a typed fee is added or cleared first")
assert.equal(waits({ settled: false, serverSaysYes: false }), "settle")
assert.equal(waits({ settled: false, tillOpen: false, serverSaysYes: false }), "till")
assert.equal(waits({ tillOpen: false }), null, "nothing to collect: a closed till does not stop it")

// the company's share
assert.equal(waits({ companyPays: true }), "company")
assert.equal(waits({ companyPays: true, companyOk: true }), null)
const blocked = { companyPays: true, companyOk: true, creditBlocked: true, serverSaysYes: false }
assert.equal(waits(blocked), "blocked", "the desk cannot pass a blocked credit")
assert.equal(waits({ ...blocked, mayOverrideCredit: true }), "override")
assert.equal(waits({ ...blocked, mayOverrideCredit: true, overrideReason: true, serverSaysYes: true }), null)

// the server has the last word
assert.equal(waits({ serverSaysYes: false }), "blocked")

// one press for the money and the check-out, only when the money is all that is left
const owed = { owed: 500, refund: 0, otherProblems: 0 }
assert.equal(mod.takesAndLeaves("settle", owed), true)
assert.equal(mod.takesAndLeaves("settle", { ...owed, refund: 100 }), false, "money to give back first")
assert.equal(mod.takesAndLeaves("settle", { ...owed, otherProblems: 1 }), false, "a laundry bill still open")
assert.equal(mod.takesAndLeaves("settle", { ...owed, owed: 0 }), false)
for (const w of ["early", "company", "till", "room", null]) assert.equal(mod.takesAndLeaves(w, owed), false, String(w))

console.log("checkout-sheet: when Check out is on is right")
