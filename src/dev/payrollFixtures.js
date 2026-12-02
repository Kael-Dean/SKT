// src/dev/payrollFixtures.js — DEV ONLY (used by ./onboardingMock.js)
// ─────────────────────────────────────────────────────────────────────────────
// ข้อมูลจำลองหน้าเงินเดือน เปิดด้วย ?mockOnboarding=1&mockRole=3&mockPayroll=new
//   new = backend PR #118–#120 · 118 = เฉพาะ #118 · old = backend ปัจจุบัน · off = ปิด
//   นำเข้าไฟล์: ชื่อไฟล์มี "bad" → 422 { message, errors[] } · "text" → 422 detail string · "locked" → 409
// ─────────────────────────────────────────────────────────────────────────────

const FLAG = "mock_payroll"

export function payrollMockMode() {
  const qs = new URLSearchParams(location.search)
  if (qs.has("mockPayroll")) localStorage.setItem(FLAG, qs.get("mockPayroll"))
  const mode = localStorage.getItem(FLAG)
  return ["new", "118", "old"].includes(mode) ? mode : null
}

const PEOPLE = [
  [900000001, "ทดสอบ หนึ่ง", "สำนักงานใหญ่"],
  [900000002, "ทดสอบ สอง", "สำนักงานใหญ่"],
  [900000003, "ทดสอบชื่อยาวมากเป็นพิเศษ นามสกุลสมมติยาวมากสำหรับตรวจการตัดบรรทัด", "สำนักงานใหญ่"],
  [900000004, "ทดสอบ สี่", "สาขาปราสาท"],
  [900000005, "ทดสอบ ห้า", "สาขาปราสาท"],
]

const zero = "0.00"
let keyed = null

function seedRows() {
  return PEOPLE.map(([employee_id, employee_name, branch_name], i) => ({
    employee_id, employee_name, branch_name,
    keyed: i === 3, imported_only: i === 0 || i === 1,
    slf: i === 0 ? "500.00" : zero, coop: i === 1 ? "10000.00" : i === 3 ? "1200.00" : zero,
    club_loan: i === 3 ? "500.00" : zero, other: zero, other_note: null,
    work_guarantee: i === 3 ? "300.00" : zero, bonus: i === 3 ? "125000.00" : zero,
    add_other: i === 3 ? "300.00" : zero, add_other_note: i === 3 ? "ค่าเดินทางไปราชการต่างจังหวัด" : null,
    extra_leave_system: i % 2 === 0 ? "1250.00" : zero, extra_leave_override: i === 3 ? "0.00" : null,
    extra_leave_note: i === 3 ? "ตามมติผู้จัดการ" : null,
  }))
}

const NEW_KEYS = ["work_guarantee", "bonus", "add_other", "add_other_note", "extra_leave_system", "extra_leave_override", "extra_leave_note"]

function externalList(mode) {
  keyed ??= seedRows()
  return keyed.map((r) => {
    const out = { ...r }
    if (mode !== "new") {
      delete out.imported_only
      if (r.imported_only) Object.assign(out, { slf: zero, coop: zero })
    }
    if (mode === "old") NEW_KEYS.forEach((k) => delete out[k])
    return out
  })
}

const PARTS = {
  share: "1000.00", savings: "100.00", savings_interest: zero, emergency_principal: "3000.00", emergency_interest: "150.00",
  ordinary_principal: "3000.00", ordinary_interest: "2750.00", special_principal: zero, special_interest: zero, entry_fee: zero, club: zero,
}

function payout(mode, i = 0) {
  const [user_id, employee_name, branch_name] = PEOPLE[i]
  const base = {
    id: 900 + i, user_id, employee_name, branch_name, month: "2026-11-01", base_salary: "28500.00", position_allowance: "1500.00",
    add_pending: "5000.00", add_holiday_pay: zero, add_back_pay: zero, add_welfare: zero, gross_income: mode === "old" ? "35000.00" : "35300.00",
    income_tax: "450.00", deduct_ss: "875.00", deduct_reserve: "1425.00", deduct_prov: zero, deduct_loan: zero,
    deduct_slf: "500.00", deduct_coop: "10000.00", deduct_club_loan: zero, deduct_other: zero, deduct_other_note: null,
    deduct_extra_leave: zero, deduct_suspension: zero, final_payout: mode === "old" ? "20474.74" : "20474.74", net_payout: "20474.74",
    external_keyed: i === 3,
  }
  if (mode === "old") return base
  return { ...base, add_other: "300.00", add_other_note: "ค่าเดินทาง", deduct_work_guarantee: "300.00", extra_leave_system: "1250.00" }
}

