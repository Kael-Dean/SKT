// src/lib/payrollExternal.js
// ─────────────────────────────────────────────────────────────────────────────
// ตรรกะล้วนของหน้า "รายการหักภายนอก" (GET/PUT /hr/payroll/external/{y}/{m}) — ไม่ import อะไร ทดสอบด้วย node ได้
//
//   คิดเป็นสตางค์ (จำนวนเต็ม) ทั้งหมด เพื่อไม่ให้ทศนิยมลอยตัวทำยอดเพี้ยน
//   backend มี 3 รุ่น ตัดสินจากรูปร่างของแถว GET (externalCaps) — หน้าเว็บ deploy ก่อน backend ได้:
//     เดิม        ไม่มี work_guarantee     → 4 ช่อง ส่งครบทั้ง 4 ทุกครั้ง
//     PR #118     มี work_guarantee/bonus  → 4 ช่องเดิม "ต้องส่งครบ" (ไม่ส่ง = 0) + ช่องใหม่เฉพาะที่แก้
//     PR #119+    มี imported_only          → ส่งเฉพาะช่องที่แก้ · { employee_id } เปล่า ๆ = ยืนยันยอดเดิม
//   ห้ามส่งแบบ "เฉพาะที่แก้" ให้ backend ที่ไม่มี imported_only — ยอดที่ไม่ส่งจะถูกตั้งเป็น 0
// ─────────────────────────────────────────────────────────────────────────────

/** 4 ช่องที่ backend ทุกรุ่นรู้จัก */
export const BASE_AMOUNT_KEYS = ["slf", "coop", "club_loan", "other"]
/** ช่องจำนวนเงินที่เพิ่มใน PR #118 */
export const MONTHLY_AMOUNT_KEYS = ["work_guarantee", "bonus", "add_other"]

/** ช่องรายละเอียด → ช่องจำนวนเงินที่เป็นเจ้าของ (ช่องเปิดเมื่อยอด > 0) */
const NOTE_OWNER = { other_note: "other", add_other_note: "add_other" }

/** ช่องกรอกอยู่มุมมองไหน */
export const FIELD_VIEW = {
  slf: "deduct", coop: "deduct", club_loan: "deduct", work_guarantee: "deduct", other: "deduct", other_note: "deduct",
  bonus: "income", add_other: "income", add_other_note: "income",
  extra_leave_override: "leave", extra_leave_note: "leave",
}

const AMOUNT_PATTERN = /^(\d+(\.\d{0,2})?|\.\d{1,2})$/
const MAX_AMOUNT_CENTS = 999999999999 // Numeric(12, 2)

const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? 0 : Number(v))
const cleanAmount = (v) => String(v ?? "").replace(/,/g, "").trim()
const text = (v) => String(v ?? "").trim()
export const savedCents = (v) => Math.round(num(v) * 100)

/** ที่พิมพ์ → สตางค์ · ว่าง = 0 · รูปแบบผิด = NaN ("1,500" และ "700.5" ใช้ได้) */
export function amountCents(v) {
  const s = cleanAmount(v)
  if (s === "") return 0
  if (!AMOUNT_PATTERN.test(s)) return NaN
  const [whole, frac = ""] = s.split(".")
  return Number(whole || 0) * 100 + Number(frac.padEnd(2, "0"))
}

const decimal = (v) => (amountCents(v) / 100).toFixed(2)

