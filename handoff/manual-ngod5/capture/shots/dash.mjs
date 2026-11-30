// หมวด dash — แดชบอร์ดผู้ดูแลและฝ่ายบุคคล (UAT-DASH-01..07) · ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
import { BRANCHES, PEOPLE } from "../common.mjs"
import { PERMISSION_MATRIX } from "../../../../src/lib/rbacMatrix.js"

// สิทธิ์จาก backend (GET /auth/me/permissions) ตามตาราง RBAC ของระบบ — 117 หัวหน้าแผนกบุคคล · 131 เจ้าหน้าที่การตลาด
const perms = (position, scope, name) => ({
  path: "/auth/me/permissions",
  body: { role_id: position, role_name: name, scope, senior: false, permissions: Object.entries(PERMISSION_MATRIX).filter(([, m]) => m.roles.includes(position)).map(([c]) => c) },
})
const asHr = perms(117, "all", "หัวหน้าแผนกบุคคล")
const asStaff = perms(131, "own_branch", "เจ้าหน้าที่การตลาด")
const asHead = perms(110, "own_branch", "หัวหน้าสาขา")

// ── ทะเบียนเจ้าหน้าที่ 86 คน (ผลรวมรายสาขา = รายประเภทการจ้าง = 86) ─────────────
const PER_BRANCH = { 1: 24, 3: 18, 5: 13, 7: 12, 8: 11, 9: 8 }
const FIRST = ["นายกิตติ", "นางจันทร์เพ็ญ", "นางสาวชลธิชา", "นายณัฐพล", "นางดวงใจ", "นายทวีศักดิ์", "นางสาวธิดารัตน์", "นายนพดล", "นางบุษบา", "นายปกรณ์", "นางสาวพรทิพย์", "นายภานุวัฒน์", "นางมาลี", "นายยุทธนา", "นางรัชนี", "นางสาวลลิตา", "นายศักดิ์ชัย", "นางสาวสุภาพร", "นายอนุชา", "นางอรุณี", "นายเอกชัย", "นางสาวกัญญา"]
const LAST = ["บุญเรือง", "พรหมดี", "แก้วมณี", "ทองสุข", "ศรีวงศ์", "ใจงาม", "สายทอง", "คำแก้ว", "มีสุข", "ชัยมงคล", "รุ่งเรือง", "สุวรรณรัตน์", "พูนทรัพย์"]
const POSITIONS = ["เจ้าหน้าที่การตลาด", "เจ้าหน้าที่บัญชี", "พนักงานขับรถ", "เจ้าหน้าที่ธุรการ", "เจ้าหน้าที่สินเชื่อ", "หัวหน้าสาขา", "หัวหน้าแผนกบุคคล", "ผู้จัดการ", "เจ้าหน้าที่การเงิน", "พนักงานคลังสินค้า"].map((title, i) => ({ id: i + 1, title, position_tier_id: null, is_active: true }))
const ROLE_OF = { หัวหน้าสาขา: 6, หัวหน้าแผนกบุคคล: 3, ผู้จัดการ: 2 }

const left = { ...PER_BRANCH }
const staff = PEOPLE.map((p) => {
  left[p.branch_id] -= 1
  return { id: p.id, first: p.title + p.first, last: p.last, position: POSITIONS.find((x) => x.title === p.position).id, branch: p.branch_id }
})
let seq = 0
for (const [branch, n] of Object.entries(left)) {
  for (let i = 0; i < n; i++, seq++) {
    staff.push({ id: 101 + seq, first: FIRST[seq % FIRST.length], last: LAST[(seq * 5 + Math.floor(seq / FIRST.length)) % LAST.length], position: [1, 2, 3, 4, 5, 9, 10][seq % 7], branch: Number(branch) })
  }
}
staff.sort((a, b) => a.id - b.id)
const PERSONNEL = staff.map((s, i) => ({
  id: s.id, first_name: s.first, last_name: s.last, position: s.position, branch_location: s.branch,
  role_id: ROLE_OF[POSITIONS[s.position - 1].title] || 5, is_active: true,
  account_status: i >= 82 ? "new" : "registered",
  employment_type: i % 86 < 62 ? "officer" : i < 77 ? "permanent_employee" : "temporary_employee",
  hired: `${2008 + (i * 7) % 18}-${String(1 + (i * 5) % 12).padStart(2, "0")}-01`,
}))
const EXPORT = PERSONNEL.map((p, i) => ({ id: p.id, hire_date: p.hired, salary_level: 5 + (i * 3) % 28, position_id: p.position, branch_id: p.branch_location }))

