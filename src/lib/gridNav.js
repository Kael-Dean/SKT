// src/lib/gridNav.js
// เลื่อนช่องกรอกในตารางด้วยปุ่มลูกศร (แบบสเปรดชีต) — ผูกที่ตัวครอบเดียว (onKeyDown) ใช้ได้กับทุกตารางข้างใน
//   ↑ / ↓  = ช่องเดียวกันของแถวบน / ล่าง (ข้ามแถวที่ไม่มีช่องกรอก)
//   ← / →  = ช่องกรอกก่อนหน้า / ถัดไปในแถวเดียวกัน — เลื่อนเมื่อเคอร์เซอร์อยู่ขอบข้อความ (ไม่งั้นเลื่อนเคอร์เซอร์ตามปกติ)
//   ช่องที่เลื่อนไปถึงจะวางเคอร์เซอร์หน้าตัวอักษรแรก (ไม่ครอบทั้งช่อง)
//   ไม่ทำงานเมื่อกด Shift/Ctrl/Alt/Cmd, ระหว่างพิมพ์ภาษาไทยที่ยังไม่ยืนยัน (IME), ใน ComboBox, หรือถ้า handler อื่นจัดการปุ่มไปแล้ว (defaultPrevented)
const NAV_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"])
const TEXTLIKE = new Set(["text", "number", "search", "tel", "email", "url", "password", ""])

const usable = (el) =>
  el instanceof HTMLInputElement && TEXTLIKE.has(el.type) && !el.disabled && el.type !== "hidden" && el.offsetParent !== null &&
  el.getAttribute("role") !== "combobox"

const inputsIn = (cell) => [...cell.querySelectorAll("input")].filter(usable)

/** โฟกัสช่องแล้วให้เคอร์เซอร์อยู่หน้าตัวอักษรแรก (ไม่ครอบทั้งช่อง) */
export function focusAtStart(el) {
  el.focus()
  try { el.setSelectionRange(0, 0) } catch { /* type=number ไม่มี selection */ }
}
const go = focusAtStart

export function gridArrowNav(e) {
  if (!NAV_KEYS.has(e.key) || e.defaultPrevented) return
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.nativeEvent?.isComposing) return
  const t = e.target
  if (!usable(t)) return
  const cell = t.closest("td, th")
  const row = cell?.parentElement
  if (!cell || row?.tagName !== "TR") return

  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    const left = e.key === "ArrowLeft"
    let s = null
    let end = null
    try { s = t.selectionStart; end = t.selectionEnd } catch { /* type=number */ }
    if (s != null && end != null) {
      if (left ? s !== 0 : end !== t.value.length) return // ยังมีข้อความให้เลื่อนเคอร์เซอร์
    }
    const all = [...row.querySelectorAll("input")].filter(usable)
    const next = all[all.indexOf(t) + (left ? -1 : 1)]
    if (!next) return
    e.preventDefault()
    go(next)
    return
  }

  const step = e.key === "ArrowDown" ? 1 : -1
  const col = cell.cellIndex
  const siblings = [...row.parentElement.parentElement.querySelectorAll("tr")]
  const nth = inputsIn(cell).indexOf(t)
  for (let i = siblings.indexOf(row) + step; i >= 0 && i < siblings.length; i += step) {
    const target = siblings[i].cells?.[col]
    const list = target ? inputsIn(target) : []
    if (list.length) {
      e.preventDefault()
      go(list[Math.min(Math.max(nth, 0), list.length - 1)])
      return
    }
  }
}
