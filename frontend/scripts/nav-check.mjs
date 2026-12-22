#!/usr/bin/env node
/** Navigation registry checks (src/lib/apps.ts against src/App.tsx):
 *  - every menu item `to` has exactly one home across the rail modules
 *    (bar the few in TWO_HOMES);
 *  - every in-shell route is reachable: a menu item, under one (a detail
 *    or sub route), a module's extra prefix, or a known redirect/launcher;
 *  - every module name, group heading and item label is in the catalog. */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (p) => fs.readFileSync(path.join(root, p), "utf8")

// Load the registry: transpile apps.ts with its imports stubbed.
const js = ts.transpileModule(read("src/lib/apps.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText.replace(/import\.meta\.env\.PROD/g, "true")
const icon = new Proxy({}, { get: () => () => null })
const mod = { exports: {} }
new Function("require", "module", "exports", js)(
  (name) => (name === "lucide-react" ? icon : name === "react" ? { useEffect() {}, useState() {} } : {}),
  mod,
  mod.exports,
)
const { APPS, APP_GATES, appForPath, pathOf } = mod.exports

const fail = []
const gates = new Set(APP_GATES.map((g) => g.id))

// 1. one home per screen - except these, each listed in exactly these
// modules. Daily close is shared by the front desk and finance teams, so
// it is on both menus, each entry behind its own module's gate.
const TWO_HOMES = new Map([["/end-of-day", ["front-desk", "finance"]]])
const homes = new Map()
for (const app of APPS) {
  if (!gates.has(app.gate)) fail.push(`${app.id}: unknown gate ${app.gate}`)
  for (const item of app.items) {
    for (const a of [item.app, ...(item.also ?? []).map((x) => x.app)].filter(Boolean))
      if (!gates.has(a)) fail.push(`${item.label}: unknown gate ${a}`)
    if (!item.to) continue
    if (!homes.has(item.to)) homes.set(item.to, [])
    homes.get(item.to).push(app.id)
  }
}
for (const [to, apps] of homes) {
  const want = TWO_HOMES.get(to)
  if (want ? apps.join() !== want.join() : apps.length !== 1)
    fail.push(`${to} is in ${apps.length} modules: ${apps.join(", ")}${want ? `, expected ${want.join(", ")}` : ""}`)
}

// 2. every route in the shell is reachable
const app = read("src/App.tsx")
const shellStart = app.indexOf("<Route element={<AppShell />}>")
const routes = [...app.slice(shellStart).matchAll(/<Route\s+(?:index|path="([^"]*)")[^>]*?(element=\{<(\w+))?/gs)]
  .map((m) => ({ path: m[1] === undefined ? "/" : "/" + m[1], el: m[3] }))
  .filter((r) => r.path !== "/*")
const menu = [...new Set([...homes.keys()].map(pathOf))]
const prefixes = APPS.flatMap((a) => a.extraPrefixes ?? [])
const LAUNCHER = new Set(["/apps", "/settings", "/settings/:section"])
const unreachable = []
for (const r of routes) {
  const p = r.path
  if (r.el === "Navigate" || LAUNCHER.has(p)) continue
  const stem = p.split("/:")[0] || "/"
  const ok =
    menu.includes(p) ||
    menu.some((m) => m !== "/" && (stem === m || stem.startsWith(m + "/"))) ||
    prefixes.some((x) => stem === x.replace(/\/$/, "") || stem.startsWith(x.endsWith("/") ? x : x + "/") || (p !== stem && stem.startsWith(x)))
  if (!ok) unreachable.push(p)
}
for (const p of unreachable) fail.push(`route ${p} is on no menu and under no menu item or module prefix`)

// every redirect target is itself on a menu
for (const m of app.matchAll(/<Route path="([^"]+)" element=\{<Navigate to="([^"?]+)/g))
  if (!menu.includes(m[2])) fail.push(`redirect /${m[1]} -> ${m[2]} lands on no menu page`)

// 3. every label is in the catalog
const catalog = new Set(read("src/i18n/catalog.csv").split("\n").map((l) => {
  const m = l.replace(/^﻿/, "").match(/^"((?:[^"]|"")*)"|^([^,]*)/)
  return m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]
}))
const strings = new Set()
for (const a of APPS) {
  strings.add(a.name); strings.add(a.description)
  for (const i of a.items) { strings.add(i.label); if (i.group) strings.add(i.group) }
}
for (const s of strings) if (!catalog.has(s)) fail.push(`not in catalog: ${s}`)

// 4. a few paths open the module that owns them
const owner = (p) => appForPath(p, APPS).id
for (const [p, want] of [["/", "home"], ["/reports", "reports"], ["/room-board", "rooms"], ["/end-of-day", "front-desk"],
  ["/groups", "bookings"], ["/room-types", "admin"], ["/owner", "finance"], ["/billing/F-1", "finance"],
  ["/booking-settings/photos", "admin"], ["/settings/staff", "admin"], ["/settings/fnb", "admin"], ["/guests/G-1", "guests"],
  ["/voids-allowances", "reports"], ["/cashier/shift-report", "reports"], ["/tickets", "guests"], ["/activity", "reports"]])
  if (owner(p) !== want) fail.push(`${p} opens in ${owner(p)}, expected ${want}`)

// 5. Settings (id "admin") is the one place for settings and setup: every
// /settings page opens there whichever module you came from, and no other
// module lists a settings page
for (const [p, from] of [["/settings/policies", "fnb"], ["/settings/front-desk", "front-desk"], ["/rate-plans", "revenue"],
  ["/booking-settings/seo", "revenue"], ["/outlets", "fnb"], ["/floors", "rooms"]])
  if (appForPath(p, APPS, from).id !== "admin") fail.push(`${p} from ${from} opens in ${appForPath(p, APPS, from).id}, expected admin`)
for (const a of APPS)
  for (const i of a.items)
    if (a.id !== "admin" && i.to && (i.to.startsWith("/settings") || i.to.startsWith("/booking-settings")))
      fail.push(`${i.to} is a settings page in ${a.id}; settings live in the Settings module`)

// 6. advanced pages (listed for a resort only) are still real menu pages: each has exactly one home (part 1), and a
// few that moved stay where they were put
let advanced = 0
for (const a of APPS)
  for (const i of a.items) {
    if (!i.advanced) continue
    advanced++
    const key = i.to ?? i.href
    const n = APPS.filter((x) => x.items.some((j) => (j.to ?? j.href) === key)).length
    if (n !== 1) fail.push(`advanced ${key} is in ${n} modules, expected exactly one`)
  }
// Laundry always shows; Lost & found and the Phone App are a resort's
for (const [key, want] of [["/laundry", false], ["/lost-found", true], ["/pranele/hk", true]]) {
  const it = APPS.flatMap((a) => a.items).find((i) => (i.to ?? i.href) === key)
  if (!it) fail.push(`${key} is in no module`)
  else if (!!it.advanced !== want) fail.push(`${key} is ${it.advanced ? "" : "not "}advanced, expected ${want ? "advanced" : "always shown"}`)
}
// the three desk lists are one page: each tab opens in Front desk
for (const [search, want] of [["", "front-desk"], ["?tab=departures", "front-desk"]])
  if (appForPath("/in-house", APPS, undefined, search).id !== want)
    fail.push(`/in-house${search} opens in ${appForPath("/in-house", APPS, undefined, search).id}, expected ${want}`)
const ar = APPS.filter((a) => a.items.some((i) => i.to === "/companies")).map((a) => a.id)
if (ar.join() !== "finance") fail.push(`Company accounts (/companies) is in ${ar.join(", ") || "no module"}, expected finance`)
if (owner("/companies") !== "finance") fail.push(`/companies opens in ${owner("/companies")}, expected finance`)
// 7. Daily close is in Front Desk and Finance, always shown, each entry
// behind its own module's gate only (Front Desk's no longer lets a
// Finance-only user in); its routes stay in whichever of the two you came
// from, and open Front Desk with no module to keep
const naItems = APPS.flatMap((a) => a.items.filter((i) => i.to === "/end-of-day").map((i) => ({ a: a.id, i })))
for (const [mod, gate] of [["front-desk", "front-desk"], ["finance", "finance"]]) {
  const e = naItems.find((x) => x.a === mod)
  if (!e) { fail.push(`Daily close is not in ${mod}`); continue }
  if (e.i.advanced) fail.push(`Daily close in ${mod} is advanced; it should always show`)
  if ((e.i.app ?? APPS.find((a) => a.id === mod).gate) !== gate) fail.push(`Daily close in ${mod} is behind the ${e.i.app} gate, expected ${gate}`)
  if (e.i.also?.length) fail.push(`Daily close in ${mod} has extra gates (${e.i.also.map((x) => x.app).join(", ")}); expected ${gate} only`)
}
for (const p of ["/end-of-day", "/end-of-day/2026-12-01", "/night-audit"]) {
  if (owner(p) !== "front-desk") fail.push(`${p} opens in ${owner(p)}, expected front-desk`)
  for (const from of ["finance", "front-desk"])
    if (appForPath(p, APPS, from).id !== from) fail.push(`${p} from ${from} opens in ${appForPath(p, APPS, from).id}, expected ${from}`)
}

for (const a of APPS)
  if (!a.items.some((i) => (i.to || i.href) && !i.advanced) && a.items.length)
    console.warn(`nav-check: note - every page in ${a.id} is advanced; its first page shows`)

if (fail.length) {
  console.error(fail.map((f) => `nav-check: ${f}`).join("\n"))
  process.exit(1)
}
console.log(`nav-check: ok - ${APPS.length} modules, ${homes.size} menu pages, each in one module but ${TWO_HOMES.size} shared (${advanced} advanced); ${routes.length} shell routes reachable`)
