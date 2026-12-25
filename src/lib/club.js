// src/lib/club.js
// ─────────────────────────────────────────────────────────────────────────────
// เงินกู้ชมรมเจ้าหน้าที่ (api-handoff P0–P7, 2026-12-05) — ค่าคงที่ ป้าย และ hook กลาง
//   ตัวเงินทุกช่องเป็น string 2 ตำแหน่ง · ปีเป็น ค.ศ. · ทุกขั้นเซ็นด้วยลายเซ็นอิเล็กทรอนิกส์ที่เก็บไว้ (ไม่มี → 422)
//   สิทธิ์ชมรมมาจาก "ที่นั่ง" (GET /club/me) ไม่ใช่ role — backend บังคับเอง หน้าเว็บแค่ซ่อนปุ่ม
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState, useSyncExternalStore } from "react"
import { apiAuth } from "./api"
import { getToken } from "./auth"
import { apiDetail } from "./apiErrors"
import { loadMySignatureImage, loadMySignatureStatus } from "./signatures"

export { money, toNum } from "./payroll"

export const CLUB_REFRESH_EVENT = "club:refresh"
export const requestClubRefresh = () => window.dispatchEvent(new Event(CLUB_REFRESH_EVENT))

// ─── ป้ายสถานะ ────────────────────────────────────────────────────────────────

export const MEMBER_STATUS = {
  pending_head: { label: "รอหัวหน้ารับรอง", tone: "pending" },
  pending_committee: { label: "รอคณะกรรมการอนุมัติ", tone: "pending" },
  pending_fee: { label: "รอรับค่าสมัคร", tone: "pending" },
  active: { label: "เป็นสมาชิก", tone: "success" },
  left: { label: "พ้นสมาชิก", tone: "neutral" },
  rejected: { label: "ไม่อนุมัติ", tone: "danger" },
  cancelled: { label: "ยกเลิก", tone: "neutral" },
}

export const LOAN_STATUS = {
  pending_head: { label: "รอหัวหน้ารับรอง", tone: "pending" },
  pending_officer: { label: "รอเจ้าหน้าที่ตรวจสอบ", tone: "pending" },
  pending_committee: { label: "รอคณะกรรมการอนุมัติ", tone: "pending" },
  approved: { label: "อนุมัติแล้ว รอโอนเงิน", tone: "info" },
  active: { label: "กำลังผ่อนชำระ", tone: "success" },
  closed: { label: "ชำระครบแล้ว", tone: "neutral" },
  consolidated: { label: "ชำระด้วยสัญญาใหม่", tone: "neutral" },
  settled: { label: "ปิดบัญชีแล้ว", tone: "neutral" },
  rejected: { label: "ไม่อนุมัติ", tone: "danger" },
  cancelled: { label: "ยกเลิก", tone: "neutral" },
}

export const statusOf = (map, s) => map[s] ?? { label: s || "—", tone: "neutral" }

export const LOAN_TYPES = [
  { value: "emergency", label: "เงินกู้ฉุกเฉิน" },
  { value: "farm", label: "เงินกู้ปุ๋ย (ปัจจัยการผลิต)" },
]
export const loanTypeLabel = (t) => LOAN_TYPES.find((x) => x.value === t)?.label ?? t ?? "—"

export const SEAT_LABEL = {
  chair: "ประธาน",
  secretary: "เลขานุการ",
  treasurer: "เหรัญญิก",
  committee: "กรรมการ",
  officer: "เจ้าหน้าที่ชมรม",
}

export const STEP_LABEL = {
  apply: "ผู้สมัครลงนาม",
  request: "ผู้กู้ยื่นคำขอ",
  head: "หัวหน้ารับรอง",
  officer: "เจ้าหน้าที่ตรวจสอบ",
  check: "เจ้าหน้าที่ตรวจสอบ",
  committee: "คณะกรรมการ",
  fee: "รับค่าสมัคร",
  transfer: "โอนเงินกู้",
  settle: "ปิดบัญชี",
  receive: "ผู้รับลงนาม",
  pay: "จ่ายเงิน",
  return: "รับคืนเงินสำรองจ่าย",
  cancel: "ยกเลิกคำขอ",
}

