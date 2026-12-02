// src/lib/overtime.js
// ขออนุมัติทำงานล่วงเวลา (OT) — ป้ายชื่อ + ตัวช่วยเวลา + เรียก API
// Spec: api-handoff 2026-11-17 (um_backend feat/overtime-request). เซิร์ฟเวอร์เป็นผู้ตัดสินกฎทุกข้อ —
// ตัวช่วยในไฟล์นี้มีไว้แสดงคำใบ้/ปิดปุ่มล่วงหน้าเท่านั้น
import { apiAuth } from "./api"

export const OT_TYPE_LABEL = {
  after_hours: "นอกเวลา",
  holiday: "วันหยุด",
  special: "งานพิเศษ",
}
export const OT_TYPE_OPTIONS = Object.entries(OT_TYPE_LABEL).map(([value, label]) => ({ value, label }))
export const OT_TYPE_HINT = {
  after_hours: "วันทำงานปกติ แต่อยู่นอกเวลาทำงาน",
  holiday: "เสาร์-อาทิตย์ หรือวันหยุดตามปฏิทิน",
  special: "งานพิเศษ วันและเวลาใดก็ได้",
}

export const OT_PLAN_LABEL = { planned: "ตามแผน", adjusted: "ปรับแผน" }
export const OT_PLAN_OPTIONS = Object.entries(OT_PLAN_LABEL).map(([value, label]) => ({ value, label }))

export const OT_TARGET_LABEL = { true: "ตามเป้า", false: "ไม่ตามเป้า" }

export const OT_STEP_LABEL = {
  OT_SUBMIT: "ยื่นคำขอ",
  OT_APPROVE: "อนุมัติ",
  OT_REJECT: "ไม่อนุมัติ",
  OT_CANCEL: "ยกเลิก",
  OT_RESULT: "รายงานผล",
}

// ─── เวลา ───────────────────────────────────────────────────────────────────
/** "HH:MM[:SS]" → นาทีนับจากเที่ยงคืน (null ถ้าไม่ถูกรูปแบบ) */
export function toMin(t) {
  if (typeof t !== "string" || t.length < 4) return null
  const [h, m] = t.split(":").map(Number)
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
}

/** นาทีนับจากเที่ยงคืน → "HH:MM" (วนข้ามวันได้) */
export function minToHHMM(min) {
  const v = ((min % 1440) + 1440) % 1440
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`
}

/** end < start = ข้ามวัน (17:00 → 01:00 = 8 ชม.). null ถ้าเวลาไม่ครบ/เท่ากัน */
export function spanMinutes(start, end) {
  const s = toMin(start)
  const e = toMin(end)
  if (s == null || e == null || s === e) return null
  return e > s ? e - s : e + 1440 - s
}
export const crossesMidnight = (start, end) => {
  const s = toMin(start)
  const e = toMin(end)
  return s != null && e != null && e < s
}

/** 150 → "2 ชม. 30 นาที" */
export function fmtDuration(min) {
  if (min == null) return ""
  const h = Math.floor(min / 60)
  const m = min % 60
  return [h && `${h} ชม.`, m && `${m} นาที`].filter(Boolean).join(" ") || "0 นาที"
}

/** "3.00" | 3 → "3 ชม." · "4.50" → "4.5 ชม." (decimal มาเป็น string) */
export function fmtHours(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return "—"
  return `${Number.isInteger(n) ? n : Number(n.toFixed(2))} ชม.`
}

/** "2026-11-20" + "17:00" → Date (เวลาท้องถิ่น ไม่เลื่อนโซน) */
export function localDateTime(iso, hhmmStr) {
  if (typeof iso !== "string") return null
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number)
  const mins = toMin(hhmmStr)
  if (!y || !m || !d || mins == null) return null
  return new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60)
}

/** เริ่มงานตามแผนผ่านไปหรือยัง (>= เวลาเริ่ม) */
export function hasStarted(r, now = Date.now()) {
  const start = localDateTime(r?.work_date, r?.start_time)
  return !!start && now >= start.getTime()
}

/** ยื่นได้ช้าสุด = เวลาเริ่ม − 1 นาที ("16:59") */
export function filingDeadlineText(startHHMM) {
  const s = toMin(startHHMM)
  return s == null ? null : minToHHMM(s - 1)
}

/** เลยเวลายื่นแล้วหรือยัง (>= เวลาเริ่ม) — ใช้ปิดปุ่มยื่น; เซิร์ฟเวอร์ยังเป็นตัวตัดสิน */
export function isPastFilingDeadline(iso, startHHMM, now = Date.now()) {
  const start = localDateTime(iso, startHHMM)
  return !!start && now >= start.getTime()
}

// ─── สถานะของแถว ───────────────────────────────────────────────────────────
/** ยกเลิกได้: รอพิจารณาหรืออนุมัติแล้ว และยังไม่ถึงเวลาเริ่มตามแผน */
export const canCancelOt = (r, now = Date.now()) =>
  !!r && (String(r.status).startsWith("pending") || r.status === "approved") && !hasStarted(r, now)

/** รายงานผลได้: อนุมัติแล้ว และเลยเวลาเริ่มตามแผนแล้ว (ส่งซ้ำเพื่อแก้ไขได้) */
export const canReportOt = (r, now = Date.now()) => !!r && r.status === "approved" && hasStarted(r, now)

export const requesterNameOt = (r) =>
  [r?.user_first_name, r?.user_last_name].filter(Boolean).join(" ") || `พนักงานรหัส ${r?.user_id ?? "—"}`

// ─── API ────────────────────────────────────────────────────────────────────
const qs = (params) => {
  const sp = new URLSearchParams()
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== "" && v != null && v !== false) sp.set(k, String(v))
  })
  const s = sp.toString()
  return s ? `?${s}` : ""
}

export const otApi = {
  create: (body) => apiAuth("/personnel/me/overtime", { method: "POST", body }),
  mine: (year, month) => apiAuth(`/personnel/me/overtime${qs({ year, month })}`),
  cancel: (id) => apiAuth(`/personnel/me/overtime/${id}/cancel`, { method: "POST" }),
  report: (id, body) => apiAuth(`/personnel/me/overtime/${id}/result`, { method: "POST", body }),
  list: (params) => apiAuth(`/hr/overtime${qs(params)}`),
  approve: (id) => apiAuth(`/hr/overtime/${id}/approve`, { method: "POST" }),
  reject: (id, reason) => apiAuth(`/hr/overtime/${id}/reject`, { method: "POST", body: { reason } }),
  history: (id) => apiAuth(`/hr/overtime/${id}/history`),
  summary: (year, month) => apiAuth(`/hr/overtime/summary${qs({ year, month })}`),
}