const amountInputText = (v) => {
  const n = num(v)
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

/** ความสามารถของ backend จากรูปร่างแถว — แถวว่าง = ถือเป็นรุ่นเดิม (ไม่มีอะไรให้บันทึกอยู่แล้ว) */
export function externalCaps(rows) {
  const list = Array.isArray(rows) ? rows : []
  const every = (key) => list.length > 0 && list.every((r) => r?.[key] !== undefined)
  const monthly = every("work_guarantee") && every("bonus")
  return { monthly, partial: monthly && every("imported_only") }
}

export const amountKeys = (caps) => (caps?.monthly ? [...BASE_AMOUNT_KEYS, ...MONTHLY_AMOUNT_KEYS] : BASE_AMOUNT_KEYS)

/** ยอดที่รวมเป็น "รายการหัก" — รุ่นใหม่ไม่รวมเงินกู้ชมรม (เรียกเก็บหลังจ่ายเงินเดือน) */
export const deductKeys = (caps) => (caps?.monthly ? ["slf", "coop", "work_guarantee", "other"] : BASE_AMOUNT_KEYS)

/** แถวมียอดบนระบบแล้ว (HR บันทึก หรือไฟล์นำเข้าเติมให้) */
export const externalHasSaved = (row) => !!(row?.keyed || row?.imported_only)

/**
 * แถวจาก backend → ค่าในฟอร์ม (string ทั้งหมด)
 * ยังไม่มียอดบนระบบ → ช่องว่าง (backend ส่ง 0 มา แต่ยังไม่ได้แปลว่ากรอก 0)
 * extra_leave_override: ว่าง = ใช้ยอดของระบบ · "0" = HR สั่งไม่งดจ่าย
 */
export function externalFormFrom(row, caps) {
  const saved = externalHasSaved(row)
  const f = Object.fromEntries(amountKeys(caps).map((k) => [k, saved ? amountInputText(row[k]) : ""]))
  f.other_note = row.other_note ?? ""
  if (caps?.monthly) {
    f.add_other_note = row.add_other_note ?? ""
    f.extra_leave_override = row.extra_leave_override == null ? "" : amountInputText(row.extra_leave_override)
    f.extra_leave_note = row.extra_leave_note ?? ""
  }
  return f
}

/** ว่างทุกช่องตัวเลข (รวมช่องกำหนดงดจ่ายวันลา) */
export const externalIsBlank = (f, caps) =>
  amountKeys(caps).every((k) => cleanAmount(f?.[k]) === "") && cleanAmount(f?.extra_leave_override) === ""

/** ใช้รายละเอียดเฉพาะเมื่อยอดเจ้าของ > 0 (ช่องปิดเมื่อเป็น 0) */
const effectiveNote = (f, noteKey) => (amountCents(f?.[NOTE_OWNER[noteKey]]) > 0 ? text(f?.[noteKey]) : "")

/** ช่องที่ต่างจากค่าบนระบบ (เทียบเป็นตัวเลข: "700.50" == "700.5") */
export function externalChangedKeys(row, f, caps) {
  if (!f) return []
  const fresh = !externalHasSaved(row)
  const changed = amountKeys(caps).filter((k) =>
    fresh ? cleanAmount(f[k]) !== "" : amountCents(f[k]) !== savedCents(row[k]),
  )
  for (const noteKey of caps?.monthly ? ["other_note", "add_other_note"] : ["other_note"]) {
    const owner = NOTE_OWNER[noteKey]
    if (!(amountCents(f[owner]) > 0)) continue // ยอดเป็น 0 → backend ล้างรายละเอียดเอง
    const savedNote = savedCents(row[owner]) > 0 ? text(row[noteKey]) : ""
    if (text(f[noteKey]) !== savedNote) changed.push(noteKey)
  }
  if (caps?.monthly) {
    const typed = cleanAmount(f.extra_leave_override)
    const saved = row.extra_leave_override ?? null
    if (typed === "" ? saved != null : saved == null || amountCents(typed) !== savedCents(saved)) changed.push("extra_leave_override")
    if (typed !== "" && text(f.extra_leave_note) !== (saved != null ? text(row.extra_leave_note) : "")) changed.push("extra_leave_note")
  }
  return changed
}

export const externalIsDirty = (row, f, caps) => externalChangedKeys(row, f, caps).length > 0

/** ข้อผิดพลาดของแถว { ช่อง: ข้อความ } — ไม่มี = {} */
export function externalErrors(f, caps) {
  const errs = {}
  const keys = caps?.monthly ? [...amountKeys(caps), "extra_leave_override"] : amountKeys(caps)
  for (const k of keys) {
    const c = amountCents(f[k])
    if (Number.isNaN(c)) errs[k] = "ตัวเลข ≥ 0 ทศนิยมไม่เกิน 2 ตำแหน่ง"
    else if (c > MAX_AMOUNT_CENTS) errs[k] = "ยอดสูงเกินไป"
  }
  for (const noteKey of caps?.monthly ? ["other_note", "add_other_note"] : ["other_note"]) {
    const owner = NOTE_OWNER[noteKey]
    if (!errs[owner] && amountCents(f[owner]) > 0 && !effectiveNote(f, noteKey)) errs[noteKey] = "ระบุรายละเอียด"
  }
  return errs
}

function entryValue(f, key) {
  if (key === "extra_leave_override") return cleanAmount(f[key]) === "" ? null : decimal(f[key])
  if (key === "extra_leave_note" || key in NOTE_OWNER) return text(f[key]) || null
  return decimal(f[key])
}

/** แถวที่ผ่าน externalErrors → entry ของ PUT ตามรุ่นของ backend (ดูหัวไฟล์) */
export function externalEntry(row, f, caps) {
  const changed = externalChangedKeys(row, f, caps)
  const pick = (keys) => Object.fromEntries(keys.map((k) => [k, entryValue(f, k)]))
  if (caps?.partial) return { employee_id: row.employee_id, ...pick(changed) }
  return {
    employee_id: row.employee_id,
    ...pick(BASE_AMOUNT_KEYS),
    other_note: effectiveNote(f, "other_note") || null,
    // #118: ช่องใหม่ที่ไม่ส่ง = ไม่เปลี่ยน
    ...pick(changed.filter((k) => !BASE_AMOUNT_KEYS.includes(k) && k !== "other_note")),
  }
}

/** งดจ่ายวันลาที่จะใช้จริง (สตางค์) = ยอดที่ HR กำหนด ถ้าเว้นว่างใช้ยอดของระบบ */
export const effectiveLeaveCents = (row, f) =>
  cleanAmount(f?.extra_leave_override) === "" ? savedCents(row?.extra_leave_system) : amountCents(f.extra_leave_override)

/**
 * รวมสตางค์ของหลายคน — pairs = [[row, form]] · ช่องที่พิมพ์ผิดนับเป็น 0 (externalErrors กันก่อนบันทึก)
 * deduct = รายการหัก · additions = โบนัส + อื่นๆ (รายได้) · leave = งดจ่ายวันลาที่ใช้จริง
 */
export function externalTotals(pairs, caps) {
  const keys = amountKeys(caps)
  const inDeduct = new Set(deductKeys(caps))
  const t = { ...Object.fromEntries(keys.map((k) => [k, 0])), deduct: 0, additions: 0, leaveSystem: 0, leave: 0 }
  for (const [row, f] of pairs) {
    for (const k of keys) {
      const c = amountCents(f?.[k])
      if (Number.isNaN(c)) continue
      t[k] += c
      if (inDeduct.has(k)) t.deduct += c
      if (k === "bonus" || k === "add_other") t.additions += c
    }
    if (caps?.monthly) {
      t.leaveSystem += savedCents(row?.extra_leave_system)
      const leave = effectiveLeaveCents(row, f)
      if (!Number.isNaN(leave)) t.leave += leave
    }
  }
  return t
}

// ─── ร่างที่ยังไม่บันทึก ──────────────────────────────────────────────────────
//   เก็บเฉพาะช่องที่ผู้ใช้แก้ พร้อมค่าบนระบบ ณ ตอนแก้ — ถ้าค่านั้นเปลี่ยนไปแล้ว (เช่น นำเข้าไฟล์) ทิ้งช่องนั้น
//   ไม่อย่างนั้นเลขเก่าจะถูกส่งทับยอดที่เพิ่งนำเข้า

/** { [employee_id]: { [ช่อง]: { typed, base } } } */
export function externalDraftFrom(rows, form, caps) {
  const draft = {}
  for (const r of rows) {
    const f = form[r.employee_id]
    if (!externalIsDirty(r, f, caps)) continue
    const base = externalFormFrom(r, caps)
    draft[r.employee_id] = Object.fromEntries(
      Object.keys(base).filter((k) => f[k] !== base[k]).map((k) => [k, { typed: f[k], base: base[k] }]),
    )
  }
  return draft
}

/** ช่องยอดที่ว่าง กับ "0" คือค่าบนระบบเดียวกัน (ยกเว้น extra_leave_override: ว่าง = ใช้ยอดระบบ) */
const serverSame = (key, a, b) =>
  a === b || (BASE_AMOUNT_KEYS.includes(key) || MONTHLY_AMOUNT_KEYS.includes(key) ? (a || "0") === (b || "0") : false)

/** → { form, restored: จำนวนคนที่กู้คืนได้, stale: จำนวนคนที่ยอดบนระบบเปลี่ยนจนต้องทิ้งบางช่อง } */
export function externalRestore(rows, draft, caps) {
  const form = {}
  let restored = 0
  let stale = 0
  for (const r of rows) {
    const next = externalFormFrom(r, caps)
    const edits = draft?.[r.employee_id]
    if (edits) {
      let dropped = false
      for (const [k, { typed, base }] of Object.entries(edits)) {
        if (!(k in next)) continue
        if (serverSame(k, next[k], base)) next[k] = typed
        else if (next[k] !== typed) dropped = true
      }
      if (dropped) stale += 1
      if (externalIsDirty(r, next, caps)) restored += 1
    }
    form[r.employee_id] = next
  }
  return { form, restored, stale }
}
