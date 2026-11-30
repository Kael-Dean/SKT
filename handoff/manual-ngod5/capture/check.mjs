// ตรวจ index.html: ภาพหาย / เนื้อหาล้นหน้า / จำนวน legend ไม่ตรงเลขในภาพต้องดูด้วยตา
//   node capture/check.mjs
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"
const require = createRequire("C:/Users/User/AppData/Roaming/npm/node_modules/@playwright/cli/package.json")
const { chromium } = require("playwright-core")
const here = path.dirname(fileURLToPath(import.meta.url))
const browser = await chromium.launch({ channel: "chrome" })
const page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
await page.goto(pathToFileURL(path.join(here, "..", "index.html")).href, { waitUntil: "networkidle" })
const out = await page.evaluate(() => [...document.querySelectorAll("section.page")].map((s, i) => {
  const foot = s.querySelector(".foot")
  const limit = foot ? foot.getBoundingClientRect().top : s.getBoundingClientRect().bottom
  const kids = [...s.children].filter((c) => c !== foot)
  const bottom = Math.max(...kids.map((c) => c.getBoundingClientRect().bottom))
  const broken = [...s.querySelectorAll("img")].filter((m) => !m.naturalWidth).map((m) => m.getAttribute("src"))
  return { page: i + 1, over: Math.round(bottom - limit), broken }
}))
const bad = out.filter((p) => p.over > 0 || p.broken.length)
console.log("pages", out.length, "problems", bad.length)
for (const p of bad) console.log(JSON.stringify(p))
await browser.close()
