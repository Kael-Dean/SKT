// หมวด "ระบบจัดทำเอกสาร" (UAT-DOC-01..13 · TOR 3.13) — ข้อมูลจำลองทั้งหมด ชื่อ/รหัส/ยอดเงินสมมติ
import { PEOPLE, BRANCHES, fullName } from "../common.mjs"

const person = (id) => PEOPLE.find((p) => p.id === id)
const nameOf = (id) => fullName(person(id))
const branchName = (id) => BRANCHES.find((b) => b.id === id)?.branch_name
const MANAGER = nameOf(2)
const HEAD = nameOf(31)

// ─── หนังสือรับรองเงินเดือน ────────────────────────────────────────────────
const cert = (id, userId, purpose_type, status, extra = {}) => ({
  id, user_id: userId, user_name: nameOf(userId), branch_name: branchName(person(userId).branch_id),
  purpose_type, copies_count: 1, status,
  requested_at: "2026-11-20T09:15:00+07:00", created_at: "2026-11-20T09:15:00+07:00", ...extra,
})
const opinion = (op, comment, at) => ({ supervisor_opinion: op, supervisor_comment: comment, supervisor_at: at, supervisor_name: HEAD })

const MINE = [
  cert(128, 42, "loan_self", "pending_supervisor", {
    copies_count: 2, loan_bank: "ธนาคารออมสิน", loan_branch_name: "สาขาสุรินทร์", loan_purpose: "ต่อเติมที่อยู่อาศัย", loan_amount: "350000.00",
    requested_at: "2026-11-27T10:05:00+07:00", created_at: "2026-11-27T10:05:00+07:00",
  }),
  cert(121, 42, "document", "approved", {
    purpose_detail: "การเช่าที่พักอาศัย", recipient_name: "บริษัท ตัวอย่างที่พัก จำกัด", approved_at: "2026-11-24T14:20:00+07:00", approved_by: 2,
    requested_at: "2026-11-18T08:40:00+07:00", created_at: "2026-11-18T08:40:00+07:00",
    ...opinion("agree", "ปฏิบัติงานเรียบร้อย", "2026-11-19T11:00:00+07:00"),
  }),
  cert(109, 42, "loan_guarantee", "denied", {
    guarantor_for_name: "นายตัวอย่าง ใจงาม", loan_bank: "ธ.ก.ส.", approved_at: "2026-11-12T16:00:00+07:00", approved_by: 2,
    manager_comment: "กรุณาแนบรายละเอียดวงเงินและสัญญาเงินกู้ แล้วยื่นใหม่",
    requested_at: "2026-11-09T13:30:00+07:00", created_at: "2026-11-09T13:30:00+07:00",
  }),
]

const SUP_QUEUE = [
  cert(128, 42, "loan_self", "pending_supervisor", { copies_count: 2, requested_at: "2026-11-27T10:05:00+07:00" }),
  cert(127, 43, "document", "pending_supervisor", { copies_count: 1, requested_at: "2026-11-26T15:30:00+07:00" }),
]

const HR_CERTS = [
  cert(126, 46, "loan_guarantee", "pending_manager", {
    requested_at: "2026-11-25T09:00:00+07:00",
    ...opinion("agree", "เห็นควรออกหนังสือรับรอง", "2026-11-26T10:10:00+07:00"),
  }),
  cert(121, 42, "document", "approved", {
    requested_at: "2026-11-18T08:40:00+07:00", approved_at: "2026-11-24T14:20:00+07:00", approved_by: 2, approved_by_name: MANAGER,
    ...opinion("agree", "ปฏิบัติงานเรียบร้อย", "2026-11-19T11:00:00+07:00"),
  }),
  cert(109, 44, "loan_self", "denied", {
    requested_at: "2026-11-09T13:30:00+07:00", approved_at: "2026-11-12T16:00:00+07:00", approved_by: 2, approved_by_name: MANAGER,
    manager_comment: "กรุณาระบุสถาบันการเงินและวงเงินให้ครบ แล้วยื่นใหม่",
  }),
]
const certList = ({ query }) => (query.get("status") === "pending" ? HR_CERTS.filter((r) => r.status.startsWith("pending")) : HR_CERTS)