const branchName = (id) => BRANCHES.find((b) => b.id === id).branch_name

// ── เงินเดือน 12 เดือน (ธ.ค. 2568 – พ.ย. 2569) · สุทธิ = รายได้รวม − รายการหัก ───────
const money = (satang) => (satang / 100).toFixed(2)
const MONTHS = [
  [2025, 12, 158420000, 15496050, 85], [2026, 1, 159135000, 15530525, 85], [2026, 2, 159135000, 15512000, 85], [2026, 3, 160280050, 15644075, 86],
  [2026, 4, 163907500, 16021550, 87], [2026, 5, 163907500, 15987025, 87], [2026, 6, 164512000, 16108550, 87], [2026, 7, 163241500, 16002500, 86],
  [2026, 8, 163866000, 16077025, 86], [2026, 9, 164120000, 16254050, 86], [2026, 10, 164588000, 16389500, 86], [2026, 11, 165240000, 16617950, 86],
].map(([year, month, gross, ded, n]) => {
  const draft = year === 2026 && month === 11
  return { year, month, period_status: draft ? "draft" : "closed", period_status_label: draft ? "ร่าง" : "ปิดงวดแล้ว", total_gross_income: money(gross), total_deductions: money(ded), total_net_payout: money(gross - ded), employees_processed: n, change_net: null }
})

const DASHBOARD = {
  total_active_employees: 86,
  pending_leave_requests: 5,
  pending_relocation_requests: 2,
  pending_issue_reports: 3,
  total_salary_this_month: MONTHS.at(-1).total_net_payout,
  employees_per_branch: BRANCHES.map((b) => ({ branch_id: b.id, branch_name: b.branch_name, count: PER_BRANCH[b.id] })),
  status_breakdown: {
    fiscal_year: 2569,
    by_employment_type: [
      { employment_type: "officer", label: "เจ้าหน้าที่", count: 62 },
      { employment_type: "permanent_employee", label: "ลูกจ้างประจำ", count: 15 },
      { employment_type: "temporary_employee", label: "ลูกจ้างชั่วคราว", count: 9 },
    ],
    suspended_today: 0,
    terminated_this_fy: 2,
    terminated_by_reason: [{ reason: "resigned", label: "ลาออก", count: 2 }],
    retiring_this_fy: 1,
    new_accounts: 4,
    onboarding: { done: 74, exempt: 2, in_progress: 6, not_started: 4 },
  },
}

