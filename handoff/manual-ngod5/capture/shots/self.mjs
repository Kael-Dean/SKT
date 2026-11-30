// หมวดบริการตนเอง (UAT-SS-01..13) — ข้อมูลทั้งหมดเป็นข้อมูลสมมติ
import { BRANCHES } from "../common.mjs"
import { PERMISSION_MATRIX } from "../../../../src/lib/rbacMatrix.js"

const money = (n) => Math.round(n * 100) / 100

const ME = {
  id: 42, user_id: 42, username: "somchai", email: "somchai.j@example.com", account_status: "registered",
  first_name: "สมชาย", last_name: "ใจดี", role_id: 5, position: 12, branch_location: 3,
  tenure: { text: "6 ปี 7 เดือน", years: 6, months: 7 },
  personnel_info: {
    hired: "2020-04-01", cid: "0000000000000", birthday: "1990-05-01", gender: "ชาย", m_status: "สมรส", children_number: 1,
    p_number: "080-000-0000", e_contact: "080-000-0001", bank_no: "000-0-00000-0", age: 36,
  },
  address: { h_address: "99", mhoo: "4", sub_district: "ต.ตาอ็อง", district: "อ.เมืองสุรินทร์", province: "จ.สุรินทร์", postal_code: "32000" },
  education: [{ id: 5, ed_level: "ปริญญาตรี", inst_name: "มหาวิทยาลัยราชภัฏสุรินทร์", from_date: "2008-06-01", to_date: "2012-03-31" }],
  work_experiences: [], criminal_records: [],
}

const LEAVE_TYPES = [
  { id: 1, type: "ลาป่วย", display_name: null, days: 30, max_days: 30, is_active: true },
  { id: 2, type: "ลากิจส่วนตัว", display_name: null, days: 10, max_days: 10, is_active: true },
  { id: 3, type: "ลาพักผ่อน", display_name: null, days: 10, max_days: 10, is_active: true },
  { id: 4, type: "ลาคลอดบุตร", display_name: null, days: 60, max_days: 60, is_active: true, code: "maternity" },
  { id: 5, type: "ลาอุปสมบท", display_name: null, days: 15, max_days: 15, is_active: true },
]
const bal = (id, name, quota, used) => ({ leave_type_id: id, leave_type_name: name, quota, used, remaining: Math.max(0, quota - used) })
const LEAVE_BALANCE = [bal(1, "ลาป่วย", 30, 3), bal(2, "ลากิจส่วนตัว", 10, 1), bal(3, "ลาพักผ่อน", 10, 4), bal(4, "ลาคลอดบุตร", 60, 0), bal(5, "ลาอุปสมบท", 15, 0)]
const yearItems = (a, b, c) => [
  { leave_type_id: 1, leave_type_name: "ลาป่วย", days: a },
  { leave_type_id: 2, leave_type_name: "ลากิจส่วนตัว", days: b },
  { leave_type_id: 3, leave_type_name: "ลาพักผ่อน", days: c },
]
const LEAVE_HISTORY_YEARS = [
  { fiscal_year: 2569, total_days: 8, source: "system", position: "เจ้าหน้าที่การตลาด", items: yearItems(3, 1, 4) },
  { fiscal_year: 2568, total_days: 11, source: "system", position: "เจ้าหน้าที่การตลาด", items: yearItems(2, 2, 7) },
  { fiscal_year: 2567, total_days: 9, source: "register", position: "เจ้าหน้าที่การตลาด", items: yearItems(3, 1, 5) },
]