const APPROVER_SIG = [{ role: "approver", user_id: 2, name: MANAGER, position: "ผู้จัดการ" }]

// ─── ย้ายสาขา ───────────────────────────────────────────────────────────────
const relo = (id, userId, status, prefs, extra = {}) => ({
  id, user_id: userId, user_first_name: person(userId).title + person(userId).first, user_last_name: person(userId).last,
  status, branch_pref_1: prefs[0], branch_pref_2: prefs[1], created_at: "2026-11-23T09:00:00+07:00", ...extra,
})
const RELO = {
  pending_manager: [
    relo(57, 43, "pending_manager", [5, 7], { reason: "ย้ายกลับภูมิลำเนาเพื่อดูแลบิดามารดา" }),
    relo(56, 46, "pending_manager", [3, 8], { reason: "ที่พักอยู่ใกล้สาขาที่ขอย้าย", created_at: "2026-11-19T13:00:00+07:00" }),
  ],
  approved: [
    relo(52, 45, "approved", [7, 3], {
      reason: "ย้ายตามคู่สมรส", selected_branch_id: 7, move_date: "2026-12-01",
      manager_reason: "อนุมัติ สาขาปลายทางมีอัตรากำลังว่าง", created_at: "2026-11-02T10:00:00+07:00",
    }),
    relo(49, 44, "approved", [3, 9], {
      reason: "เดินทางสะดวกขึ้น", selected_branch_id: 3, move_date: "2026-10-01",
      manager_reason: "อนุมัติตามความเหมาะสมของงาน", created_at: "2026-09-08T10:00:00+07:00",
    }),
  ],
  denied: [],
}
const PERSON_MOVES = [
  { id: 1, from_branch_id: null, from_branch_name: null, to_branch_id: 5, to_branch_name: branchName(5), date: "2018-04-02", reason: "บรรจุแต่งตั้ง", authorized_by: 2 },
  { id: 2, from_branch_id: 5, from_branch_name: branchName(5), to_branch_id: 7, to_branch_name: branchName(7), date: "2021-10-01", reason: "ปรับอัตรากำลัง", authorized_by: 2 },
  { id: 3, from_branch_id: 7, from_branch_name: branchName(7), to_branch_id: 3, to_branch_name: branchName(3), date: "2024-04-01", reason: "ย้ายตามคำขอ", authorized_by: 2 },
]

// ─── บุคลากร / ออกจากงาน ────────────────────────────────────────────────────
const detail = (id) => {
  const p = person(id) || person(42)
  return {
    id: p.id, username: `staff${p.id}`, role_id: 5, is_active: true, first_name: p.title + p.first, last_name: p.last,
    branch_location: String(p.branch_id), branch_name: branchName(p.branch_id), position_title: p.position, position_display: p.position,
    personnel_info: { hired: "2018-04-02" }, financial: { current_salary: 19800 }, spouse: null, children: [], parents: [],
  }
}
const STAFF_LIST = PEOPLE.map((p) => ({ id: p.id, first_name: p.title + p.first, last_name: p.last, position: 12, branch_location: p.branch_id, is_active: true }))

const preview = {
  id: null, exit_date: "2026-11-30", tenure_years: 8, tenure_days: 243, total_leave_days: 64, total_annual_leave_days: 38,
  last_salary: "19800.00", severance_pay: "158400.00", accumulated_fund: "86250.00",
}
const savedRecord = {
  ...preview, id: 14, exit_type: "resigned", committee_set_no: 28, committee_meeting_no: 11, committee_meeting_date: "2026-11-25",
  work_guarantee_bond: "10000.00", loan_outstanding: "42500.00", loan_interest_estimate: "318.75",
  bank_guarantee_ref: null, bank_guarantee_date: null, bank_guarantee_amount: null,
}

