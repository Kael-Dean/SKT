// src/components/hr/PayrollExclusions.jsx
// นำคนออกจากงวดเงินเดือน — ฟอร์มเหตุผล + รายการที่ถูกนำออก (api-handoff section51A1)
//   <PayrollExcludeSheet target={{ employee_id, name }} ym … />  เลือก "ไม่จ่ายเดือนนี้" หรือ "ไม่อยู่ในระบบเงินเดือน" + เหตุผลบังคับ
//   <PayrollExclusionsPanel data canEdit … />                     รายชื่อที่ข้ามเดือนนี้ + บัญชีที่ไม่อยู่ในระบบ พร้อมปุ่มนำกลับ
import { useEffect, useState } from "react"
import { UserMinus } from "lucide-react"
import { baseField, cardCls, cx, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { Sheet, toast } from "../ui"
import { apiDetail } from "../../lib/apiErrors"
import { exclusionName, markOffRoster, skipEmployee, undoOffRoster, undoSkip } from "../../lib/payrollExclusions"
import { fmtPayMonth } from "../../lib/payroll"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const MODES = [
  { value: "skip", label: "ไม่จ่ายเดือนนี้", hint: "เจ้าหน้าที่จริงที่เดือนนี้ไม่ได้รับเงินเดือน เช่น ขาดงานต่อเนื่อง — ลบรายการร่างของเดือนนี้ ข้อมูลที่คีย์ไว้ยังอยู่ นำกลับแล้วสร้างใหม่ได้" },
  { value: "roster", label: "ไม่อยู่ในระบบเงินเดือน", hint: "บัญชีที่ไม่ใช่เจ้าหน้าที่ (เช่น บัญชีผู้ดูแลระบบ) — ไม่ปรากฏในเงินเดือนทุกเดือน และลบรายการร่างของทุกงวดร่าง" },
]

export function PayrollExcludeSheet({ target, ym, onClose, onDone }) {
  const open = !!target
  const [mode, setMode] = useState("skip")
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [result, setResult] = useState(null) // { warnings, mode, deleted }

  useEffect(() => { if (open) { setMode("skip"); setReason(""); setErr(""); setResult(null) } }, [open, target?.employee_id])

  const submit = async () => {
    if (!reason.trim()) { setErr("กรุณาระบุเหตุผล"); return }
    setBusy(true)
    setErr("")
    try {
      if (mode === "skip") {
        const res = await skipEmployee(ym, target.employee_id, reason.trim())
        const warnings = Array.isArray(res?.warnings) ? res.warnings : []
        if (warnings.length) setResult({ mode, warnings }) // ต้องให้ HR เห็นก่อนปิด — รายการหักที่เดือนนี้จะไม่ถูกหัก
        else { toast.success("นำออกจากงวดนี้แล้ว", { description: target.name }); onDone?.(); onClose?.() }
        if (warnings.length) onDone?.()
      } else {
        const res = await markOffRoster(target.employee_id, reason.trim())
        const n = Array.isArray(res?.deleted_draft_payouts) ? res.deleted_draft_payouts.length : 0
        toast.success("ตั้งเป็นไม่อยู่ในระบบเงินเดือนแล้ว", { description: n ? `${target.name} · ลบรายการร่าง ${n} งวด` : target.name })
        onDone?.()
        onClose?.()
      }
    } catch (e) {
      setErr(apiDetail(e) || e?.message || "ทำรายการไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  const footer = result ? (
    <div className="flex justify-end"><button type="button" onClick={onClose} className={cx(primaryBtnCls, "h-12 md:pointer-fine:h-10")}>รับทราบ</button></div>
  ) : (
    <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
      <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, "h-12 md:pointer-fine:h-10")}>ยกเลิก</button>
      <button type="button" onClick={submit} disabled={busy || !reason.trim()} className={cx(primaryBtnCls, "h-12 md:pointer-fine:h-10")}>{busy ? "กำลังบันทึก…" : "นำออก"}</button>
    </div>
  )

  return (
    <Sheet open={open} onClose={onClose} busy={busy} title={result ? "นำออกจากงวดนี้แล้ว" : "นำออกจากงวดเงินเดือน"} subtitle={target ? `${target.name} · งวด ${fmtPayMonth(ym.year, ym.month, { long: true })}` : undefined} size="md" footer={footer}>
      {result ? (
        <div className="space-y-3">
          <p className="text-sm text-gray-700 dark:text-gray-300">รายการต่อไปนี้จะ<strong>ไม่ถูกหัก</strong>ในเดือนนี้ — ฝ่ายบุคคลต้องเรียกเก็บทางอื่น:</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900 dark:text-amber-200">
            {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      ) : (
        <div className="space-y-4">
          <fieldset>
            <legend className={labelCls}>ประเภท</legend>
            <div className="mt-1 space-y-2">
              {MODES.map((m) => (
                <label key={m.value} className={cx("flex cursor-pointer gap-3 rounded-xl p-3 ring-1 ring-inset transition-colors", mode === m.value ? "bg-indigo-50 ring-indigo-300 dark:bg-indigo-500/10 dark:ring-indigo-400/40" : "ring-gray-200 hover:bg-gray-50 dark:ring-line dark:hover:bg-white/[.03]")}>
                  <input type="radio" name="excl-mode" value={m.value} checked={mode === m.value} onChange={() => setMode(m.value)} className="mt-1 size-4 accent-indigo-600" />
                  <span>
                    <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">{m.label}</span>
                    <span className="block text-xs text-gray-600 dark:text-gray-400">{m.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="excl-reason" className={labelCls}>เหตุผล (จำเป็น)</label>
            <input id="excl-reason" value={reason} onChange={(e) => setReason(e.target.value)} className={fieldCls} placeholder={mode === "skip" ? "เช่น ขาดงานต่อเนื่อง" : "เช่น บัญชีผู้ดูแลระบบ"} autoComplete="off" />
          </div>
          {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
        </div>
      )}
    </Sheet>
  )
}

/** รายชื่อที่ถูกนำออก — ข้ามเดือนนี้ + ไม่อยู่ในระบบเงินเดือน (ซ่อนถ้าว่างทั้งคู่) */
export function PayrollExclusionsPanel({ data, ym, canEdit, onChanged }) {
  const [busy, setBusy] = useState(null)
  const skipped = data?.skipped ?? []
  const roster = data?.off_roster ?? []
  if (!skipped.length && !roster.length) return null

  const act = async (key, fn, okMsg) => {
    setBusy(key)
    try { await fn(); toast.success(okMsg); onChanged?.() } catch (e) { toast.error("ทำรายการไม่สำเร็จ", { description: apiDetail(e) || e?.message }) } finally { setBusy(null) }
  }

  const Row = ({ r, kind }) => (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-gray-900 dark:text-gray-100">{exclusionName(r)}</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400">{r.reason}</span>
      </span>
      {canEdit && (
        <button
          type="button"
          disabled={busy === `${kind}-${r.employee_id}`}
          onClick={() => (kind === "skip"
            ? act(`${kind}-${r.employee_id}`, () => undoSkip(ym, r.employee_id), "นำกลับเข้างวดแล้ว — กดสร้างเงินเดือนของคนนี้ต่อ")
            : act(`${kind}-${r.employee_id}`, () => undoOffRoster(r.employee_id), "นำกลับเข้าระบบเงินเดือนแล้ว"))}
          className={cx(neutralBtnCls, "!h-9 !px-3 text-xs")}
        >
          {kind === "skip" ? "นำกลับ" : "นำกลับเข้าระบบเงินเดือน"}
        </button>
      )}
    </li>
  )

  return (
    <section className={cx(cardCls, "overflow-hidden")} aria-label="รายชื่อที่นำออกจากเงินเดือน">
      {skipped.length > 0 && (
        <div>
          <h4 className="flex items-center gap-2 px-4 pt-3 text-sm font-semibold text-gray-900 dark:text-gray-100"><UserMinus aria-hidden="true" className="size-4 text-amber-600" /> ไม่จ่ายเดือนนี้ ({skipped.length})</h4>
          <ul className="mt-1 divide-y divide-gray-100 dark:divide-line">{skipped.map((r) => <Row key={`s${r.employee_id}`} r={r} kind="skip" />)}</ul>
        </div>
      )}
      {roster.length > 0 && (
        <div className={skipped.length ? "border-t border-gray-100 dark:border-line" : ""}>
          <h4 className="px-4 pt-3 text-sm font-semibold text-gray-900 dark:text-gray-100">ไม่อยู่ในระบบเงินเดือน ({roster.length})</h4>
          <ul className="mt-1 divide-y divide-gray-100 dark:divide-line">{roster.map((r) => <Row key={`o${r.employee_id}`} r={r} kind="roster" />)}</ul>
        </div>
      )}
    </section>
  )
}
