// src/pages/work/buy/DuplicateSerialDialog.jsx
// คำเตือนเลขที่ใบชั่ง/ใบเบิกเงินซ้ำ (หรือเช็คไม่สำเร็จ) ก่อนบันทึกออเดอร์ซื้อ
import { ConfirmDialog } from "../../../components/ui"
import { fmtDateTh } from "../../../lib/approvalActions"
import { nf, thb } from "./buyShared"
import { isSameOrder } from "./duplicateSerial"

const MAX_ROWS = 3

/** prompt: null | { serial, failed, matches, draft } */
export default function DuplicateSerialDialog({ prompt, onConfirm, onCancel }) {
  if (!prompt) return null
  const { serial, failed, matches, draft } = prompt
  const exact = matches.filter((r) => isSameOrder(r, draft))
  // ออเดอร์ที่ตรงกันทุกอย่างขึ้นก่อน เพื่อไม่ให้ถูกตัดออกจากรายการที่แสดง
  const ordered = [...exact, ...matches.filter((r) => !exact.includes(r))]

  const title = failed
    ? "ตรวจเลขที่ใบซ้ำไม่ได้"
    : exact.length
      ? "ออเดอร์นี้น่าจะบันทึกไปแล้ว"
      : "เลขที่ใบนี้ถูกใช้แล้ว"
  const description = failed
    ? `ยังไม่รู้ว่าเลข ${serial} เคยบันทึกแล้วหรือไม่ ควรเปิดดูรายการออเดอร์ก่อน`
    : `สาขานี้มีออเดอร์ซื้อเลขที่ ${serial} อยู่แล้ว ${nf(matches.length)} รายการ ตรวจกับใบจริงก่อนบันทึก`

  return (
    <ConfirmDialog
      open
      title={title}
      description={description}
      confirmLabel="บันทึกต่อ"
      cancelLabel="กลับไปตรวจ"
      tone={exact.length ? "danger" : "primary"}
      initialFocus="cancel"
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      {ordered.length > 0 && (
        <>
          <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-line dark:border-line">
            {ordered.slice(0, MAX_ROWS).map((r) => (
              <li key={r.id} className="px-3.5 py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-words font-semibold">
                    {`${r.first_name ?? ""} ${r.last_name ?? ""}`.trim() || "ไม่ระบุชื่อ"}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{thb(Number(r.price) || 0)}</span>
                </div>
                <div className="mt-0.5 text-gray-500 dark:text-gray-400">
                  {[fmtDateTh(String(r.date ?? "").slice(0, 10)), `${nf(Number(r.weight) || 0)} กก.`, r.klang_name]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {exact.includes(r) && (
                  <div className="mt-1 font-medium text-red-700 dark:text-red-300">
                    ลูกค้า น้ำหนัก และยอดเงินตรงกับรายการนี้
                  </div>
                )}
              </li>
            ))}
          </ul>
          {ordered.length > MAX_ROWS && (
            <p className="mt-2 text-gray-500 dark:text-gray-400">และอีก {nf(ordered.length - MAX_ROWS)} รายการ</p>
          )}
        </>
      )}
    </ConfirmDialog>
  )
}
