// หมวด rpt — รายงานและเอกสาร PDF (UAT-RPT-01..17) · ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
// PDF/Excel สร้างที่ backend จึงถ่ายเฉพาะหน้าเลือกรายงานและแบบฟอร์มตัวกรอง
import { PERMISSION_MATRIX } from "../../../../src/lib/rbacMatrix.js"

// สิทธิ์จาก backend (GET /auth/me/permissions) ตามตาราง RBAC ของระบบ
const perms = (position, scope, name) => ({
  path: "/auth/me/permissions",
  body: { role_id: position, role_name: name, scope, senior: false, permissions: Object.entries(PERMISSION_MATRIX).filter(([, m]) => m.roles.includes(position)).map(([c]) => c) },
})
const asHr = perms(117, "all", "หัวหน้าแผนกบุคคล")

const open = (name, key, extra = {}) => ({ name, role: "hr", path: `/documents?report=${key}`, routes: [asHr], viewport: { width: 1536, height: 640 }, ...extra })

/** เลือกค่าใน ComboBox ที่อยู่ใต้ label */
const pick = (label, option) => async (page) => {
  await page.locator(`xpath=//form//label[starts-with(normalize-space(.),"${label}")]/following-sibling::*[1]//button`).first().click()
  await page.getByRole("option", { name: option, exact: true }).click()
}
const steps = (...fns) => async (page) => { for (const f of fns) await f(page) }

// เป้าหมายกรอบแดง: กล่องฟิลด์ที่มี label นั้น / ปุ่ม
const field = (n, label, opts) => [n, `t:${label}`, { up: 1, pad: 5, ...opts }]
const pdf = (n) => [n, "s:form button[type=submit]", { pad: 4 }]
const xlsx = (n) => [n, "t:ดาวน์โหลด Excel", { up: 0, pad: 3, side: "tr" }]
const allTime = (n) => [n, "t:ดูทั้งหมด", { up: 0, pad: 4 }]
const title = (n, code) => [n, `t:${code} —`, { pad: 5 }]