export const DECISION_LABEL = { sign: "ลงนาม", approve: "อนุมัติ", reject: "ไม่อนุมัติ", certify: "รับรอง", check: "ตรวจแล้ว", transfer: "โอนแล้ว", settle: "ปิดบัญชี", receive: "รับแล้ว", pay: "จ่ายแล้ว", return: "รับคืนแล้ว", cancel: "ยกเลิก" }

export const REPORT_STATUS_OPTIONS = [
  { value: "current", label: "สมาชิกปัจจุบัน (รวมพ้นสมาชิก)" },
  { value: "active", label: "เป็นสมาชิก" },
  { value: "pending", label: "รอดำเนินการ" },
  { value: "all", label: "ทั้งหมด" },
]

// ─── ตัวช่วย ──────────────────────────────────────────────────────────────────

/** ข้อความผิดพลาดของคำขอชมรม — รวมข้อที่ไม่ผ่านเกณฑ์ (422 {detail:{message,checks}}) ไว้ด้วย */
export function clubError(err, fallback = "ทำรายการไม่สำเร็จ") {
  const msg = apiDetail(err) || err?.message || fallback
  const checks = err?.data?.detail?.checks
  if (Array.isArray(checks)) {
    const bad = checks.filter((c) => c && c.ok === false).map((c) => c.message).filter(Boolean)
    if (bad.length) return `${msg}: ${bad.join(" · ")}`
  }
  return msg
}

/** ปีเดือนไทยแบบสั้น เช่น "ม.ค. 2570" จาก (2027, 1) */
export function ymLabel(year, month) {
  if (!year || !month) return "—"
  return new Date(year, month - 1, 1).toLocaleDateString("th-TH", { month: "short", year: "numeric" })
}

export const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** ปุ่มพิมพ์: path ของ PDF แต่ละแบบ */
export const memberFormPdf = (id) => `/club/members/${id}/form-pdf`
export const loanFormPdf = (id) => `/club/loans/${id}/form-pdf`
export const welfareFormPdf = (id) => `/club/welfare/${id}/form-pdf`

// ─── สวัสดิการชมรม + สมุดบัญชีกองทุน (P8, handoff 2026-12-11) ─────────────────────

/** ชนิดสวัสดิการ — ป้ายจริงใช้ item_label จาก API; ตารางนี้ไว้ทำฟอร์ม/ตัวกรอง */
export const WELFARE_ITEMS = {
  2: { label: "อำลาอาลัย (ข้อ 7.2)", short: "อำลาอาลัย", beneficiary: true, caps: [{ key: "welfare_farewell_max", label: "สูงสุด" }] },
  3: { label: "เยี่ยมไข้ผู้ป่วยใน (ข้อ 7.3)", short: "เยี่ยมไข้", beneficiary: true, caps: [{ key: "welfare_hospital_max", label: "สูงสุด" }] },
  4: { label: "งานศพ (ข้อ 7.4)", short: "งานศพ", beneficiary: true, caps: [{ key: "welfare_funeral_host_max", label: "เจ้าภาพสูงสุด" }, { key: "welfare_wreath_max", label: "พวงหรีดสูงสุด" }] },
  5: { label: "ภัยธรรมชาติ (ข้อ 7.5)", short: "ภัยธรรมชาติ", beneficiary: true, caps: [{ key: "welfare_disaster_max", label: "สูงสุด" }] },
  6: { label: "สำรองจ่าย (ข้อ 7.6)", short: "สำรองจ่าย", beneficiary: false, caps: [] },
  7: { label: "กิจกรรมสัมพันธ์ (ข้อ 7.7)", short: "กิจกรรมสัมพันธ์", beneficiary: false, caps: [] },
}
export const WELFARE_ITEM_OPTIONS = Object.entries(WELFARE_ITEMS).map(([value, v]) => ({ value, label: v.label }))