function importPreview(kind, apply) {
  if (kind === "coop") {
    return {
      applied: apply, sheet_name: "หักเงินส่ง สกอ.(รายเดือน)", as_of: "2026-10-31", month: "2026-11-01",
      warnings: ["ไฟล์ระบุ ณ วันที่ 31/10/2569 แต่กำลังนำเข้างวด 11/2569"], file_total: "22000.00", rows_total: "22000.00", written: 2,
      rows: [
        { line: 7, employee_id: 900000002, name_in_file: "นางทดสอบ สอง", employee_name: "ทดสอบ สอง", member_no: "0001", parts: PARTS, total: "10000.00", coop: "10000.00", previous_coop: zero, status: "new" },
        { line: 8, employee_id: 900000004, name_in_file: "นายทดสอบ สี่", employee_name: "ทดสอบ สี่", member_no: "0002", parts: PARTS, total: "10000.00", coop: "10000.00", previous_coop: "1200.00", status: "changed" },
        { line: 9, employee_id: 999999999, name_in_file: "นายไม่มี ในระบบ", employee_name: null, member_no: "9999", parts: { share: "1000.00" }, total: "1000.00", coop: "1000.00", previous_coop: null, status: "no_person" },
        { line: 10, employee_id: 900000005, name_in_file: "นางทดสอบ ห้า", employee_name: "ทดสอบ ห้า", member_no: "0003", parts: { share: "1000.00" }, total: "1000.00", coop: "1000.00", previous_coop: null, status: "no_payout" },
      ],
      removed: [{ employee_id: 900000003, employee_name: PEOPLE[2][1], previous_coop: "800.00" }],
      part_labels: {},
    }
  }
  return {
    applied: apply, month: "2026-11-01", file_month: 11, file_year_be: 2569,
    warnings: ["ทดสอบ สี่: ไฟล์ระบุไม่ได้นำส่งเงิน — หัก 0"], file_total: "2929.00", rows_total: "2929.00", written: 2,
    rows: [
      { line: 6, cid: "0000000000000", name_in_file: "ทดสอบ หนึ่ง", employee_id: 900000001, employee_name: "ทดสอบ หนึ่ง", amount: "500.00", confirmed: "500.00", deduct: "500.00", previous: zero, not_sent: null, status: "new" },
      { line: 7, cid: "0000000000002", name_in_file: "ทดสอบ สี่", employee_id: 900000004, employee_name: "ทดสอบ สี่", amount: "1529.00", confirmed: null, deduct: zero, previous: "1529.00", not_sent: "ไม่ได้นำส่งเงิน / ลาออกจากงาน", status: "changed" },
      { line: 8, cid: "0000000000003", name_in_file: "ทดสอบ ไม่พบ", employee_id: null, employee_name: null, amount: "900.00", confirmed: "900.00", deduct: "900.00", previous: null, not_sent: null, status: "no_person" },
    ],
    cleared: [],
  }
}