// ── ปฏิทินการลา พ.ย. 2569 (เฉพาะใบลาที่อนุมัติแล้ว) ─────────────────────────────
const person = (id) => PERSONNEL.find((p) => p.id === id)
const LEAVES = [
  [501, 42, "ลาพักผ่อน", "2026-11-04", "2026-11-06"], [502, 45, "ลาป่วย", "2026-11-05", "2026-11-05"],
  [503, 46, "ลากิจส่วนตัว", "2026-11-10", "2026-11-11"], [504, 43, "ลาพักผ่อน", "2026-11-12", "2026-11-13"],
  [505, 104, "ลาป่วย", "2026-11-17", "2026-11-18"], [506, 44, "ลาพักผ่อน", "2026-11-18", "2026-11-20"],
  [507, 31, "ลากิจส่วนตัว", "2026-11-18", "2026-11-18"], [508, 146, "ลาพักผ่อน", "2026-11-18", "2026-11-19"],
  [509, 7, "ลาพักผ่อน", "2026-11-24", "2026-11-25"], [510, 158, "ลาป่วย", "2026-11-26", "2026-11-26"],
]
function calendarDays({ query }) {
  const from = query.get("from_date") || "2026-11-01"
  const to = query.get("to_date") || "2026-11-30"
  const days = []
  for (let d = new Date(from + "T00:00:00Z"); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10)
    const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6
    const today = weekend ? [] : LEAVES.filter((l) => l[3] <= iso && iso <= l[4])
    const byBranch = new Map()
    for (const [leave_id, emp, leave_type, from_date, to_date] of today) {
      const p = person(emp)
      const list = byBranch.get(p.branch_location) || []
      list.push({ leave_id, employee_id: emp, employee_name: `${p.first_name} ${p.last_name}`, leave_type, half_day: false, from_date, to_date })
      byBranch.set(p.branch_location, list)
    }
    days.push({
      date: iso, weekday: (d.getUTCDay() + 6) % 7, is_weekend: weekend, is_working_day: !weekend, holiday: null,
      branches: [...byBranch].map(([id, people]) => ({ branch_id: id, branch_name: branchName(id), headcount: PER_BRANCH[id], on_leave: people.length, people })),
    })
  }
  return { from_date: from, to_date: to, branches: BRANCHES.map((b) => ({ branch_id: b.id, branch_name: b.branch_name, headcount: PER_BRANCH[b.id] })), days }
}

const routes = [
  { path: "/hr/dashboard", body: DASHBOARD },
  { path: "/hr/dashboard/payroll-trend", body: ({ query }) => ({ months: MONTHS.slice(-Number(query.get("months") || 12)) }) },
  { path: "/hr/personnel", body: ({ query }) => PERSONNEL.filter((p) => !query.get("branch_id") || String(p.branch_location) === query.get("branch_id")) },
  { path: "/hr/positions", body: POSITIONS },
  { path: "/hr/employees/export", body: EXPORT },
  { path: "/hr/leave-calendar/days", body: calendarDays },
  { path: "/auth/my-branches", body: BRANCHES },
  { path: "/hr/dependants/unverified", body: [] },
]

const hr = (name, path, extra = {}) => ({ name, role: "hr", path, ...extra, routes: [asHr, ...(extra.routes || [])] })
const toTop = (selector, gap = 76) => async (page) => {
  await page.locator(selector).first().evaluate((el, g) => window.scrollBy(0, el.getBoundingClientRect().top - g), gap)
}

