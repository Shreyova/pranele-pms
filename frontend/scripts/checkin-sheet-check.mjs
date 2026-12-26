#!/usr/bin/env node
/** The check-in sheet's rules (src/lib/checkinSheet.ts): which sections
 *  start folded, and what the button would leave for after check-in. */
import assert from "node:assert/strict"
import fs from "node:fs"
import ts from "typescript"

const filename = new URL("../src/lib/checkinSheet.ts", import.meta.url)
const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const mod = {}
new Function("exports", code)(mod)
const { settled, willFinish, holdsCheckIn, sheetParts, guestPays, takingNow } = mod

const facts = (o = {}) => ({
  reservation: { status: "Confirmed" },
  guest: { full_name: "Asha Rao", id_status: "none" },
  ids: { ok: false, missing: ["Asha Rao"] },
  deposit: { satisfied: false, advance_due: 0 },
  grc: { signed: false },
  ...o,
})
const step = (step_key, state = "todo") => ({ step_key, state })
const none = { idTyped: false, signed: false, ticked: {} }

// IDs on file fold the section, an expired one does not
const idsOk = { ids: { ok: true, missing: [] } }
assert.equal(settled(facts(), step("guest_ids")), false)
assert.equal(settled(facts(idsOk), step("guest_ids")), true)
assert.equal(settled(facts({ ...idsOk, guest: { full_name: "Asha Rao", id_status: "expired" } }), step("guest_ids")), false)
// an advance still owed keeps the money in sight
assert.equal(settled(facts({ deposit: { satisfied: true, advance_due: 500 } }), step("security_deposit")), false)
assert.equal(settled(facts({ deposit: { satisfied: true, advance_due: 0 } }), step("security_deposit")), true)
// the room stays open until the guest is in it, even when assigned
assert.equal(settled(facts(), step("assign_room", "done")), false)
assert.equal(settled(facts({ reservation: { status: "Checked In" } }), step("assign_room", "done")), true)

// one ID typed settles the guest alone, not a second guest without one
const typed = { ...none, idTyped: true }
assert.equal(willFinish(facts(), step("guest_ids"), none), false)
assert.equal(willFinish(facts(), step("guest_ids"), typed), true)
assert.equal(willFinish(facts({ ids: { ok: false, missing: ["Asha Rao", "1 more adult"] } }), step("guest_ids"), typed), false)
assert.equal(willFinish(facts(), step("security_deposit"), none), false)
assert.equal(willFinish(facts(), step("registration_card"), { ...none, signed: true }), true)
assert.equal(willFinish(facts(), step("billing_check"), none), true)
// a property's own step needs its tick
assert.equal(willFinish(facts(), step("welcome_drink"), none), false)
assert.equal(willFinish(facts(), step("welcome_drink"), { ...none, ticked: { welcome_drink: true } }), true)
assert.equal(willFinish(facts(), step("welcome_drink", "done"), none), true)
// the deposit is optional: an unpaid one never holds Check in
const must = (key, state) => ({ ...step(key, state), is_blocking: 1 })
assert.equal(holdsCheckIn(facts(), must("security_deposit"), none), false)
// a missing ID does, until it is typed in
assert.equal(holdsCheckIn(facts(), must("guest_ids"), none), true)
assert.equal(holdsCheckIn(facts(), { ...step("guest_ids"), is_blocking: 0 }, none), false)

// guest, room, payment, whatever order the property set; the rest is More, in its order
const keys = (xs) => xs.map((s) => s.step_key)
const all = ["billing_check", "welcome_drink", "assign_room", "guest_ids", "registration_card"].map((k) => step(k))
assert.deepEqual(keys(sheetParts(all).main), ["guest_ids", "assign_room", "billing_check"])
assert.deepEqual(keys(sheetParts(all).more), ["welcome_drink", "registration_card"])
assert.deepEqual(keys(sheetParts([step("guest_ids")]).main), ["guest_ids"], "a step switched off leaves no gap")
// the desk is not offered money someone else pays
assert.deepEqual(["Guest", "OTA, guest pays here", "OTA prepaid", "Company", "Group"].map(guestPays), [true, true, false, false, false])
// nothing is taken unless a way to pay is picked, and never more than is owed
assert.equal(takingNow("", "500", 900), 0)
assert.equal(takingNow("Cash", "500", 900), 500)
assert.equal(takingNow("Cash", "900.50", 900.5), 900.5)
for (const bad of ["", "0", "901", "1.2.3"]) assert.equal(takingNow("UPI", bad, 900), null, bad)
console.log("checkin-sheet: ok")