export default {
  routes: [{ path: "/hr/businesses", status: 404, body: { detail: "Not Found" } }],
  shots: [
    { name: "rpt-head", role: "head", path: "/documents", routes: [perms(110, "own_branch", "หัวหน้าสาขา")], actions: async (page) => { await page.getByText("คลิกเพื่อเลือกรายงาน...").first().click(); await page.getByRole("option").first().waitFor() },
      marks: [[1, "r:1369,16,138,40", { pad: 2, side: "bl" }], [2, "s:[role=listbox]", { pad: 2, side: "tr" }]] },
    {
      name: "rpt-picker", role: "hr", path: "/documents", routes: [asHr],
      actions: async (page) => {
        await page.getByText("คลิกเพื่อเลือกรายงาน...").first().click()
        await page.getByRole("option").first().waitFor()
      },
      marks: [
        [1, "t:รายงานฝ่ายบุคคล", { pad: 5 }],
        [2, "s:input[placeholder^='ค้นหา']|1", { pad: 2, side: "tr" }],
        [3, "s:[role=listbox]", { pad: 2 }],
      ],
    },
    open("rpt-payroll-month", "hr-payroll-monthly", {
      actions: pick("เดือน", "ตุลาคม"),
      marks: [title(1, "HR02"), field(2, "เดือน"), field(3, "ปี (พ.ศ.)"), pdf(4), xlsx(5)],
    }),
    open("rpt-payroll-year", "hr-payroll-annual", {
      marks: [title(1, "HR03"), field(2, "ปีงบประมาณ (พ.ศ.)"), pdf(3), xlsx(4)],
    }),
    open("rpt-sso", "hr-social-security", {
      actions: pick("เดือน", "ตุลาคม"),
      marks: [title(1, "HR04"), field(2, "เดือน"), field(3, "ปี (พ.ศ.)"), pdf(4), xlsx(5)],
    }),
    open("rpt-reserve", "hr-reserve-fund", {
      actions: pick("เดือน", "ตุลาคม"),
      marks: [title(1, "HR05"), field(2, "เดือน"), field(3, "ปี (พ.ศ.)"), pdf(4), xlsx(5)],
    }),
    open("rpt-leave-balance", "hr-leave-balance", {
      marks: [title(1, "HR06"), field(2, "ปีงบประมาณ (พ.ศ.)"), pdf(3), xlsx(4)],
    }),
    open("rpt-leave-use", "hr-leave-utilization&start_date=2026-04-01&end_date=2026-10-31", {
      actions: pick("สาขา", "สาขาปราสาท"),
      marks: [title(1, "HR07"), field(2, "ตั้งแต่วันที่"), field(3, "ถึงวันที่"), allTime(4), field(5, "สาขา"), pdf(6)],
    }),
    open("rpt-profile-masked", "hr-profile-pdf", {
      actions: async (page) => { await page.locator("form input[inputmode=numeric]").fill("42") },
      marks: [title(1, "HR01"), field(2, "รหัสพนักงาน"), [3, "t:แสดงเลขบัตร/บัญชีธนาคารเต็ม", { pad: 5 }], pdf(4)],
    }),
    open("rpt-profile-full", "hr-profile-pdf", {
      actions: async (page) => { await page.locator("form input[inputmode=numeric]").fill("42"); await page.locator("form input[type=checkbox]").check() },
      marks: [[1, "t:แสดงเลขบัตร/บัญชีธนาคารเต็ม", { pad: 5 }], pdf(2)],
    }),
    open("rpt-roster", "hr-roster", {
      marks: [title(1, "HR08"), pdf(2), xlsx(3)],
    }),
    open("rpt-resigned", "hr-resigned&start_date=2026-04-01&end_date=2027-03-31", {
      actions: pick("ประเภทการพ้นสภาพ", "ลาออก"),
      marks: [title(1, "HR12"), field(2, "ตั้งแต่วันที่"), field(3, "ถึงวันที่"), field(4, "สาขา"), field(5, "ประเภทการพ้นสภาพ", { side: "tr" }), pdf(6)],
    }),
    open("rpt-position", "hr-position-changes&start_date=2026-04-01&end_date=2026-10-31", {
      marks: [title(1, "HR10"), field(2, "ตั้งแต่วันที่"), field(3, "ถึงวันที่"), allTime(4), pdf(5), xlsx(6)],
    }),
    open("rpt-relocation", "hr-relocations&start_date=2026-04-01&end_date=2026-10-31", {
      marks: [title(1, "HR11"), field(2, "ตั้งแต่วันที่"), field(3, "ถึงวันที่"), pdf(4), xlsx(5)],
    }),
    open("rpt-salary-levels", "hr-salary-levels", {
      marks: [title(1, "HR13"), pdf(2), xlsx(3)],
    }),
    open("rpt-salary-adjust", "hr-salary-adjustments", {
      marks: [title(1, "HR14"), field(2, "ปีงบประมาณ (พ.ศ.)"), pdf(3), xlsx(4)],
    }),
    open("rpt-salary-person", "hr-salary-history-pdf", {
      actions: async (page) => { await page.locator("form input[inputmode=numeric]").fill("42") },
      marks: [title(1, "HR14"), field(2, "รหัสพนักงาน"), pdf(3)],
    }),
    open("rpt-new-month", "hr-new-employees", {
      actions: pick("เดือน", "ตุลาคม"),
      marks: [title(1, "HR09"), field(2, "เดือน"), field(3, "ปี (พ.ศ.)"), pdf(4), xlsx(5)],
    }),
    open("rpt-new-year", "hr-new-employees", {
      actions: pick("เดือน", "ทั้งปี (ทุกเดือน)"),
      marks: [field(1, "เดือน"), field(2, "ปี (พ.ศ.)"), pdf(3)],
    }),
  ],
}