// ─── ทะเบียนการลา ───────────────────────────────────────────────────────────
const leaveRow = (id, sick, biz, annual, extra = {}) => {
  const p = person(id)
  const row = { user_id: id, full_name: fullName(p), legacy_user_id: `0${100 + id}`, position_title: p.position, branch_name: branchName(p.branch_id),
    sick_leave_days: sick, business_leave_days: biz, annual_leave_days: annual, ...extra }
  row.total_days = sick + biz + annual + Object.values(extra).reduce((a, b) => a + b, 0)
  return row
}
const LEAVE_ROWS = [leaveRow(42, 3, 2, 6), leaveRow(43, 1, 0, 4), leaveRow(31, 0, 1, 5)]

// ─── ประวัติการใช้งาน ───────────────────────────────────────────────────────
const log = (id, date_time, user_id, action, comment = null) => ({ id, date_time, user_id, action, comment, action_id: String(id) })
const AUDIT = [
  log(9012, "2026-11-27T09:20:11", 2, "APPROVE_SALARY_CERT", "อนุมัติให้ออกหนังสือรับรอง"),
  log(9011, "2026-11-27T08:05:42", 31, "SUPERVISOR_OPINION_SALARY_CERT", "agree"),
  log(9010, "2026-11-27T03:05:09", 42, "REQUEST_SALARY_CERT"),
  log(9009, "2026-11-26T07:41:30", 2, "DENY_SALARY_CERT", "กรุณาระบุสถาบันการเงินและวงเงินให้ครบ"),
  log(9008, "2026-11-26T04:12:00", 2, "RELO_MANAGER_APPROVE"),
  log(9007, "2026-11-26T02:30:18", 2, "RELO_MANAGER_DENY"),
  log(9006, "2026-11-25T08:55:47", 43, "CREATE_RELOCATION_REQUEST"),
  log(9005, "2026-11-25T03:18:02", 7, "VERIFY_DEPENDANT"),
]
const auditBody = ({ query }) => {
  const q = (query.get("action") || "").toLowerCase()
  const data = AUDIT.filter((r) => r.action.toLowerCase().includes(q))
  return { total: data.length, page: 1, page_size: 50, data }
}

const routes = [
  { path: "/personnel/me/salary-cert-requests", body: MINE },
  { path: /^\/personnel\/me\/salary-cert-requests\/\d+\/signatures$/, body: APPROVER_SIG },
  { path: "/hr/salary-cert-requests/supervisor-queue", body: ({ role }) => (role === "head" ? SUP_QUEUE : []) },
  { path: "/hr/salary-cert-requests", body: certList },
  { path: "/hr/relocation-requests", body: ({ query }) => RELO[query.get("status") || "pending_manager"] ?? [] },
  { path: /^\/hr\/employees\/\d+\/relocation-history$/, body: PERSON_MOVES },
  { path: /^\/hr\/employees\/\d+\/(position-history|leave-history|salary-steps)$/, body: [] },
  { path: "/hr/personnel", body: STAFF_LIST },
  { path: /^\/hr\/personnel\/(\d+)$/, body: ({ match }) => detail(Number(match[1])) },
  { path: "/hr/employees/44/termination-record", body: preview },
  { path: "/hr/employees/46/termination-record", body: savedRecord },
  { path: /^\/hr\/employees\/\d+\/loan-exposure$/, body: { loan_outstanding: "42500.00", loan_interest_estimate: "318.75", guarantor_of: [], warnings: [] } },
  { path: "/hr/leave/annual-summary", body: LEAVE_ROWS },
  { path: "/hr/audit-log", body: auditBody },
  { path: "/hr/dashboard", body: { total_active_employees: 128, pending_leave_requests: 3, pending_relocation_requests: 2, pending_issue_reports: 1, total_salary_this_month: "2456800.00" } },
  { path: "/hr/dependants/unverified", body: [] },
  { path: "/hr/leave-requests", body: [] },
  { path: "/hr/out-of-office", body: [] },
]