const leaveRow = (o) => ({
  from_time: null, to_time: null, justification: null, justification_note: null, check_role: null,
  address_during_leave: "99 หมู่ 4 ต.ตาอ็อง อ.เมืองสุรินทร์", contact_during_leave: "080-000-0000", ...o,
})
const LEAVES = [
  leaveRow({ id: 318, leave_type_name: "ลาพักผ่อน", status: "pending", stage: "pending_branch_head", from_date: "2026-12-21", to_date: "2026-12-22", total_days: 2, comment: "พาครอบครัวกลับภูมิลำเนา" }),
  leaveRow({ id: 311, leave_type_name: "ลากิจส่วนตัว", status: "approved", stage: "approved", can_cancel: false, from_date: "2026-11-12", to_date: "2026-11-12", total_days: 1, comment: "ติดต่อราชการที่อำเภอ" }),
  leaveRow({ id: 302, leave_type_name: "ลาป่วย", status: "cancelled", stage: "cancelled", can_cancel: false, from_date: "2026-10-05", to_date: "2026-10-05", total_days: 1, comment: "ไข้หวัด", address_during_leave: "", cancelled_by_name: "นายสมชาย ใจดี", cancelled_at: "2026-10-04T02:30:00", cancel_reason: "อาการดีขึ้น มาทำงานได้ตามปกติ" }),
  leaveRow({ id: 287, leave_type_name: "ลาพักผ่อน", status: "approved", stage: "approved", can_cancel: false, from_date: "2026-08-17", to_date: "2026-08-20", total_days: 4, comment: "พักผ่อนประจำปี" }),
  leaveRow({ id: 264, leave_type_name: "ลาป่วย", status: "approved", stage: "approved", can_cancel: false, from_date: "2026-06-08", to_date: "2026-06-10", total_days: 3, comment: "ไข้หวัดใหญ่" }),
]

const HISTORY = {
  position: [
    { id: 3, promotion_date: "2026-06-01", new_position_title: "หัวหน้าฝ่ายการตลาด", is_acting: true, order_reference: "คำสั่งที่ 45/2569" },
    { id: 2, promotion_date: "2023-04-01", new_position_title: "เจ้าหน้าที่การตลาด", is_acting: false, order_reference: "คำสั่งที่ 12/2566" },
    { id: 1, promotion_date: "2020-04-01", new_position_title: "พนักงานการตลาด", is_acting: false, order_reference: "คำสั่งที่ 08/2563" },
  ],
  salary: [
    { fiscal_year: 2568, steps: 1, level_from: 11, level_to: 12, source: "system", note: "เลื่อนขั้นประจำปี (KPI)", position: "เจ้าหน้าที่การตลาด" },
    { fiscal_year: 2567, steps: 0.5, level_from: 10.5, level_to: 11, source: "system", note: "เลื่อนขั้นประจำปี (KPI)", position: "เจ้าหน้าที่การตลาด" },
    { fiscal_year: 2566, steps: 1, source: "register", position: "เจ้าหน้าที่การตลาด" },
    { fiscal_year: 2565, steps: 0.5, source: "register", position: "พนักงานการตลาด" },
  ],
}

// สัญญาเงินกู้: 60,000 บาท 24 งวด ดอกเบี้ย 5% ต่อปี ชำระแล้ว 6 งวด (พ.ค.–ต.ค. 2569)
const monthEnd = (i) => { const d = new Date(Date.UTC(2026, 5 + i, 0)); return d.toISOString().slice(0, 10) }
const SCHEDULE = Array.from({ length: 24 }, (_, i) => {
  const before = 60000 - 2500 * i
  const interest = money((before * 0.05) / 12)
  return { instalment_no: i + 1, due_date: monthEnd(i), principal: 2500, interest, installment_amount: money(2500 + interest), remaining_balance: before - 2500, paid: i < 6, paid_on: i < 6 ? monthEnd(i) : null }
})
const LOANS = [
  { id: 655, purpose_code: "housing", loan_amount: 40000, amount: 40000, repayment_months: 20, monthly_principal: 2000, created_at: "2026-11-24T03:00:00", status: "pending", guarantor_1_name: "นางสาววิภา แสงทอง", guarantor_2_name: "นายธนา มั่นคง" },
  { id: 601, purpose_code: "education", loan_amount: 60000, amount: 60000, repayment_months: 24, monthly_principal: 2500, disbursed_on: "2026-04-20", status: "active", guarantor_1_name: "นายประเสริฐ ดีงาม", guarantor_2_name: "นางอำไพ ศรีสุข" },
]

// สลิป พ.ค.–ต.ค. 2569
const SLIPS = [10, 9, 8, 7, 6, 5].map((m) => {
  const loan = SCHEDULE[m - 5].installment_amount
  const holiday = m === 9 ? 1200 : 0
  const gross = 18500 + 1500 + holiday
  const ded = money(250 + 925 + 875 + loan)
  return { id: 7000 + m, month: `2026-${String(m).padStart(2, "0")}-01`, base_salary: 18500, position_allowance: 1500, add_holiday_pay: holiday, income_tax: 250, deduct_reserve: 925, deduct_ss: 875, deduct_loan: loan, gross_income: gross, total_deductions: ded, final_payout: money(gross - ded), days_worked: null }
})

