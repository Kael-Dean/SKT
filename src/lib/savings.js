// src/lib/savings.js
// ─────────────────────────────────────────────────────────────────────────────
// เงินสะสมเจ้าหน้าที่ (staff savings ledger) — API + ป้ายภาษาไทย
//   backend: um_backend Phase3/savings_router.py (savings.view / savings.record)
//
//   GET   /hr/savings/accounts?as_of=&status=&q=            ทุกบัญชี + ยอดคงเหลือ + ดอกเบี้ยค้างรับ ณ as_of
//   POST  /hr/savings/accounts                              เปิดบัญชี { user_id, account_no, holder_name, opened_on, opening_balance, note }
//   GET   /hr/savings/accounts/{id}?as_of=                  บัญชี + รายการเดินบัญชีทั้งหมด (transactions[] เก่า → ใหม่)
//   PATCH /hr/savings/accounts/{id}                         { account_no, holder_name, user_id, note } — ส่งเฉพาะช่องที่เปลี่ยน
//   POST  /hr/savings/accounts/{id}/deposits                { txn_date, amount > 0, note }
//   POST  /hr/savings/accounts/{id}/adjustments             { txn_date, amount (±, ≠ 0), note (บังคับ) }
//   GET   /hr/savings/accounts/{id}/payoff?on=              { principal, interest, total } หากถอนวันนั้น
//   POST  /hr/savings/accounts/{id}/withdraw                { txn_date, note } — ถอนทั้งหมด (ต้น + ดอก) แล้วปิดบัญชี
//   POST  /hr/savings/interest/{fy}?dry_run=true|false      ลงดอกเบี้ยปีบัญชี ณ 31 มี.ค. (dry_run = ดูตัวอย่าง)
//   GET   /hr/employees/{id}/savings                        AccountDetail[] ของเจ้าหน้าที่ (ประวัติเต็ม)
//   GET   /personnel/me/savings                             AccountDetail[] ของฉัน (ประวัติเต็ม)
//
// กฎของ ledger (savings_service.py): ยอดคงเหลือ = ผลรวมรายการ · ดอกเบี้ยคิดรายวัน ลงบัญชีวันที่ 31 มี.ค.
// และจ่ายพร้อมการถอน · ลงรายการย้อนหลังก่อนวันลงดอกเบี้ยครั้งล่าสุดไม่ได้ · ยอดติดลบไม่ได้
// เงินมาเป็น Decimal string — แสดงผลด้วย money() จาก lib/loans
// ─────────────────────────────────────────────────────────────────────────────
import { apiAuth } from "./api"

export { fiscalYearOptions, fiscalYearRangeText, gratuityFiscalYear as savingsFiscalYear, toNum } from "./gratuity"

// ─── ป้าย ────────────────────────────────────────────────────────────────────

const KIND_LABEL = {
  opening: "ยอดยกมา",
  deposit: "ฝากเงินสะสม",
  interest: "ดอกเบี้ย",
  withdrawal: "ถอนปิดบัญชี",
  adjustment: "ปรับปรุงยอด",
}
export const kindLabel = (k) => KIND_LABEL[k] ?? k ?? "—"

const SOURCE_LABEL = { payroll: "หักจากเงินเดือน", manual: "บันทึกเอง", import: "นำเข้า" }
export const sourceLabel = (s) => SOURCE_LABEL[s] ?? s ?? ""

const STATUS_LABEL = { active: "เปิดอยู่", closed: "ปิดแล้ว" }
const STATUS_TONE = { active: "success", closed: "neutral" }
export const statusLabel = (s) => STATUS_LABEL[s] ?? s ?? "—"
export const statusTone = (s) => STATUS_TONE[s] ?? "neutral"

export const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "ทุกสถานะ" },
  { value: "active", label: "เปิดอยู่" },
  { value: "closed", label: "ปิดแล้ว" },
]

// ─── ตัวเลข ──────────────────────────────────────────────────────────────────

/** ข้อความจำนวนเงินจากช่องกรอก → string Decimal ("1,234.5" → "1234.5") | null ถ้าไม่ถูกต้อง */
export function parseAmount(text, { signed = false } = {}) {
  const s = String(text ?? "").replace(/,/g, "").trim()
  const re = signed ? /^[-+]?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/
  if (!re.test(s)) return null
  return s.replace(/^\+/, "")
}

// ─── API ─────────────────────────────────────────────────────────────────────

const enc = encodeURIComponent

/** AccountList — { as_of, count, total_balance, total_accrued_interest, accounts[] } */
export function fetchSavingsAccounts({ asOf, status, q } = {}) {
  const p = new URLSearchParams()
  if (asOf) p.set("as_of", asOf)
  if (status && status !== "all") p.set("status", status)
  if (q) p.set("q", q)
  const qs = p.toString()
  return apiAuth(`/hr/savings/accounts${qs ? `?${qs}` : ""}`)
}

/** AccountDetail — บัญชี + transactions[] (เก่า → ใหม่, balance_after คิดสะสมแล้ว) */
export function fetchSavingsAccount(id, asOf) {
  return apiAuth(`/hr/savings/accounts/${enc(id)}${asOf ? `?as_of=${enc(asOf)}` : ""}`)
}

export function openSavingsAccount(body) {
  return apiAuth("/hr/savings/accounts", { method: "POST", body })
}

export function patchSavingsAccount(id, body) {
  return apiAuth(`/hr/savings/accounts/${enc(id)}`, { method: "PATCH", body })
}

export function depositSavings(id, body) {
  return apiAuth(`/hr/savings/accounts/${enc(id)}/deposits`, { method: "POST", body })
}

export function adjustSavings(id, body) {
  return apiAuth(`/hr/savings/accounts/${enc(id)}/adjustments`, { method: "POST", body })
}

/** PayoffOut — { account_id, on, principal, interest, total } */
export function fetchSavingsPayoff(id, on) {
  return apiAuth(`/hr/savings/accounts/${enc(id)}/payoff?on=${enc(on)}`)
}

export function withdrawSavings(id, body) {
  return apiAuth(`/hr/savings/accounts/${enc(id)}/withdraw`, { method: "POST", body })
}

/** InterestRun — { fiscal_year, posting_date, dry_run, total_interest, rows[{ account_id, account_no, holder_name, interest, posted, already }] } */
export function postSavingsInterest(fiscalYear, { dryRun = true } = {}) {
  return apiAuth(`/hr/savings/interest/${enc(fiscalYear)}?dry_run=${dryRun ? "true" : "false"}`, { method: "POST" })
}

/** AccountDetail[] ของเจ้าหน้าที่ (HR · savings.view) */
export function fetchEmployeeSavings(employeeId) {
  return apiAuth(`/hr/employees/${enc(employeeId)}/savings`)
}

/** AccountDetail[] ของผู้ใช้ที่ล็อกอิน */
export function fetchMySavings() {
  return apiAuth("/personnel/me/savings")
}

/** รายการเดินบัญชี ใหม่ → เก่า (backend ส่งเก่า → ใหม่) */
export function newestFirst(txns) {
  return (Array.isArray(txns) ? [...txns] : []).reverse()
}
