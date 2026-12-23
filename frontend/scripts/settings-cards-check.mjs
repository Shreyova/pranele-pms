#!/usr/bin/env node
/** The eight Settings cards (src/lib/settingsCards.ts over src/lib/apps.ts):
 *  - every Settings page is under exactly one card, and pages of a card sit
 *    together in the registry, in the cards' order;
 *  - a person gets the cards they have pages in, holding those pages only;
 *  - a card shows its summary only to someone who runs the whole property;
 *  - a rental lists fewer pages, and calls rooms units;
 *  - every card name and text is in the catalog. */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => fs.readFileSync(path.join(root, file), "utf8")
const icon = new Proxy({}, { get: () => () => null })
const load = (file, deps) => {
  const js = ts.transpileModule(read(file), {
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
const { SETTINGS_CARDS, settingsCards } = load("src/lib/settingsCards.ts", { "lucide-react": icon })
const { menuApps } = load("src/lib/menu.ts", { "lucide-react": icon, "./apps": apps })
const { APPS, APP_GATES, SETTINGS_APP, visibleApps } = apps

const names = (cards) => cards.map((c) => c.name)
const ALL = ["Property", "Rooms and rates", "Team", "Guests and messages", "Money", "Modules", "Connections", "Account"]
assert.deepEqual(names(SETTINGS_CARDS), ALL)

// 1. every page has a card, and the registry is in the cards' order
const settings = APPS.find((a) => a.id === SETTINGS_APP)
assert.equal(settings.home, "/settings", "Settings opens on its cards")
const ids = SETTINGS_CARDS.map((c) => c.id)
for (const i of settings.items) assert.ok(ids.includes(i.card), `${i.label} is under no card`)
const runs = settings.items.map((i) => i.card).filter((c, n, all) => c !== all[n - 1])
assert.deepEqual(runs, ids, "each card's pages sit together, in the cards' order")
for (const a of APPS)
  if (a.id !== SETTINGS_APP) for (const i of a.items) assert.ok(!i.card, `${i.label} is not a Settings page`)

// 2. who gets which cards
const gates = APP_GATES.map((g) => g.id)
const cardsOf = (roles, modules = gates) =>
  settingsCards(visibleApps(roles, modules).find((a) => a.id === SETTINGS_APP)?.items ?? [])
const admin = cardsOf(["Hotel Admin"])
assert.deepEqual(names(admin), ALL)
assert.ok(admin.every((c) => c.whole && c.about))
const page = (cards, id) => cards.find((c) => c.id === id)
assert.equal(page(admin, "team").pages[0].to, "/settings/staff")
assert.equal(page(admin, "modules").pages[0].to, "/settings/modules")
assert.ok(page(admin, "modules").pages.some((p) => p.to === "/outlets"))
// a hotel without F&B and Events keeps the switches, not their pages
const plain = cardsOf(["Hotel Admin"], gates.filter((g) => g !== "fnb" && g !== "events"))
assert.deepEqual(page(plain, "modules").pages.map((p) => p.to), ["/settings/modules"])

for (const role of new Set(APP_GATES.flatMap((g) => g.roles))) {
  const open = visibleApps([role], gates).find((a) => a.id === SETTINGS_APP)?.items ?? []
  const cards = cardsOf([role])
  assert.ok(cards.every((c) => c.pages.length), `${role}: no empty card`)
  assert.deepEqual(cards.flatMap((c) => c.pages), open.filter((i) => cards.some((c) => c.id === i.card)), role)
  for (const i of open) assert.ok(!i.to || cards.some((c) => c.pages.includes(i)), `${role} finds ${i.label}`)
}
const finance = cardsOf(["Finance"])
assert.ok(page(finance, "money"))
assert.ok(!page(finance, "team") && finance.every((c) => !c.whole), "Finance sees its own pages by name")

// 3. a rental's Settings: the rest is left to search, nothing is dropped
const inMode = (mode) => {
  const items = menuApps(visibleApps(["Hotel Admin"], gates), mode).find((a) => a.id === SETTINGS_APP).items
  return { items, cards: settingsCards(items.filter((i) => !i.tucked)) }
}
const rental = inMode("rental")
assert.deepEqual(names(rental.cards), ALL)
assert.deepEqual(page(rental.cards, "rooms").pages.map((p) => p.label), ["Units", "Turnovers", "Seasons", "Long-stay Discounts"])
assert.deepEqual(page(rental.cards, "modules").pages.map((p) => p.label), ["Modules"])
for (const mode of ["hotel", "resort"])
  assert.deepEqual(inMode(mode).cards.flatMap((c) => c.pages.map((p) => p.label)), admin.flatMap((c) => c.pages.map((p) => p.label)))
// its channel manager is one of the Connections, as it has no Revenue module
assert.ok(page(rental.cards, "connections").pages.some((p) => p.label === "Channel Manager"))
assert.ok(!inMode("resort").items.some((i) => i.to === "/channel-manager"))
assert.deepEqual(rental.items.map((i) => i.to).filter((to) => to !== "/channel-manager"), inMode("resort").items.map((i) => i.to))

// 4. the words
const catalog = read("src/i18n/catalog.csv")
for (const c of SETTINGS_CARDS)
  for (const s of [c.name, c.about, ...(c.aboutRental ? [c.aboutRental] : [])])
    assert.ok(catalog.includes(`\n${s.includes(",") ? `"${s}"` : s},`), `not in catalog: ${s}`)

console.log(`settings-cards-check: ok - ${ids.length} cards, ${settings.items.length} pages; Finance has ${names(finance).join(", ")}`)