export const WELFARE_STATUS = {
  pending_committee: { label: "รอกรรมการ", tone: "pending" },
  approved: { label: "อนุมัติ รอผู้รับลงนาม", tone: "info" },
  received: { label: "ผู้รับลงนามแล้ว รอจ่าย", tone: "info" },
  paid: { label: "จ่ายแล้ว", tone: "success" },
  returned: { label: "คืนแล้ว", tone: "neutral" },
  rejected: { label: "ไม่อนุมัติ", tone: "danger" },
  cancelled: { label: "ยกเลิก", tone: "neutral" },
}

/** ช่องกรอกรายละเอียดต่อชนิด — key ตรงกับที่แบบฟอร์มพิมพ์อ่าน (ขาด = จุดไข่ปลาว่างในฟอร์ม) */
export const WELFARE_DETAIL_FIELDS = {
  2: [{ key: "going_to", label: "ไปที่ไหน (ย้าย/เกษียณ/ลาออก)", required: true }],
  3: [
    { key: "illness", label: "อาการเจ็บป่วย", required: true },
    { key: "hospital", label: "โรงพยาบาล", required: true },
    { key: "district", label: "อำเภอ" },
    { key: "province", label: "จังหวัด" },
    { key: "admitted_on", label: "วันที่เข้ารักษาตัว", date: true, required: true },
  ],
  4: [
    { key: "deceased", label: "ชื่อผู้เสียชีวิต", required: true },
    { key: "relation", label: "ความเกี่ยวข้องกับผู้รับ", options: ["บิดา", "มารดา", "คู่สมรส", "บุตร"], required: true },
  ],
  5: [{ key: "event", label: "เหตุการณ์ภัยธรรมชาติ", required: true, area: true }],
  6: [{ key: "purpose", label: "วัตถุประสงค์การสำรองจ่าย", required: true, area: true }],
  7: [{ key: "activity", label: "กิจกรรม", required: true, area: true }],
}

/** หมวดสมุดบัญชีที่พิมพ์เองได้ (ที่เหลือระบบลงให้ — ล็อกแถวไว้ที่ต้นทาง) */
export const FUND_MANUAL_CATEGORIES = [
  { value: "opening", label: "ยอดยกมา", dir: "in" },
  { value: "advance_return", label: "รับคืนเงินสำรองจ่าย", dir: "in" },
  { value: "bonus_share", label: "เงินจากโบนัสเจ้าหน้าที่", dir: "in" },
  { value: "subsidy", label: "เงินอุดหนุน", dir: "in" },
  { value: "bank_interest", label: "ดอกเบี้ยเงินฝาก", dir: "in" },
  { value: "other_in", label: "รายรับอื่น", dir: "in" },
  { value: "loan_principal", label: "รับชำระต้นเงินกู้", dir: "in" },
  { value: "loan_interest", label: "รับดอกเบี้ยเงินกู้", dir: "in" },
  { value: "bank_fee", label: "ค่าธรรมเนียมธนาคาร", dir: "out" },
  { value: "other_out", label: "รายจ่ายอื่น", dir: "out" },
]
export const FUND_MANUAL_VALUES = new Set(FUND_MANUAL_CATEGORIES.map((c) => c.value))

/** จำนวนเงินจากช่องพิมพ์ → string 2 ตำแหน่ง (หรือ null ถ้าไม่ใช่ตัวเลข > 0) */
export function moneyBody(v) {
  const n = Number(String(v ?? "").replace(/,/g, ""))
  return Number.isFinite(n) && n > 0 ? n.toFixed(2) : null
}
export const ledgerPdf = (userId) => `/club/reports/ledger/${userId}/pdf`

// ─── GET /club/me — ที่นั่ง + งานที่รอฉัน (ใช้ทั้งเมนูและหน้างานชมรม) ─────────────────