const FINANCIAL = {
  financial: {
    current_salary: 18500, updated_at: "2026-10-31T09:00:00",
    savings_balance: 48250, savings_monthly: 925,
    savings: {
      as_of: "2026-10-31", deposits_this_fy: 6475,
      recent: [
        { txn_date: "2026-10-30", kind: "deposit", amount: 925, balance_after: 48250 },
        { txn_date: "2026-09-30", kind: "deposit", amount: 925, balance_after: 47325 },
        { txn_date: "2026-08-31", kind: "deposit", amount: 925, balance_after: 46400 },
      ],
    },
    loans: [{
      loan_id: 601, contract_no: "601", disbursed_on: "2026-04-20", outstanding: 45000, amount: 60000, repaid: 15000,
      instalments_total: 24, instalments_paid: 6, monthly_principal: 2500,
      next_instalment: { due_date: SCHEDULE[6].due_date, interest: SCHEDULE[6].interest, installment: SCHEDULE[6].installment_amount },
      paid_history: SCHEDULE.slice(0, 6).reverse().map((r) => ({ ...r, installment: r.installment_amount })),
    }],
  },
  leave_quota: { year: 2569, annual_leave: 10, annual_leave_carried_over: 2, sick_leave: 30, business_leave: 10 },
}

const ISSUE_FIELDS = [
  { category: "personal", category_label: "ข้อมูลส่วนบุคคล", fields: [{ field: "p_number", label: "เบอร์โทรศัพท์", input_type: "text" }, { field: "bank_no", label: "เลขบัญชีธนาคาร", input_type: "text" }] },
  { category: "address", category_label: "ที่อยู่", fields: [{ field: "h_address", label: "บ้านเลขที่", input_type: "text" }] },
]
const ISSUES = [
  { id: 93, category: "personal", category_label: "ข้อมูลส่วนบุคคล", field_name: "p_number", field_label: "เบอร์โทรศัพท์", correct_value: "080-000-0002", status: "pending", created_at: "2026-11-26T03:00:00", attachments: [] },
  { id: 81, category: "address", category_label: "ที่อยู่", field_name: "h_address", field_label: "บ้านเลขที่", old_value: "9", correct_value: "99", status: "resolved", created_at: "2026-10-14T03:00:00", attachments: [] },
  { id: 74, category: "personal", category_label: "ข้อมูลส่วนบุคคล", field_name: "bank_no", field_label: "เลขบัญชีธนาคาร", correct_value: "000-0-00000-9", status: "rejected", hr_comment: "เลขบัญชีไม่ตรงกับสำเนาสมุดบัญชี กรุณาแนบเอกสารใหม่", created_at: "2026-09-08T03:00:00", attachments: [] },
]

const RELOCATIONS = [
  { id: 33, branch_pref_1: 5, branch_pref_2: 7, status: "pending_manager", created_at: "2026-11-25T03:00:00", reason: "ย้ายกลับไปดูแลครอบครัว" },
  { id: 21, branch_pref_1: 3, branch_pref_2: 8, status: "approved", created_at: "2025-02-10T03:00:00", effective_date: "2025-04-01", reason: "ใกล้ที่พักอาศัย" },
  { id: 12, branch_pref_1: 9, branch_pref_2: 5, status: "denied", created_at: "2023-08-18T03:00:00", reason: "ดูแลบิดามารดา", hr_comment: "สาขาที่ขอยังไม่มีอัตราว่าง" },
]

const auditRow = (id, time, action) => ({ id, date_time: time, user_id: 42, action, comment: JSON.stringify({ status_code: 200, duration_ms: 60 + id * 7, query: {} }) })

const ok = (path, body, method) => ({ path, body, ...(method ? { method } : {}) })

