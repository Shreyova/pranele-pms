#!/usr/bin/env node
/** The menu each kind of property gets (src/lib/menu.ts over src/lib/apps.ts):
 *  - a property's kind and modules pick the rental, hotel or resort menu;
 *  - each menu lists exactly the modules and pages below;
 *  - a page left out is still there to open from search;
 *  - arranging the menu never gives or takes away a page by role. */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const icon = new Proxy({}, { get: () => () => null })
const load = (file, deps) => {
  const js = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText.replace(/import\.meta\.env\.PROD/g, "true")
  const mod = { exports: {} }
  new Function("require", "module", "exports", js)((name) => deps[name] ?? {}, mod, mod.exports)
  return mod.exports
}
const can = load("src/lib/can.ts", {})
const apps = load("src/lib/apps.ts", {
  "lucide-react": icon, react: { useEffect() {}, useState() {} }, "./can": can,
})
const menu = load("src/lib/menu.ts", { "lucide-react": icon, "./apps": apps })
const { visibleApps, appForPath, itemForPath } = apps
const { propertyMode, menuApps, menuItems, railApps, firstPage } = menu

// 1. which menu a property gets
const ALL = apps.APP_GATES.map((g) => g.id)
const PLAIN = ALL.filter((g) => g !== "fnb" && g !== "events")
const RENTAL = ["front-desk", "housekeeping", "revenue", "finance", "booking-engine", "admin"]
for (const [kind, modules, want] of [
  ["Short Term Rental", RENTAL, "rental"],
  ["Short Term Rental", ALL, "rental"],
  ["Hotel", PLAIN, "hotel"],
  ["Hotel", [...PLAIN, "fnb"], "resort"],
  ["Hotel", [...PLAIN, "events"], "resort"],
  // never chose its modules, so it runs them all: nothing disappears
  ["Hotel", [], "resort"],
  ["Hotel", undefined, "resort"],
  [null, PLAIN, "hotel"],
])
  assert.equal(propertyMode(kind, modules), want, `${kind} with ${modules?.join() ?? "no answer"}`)

// 2. what each menu lists, for a Hotel Admin
// (granted everything here: who may open what is section 5's concern)
const granted = new Proxy({}, { get: () => new Proxy([], { get: (a, k) => (k === "includes" ? () => true : k === "length" ? 1 : a[k]) }) })
const layout = (mode, modules) => menuApps(visibleApps(["Hotel Admin"], modules, granted), mode)
const listed = (laid, id) => menuItems(laid.find((a) => a.id === id).items).map((i) => i.label)
const names = (laid) => railApps(laid).map((a) => a.name)

const rental = layout("rental", RENTAL)
assert.deepEqual(names(rental), ["Today", "Calendar", "Bookings", "Guests", "Money", "Reports", "Settings"])
assert.deepEqual(listed(rental, "home"), ["Briefing", "My tasks"])
assert.deepEqual(listed(rental, "calendar"), ["Calendar", "Turnovers", "Prices by date"])
assert.deepEqual(listed(rental, "bookings"), ["All bookings", "Enquiries"])
assert.deepEqual(listed(rental, "finance"),
  ["My till", "Daily close", "Bills", "Past bills", "Money owed to us", "Owner view", "Unit owners"])

const DESK = ["Arrivals", "Who's in", "Departures", "Room plan", "Calendar"]
const hotel = layout("hotel", PLAIN)
assert.deepEqual(names(hotel),
  ["Today", "Front desk", "Bookings", "Guests", "Rooms", "Revenue", "Money", "Reports", "Settings"])
assert.deepEqual(listed(hotel, "front-desk"), [...DESK, "Daily close", "VIP arrivals", "Late arrivals"])
assert.deepEqual(listed(hotel, "bookings"), ["All bookings", "Enquiries", "Group bookings"])
assert.deepEqual(listed(hotel, "guests"), ["All guests", "Guest requests", "Messages"])
assert.deepEqual(listed(hotel, "rooms"), ["Room board", "Housekeeping board", "Cleaning tasks", "Laundry"])
assert.deepEqual(listed(hotel, "finance"),
  ["My till", "All tills", "Till sessions", "Shift handover", "Bills", "Past bills",
    "Allowances to approve", "Money owed to us", "Company accounts"])

