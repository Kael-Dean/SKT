// src/pages/work/buy/duplicateSerial.js
// เช็คก่อนบันทึกว่าเลขที่ใบชั่ง/ใบเบิกเงินนี้มีออเดอร์ซื้อในสาขาเดียวกันแล้วหรือยัง
// backend ไม่กันเลขซ้ำ จึงเป็นเพียง "คำเตือน" — ผู้ใช้ยืนยันบันทึกต่อได้
import { apiAuth } from "../../../lib/api"
import { ALL_TIME_END, ALL_TIME_START } from "../../../lib/allTime"

const CHECK_TIMEOUT_MS = 10000
const norm = (v) => String(v ?? "").trim().toLowerCase()

/** ออเดอร์ซื้อเดิมที่ใช้เลขเดียวกันทั้งเลข (ใหม่สุดก่อน) — โยน error ถ้าเช็คไม่สำเร็จ */
export async function findOrdersBySerial(serial, branchId) {
  const key = norm(serial)
  if (!key) return []
  const params = new URLSearchParams({
    start_date: ALL_TIME_START,
    end_date: ALL_TIME_END,
    branch_id: String(branchId),
    q: String(serial).trim(),
  })
  const rows = await apiAuth(`/order/orders/buy-report?${params}`, { timeoutMs: CHECK_TIMEOUT_MS })
  if (!Array.isArray(rows)) throw new Error("unexpected response")
  // q ของ server ค้นแบบ "มีคำนี้อยู่" และค้นชื่อลูกค้าด้วย จึงต้องกรองให้ตรงทั้งเลข
  return rows.filter((r) => norm(r.order_serial) === key && Number(r.branch_location) === Number(branchId))
}

/** แถวเดิมที่ลูกค้า น้ำหนัก และยอดเงินตรงกับที่กำลังจะบันทึก = น่าจะบันทึกไปแล้ว */
export function isSameOrder(row, draft) {
  const name = (v) => String(v ?? "").replace(/\s+/g, "")
  return (
    name(`${row.first_name ?? ""}${row.last_name ?? ""}`) === name(draft.customerName) &&
    Math.abs(Number(row.weight) - draft.weight) < 0.001 &&
    Math.abs(Number(row.price) - draft.price) < 0.005
  )
}