const routes = [
  ok("/personnel/me", ME),
  ok("/personnel/me/position", { position_display: "เจ้าหน้าที่การตลาด สาขาเมืองสุรินทร์" }),
  ok("/personnel/me/branches", { home_branch: BRANCHES[1], extra_branches: [BRANCHES[2]] }),
  ok("/auth/my-branches", [BRANCHES[1], BRANCHES[2]]),
  ok("/personnel/me/form-defaults", { display_name: "นายสมชาย ใจดี", position_title: "เจ้าหน้าที่การตลาด", branch_name: "สาขาเมืองสุรินทร์", department_name: "ฝ่ายการตลาด" }),
  ok("/personnel/me/notifications", []),
  ok("/personnel/me/financial", FINANCIAL),
  ok("/personnel/me/deductions", { tax: 250, reserve: 925, tax_source_label: "ตามคำขอที่อนุมัติ", reserve_source_label: "ตามคำขอที่อนุมัติ", reserve_minimum: 555, pending_request_id: null }),
  ok("/personnel/me/deduction-requests", [{ id: 14, status: "approved", status_label: "อนุมัติแล้ว", created_at: "2026-03-10T03:00:00", current_tax: 200, new_tax: 250, current_reserve: 740, new_reserve: 925, decided_by_name: "นางสาวกนกวรรณ ทองมา", decided_at: "2026-03-12T03:00:00" }]),
  { path: "/personnel/me/gratuity", status: 404, body: { detail: "Not Found" } },
  ok("/personnel/me/salary-history", [
    { id: 3, old_level: 11, new_level: 12, effective_date: "2026-04-01", reason: "kpi_award" },
    { id: 2, old_level: 10.5, new_level: 11, effective_date: "2025-04-01", reason: "kpi_award" },
  ]),
  ok("/personnel/me/payroll", SLIPS),
  { path: /^\/personnel\/me\/payroll\/(\d+)$/, body: ({ match }) => SLIPS.find((s) => s.id === Number(match[1])) },
  ok("/hr/leave-types", LEAVE_TYPES),
  ok("/personnel/me/leave-balance", LEAVE_BALANCE),
  ok("/personnel/me/leave-history", LEAVE_HISTORY_YEARS),
  ok("/personnel/me/leaves", LEAVES),
  ok("/personnel/me/leave-defaults", { address_during_leave: "99 หมู่ 4 ต.ตาอ็อง อ.เมืองสุรินทร์ จ.สุรินทร์ 32000", contact_during_leave: "080-000-0000" }),
  ok("/personnel/me/position-history", HISTORY.position),
  ok("/personnel/me/salary-steps", HISTORY.salary),
  ok("/personnel/me/relocation-history", [{ id: 1, date: "2025-04-01", from_branch_name: "สาขาปราสาท", to_branch_name: "สาขาเมืองสุรินทร์", order_reference: "คำสั่งที่ 19/2568" }]),
  ok("/personnel/me/relocations", RELOCATIONS),
  ok("/personnel/me/issues", ISSUES),
  ok("/personnel/me/report-issue/fields", ISSUE_FIELDS),
  ok("/personnel/me/loans", LOANS),
  { path: /^\/personnel\/me\/loans\/601\/schedule$/, body: SCHEDULE },
  ok("/personnel/me/loans/eligibility", { max_amount: 148000, service_months: 79, service_cap: 200000, income_cap: 148000, salary: 18500, multiple: 8, latest_net_pay: SLIPS[0].final_payout, retirement_date: "2050-09-30", warnings: [] }),
  ok("/personnel/me/kpi", [{ fiscal_year: 2568, composite_score: 86.5, status: "approved" }, { fiscal_year: 2567, composite_score: 79, status: "approved" }]),
  {
    path: "/personnel/me/kpi/result",
    body: ({ query }) => {
      const fy = Number(query.get("fiscal_year"))
      return {
        fiscal_year: fy, window_start: `${fy - 542}-03-01`, window_end: `${fy - 542}-03-31`, status: "approved", self_assessment: null,
        result: { composite_score: 86.5, grade: "good", grade_label: "ดี", step_awarded: 1, step_immediate: 1, step_pending: 0, eligible: true, level_before: 11, level_after: 12 },
      }
    },
  },
  ok("/hr/kpi/form-items", { items: [{ item: "i1", label: "ปริมาณงาน", max: 10 }], groups: [] }),
  ok("/hr/audit-log", {
    total: 3, page: 1, page_size: 50,
    data: [
      auditRow(3, "2026-11-26T03:21:00", "POST /personnel/me/report-issue"),
      auditRow(2, "2026-11-25T07:05:00", "PUT /personnel/me/relocation"),
      auditRow(1, "2026-11-24T02:14:00", "PUT /personnel/me/leaves"),
    ],
  }),
]