const resort = layout("resort", ALL)
assert.deepEqual(names(resort),
  ["Today", "Front desk", "Bookings", "Guests", "Rooms", "F&B", "Events", "Revenue", "Money", "Reports", "Settings"])
for (const [id, page] of [["bookings", "Central reservations"], ["bookings", "Room blocks"], ["guests", "Recreation"],
  ["rooms", "Lost & found"], ["finance", "Petty Cash"], ["finance", "Profit and loss"], ["fnb", "Kitchen stock"]]) {
  assert.ok(listed(resort, id).includes(page), `resort lists ${page}`)
  const inHotel = hotel.find((a) => a.id === id)
  if (inHotel) assert.ok(!listed(hotel, id).includes(page), `hotel leaves out ${page}`)
}
assert.ok(!listed(resort, "home").includes("Pranele Agent"), "the agent has its own button, not a menu entry")

// 3. a page the menu leaves out still opens, in its own module, and shows while open
for (const [laid, to, module] of [[hotel, "/lost-found", "rooms"], [hotel, "/cashier/petty-cash", "finance"],
  [rental, "/tape", "front-desk"], [rental, "/room-board", "rooms"], [rental, "/payables", "finance"]]) {
  const app = appForPath(to, laid)
  assert.equal(app.id, module, `${to} opens in ${module}`)
  const item = itemForPath(to, app)
  assert.equal(item?.to, to)
  assert.ok(menuItems(app.items, item).includes(item), `${to} shows while it is open`)
  assert.ok(railApps(laid, app.id).includes(app), `${module} is on the rail while ${to} is open`)
}

// 4. more than one entry on one page: the address picks the entry
for (const [search, want] of [["", "Arrivals"], ["?tab=in-house", "Who's in"], ["?tab=departures&date=2026-12-24", "Departures"],
  ["?tab=arrivals", "Arrivals"], ["?tab=arrivals&view=vip", "VIP arrivals"], ["?date=2026-12-24&view=late&tab=arrivals", "Late arrivals"]])
  assert.equal(itemForPath("/in-house", appForPath("/in-house", hotel, undefined, search), search)?.label, want)
for (const keep of [undefined, "home", "rooms"]) {
  assert.equal(appForPath("/housekeeping", hotel, keep, "?mine=1").id, "home", "my tasks open in Today")
  assert.equal(appForPath("/housekeeping", hotel, keep).id, "rooms", "cleaning tasks open in Rooms")
}
assert.equal(appForPath("/housekeeping", rental, "home").id, "calendar", "a rental's turnovers open in Calendar")

// 5. roles: every page a person could reach is still in the arranged menu,
// and no page they could not reach is added
const ROLES = [...new Set(apps.APP_GATES.flatMap((g) => g.roles)), "Owner"]
const pages = (list) => [...new Set(list.flatMap((a) => a.items.map((i) => i.to ?? i.href)))].sort()
for (const role of ROLES)
  for (const [mode, modules] of [["rental", RENTAL], ["hotel", PLAIN], ["resort", ALL]]) {
    const before = visibleApps([role], modules)
    const after = menuApps(before, mode)
    assert.deepEqual(pages(after), pages(before), `${role}, ${mode}`)
    const closes = after.filter((a) => a.items.some((i) => i.to === "/end-of-day"))
    assert.ok(closes.length <= 1, `${role}, ${mode}: Daily close is listed once`)
    for (const a of closes)
      assert.ok(railApps(after).includes(a), `${role}, ${mode}: whoever closes the day finds it in the menu`)
    for (const a of railApps(after)) assert.ok(firstPage(a) || a.items.some((i) => i.href), `${a.name} leads somewhere`)
  }

// 6. a unit owner's login holds the Owner role and no app permission: it opens
// My units (/unit-owners) and nothing else, whatever the property is or runs
for (const [mode, modules] of [["rental", RENTAL], ["hotel", PLAIN], ["hotel", undefined], ["resort", ALL]]) {
  const laid = menuApps(visibleApps(["Owner"], modules, { Property: ["read"] }), mode)
  assert.deepEqual(laid.flatMap((a) => a.items.map((i) => i.to)), ["/unit-owners"], `Owner at a ${mode}`)
  assert.equal(firstPage(laid[0]), "/unit-owners")
}

console.log(`menu-check: ok - rental ${names(rental).length}, hotel ${names(hotel).length}, resort ${names(resort).length} modules; ${ROLES.length} roles`)
