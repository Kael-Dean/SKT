// ถ่ายภาพคู่มือจากแอปจริง (vite dev ที่ http://localhost:5173) โดยตอบ API ด้วยข้อมูลจำลองทั้งหมด
//   node capture/run.mjs <domain> [shotName ...]        domain = self | dash | rpt | doc
//   ตัวเลือก: --plain (ไม่วาดกรอบแดง)
// ไม่มีคำขอใดออกไปถึง backend จริง: ทุก host นอกเหนือจาก localhost:5173 ถูกตอบจาก fixtures หรือถูกตัดทิ้ง
//
// ไฟล์ shots/<domain>.mjs ต้อง export default { routes: Route[], shots: Shot[] }
//   Route = { method?: "GET"|"POST"|..., path: string | RegExp, status?: number, body: any | ((ctx) => any) }
//           ctx = { path, query: URLSearchParams, method, match, role, shot }
//   Shot  = { name, role: "staff"|"head"|"manager"|"hr"|"admin", path, routes?: Route[],
//             actions?: async (page) => {}, marks?: [[n, spec, opts?]], clip?: {x,y,width,height},
//             viewport?: {width,height}, localStorage?: {} }
//   marks ใช้ไวยากรณ์ของ ../overlay.js  (เลข n ตรงกับ legend ลำดับที่ n ใน content)
// ภาพออกที่ ../img/<name>.jpg
import { createRequire } from "node:module"
import { readFileSync, mkdirSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"
import common from "./common.mjs"

const require = createRequire("C:/Users/User/AppData/Roaming/npm/node_modules/@playwright/cli/package.json")
const { chromium } = require("playwright-core")

const here = path.dirname(fileURLToPath(import.meta.url))
const ORIGIN = process.env.APP_ORIGIN || "http://localhost:5173"
const API_HOSTS = /^(localhost:8000|127\.0\.0\.1:8000|api\.amcsurin\.com|[a-z0-9.-]+\.run\.app)$/

const args = process.argv.slice(2)
const plain = args.includes("--plain")
const [domain, ...only] = args.filter((a) => !a.startsWith("--"))
const mod = (await import(pathToFileURL(path.join(here, "shots", `${domain}.mjs`)))).default
const overlaySrc = readFileSync(path.join(here, "..", "overlay.js"), "utf8")
mkdirSync(path.join(here, "..", "img"), { recursive: true })

const USERS = {
  admin: { id: 1, username: "admin.mock", role: 1, branch: 1 },
  manager: { id: 2, username: "manager.mock", role: 2, branch: 1 },
  hr: { id: 7, username: "hr.mock", role: 3, branch: 1 },
  staff: { id: 42, username: "somchai", role: 5, branch: 3 },
  head: { id: 31, username: "head.mock", role: 6, branch: 3 },
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url")

function storageFor(roleName, extra = {}) {
  const u = USERS[roleName]
  const token = `${b64({ alg: "none" })}.${b64({ sub: u.username, user_id: u.id, username: u.username, role: u.role, role_id: u.role, branch: u.branch, exp: 4102444800 })}.x`
  return {
    token,
    user: JSON.stringify({ id: u.id, username: u.username, role_id: u.role, branch: u.branch, exp: 4102444800 }),
    [`onboarding_gate:${u.id}`]: "done",
    [`search_intro_seen:${u.id}`]: "1",
    [`install_intro_seen:${u.id}`]: "1",
    account_status: "register",
    darkMode: "false",
    ...extra,
  }
}

const matchRoute = (routes, method, p) => {
  for (const r of routes) {
    if ((r.method || "GET") !== method) continue
    if (typeof r.path === "string") { if (r.path === p) return { r, match: null } }
    else { const m = p.match(r.path); if (m) return { r, match: m } }
  }
  return null
}

const browser = await chromium.launch({ channel: "chrome", headless: true })
let failed = 0
for (const shot of mod.shots) {
  if (only.length && !only.includes(shot.name)) continue
  const context = await browser.newContext({ viewport: shot.viewport || { width: 1536, height: 730 }, deviceScaleFactor: 1, locale: "th-TH", timezoneId: "Asia/Bangkok", serviceWorkers: "block", reducedMotion: "reduce" })
  const unmatched = new Set()
  const errors = []
  const routes = [...(shot.routes || []), ...(mod.routes || []), ...common.routes]
  await context.route("**/*", async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === ORIGIN || url.protocol === "data:" || url.protocol === "blob:") return route.continue()
    if (!API_HOSTS.test(url.host)) return route.abort()
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors })
    const p = url.pathname.replace(/\/+$/, "") || "/"
    const ctx = { path: p, query: url.searchParams, method: req.method(), role: shot.role, shot }
    let status = 200, body
    const hit = matchRoute(routes, req.method(), p)
    if (hit) {
      status = hit.r.status || 200
      body = typeof hit.r.body === "function" ? hit.r.body({ ...ctx, match: hit.match }) : hit.r.body
    } else {
      const fb = common.fallback?.(ctx)
      if (fb) [status, body] = fb
      else { unmatched.add(`${req.method()} ${p}${url.search}`); body = req.method() === "GET" ? [] : {} }
    }
    return route.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body ?? null) })
  })
  await context.addInitScript((data) => {
    if (sessionStorage.getItem("__seeded")) return
    sessionStorage.setItem("__seeded", "1")
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v)
  }, storageFor(shot.role, shot.localStorage))
  const page = await context.newPage()
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message))
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)) })
  let overlayLog = ""
  try {
    await page.goto(ORIGIN + shot.path, { waitUntil: "networkidle", timeout: 60000 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(900)
    if (shot.actions) { await shot.actions(page); await page.waitForTimeout(700) }
    if (!plain && shot.marks?.length) {
      await page.evaluate(overlaySrc)
      overlayLog = await page.evaluate((m) => window.__ov(m), shot.marks)
    }
    await page.screenshot({ path: path.join(here, "..", "img", `${shot.name}.jpg`), type: "jpeg", quality: 86, ...(shot.clip ? { clip: shot.clip } : {}) })
    console.log(`OK   ${shot.name}  url=${new URL(page.url()).pathname}${new URL(page.url()).search}`)
  } catch (e) {
    failed++
    console.log(`FAIL ${shot.name}: ${e.message.split("\n")[0]}`)
    await page.screenshot({ path: path.join(here, "..", "img", `_fail-${shot.name}.jpg`), type: "jpeg", quality: 60 }).catch(() => {})
  }
  if (overlayLog) console.log("     marks:", overlayLog)
  if (unmatched.size) console.log("     unmatched:", [...unmatched].join(" ; "))
  if (errors.length) console.log("     errors:", [...new Set(errors)].slice(0, 5).join(" ; "))
  await context.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