const OPTS = { redirectOn401: false }
const POLL_MS = 60_000
let state = { token: null, me: undefined } // undefined = ยังไม่โหลด · null = โหลดไม่ได้
let inFlight = null
let lastAt = 0
const listeners = new Set()
const emit = () => listeners.forEach((l) => l())

async function loadClubMe(force = false) {
  const token = getToken()
  if (!token) { state = { token: null, me: undefined }; emit(); return }
  if (state.token !== token) state = { token, me: undefined }
  if (inFlight) return inFlight
  if (!force && state.me !== undefined && Date.now() - lastAt < POLL_MS / 2) return
  inFlight = apiAuth("/club/me", OPTS)
    .then((me) => { state = { token, me: me && typeof me === "object" ? me : null } })
    .catch(() => { if (state.me === undefined) state = { token, me: null } })
    .finally(() => { inFlight = null; lastAt = Date.now(); emit() })
  return inFlight
}

const subscribe = (cb) => { listeners.add(cb); return () => listeners.delete(cb) }
const getSnapshot = () => state

/**
 * ที่นั่ง/สิทธิ์ชมรมของฉัน — { me, loading, hasDesk, waiting }
 *   hasDesk = มีที่นั่ง หรือ club.view (can_view_all) → แสดงเมนู "งานชมรม" / "รายงานชมรม"
 */
export function useClubMe({ poll = false } = {}) {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  useEffect(() => {
    loadClubMe()
    const onRefresh = () => loadClubMe(true)
    window.addEventListener(CLUB_REFRESH_EVENT, onRefresh)
    const onVis = () => { if (document.visibilityState === "visible") loadClubMe() }
    document.addEventListener("visibilitychange", onVis)
    const t = poll ? setInterval(() => loadClubMe(true), POLL_MS) : null
    return () => {
      window.removeEventListener(CLUB_REFRESH_EVENT, onRefresh)
      document.removeEventListener("visibilitychange", onVis)
      if (t) clearInterval(t)
    }
  }, [poll])
  const me = snap.me ?? null
  const hasDesk = !!(me && (me.seat || me.is_committee || me.is_officer || me.can_view_all || me.can_manage))
  const w = me?.waiting
  const waiting = w ? Number(w.members || 0) + Number(w.loans || 0) : 0
  return { me, loading: snap.me === undefined, hasDesk, waiting }
}

// ─── ลายเซ็นของฉัน ────────────────────────────────────────────────────────────

/** ลายเซ็นอิเล็กทรอนิกส์ของฉัน — แสดงก่อนปุ่มที่ "เซ็น" · { ready, has, img } (เช็คไม่ได้ → ถือว่ามี ให้ backend ตัดสินด้วย 422) */
export function useMySignature() {
  const [sig, setSig] = useState({ ready: false, has: false, img: null })
  useEffect(() => {
    let alive = true
    loadMySignatureStatus()
      .then(async (s) => {
        const has = !!s?.has_signature
        const img = has ? await loadMySignatureImage().catch(() => null) : null
        if (alive) setSig({ ready: true, has, img })
      })
      .catch(() => { if (alive) setSig({ ready: true, has: true, img: null }) })
    return () => { alive = false }
  }, [])
  return sig
}

/** แบ่งยอดปิดบัญชี: เงินเดือน → เงินสะสม → บำเหน็จ (ตามสัญญา ข้อ 4) · ที่เหลือใส่ "อื่น ๆ" */
export function suggestSplit(total, avail) {
  const r2 = (n) => Math.round(n * 100) / 100
  const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? 0 : Number(v))
  let left = num(total)
  const take = (cap) => { const v = Math.max(0, Math.min(left, num(cap))); left = r2(left - v); return v }
  const from_pay = take(avail?.pay)
  const from_savings = take(avail?.savings)
  const from_gratuity = take(avail?.gratuity)
  return { from_pay, from_savings, from_gratuity, from_other: Math.max(0, r2(left)) }
}
