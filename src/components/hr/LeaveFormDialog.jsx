// src/components/hr/LeaveFormDialog.jsx
// ─────────────────────────────────────────────────────────────────────────────
// พรีวิวใบลา A4 + พิมพ์ / บันทึกเป็น PDF จากเบราว์เซอร์ (printPage — CSS .salary-cert-print ใน index.css
// ซ่อนทุกอย่างให้เหลือแผ่นเดียว) · ใช้ทั้งฝั่ง HR และใบลาของตัวเอง
//
//   <LeaveFormDialog target={{ employeeId, leaveId, leave? }} onClose={() => setTarget(null)} />
//   <LeaveFormDialog target={{ self: true, leaveId, leave? }} onClose={…} />
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react"
import { Printer } from "lucide-react"
import { printPage } from "../../lib/files"
import { loadLeaveForm } from "../../lib/leaveForm"
import { cx, primaryBtnCls } from "../../lib/styles"
import { ErrorState, Sheet, Skeleton } from "../ui"
import { PrintPortal, ScaledSheet } from "./SalaryCertificateDocument"
import { LeaveFormSheet } from "./LeaveFormDocument"

const btn = "h-12 md:pointer-fine:h-10 gap-2"

export default function LeaveFormDialog({ target, onClose }) {
  const open = !!target
  const [state, setState] = useState({ key: null, data: null, error: "" })
  const [reloadTick, setReloadTick] = useState(0)
  const [printedAt, setPrintedAt] = useState(() => new Date())
  const key = target ? `${target.employeeId}:${target.leaveId}:${reloadTick}` : null

  useEffect(() => {
    if (!target) return undefined
    let alive = true
    loadLeaveForm(target)
      .then((data) => { if (alive) setState({ key, data, error: "" }) })
      .catch((e) => { if (alive) setState({ key, data: null, error: e?.message || "โหลดข้อมูลใบลาไม่สำเร็จ" }) })
    return () => { alive = false }
  }, [target, key])

  const ready = state.key === key
  const data = ready ? state.data : null
  const error = ready ? state.error : ""

  const print = () => {
    setPrintedAt(new Date())
    // ให้ React วาดเวลาพิมพ์ใหม่ก่อนเปิดหน้าต่างพิมพ์
    requestAnimationFrame(() => requestAnimationFrame(() => printPage()))
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title="ใบลา"
        subtitle={data ? `เลขที่ ${data.docNo} · ${data.name}` : target ? `เลขที่ ${target.leaveId}` : ""}
        size="full"
        initialFocus={null}
        footer={
          <div className="grid gap-3 md:flex md:justify-end md:gap-2">
            <button type="button" onClick={print} disabled={!data} className={cx(primaryBtnCls, btn)}>
              <Printer aria-hidden="true" className="size-4" strokeWidth={1.75} />
              พิมพ์ / บันทึก PDF
            </button>
          </div>
        }
      >
        {error ? (
          <ErrorState message={error} onRetry={() => setReloadTick((n) => n + 1)} />
        ) : data ? (
          <div className="rounded-xl bg-gray-100 p-3 md:p-5 dark:bg-canvas">
            <ScaledSheet className="mx-auto max-w-[794px]">
              <LeaveFormSheet data={data} printedAt={printedAt} />
            </ScaledSheet>
          </div>
        ) : (
          <div className="rounded-xl bg-gray-100 p-3 md:p-5 dark:bg-canvas" aria-busy="true">
            <Skeleton className="mx-auto block aspect-[210/297] w-full max-w-[794px]" />
            <span className="sr-only">กำลังโหลดใบลา…</span>
          </div>
        )}
      </Sheet>
      {open && data && (
        <PrintPortal>
          <LeaveFormSheet data={data} printedAt={printedAt} />
        </PrintPortal>
      )}
    </>
  )
}