export default {
  routes,
  shots: [
    hr("dash-headcount", "/hr/dashboard?tab=overview", {
      viewport: { width: 1536, height: 900 },
      marks: [
        [1, "s:main button.group|0", { pad: 3 }],
        [2, "s:section[aria-labelledby='hr-status-title'] ul|0", { pad: 5 }],
        [3, "t:พ้นสภาพในปีงบประมาณ", { up: 2, pad: 2 }],
        [4, "t:บัญชีผู้ใช้ใหม่", { up: 1, pad: 2 }],
      ],
    }),
    hr("dash-staff-count", "/hr/dashboard?tab=employees", {
      actions: toTop("input[placeholder^='ค้นหา ชื่อ']", 190),
      marks: [
        [1, "t:เจ้าหน้าที่ 86 คน"],
        [2, "s:input[placeholder^='ค้นหา ชื่อ']", { up: 1, pad: 3 }],
        [3, "s:table|0", { up: 1, pad: 2 }],
      ],
    }),
    hr("dash-pending", "/hr/dashboard?tab=overview", {
      marks: [
        [1, "s:main button.group|1", { pad: 3 }],
        [2, "s:main button.group|2", { pad: 3 }],
        [3, "s:main button.group|3", { pad: 3 }],
      ],
    }),
    hr("dash-branches", "/hr/dashboard?tab=overview", {
      actions: toTop("#hr-overview-branch", 90),
      marks: [
        [1, "s:#hr-overview-branch", { pad: 3 }],
        [2, "s:section[aria-labelledby='hr-branch-title'] ul", { pad: 5 }],
        [3, "t:6 สาขา"],
      ],
    }),
    hr("dash-branch-staff", "/hr/dashboard?tab=employees", {
      actions: async (page) => {
        await toTop("input[placeholder^='ค้นหา ชื่อ']", 190)(page)
        await page.getByText("ทุกสาขา", { exact: true }).last().click()
        await page.getByRole("option", { name: "สาขาปราสาท" }).click()
        await page.getByText("เจ้าหน้าที่ 13 คน").waitFor()
      },
      marks: [
        [1, "s:input[placeholder^='ค้นหา ชื่อ'] ~ div|0", { pad: 3 }],
        [2, "t:เจ้าหน้าที่ 13 คน"],
      ],
    }),
    hr("dash-calendar", "/hr/dashboard?tab=leave-calendar", {
      viewport: { width: 1536, height: 900 },
      actions: toTop("button[aria-label='เดือนก่อนหน้า']", 90),
      marks: [
        [1, "r:318,90,336,36", { pad: 1 }],
        [2, "s:#leave-cal-branch", { pad: 3 }],
        [3, "t:เดือนนี้ มีคนลา", { up: 0, pad: 4 }],
        [4, "s:table|0", { pad: 2 }],
      ],
    }),
    hr("dash-calendar-day", "/hr/dashboard?tab=leave-calendar", {
      actions: async (page) => {
        await page.locator("table button[aria-label*='18 ']").first().click()
        await page.getByRole("dialog").waitFor()
      },
      marks: [
        [1, "s:[role=dialog] section|0", { pad: 3 }],
        [2, "s:[role=dialog] section|1", { pad: 3 }],
      ],
    }),
    hr("dash-payroll", "/hr/dashboard?tab=overview", {
      viewport: { width: 1536, height: 900 },
      actions: toTop("main button.group", 80),
      marks: [
        [1, "s:main button.group|4", { pad: 3 }],
        [2, "r:1290,141,176,16", { pad: 1, side: "tr" }],
      ],
    }),
    hr("dash-payroll-table", "/hr/dashboard?tab=overview", {
      actions: async (page) => {
        await page.getByRole("button", { name: "ดูเป็นตาราง" }).click()
        await page.locator("#hr-trend-title").evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 100))
      },
      marks: [
        [1, "s:table thead|0", { pad: 1 }],
        [2, "s:table tbody tr|0", { pad: 0 }],
        [3, "s:table tbody tr|2", { pad: 0 }],
        [4, "t:ดูเป็นกราฟ", { pad: 4 }],
      ],
    }),
    hr("dash-export", "/hr/dashboard?tab=employees", {
      actions: toTop("input[placeholder^='ค้นหา ชื่อ']", 190),
      marks: [
        [1, "t:ส่งออกทำเนียบ (Excel)", { up: 0, pad: 4 }],
        [2, "t:เจ้าหน้าที่ 86 คน"],
        [3, "s:table thead|0", { up: 2, pad: 2 }],
      ],
    }),
    {
      name: "dash-head", role: "head", path: "/hr/dashboard",
      actions: async (page) => { await page.locator("nav a[href$='tab=leave-calendar']").click(); await page.locator("table caption").waitFor({ state: "attached" }) },
      routes: [asHead, { path: "/auth/my-branches", body: BRANCHES.filter((b) => b.id === 3) }, { path: "/hr/leave-calendar/days", body: (ctx) => {
        const all = calendarDays(ctx)
        return { ...all, branches: all.branches.filter((b) => b.branch_id === 3), days: all.days.map((d) => ({ ...d, branches: d.branches.filter((b) => b.branch_id === 3) })) }
      } }],
      marks: [
        [1, "s:nav[aria-label='เมนูงานบุคคล']", { pad: 3, side: "tr" }],
        [2, "e:สาขา สาขาเมืองสุรินทร์"],
      ],
    },
    {
      name: "dash-denied", role: "staff", path: "/hr/dashboard", routes: [asStaff],
      actions: async (page) => { await page.getByText("ไม่มีสิทธิ์เข้าหน้านี้").waitFor() },
      marks: [[1, "t:ไม่มีสิทธิ์เข้าหน้านี้", { up: 2, pad: 3 }]],
    },
  ],
}