// ─── ตัวช่วย ────────────────────────────────────────────────────────────────
const settle = (page) => page.waitForTimeout(600)
/** เลื่อนให้หัวของ element อยู่ใต้แถบบน */
const scrollTo = async (locator, offset = 80) => {
  await locator.first().evaluate((el, o) => window.scrollBy(0, el.getBoundingClientRect().top - o), offset)
}
const pickEmployee = async (page, name) => {
  await page.locator("#term-emp-picker, [aria-labelledby*='term-emp-picker'] button, button#term-emp-picker").first().click()
  await settle(page)
  await page.getByRole("option", { name: new RegExp(name) }).first().click()
  await settle(page)
}

const certTabs = "s:[role=tablist][aria-label='สถานะคำขอหนังสือรับรองเงินเดือน']"
const pickBranch = async (page) => {
  await page.locator("#leave-reg-branch").click()
  await settle(page)
  await page.getByRole("option", { name: "สาขาเมืองสุรินทร์" }).click()
  await settle(page)
  await scrollTo(page.locator("#leave-reg-branch"), 130)
}
const auditSearch = (text) => async (page) => {
  const box = page.getByRole("textbox", { name: "ค้นหาการกระทำ" })
  await box.fill(text)
  await page.waitForTimeout(900)
  await scrollTo(box, 110)
}

