// src/hooks/useImportSupport.js
import { useEffect, useState } from "react"
import { apiAuth } from "../lib/api"

const NONE = { coop: false, slf: false }

/**
 * backend รองรับการนำเข้าไฟล์เงินเดือนชนิดไหน — ตรวจจากคำตอบจริง (deploy หน้าเว็บก่อน backend ได้)
 *   coop: GET /hr/payroll/coop/{y}/{m} ตอบได้ (มีใน PR #119 — ยังไม่ migrate จะ 500 = ไม่แสดง)
 *   slf : GET ที่ path ของการนำเข้า กยศ. (PR #120) ตอบ 405 = มี route (รับ POST อย่างเดียว) · 404 = ยังไม่มี
 * enabled = false (ไม่มีสิทธิ์ / งวดไม่ใช่ร่าง) → ไม่ยิงคำขอ
 */
export default function useImportSupport(ym, enabled) {
  const { year, month } = ym
  const key = `${year}-${month}`
  const [state, setState] = useState({ key: null, ...NONE })
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    const set = (kind) => { if (alive) setState((s) => ({ ...(s.key === key ? s : NONE), key, [kind]: true })) }
    apiAuth(`/hr/payroll/coop/${year}/${month}`).then(() => set("coop")).catch(() => {})
    apiAuth(`/hr/payroll/import/slf/${year}/${month}`).catch((e) => { if (e.status === 405) set("slf") })
    return () => { alive = false }
  }, [enabled, key, year, month])
  return enabled && state.key === key ? { coop: state.coop, slf: state.slf } : NONE
}
