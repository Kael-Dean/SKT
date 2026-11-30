// src/lib/payrollImport.js
// ─────────────────────────────────────────────────────────────────────────────
// นำเข้าไฟล์เข้างวดเงินเดือน — ตรรกะล้วน (ไม่ import อะไร ทดสอบด้วย node ได้)
//   POST /hr/payroll/import/coop/{y}/{m}?apply=false|true  (PR #119, สกอ.)
//   POST /hr/payroll/import/slf/{y}/{m}?apply=false|true   (PR #120, กยศ.)
//   multipart `file` · .xlsx ไม่เกิน 5 MB · เฉพาะงวดร่าง (409) · apply=false = ดูตัวอย่าง ยังไม่บันทึก
// ─────────────────────────────────────────────────────────────────────────────

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024

export const importPath = (kind, { year, month }, apply) => `/hr/payroll/import/${kind}/${year}/${month}?apply=${apply ? "true" : "false"}`

/** ตรวจไฟล์ก่อนอัปโหลด → ข้อความผิดพลาด หรือ "" */
export function importFileError(file) {
  if (!file) return "เลือกไฟล์ก่อน"
  if (!/\.xlsx$/i.test(file.name || "")) return "รับเฉพาะไฟล์ Excel นามสกุล .xlsx"
  if (file.size > IMPORT_MAX_BYTES) return "ไฟล์ใหญ่เกิน 5 MB"
  if (file.size === 0) return "ไฟล์ว่างเปล่า"
  return ""
}

/** error จาก apiAuth → { message, errors[] } · 422 detail เป็นได้ทั้ง string และ { message, errors[] } */
export function importErrorFrom(err) {
  const detail = err?.data?.detail
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    return {
      message: detail.message || err?.message || "นำเข้าไม่สำเร็จ",
      errors: Array.isArray(detail.errors) ? detail.errors.map(String) : [],
    }
  }
  if (err?.status === 413) return { message: typeof detail === "string" ? detail : "ไฟล์ใหญ่เกิน 5 MB", errors: [] }
  return { message: err?.message || "นำเข้าไม่สำเร็จ", errors: [] }
}

export const IMPORT_STATUS = {
  new: { label: "ใหม่", tone: "info" },
  changed: { label: "เปลี่ยนยอด", tone: "pending" },
  same: { label: "เท่าเดิม", tone: "neutral" },
  no_person: { label: "ไม่พบเจ้าหน้าที่", tone: "danger" },
  no_payout: { label: "ยังไม่มีเงินเดือน", tone: "danger" },
}

/** แถวที่ไม่ถูกบันทึก */
export const isSkippedRow = (r) => r?.status === "no_person" || r?.status === "no_payout"

/** แถวที่ต้องแก้ขึ้นก่อน แล้วแถวที่มีหมายเหตุไม่ได้นำส่ง ที่เหลือตามลำดับในไฟล์ */
export function sortImportRows(rows) {
  const rank = (r) => (isSkippedRow(r) ? 0 : r?.not_sent ? 1 : 2)
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => rank(a) - rank(b) || (a.line ?? 0) - (b.line ?? 0))
}

/** กด "ยืนยันนำเข้า" แล้วมีผลอะไรไหม (backend สกอ. ส่ง removed · กยศ. ส่ง cleared) */
export const importHasEffect = (res) => !!res && ((res.written ?? 0) > 0 || (res.removed ?? res.cleared ?? []).length > 0)
