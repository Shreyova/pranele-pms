#!/usr/bin/env node
/** The Reports page (src/lib/reportSections.ts over src/lib/apps.ts):
 *  - a person is offered the reports their roles and the modules open;
 *  - a rental has no Department packs and no SLA report;
 *  - pages only a resort's menu lists are only on a resort's page;
 *  - every tile leads to a page of the app, and is in the catalog. */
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
const { REPORT_SECTIONS, reportSections } = load("src/lib/reportSections.ts", {
  "lucide-react": icon, "./apps": apps, "./can": can,
})

const gates = apps.APP_GATES.map((g) => g.id)
const open = (roles, mode = "resort", modules = gates) => reportSections({ roles, can: null, modules, mode })
const labels = (sections) => sections.flatMap((s) => s.items.map((r) => r.label))
const titles = (sections) => sections.map((s) => s.title)
const lacks = (got, ...no) => no.forEach((l) => assert.ok(!got.includes(l), `${l} is not offered`))

// 1. roles and modules
const admin = open(["Hotel Admin"])
assert.deepEqual(titles(admin), ["Your reports", "Daily", "Revenue", "Finance", "Operations"])
assert.deepEqual(labels(admin), labels(REPORT_SECTIONS), "a resort's admin gets every report")
assert.deepEqual(labels(open(["Housekeeping"])), ["Department packs", "Custom reports", "Housekeeping tasks"])
lacks(labels(open(["Front Desk"])), "Manager flash", "Voids and allowances", "Accounting export")
assert.deepEqual(open([]), [], "no role, no reports")
lacks(labels(open(["Hotel Admin"], "resort", gates.filter((g) => g !== "fnb" && g !== "events"))),
  "F&B dashboard", "Banquet registers")

// 2. the kind of property
const rental = labels(open(["Hotel Admin"], "rental"))
lacks(rental, "Department packs", "SLA report", "Ledgers", "Accounting export")
assert.ok(rental.includes("Custom reports") && rental.includes("Housekeeping tasks"))
const hotel = labels(open(["Hotel Admin"], "hotel"))
assert.ok(hotel.includes("Department packs") && hotel.includes("SLA report"))
lacks(hotel, "Ledgers", "Accounting export")

// 3. the tiles agree with the menu, and lead somewhere
const app = read("src/App.tsx")
const catalog = read("src/i18n/catalog.csv")
const menu = apps.APPS.flatMap((a) => a.items)
for (const s of REPORT_SECTIONS) {
  assert.ok(catalog.includes(s.title), s.title)
  for (const r of s.items) {
    assert.ok(app.includes(`path="${r.to.slice(1)}"`), `${r.to} is a page`)
    assert.ok(catalog.includes(r.label) && catalog.includes(r.blurb), `${r.label} is in the catalog`)
    const listed = menu.filter((i) => i.to === r.to)
    if (listed.length) assert.equal(!!r.advanced, listed.every((i) => i.advanced), `${r.label}: same rule as the menu`)
  }
}
console.log("reports hub checks passed: roles, modules, kinds of property, pages and catalog")