// ───────────────────────── ภาพ ─────────────────────────
const click = (page, role, name, nth = 0) => page.getByRole(role, { name }).nth(nth).click()
const toTop = (page, sel, gap = 80) => page.evaluate(([s, g]) => {
  const all = [...document.querySelectorAll("h1,h2,h3,p,button")]
  const el = s.startsWith("#") ? document.querySelector(s) : all.find((e) => e.textContent.trim().startsWith(s))
  window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - g)
}, [sel, gap])

const vp = (height) => ({ width: 1536, height })
const pick = async (p, trigger, option) => { await p.locator(trigger).first().click(); await p.getByRole("option", { name: option }).first().click() }
const pickDay = async (p, nth, day) => {
  await p.getByRole("button", { name: /^เลือกวันที่/ }).nth(nth).click()
  const target = p.getByRole("button", { name: day + " ธันวาคม 2569", exact: true })
  if (!(await target.isVisible().catch(() => false))) await p.getByRole("button", { name: "เดือนถัดไป" }).click()
  await target.click()
}

const shots = [
  {
    name: "self-profile", role: "staff", path: "/my-profile", viewport: vp(880),
    marks: [[1, "s:[data-tour=report-issue]"], [2, "e:สมชาย ใจดี|0", { up: 1 }], [3, "r:44,496,694,70", { pad: 2 }], [4, "e:สาขาที่เข้าถึงได้", { up: 1, pad: 2 }], [5, "e:ประวัติการศึกษา", { up: 1, pad: 2 }]],
  },
  {
    name: "self-profile-address", role: "staff", path: "/my-profile", viewport: vp(730),
    actions: (p) => toTop(p, "ข้อมูลส่วนบุคคล", 130),
    marks: [[1, "e:ข้อมูลส่วนบุคคล", { up: 1, pad: 2 }], [2, "e:ที่อยู่", { up: 1, pad: 2 }], [3, "e:ข้อมูลทางการเงิน", { up: 1, pad: 2 }]],
  },
  {
    name: "self-financial", role: "staff", path: "/my-financial", viewport: vp(580),
    marks: [[1, "s:ul[aria-label='เดือนที่มีสลิป']", { pad: 3 }], [2, "r:348,232,560,80", { pad: 3 }], [3, "r:932,232,560,146", { pad: 3 }], [4, "r:364,478,1112,20", { pad: 5 }], [5, "t:ดาวน์โหลดสลิป PDF", { pad: 4 }]],
  },
  {
    name: "self-financial-onfile", role: "staff", path: "/my-financial", viewport: vp(1050),
    actions: (p) => toTop(p, "#my-deductions", 88),
    marks: [[1, "r:46,194,1444,90", { pad: 2 }], [2, "t:ขอเปลี่ยนยอด"], [3, "s:section[aria-label='เงินสะสม']"], [4, "s:section[aria-label='เงินกู้กองทุนสงเคราะห์']"], [5, "t:แจ้งแก้ไขที่หน้าข้อมูลส่วนตัว", { pad: 3, side: "tr" }]],
  },
  {
    name: "self-leave-form", role: "staff", path: "/leave-request", viewport: vp(730),
    actions: async (p) => {
      await p.getByText("ลาพักผ่อน", { exact: true }).first().click()
      await p.getByPlaceholder("อธิบายเหตุผลการลา").fill("พักผ่อนกับครอบครัว")
      await pickDay(p, 1, 14)
      await pickDay(p, 2, 15)
      await toTop(p, "ประเภทการลา", 100)
    },
    marks: [[1, "r:44,128,1448,104", { pad: 4 }], [2, "s:textarea|0"], [3, "r:44,454,1448,58", { pad: 3 }], [4, "r:44,530,1448,56", { pad: 3 }], [5, "e:รวมระยะเวลาลาทั้งหมด", { up: 2, pad: 3 }]],
  },
  {
    name: "self-leave-submit", role: "staff", path: "/leave-request", viewport: vp(730),
    actions: (p) => p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)),
    marks: [[1, "s:textarea|1", { pad: 3 }], [2, "s:input[type=tel], input[inputmode=tel], textarea + * input|0", { pad: 3 }]],
  },
  {
    name: "self-leave-balance", role: "staff", path: "/my-profile", viewport: vp(730), actions: (p) => toTop(p, "ทะเบียนการลา", 100),
    clip: { x: 0, y: 72, width: 1536, height: 405 },
    marks: [[1, "e:ลาแล้วทั้งปี", { up: 2, pad: 4 }], [2, "r:47,246,172,194", { pad: 2 }], [3, "r:497,214,74,224", { pad: 2, side: "tr" }]],
  },
  {
    name: "self-leave-history", role: "staff", path: "/leave-request", viewport: vp(800), actions: (p) => click(p, "button", "ประวัติใบลา"),
    clip: { x: 0, y: 72, width: 1536, height: 715 },
    marks: [[1, "e:ประวัติใบลา", { pad: 2 }], [2, "e:รอดำเนินการ", { pad: 4 }], [3, "e:ยกเลิกใบลา", { pad: 3, side: "t" }], [4, "e:PDF|1", { pad: 4 }], [5, "e:ยกเลิกแล้ว|0", { pad: 4 }]],
  },
  { name: "self-password-menu", role: "staff", path: "/my-profile", viewport: vp(730), clip: { x: 0, y: 270, width: 1536, height: 460 }, marks: [[1, "s:a[href$='/change-password']", { pad: 5 }]] },
  {
    name: "self-password-form", role: "staff", path: "/change-password",
    actions: async (p) => { const i = p.locator("input"); await i.nth(0).fill("xxxxxxxxxx"); await i.nth(1).fill("yyyyyyyyyyyy"); await i.nth(2).fill("yyyyyyyyyyyy") },
    marks: [[1, "s:input|0", { pad: 4 }], [2, "s:input|1", { pad: 4 }], [3, "s:input|2", { pad: 4 }], [4, "e:บันทึกรหัสผ่านใหม่", { pad: 4 }]],
  },
  {
    name: "self-relocation-form", role: "staff", path: "/my-relocation",
    actions: async (p) => {
      await pick(p, "[aria-labelledby*=relo-branch-1-label]", "สาขาปราสาท")
      await pick(p, "[aria-labelledby*=relo-branch-2-label]", "สาขาศีขรภูมิ")
      await p.getByPlaceholder("ระบุเหตุผล (ถ้ามี)").first().fill("ย้ายกลับไปดูแลครอบครัว")
    },
    marks: [[1, "e:ยื่นคำขอ", { pad: 2 }], [2, "s:[aria-labelledby*=relo-branch-1-label]", { pad: 3 }], [3, "s:[aria-labelledby*=relo-branch-2-label]", { pad: 3 }], [4, "s:input[placeholder='ระบุเหตุผล (ถ้ามี)']|0", { pad: 4 }], [5, "e:ยื่นคำขอย้ายสาขา", { pad: 3 }]],
  },
  {
    name: "self-relocation-history", role: "staff", path: "/my-relocation", actions: (p) => click(p, "button", "ประวัติ"),
    clip: { x: 0, y: 72, width: 1536, height: 658 },
    marks: [[1, "e:ประวัติ", { pad: 2 }], [2, "e:รอผู้จัดการพิจารณา", { pad: 3 }], [3, "e:อนุมัติแล้ว", { pad: 3 }], [4, "e:ไม่อนุมัติ", { pad: 3 }], [5, "t:สาขาอันดับ 2:", { pad: 3 }]],
  },
  {
    name: "self-correction-form", role: "staff", path: "/my-profile", viewport: vp(860),
    actions: async (p) => {
      await click(p, "button", "แจ้งแก้ไขข้อมูล")
      await pick(p, "#report-category", "ข้อมูลส่วนบุคคล")
      await pick(p, "#report-field", "เบอร์โทรศัพท์")
      await p.locator("#report-current").fill("080-000-0000")
      await p.locator("#report-correct").fill("080-000-0002")
      await p.locator("#report-desc").fill("เปลี่ยนเบอร์โทรศัพท์ใหม่")
    },
    marks: [[1, "s:#report-category", { pad: 3 }], [2, "s:#report-field", { pad: 3 }], [3, "r:537,342,462,129", { pad: 3 }], [4, "t:เลือกไฟล์หรือถ่ายรูป", { up: 2, pad: 3 }], [5, "e:ส่งคำร้อง", { pad: 3 }]],
  },
  {
    name: "self-correction-list", role: "staff", path: "/my-profile", actions: (p) => toTop(p, "คำร้องแจ้งแก้ไขข้อมูลของฉัน"),
    clip: { x: 0, y: 362, width: 1536, height: 280 },
    marks: [[1, "e:รอพิจารณา", { pad: 3 }], [2, "e:แก้ไขแล้ว", { pad: 3 }], [3, "e:ไม่อนุมัติ", { pad: 3 }], [4, "t:เหตุผล:", { pad: 3 }]],
  },
  {
    name: "self-history-position", role: "staff", path: "/my-profile", viewport: vp(440), actions: (p) => toTop(p, "#emp-history-h", 100),
    marks: [[1, "s:[role=tablist]", { pad: 3 }], [2, "e:รักษาการ", { pad: 3 }], [3, "e:1 มิ.ย. 2569..1 เม.ย. 2563", { pad: 4 }]],
  },
  {
    name: "self-history-salary", role: "staff", path: "/my-profile", viewport: vp(500),
    actions: async (p) => { await click(p, "tab", "ขั้นเงินเดือน"); await toTop(p, "#emp-history-h", 100) },
    marks: [[1, "e:ขั้นเงินเดือน", { pad: 2 }], [2, "t:เลื่อนขั้นประจำปี (KPI)|0", { pad: 3 }], [3, "e:จากทะเบียนเดิม|0", { pad: 3 }]],
  },
  {
    name: "self-payslip", role: "staff", path: "/my-payslips", viewport: vp(730), actions: (p) => p.getByRole("button", { name: /กันยายน 2569/ }).click(),
    marks: [[1, "s:ul[aria-label='เดือนที่มีสลิป']", { pad: 3 }], [2, "r:348,213,560,115", { pad: 2 }], [3, "r:932,213,560,148", { pad: 2 }], [4, "r:364,459,1112,20", { pad: 4 }], [5, "t:ดาวน์โหลดสลิป PDF", { pad: 4 }]],
  },
  {
    name: "self-loan", role: "staff", path: "/loan-request", viewport: vp(960),
    actions: async (p) => { await p.getByText("ประวัติคำขอ", { exact: true }).click(); await p.getByRole("button", { name: /ตารางผ่อน/ }).click() },
    marks: [[1, "e:รอหัวหน้าแผนกการเงินตรวจสอบ", { pad: 3 }], [2, "e:กำลังผ่อนชำระ", { pad: 3 }], [3, "e:ซ่อนตารางผ่อน", { pad: 3 }], [4, "t:ชำระแล้ว 6", { pad: 3 }], [5, "r:42,569,1452,229", { pad: 2 }], [6, "r:42,810,1452,113", { pad: 2 }]],
  },
  {
    name: "self-kpi", role: "staff", path: "/my-kpi", clip: { x: 0, y: 72, width: 1536, height: 560 },
    marks: [[1, "s:button[aria-haspopup=listbox]|0", { pad: 3 }], [2, "e:ช่วงประเมิน", { up: 1, pad: 3 }], [3, "e:คะแนนรวม", { up: 1 }], [4, "e:ระดับผล", { up: 1 }], [5, "r:66,406,1404,72", { pad: 3 }]],
  },
  {
    name: "self-access-denied", role: "staff", path: "/hr/dashboard", viewport: vp(730),
    actions: (p) => p.locator("header button").first().click(),
    marks: [[1, "e:ไม่มีสิทธิ์เข้าหน้านี้", { up: 2, pad: 3 }], [2, "r:20,100,264,442", { pad: 3 }]],
  },
  { name: "self-audit", role: "hr", path: "/hr/dashboard?tab=audit", clip: { x: 0, y: 185, width: 1536, height: 385 }, marks: [[1, "r:367,222,130,26", { pad: 3, side: "l" }], [2, "e:26/11/69 10:21..24/11/69 09:14", { pad: 5 }], [3, "e:42|0..42|2", { pad: 8 }], [4, "e:POST /personnel/me/report-issue..PUT /personnel/me/leaves", { pad: 8 }]] },
]

// พนักงานใช้สิทธิ์แบบ RBAC ของตำแหน่ง 131 (เจ้าหน้าที่การตลาด) ตามตารางสิทธิ์ในระบบ
const STAFF_PERMS = {
  path: "/auth/me/permissions",
  body: { role_id: 131, role_name: "เจ้าหน้าที่การตลาด", scope: "own_branch", senior: false, permissions: Object.entries(PERMISSION_MATRIX).filter(([, m]) => m.roles.includes(131)).map(([c]) => c) },
}
for (const s of shots) if (s.role === "staff") s.routes = [STAFF_PERMS, ...(s.routes || [])]

export default { routes, shots }
