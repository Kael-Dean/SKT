// src/lib/payrollExclusions.js
// นำคนออกจากงวดเงินเดือน (api-handoff section51A1, 2026-12-03) — เรียกได้เฉพาะ payroll.generate (HR) · อ่านต้อง payroll.view / generate
//   ไม่จ่ายเดือนนี้ (skip): คนจริงที่เดือนนี้ไม่ได้รับเงินเดือน เช่นขาดงานต่อเนื่อง — ต้องมีเหตุผล · เฉพาะงวดร่าง
//   ไม่อยู่ในระบบเงินเดือน (off-roster): บัญชีที่ไม่ใช่เจ้าหน้าที่ เช่น mmt ("รหัส 20") — ไม่ปรากฏในเงินเดือนทุกเดือน
import { apiAuth } from "./api"

export const EMPTY_EXCLUSIONS = Object.freeze({ skipped: [], off_roster: [] })

export const exclusionsPath = ({ year, month }) => `/hr/payroll/exclusions/${year}/${month}`

export async function loadExclusions(ym) {
  const d = await apiAuth(exclusionsPath(ym))
  return {
    skipped: Array.isArray(d?.skipped) ? d.skipped : [],
    off_roster: Array.isArray(d?.off_roster) ? d.off_roster : [],
  }
}

/** → { payout_deleted, warnings[] } — warnings คือรายการหักที่เดือนนี้จะไม่ถูกหัก (HR ต้องเก็บทางอื่น) */
export const skipEmployee = ({ year, month }, employeeId, reason) =>
  apiAuth(`/hr/payroll/skips/${year}/${month}`, { method: "POST", body: { employee_id: Number(employeeId), reason } })

/** ยกเลิกการข้าม (ไม่สร้างเงินเดือนให้ — ต้องกดสร้างเงินเดือนของคนนั้นต่อ) */
export const undoSkip = ({ year, month }, employeeId) =>
  apiAuth(`/hr/payroll/skips/${year}/${month}/${employeeId}`, { method: "DELETE" })

/** → { deleted_draft_payouts: ["YYYY-MM-01", …] } */
export const markOffRoster = (employeeId, reason) =>
  apiAuth(`/hr/payroll/off-roster/${employeeId}`, { method: "PUT", body: { reason } })

export const undoOffRoster = (employeeId) => apiAuth(`/hr/payroll/off-roster/${employeeId}`, { method: "DELETE" })

/** ชื่อที่แสดง: employee_name → ไม่มีใช้ "รหัส N" */
export const exclusionName = (r) => r?.employee_name || `รหัส ${r?.employee_id}`