const shots = [
  // 1) ยื่นคำขอ
  {
    name: "doc-cert-form", role: "staff", path: "/my-salary-cert",
    viewport: { width: 1536, height: 800 },
    actions: async (page) => { await page.locator("input[type=number]").fill("2") },
    marks: [
      [1, "s:input[type=number]", { pad: 5 }],
      [2, "s:fieldset|0", { pad: 6 }],
      [3, "s:section[aria-labelledby] ul li|0", { pad: 4 }],
    ],
  },
  {
    name: "doc-cert-review", role: "staff", path: "/my-salary-cert",
    viewport: { width: 1536, height: 800 },
    actions: async (page) => {
      await page.locator("input[type=number]").fill("2")
      await page.locator("input[value=loan_self]").check()
      await page.getByPlaceholder("เช่น ธ.ก.ส., ธนาคารออมสิน").fill("ธนาคารออมสิน")
      await page.getByPlaceholder("เช่น สาขาสุรินทร์").fill("สาขาสุรินทร์")
      await page.getByPlaceholder("เช่น ปลูกสร้างบ้าน").fill("ต่อเติมที่อยู่อาศัย")
      await page.getByPlaceholder("0.00").fill("350000")
      await page.evaluate(() => document.activeElement.blur())
      await scrollTo(page.locator("input[value=loan_self]"), 100)
    },
    marks: [
      [1, "s:fieldset div.rounded-xl|1", { pad: 3 }],
      [2, "s:div.leading-8", { pad: 4 }],
      [3, "s:button[type=submit]", { pad: 4 }],
    ],
  },
  // 2) ความเห็นผู้บังคับบัญชา
  {
    name: "doc-supervisor-queue", role: "head", path: "/inbox",
    actions: async (page) => { await scrollTo(page.getByText("หนังสือรับรองเงินเดือน — รอความเห็นคุณ"), 110) },
    marks: [
      [1, "t:หนังสือรับรองเงินเดือน — รอความเห็นคุณ", { pad: 5 }],
      [2, "t:นางสาววิภา แสงทอง", { up: 1, pad: 5 }],
      [3, "e:ให้ความเห็น|0", { pad: 4 }],
    ],
  },
  {
    name: "doc-supervisor-sheet", role: "head", path: "/inbox",
    actions: async (page) => {
      await page.getByRole("button", { name: /ให้ความเห็นคำขอของ/ }).first().click()
      await settle(page)
      await page.locator("[role=dialog] textarea").fill("ปฏิบัติงานเรียบร้อย เห็นควรออกหนังสือรับรอง")
    },
    marks: [
      [1, "s:[role=dialog] [role=radiogroup]", { pad: 4 }],
      [2, "s:[role=dialog] textarea", { pad: 4 }],
      [3, "e:ส่งความเห็น", { pad: 4 }],
    ],
  },
  // 3) ผู้จัดการพิจารณา
  {
    name: "doc-manager-list", role: "manager", path: "/hr/dashboard?tab=salary-cert&sub=all",
    viewport: { width: 1536, height: 860 },
    actions: async (page) => { await scrollTo(page.getByRole("tab", { name: /รอพิจารณา/ }), 100) },
    marks: [
      [1, certTabs, { pad: 4 }],
      [2, "t:ความเห็นผู้บังคับบัญชา:|0", { up: 2, pad: 3 }],
      [3, "e:อนุมัติ|0..ไม่อนุมัติ", { pad: 5 }],
      [4, "t:อนุมัติโดย", { up: 2, pad: 3 }],
    ],
  },
  {
    name: "doc-manager-deny", role: "manager", path: "/hr/dashboard?tab=salary-cert",
    actions: async (page) => {
      await page.getByRole("button", { name: /ไม่อนุมัติคำขอของ/ }).first().click()
      await settle(page)
      await page.getByRole("button", { name: "ยืนยันไม่อนุมัติ" }).click()
    },
    marks: [
      [1, "s:[role=dialog] textarea", { pad: 4 }],
      [2, "t:ระบุเหตุผลที่ไม่อนุมัติ", { pad: 3 }],
      [3, "e:ยืนยันไม่อนุมัติ", { pad: 4 }],
    ],
  },
  // 4) พิมพ์หนังสือรับรอง
  {
    name: "doc-print-list", role: "staff", path: "/my-salary-cert",
    viewport: { width: 1850, height: 890 },
    marks: [
      [1, "s:section[aria-labelledby] > ul > li|0", { pad: 4 }],
      [2, "e:ดูและพิมพ์หนังสือรับรอง", { pad: 5 }],
      [3, "s:section[aria-labelledby] > ul > li|2", { pad: 4 }],
    ],
  },
  {
    name: "doc-print-sheet", role: "staff", path: "/my-salary-cert/certificate?request=121",
    viewport: { width: 1750, height: 1120 },
    // ย่อแผ่นตัวอย่างให้เห็นครบทั้งหน้า (รวมช่องผู้ลงนาม) ในภาพเดียว
    actions: async (page) => {
      await page.locator("section[aria-label='ตัวอย่างหนังสือรับรอง']").evaluate((el) => { el.style.zoom = "0.76" })
    },
    marks: [
      [1, "e:พิมพ์ / บันทึกเป็น PDF", { pad: 5 }],
      [2, "s:section[aria-label='ตัวอย่างหนังสือรับรอง'] > div", { pad: 4 }],
      [3, "e:(ลงชื่อ)..ผู้จัดการ", { pad: 6 }],
    ],
  },
  // 5) แบบฟอร์มคำขอ (PDF)
  {
    name: "doc-request-form", role: "hr", path: "/hr/dashboard?tab=salary-cert&sub=all",
    viewport: { width: 1536, height: 860 },
    actions: async (page) => { await scrollTo(page.getByRole("tab", { name: /รอพิจารณา/ }), 100) },
    marks: [
      [1, "e:ทั้งหมด", { pad: 4 }],
      [2, "t:ความเห็นผู้บังคับบัญชา:|1", { up: 2, pad: 3 }],
      [3, "t:อนุมัติโดย", { up: 2, pad: 3 }],
      [4, "e:แบบฟอร์มคำขอ (PDF)|1", { pad: 4 }],
    ],
  },
  // 6) ออกจากงาน
  {
    name: "doc-termination-new", role: "hr", path: "/hr/dashboard?tab=termination",
    viewport: { width: 1750, height: 1180 },
    clip: { x: 296, y: 72, width: 1446, height: 674 },
    actions: async (page) => {
      await pickEmployee(page, "ประเสริฐ")
      await page.locator("#term-exit_type-44").click()
      await page.getByRole("option", { name: "ลาออก" }).click()
      await settle(page)
      await scrollTo(page.getByText("เลือกเจ้าหน้าที่ที่จะบันทึกออกจากงาน"), 120)
    },
    marks: [
      [1, "t:เลือกเจ้าหน้าที่ที่จะบันทึกออกจากงาน", { up: 1, pad: 4 }],
      [2, "t:ระบบคำนวณให้", { up: 1, pad: 3 }],
      [3, "s:#term-exit_type-44", { up: 1, pad: 4 }],
      [4, "s:#term-severance_pay-44", { up: 1, pad: 4 }],
    ],
  },
  {
    name: "doc-termination-saved", role: "hr", path: "/hr/dashboard?tab=termination",
    viewport: { width: 1750, height: 1100 },
    clip: { x: 296, y: 72, width: 1446, height: 900 },
    actions: async (page) => {
      await pickEmployee(page, "ธนา")
      await scrollTo(page.getByRole("button", { name: "ดาวน์โหลดใบสรุป PDF" }), 110)
    },
    marks: [
      [1, "e:ดาวน์โหลดใบสรุป PDF", { pad: 5 }],
      [2, "t:ออกจากงานแล้ว — บัญชีถูกปิด", { pad: 3 }],
      [3, "s:#term-severance_pay-46", { up: 2, pad: 4 }],
      [4, "e:บันทึกการแก้ไข", { pad: 4 }],
    ],
  },
  // 7) ย้ายสาขา: ยื่น + อนุมัติ
  {
    name: "doc-relo-form", role: "staff", path: "/my-relocation",
    actions: async (page) => {
      for (const [i, name] of [[1, "สาขาปราสาท"], [2, "สาขาศีขรภูมิ"]]) {
        await page.locator(`[aria-labelledby*='relo-branch-${i}-label']`).first().click()
        await settle(page)
        await page.getByRole("option", { name }).click()
        await settle(page)
      }
      await page.getByPlaceholder("ระบุเหตุผล (ถ้ามี)").first().fill("ย้ายกลับภูมิลำเนาเพื่อดูแลบิดามารดา")
      await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, document.body.scrollHeight) })
    },
    marks: [
      [1, "t:สาขาที่ต้องการ (เลือกได้", { up: 1, pad: 3 }],
      [2, "e:เหตุผล", { up: 1, pad: 3 }],
      [3, "s:form button[type=submit]", { pad: 4 }],
    ],
  },
  {
    name: "doc-relo-approve", role: "manager", path: "/hr/relocation",
    viewport: { width: 1536, height: 800 },
    actions: async (page) => {
      await page.getByRole("button", { name: "อนุมัติ", exact: true }).first().click()
      await settle(page)
      await page.locator("#relo-order-ref").fill("214/2569")
      await page.locator("#relo-comment").fill("อนุมัติ สาขาปลายทางมีอัตรากำลังว่าง")
    },
    marks: [
      [1, "s:[role=dialog] fieldset", { pad: 4 }],
      [2, "s:#relo-move-date", { up: 1, pad: 4 }],
      [3, "s:#relo-comment", { up: 1, pad: 4 }],
      [4, "e:อนุมัติย้ายสาขา", { pad: 4 }],
    ],
  },
  // 8) ไม่อนุมัติ + ผู้ไม่มีสิทธิ์
  {
    name: "doc-relo-deny", role: "manager", path: "/hr/relocation",
    actions: async (page) => {
      await page.getByRole("button", { name: "ไม่อนุมัติ", exact: true }).last().click()
      await settle(page)
      await page.locator("#relo-comment").fill("สาขาปลายทางยังไม่มีอัตราว่าง")
    },
    marks: [
      [1, "s:#relo-comment", { up: 1, pad: 4 }],
      [2, "s:[role=dialog] button|1", { pad: 4 }],
    ],
  },
  {
    name: "doc-relo-readonly", role: "hr", path: "/hr/relocation",
    marks: [
      [1, "s:[role=tablist][aria-label='สถานะคำขอย้ายสาขา']", { pad: 4 }],
      [2, "t:สาขาที่ขอ (ตามลำดับ)|0", { up: 1, pad: 3 }],
      [3, "e:พิมพ์แบบฟอร์มขอย้าย (PDF)|0", { pad: 4 }],
    ],
  },
  // 9) แบบฟอร์ม PDF + ประวัติรายบุคคล
  {
    name: "doc-relo-pdf", role: "hr", path: "/hr/relocation?sub=approved",
    marks: [
      [1, "s:[role=tablist] [role=tab]|1", { pad: 3 }],
      [2, "t:สาขาที่ขอ (ตามลำดับ)|0", { up: 1, pad: 3 }],
      [3, "t:ความเห็นผู้จัดการ:|0", { pad: 3 }],
      [4, "e:พิมพ์แบบฟอร์มขอย้าย (PDF)|0", { pad: 4 }],
    ],
  },
  {
    name: "doc-relo-person", role: "hr", path: "/hr/personnel/42",
    actions: async (page) => { await scrollTo(page.locator("#relocation-panel-title"), 150) },
    marks: [
      [1, "s:#relocation-panel-title", { up: 1, pad: 4 }],
      [2, "s:section[aria-labelledby=relocation-panel-title] table", { pad: 4 }],
    ],
  },
  // 10) สรุปการลาประจำปี
  {
    name: "doc-leave-summary", role: "hr", path: "/hr/dashboard?tab=leave-register",
    actions: pickBranch,
    marks: [
      [1, "s:input[type=number]", { up: 1, pad: 4 }],
      [2, "s:#leave-reg-branch", { up: 1, pad: 4 }],
      [3, "e:สรุปประจำปี", { pad: 4 }],
      [4, "e:Excel สรุปประจำปี", { pad: 4 }],
      [5, "s:table", { pad: 3 }],
    ],
  },
  // 11) ทะเบียนคุมการลา 12 เดือน
  {
    name: "doc-leave-register", role: "hr", path: "/hr/dashboard?tab=leave-register",
    actions: pickBranch,
    marks: [
      [1, "s:input[type=number]", { up: 1, pad: 4 }],
      [2, "s:#leave-reg-branch", { up: 1, pad: 4 }],
      [3, "e:ทะเบียนการลา (รายบุคคล)", { pad: 4 }],
      [4, "e:Excel ทะเบียนการลา", { pad: 4 }],
      [5, "t:ปีงบประมาณ 2569 (", { pad: 3 }],
    ],
  },
  // 12) ประวัติการใช้งาน
  { name: "doc-audit-cert", role: "hr", path: "/hr/dashboard?tab=audit", actions: auditSearch("SALARY_CERT"), clip: { x: 0, y: 0, width: 1536, height: 460 }, marks: [[1, "s:input[aria-label='ค้นหาการกระทำ']", { pad: 4 }], [2, "r:526,176,58,214"], [3, "r:628,176,236,214"], [4, "r:1078,176,222,214"]] },
  { name: "doc-audit-relo", role: "hr", path: "/hr/dashboard?tab=audit", actions: auditSearch("RELO"), clip: { x: 0, y: 0, width: 1536, height: 420 }, marks: [[1, "s:input[aria-label='ค้นหาการกระทำ']", { pad: 4 }], [2, "r:735,176,234,164"]] },
]

export default { routes, shots }