/** → [status, body] หรือ null ถ้าไม่ใช่เส้นทางของเงินเดือน */
export function payrollFixture(mode, path, method, u, body, file) {
  const notFound = [404, { detail: "Not Found" }]
  // รายชื่อของช่อง "สร้างเงินเดือนรายคน" — สองคนท้ายยังไม่มีรายการในงวด
  if (path === "/hr/personnel" && method === "GET") {
    const extra = [[900000006, "ทดสอบ หก", "สาขาปราสาท"], [90000000, "ทดสอบ เจ็ด", "สำนักงานใหญ่"]]
    return [200, [...PEOPLE, ...extra].map(([id, name, branch]) => {
      const [first_name, ...last] = name.split(" ")
      return { id, first_name, last_name: last.join(" "), branch_location: branch === "สาขาปราสาท" ? 2 : 1, position_display: "เจ้าหน้าที่ทดสอบ", is_active: true }
    })]
  }
  if (path === "/order/branch/search") return [200, [{ id: 1, branch_name: "สำนักงานใหญ่" }, { id: 2, branch_name: "สาขาปราสาท" }]]
  if (path === "/hr/payroll/generate" && method === "POST") {
    window.__lastGenerate = body // ให้สคริปต์ทดสอบอ่าน payload
    return PEOPLE.some(([id]) => id === body.employee_id) ? [409, { detail: "มีรายการเงินเดือนงวดนี้อยู่แล้ว" }] : [201, {}]
  }
  if (path === "/hr/payroll" && method === "GET") return [200, PEOPLE.map((_, i) => payout(mode, i))]
  if (path === "/hr/payroll/periods") return [200, []]
  if (/^\/hr\/payroll\/periods\/\d+\/\d+$/.test(path)) {
    const missing = externalList("new").filter((r) => !r.keyed).length
    return [200, { status: "draft", status_label: "ร่าง", payouts: PEOPLE.length, total_net: "102373.70", external_missing: missing, negative_net: 0 }]
  }
  if (/^\/hr\/payroll\/external\/\d+\/\d+$/.test(path)) {
    if (method === "PUT") {
      window.__lastExternalPut = body // ให้สคริปต์ทดสอบอ่าน payload
      for (const e of body.entries) {
        const row = externalList("new") && keyed.find((r) => r.employee_id === e.employee_id)
        if (!row) return [422, { detail: "ไม่พบรายการ" }]
        const sent = { ...e }
        delete sent.employee_id
        Object.assign(row, sent, { keyed: true, imported_only: false })
      }
    }
    return [200, externalList(mode)]
  }
  if (/^\/hr\/payroll\/coop\/\d+\/\d+$/.test(path)) {
    return mode === "new" ? [200, [{ employee_id: 900000002, employee_name: PEOPLE[1][1], parts: PARTS, total: "10000.00" }]] : notFound
  }
  const imp = path.match(/^\/hr\/payroll\/import\/(coop|slf)\/\d+\/\d+$/)
  if (imp) {
    if (mode !== "new") return notFound
    if (method !== "POST") return [405, { detail: "Method Not Allowed" }]
    if (/locked/.test(file)) return [409, { detail: "งวดนี้ไม่ใช่ร่างแล้ว — นำเข้าไม่ได้" }]
    if (/bad/.test(file)) return [422, { detail: { message: "ยอดในไฟล์ไม่ตรงกัน — ไม่ได้นำเข้า", errors: ["แถว 7 (900000002): ยอดแยกรวม 10,995.26 ≠ รวมส่ง 10,990.00", "รหัส 900000004 ซ้ำ (แถว 8 และ 12)"] } }]
    if (/text/.test(file)) return [422, { detail: "ไม่พบชีตหักเงินส่ง สกอ.(รายเดือน) ในไฟล์" }]
    return [200, importPreview(imp[1], u.searchParams.get("apply") === "true")]
  }
  if (path === "/hr/payroll/settings") {
    const s = {
      sso_rate_pct: "5.00", sso_wage_floor: "1650.00", sso_wage_ceiling: "17500.00", reserve_rate_pct: "5.00", welfare_fund_rate_pct: "0.25",
      daily_rate_divisor: "fixed", daily_rate_fixed_days: 24, daily_wage: "351.00",
    }
    if (mode !== "old") s.welfare_fund_start = "2027-01-01"
    return [200, method === "PATCH" ? { ...s, ...body } : s]
  }
  if (/^\/hr\/payroll\/days-worked\//.test(path)) return [200, []]
  if (/^\/hr\/employees\/\d+\/payroll$/.test(path)) return [200, PEOPLE.map((_, i) => payout(mode, i))]
  if (path === "/personnel/me/payroll") return [200, [{ id: 900, month: "2026-11-01", gross_income: payout(mode).gross_income, final_payout: "20474.74" }]]
  if (path === "/personnel/me/payroll/history") {
    const p = payout(mode)
    delete p.extra_leave_system
    return [200, [{ ...p, id: 900, month: "2026-11-01", days_worked: null, ...(mode === "new" ? { coop_parts: PARTS, coop_part_labels: null } : {}) }]]
  }
  if (/^\/personnel\/me\/payroll\/\d+$/.test(path)) {
    const p = payout(mode)
    delete p.extra_leave_system
    return [200, mode === "new" ? { ...p, coop_parts: PARTS, coop_part_labels: null } : p]
  }
  if (path === "/personnel/me/financial") {
    return [200, { financial: {
      current_salary: "28500.00", savings_balance: "84210.50", savings_monthly: "1425.00", loans: [],
      ...(mode === "old" ? {} : { work_guarantee_balance: "12600.00" }),
    } }]
  }
  return null
}
