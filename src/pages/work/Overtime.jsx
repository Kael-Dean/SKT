// src/pages/work/Overtime.jsx
// ขออนุมัติทำงานล่วงเวลา (OT) — ฝั่งพนักงาน: ยื่นคำขอก่อนทำงาน + ดูรายการของฉัน + ยกเลิก + รายงานผลหลังทำงาน
// Spec: api-handoff 2026-11-17 · POST/GET /personnel/me/overtime · /{id}/cancel · /{id}/result
// เซิร์ฟเวอร์เป็นผู้ตัดสินกฎทั้งหมด — ฟอร์มนี้แค่ปิดปุ่ม/ใบ้ล่วงหน้า แล้วแสดง `detail` ของ backend ตามที่ได้
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import PageTitle from "../../components/PageTitle"
import FormApplicantHeader from "../../components/FormApplicantHeader"
import SelectDropdown from "../../components/SelectDropdown"
import ThaiDateField from "../../components/ThaiDateField"
import {
  OtChoice, OtField, OtLateBadge, OtResultBlock, OtStatusBadge, OtTypeLine, otInputCls, otInputErrCls,
} from "../../components/overtime/OtParts"
import { ConfirmDialog, EmptyState, ErrorState, SaveButton, Sheet, Skeleton, toast, useSaveStatus, revealFirstInvalid, SHEET_SAVED_MS } from "../../components/ui"
import { baseField, cx, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { hhmm } from "../../lib/approval"
import {
  OT_PLAN_OPTIONS, OT_TYPE_HINT, OT_TYPE_OPTIONS,
  canCancelOt, canReportOt, crossesMidnight, filingDeadlineText, fmtDuration, hasStarted,
  isPastFilingDeadline, otApi, spanMinutes, toMin,
} from "../../lib/overtime"
import { apiAuth } from "../../lib/api"

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]
const inputCls = cx(baseField, otInputCls)
const ERR = otInputErrCls
const cardCls = "rounded-2xl bg-white dark:bg-gray-800 shadow-sm ring-1 ring-gray-200/70 dark:ring-gray-700/70 p-5"

const pad2 = (n) => String(n).padStart(2, "0")
const isoToday = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
const fmtThaiDate = (iso) => {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number)
  if (!y || !m || !d) return "—"
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
}
const targetOptions = [{ value: "true", label: "ตามเป้า" }, { value: "false", label: "ไม่ตามเป้า" }]

const EMPTY_FORM = { ot_type: "", work_date: "", start_time: "", end_time: "", plan_status: "", task: "" }

/** เวลาปัจจุบันที่อัปเดตทุก 20 วินาที — ใช้ปิดปุ่มยื่นเมื่อถึงเวลาเริ่ม */
function useNow(ms = 20000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

// ─── ฟอร์มยื่นคำขอ ──────────────────────────────────────────────────────────
function OtForm({ onCreated, now }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState("")
  const [workHours, setWorkHours] = useState(null) // { start, end } จาก OOO settings — ใช้ใบ้ "นอกเวลา" เท่านั้น
  const save = useSaveStatus()
  const formRef = useRef(null)

  useEffect(() => {
    let alive = true
    apiAuth("/hr/out-of-office/settings")
      .then((s) => {
        const ws = toMin(s?.work_start)
        const we = toMin(s?.work_end)
        if (alive && ws != null && we != null) setWorkHours({ start: ws, end: we, startText: hhmm(s.work_start), endText: hhmm(s.work_end) })
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e))
    setSubmitError("")
  }

  const span = spanMinutes(form.start_time, form.end_time)
  const overnight = crossesMidnight(form.start_time, form.end_time)
  const deadline = form.start_time ? filingDeadlineText(form.start_time) : null
  const pastDeadline = !!form.work_date && !!form.start_time && isPastFilingDeadline(form.work_date, form.start_time, now)

  // ใบ้เบา ๆ: นอกเวลา แต่ช่วงที่เลือกทับเวลาทำงาน (แตะขอบได้ เช่น 16:30–19:00)
  const overlapsWork = useMemo(() => {
    if (form.ot_type !== "after_hours" || !workHours || span == null) return false
    const s = toMin(form.start_time)
    const e = s + span
    return s < workHours.end && e > workHours.start
  }, [form.ot_type, form.start_time, span, workHours])

  const validate = () => {
    const e = {}
    if (!form.ot_type) e.ot_type = "เลือกประเภท"
    if (!form.work_date) e.work_date = "เลือกวันที่"
    if (!form.start_time) e.start_time = "ระบุเวลาเริ่ม"
    if (!form.end_time) e.end_time = "ระบุเวลาสิ้นสุด"
    else if (form.start_time && form.start_time === form.end_time) e.end_time = "เวลาเริ่มและสิ้นสุดต้องไม่เท่ากัน"
    if (!form.plan_status) e.plan_status = "เลือกตามแผน หรือ ปรับแผน"
    if (!form.task.trim()) e.task = "ระบุงานที่ต้องมาทำ"
    if (pastDeadline) e.start_time = `เลยเวลายื่นแล้ว — ยื่นได้ช้าสุด ${deadline} น.`
    return e
  }

  const submit = async (ev) => {
    ev?.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) { revealFirstInvalid(formRef); return }
    setSubmitError("")
    save.start()
    try {
      await otApi.create({
        ot_type: form.ot_type,
        work_date: form.work_date,
        start_time: form.start_time,
        end_time: form.end_time,
        plan_status: form.plan_status,
        task: form.task.trim(),
      })
      save.fail()
      setForm(EMPTY_FORM)
      onCreated()
      toast.success("ยื่นคำขอ OT แล้ว รอผู้อนุมัติพิจารณา")
    } catch (err) {
      save.fail()
      setSubmitError(err?.message || "ยื่นคำขอไม่สำเร็จ")
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className={`${cardCls} space-y-4`} aria-labelledby="ot-form-title">
      <h2 id="ot-form-title" className="text-base font-semibold text-gray-900 dark:text-gray-100">ยื่นคำขอใหม่</h2>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        ต้องได้รับอนุมัติก่อนเริ่มงาน — ยื่นได้ช้าสุดก่อนเวลาเริ่ม 1 นาที เป็นการบันทึกเท่านั้น ไม่คำนวณเงินเดือนอัตโนมัติ
      </p>
      <FormApplicantHeader />

      <div>
        <OtChoice
          id="ot-type" legend="ประเภท" name="ot_type" cols={3}
          value={form.ot_type} options={OT_TYPE_OPTIONS} onChange={(v) => set("ot_type", v)} error={errors.ot_type}
        />
        {form.ot_type && (
          <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{OT_TYPE_HINT[form.ot_type]}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
        <OtField id="ot-date" label="วันที่ทำงาน" required error={errors.work_date}>
          <ThaiDateField
            id="ot-date" value={form.work_date} min={isoToday()} error={!!errors.work_date}
            onChange={(e) => set("work_date", e.target.value)} className={inputCls}
            aria-describedby={errors.work_date ? "ot-date-err" : undefined}
          />
        </OtField>
        </div>
        <OtField id="ot-start" label="เวลาเริ่ม" required error={errors.start_time}>
          <input
            id="ot-start" type="time" value={form.start_time}
            onChange={(e) => set("start_time", e.target.value)}
            aria-invalid={errors.start_time ? true : undefined}
            aria-describedby={errors.start_time ? "ot-start-err" : undefined}
            className={cx(inputCls, errors.start_time && ERR)}
          />
        </OtField>
        <OtField id="ot-end" label="เวลาสิ้นสุด" required error={errors.end_time}>
          <input
            id="ot-end" type="time" value={form.end_time}
            onChange={(e) => set("end_time", e.target.value)}
            aria-invalid={errors.end_time ? true : undefined}
            aria-describedby={errors.end_time ? "ot-end-err" : undefined}
            className={cx(inputCls, errors.end_time && ERR)}
          />
        </OtField>
      </div>

      {(span != null || deadline) && (
        <div className="space-y-1 text-sm" aria-live="polite">
          {span != null && (
            <p className="text-gray-700 dark:text-gray-300">
              รวม <span className="font-semibold tabular-nums">{fmtDuration(span)}</span>
              {overnight && <span className="text-gray-500 dark:text-gray-400"> · สิ้นสุดวันถัดไป</span>}
            </p>
          )}
          {deadline && (
            <p className={cx("text-xs", pastDeadline ? "font-medium text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400")}>
              {pastDeadline
                ? `เลยเวลายื่นแล้ว — ยื่นได้ช้าสุด ${deadline} น. ของวันที่ทำงาน`
                : `ยื่นได้ช้าสุด ${deadline} น. (ก่อนเริ่มงาน 1 นาที)`}
            </p>
          )}
          {overlapsWork && workHours && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              ช่วงนี้ทับเวลาทำงาน {workHours.startText}–{workHours.endText} น. — ประเภท "นอกเวลา" ไม่ผ่าน ให้เริ่มหลัง {workHours.endText} น. หรือเปลี่ยนประเภท
            </p>
          )}
        </div>
      )}

      <OtChoice
        id="ot-plan" legend="สถานะแผน" name="plan_status"
        value={form.plan_status} options={OT_PLAN_OPTIONS} onChange={(v) => set("plan_status", v)} error={errors.plan_status}
      />

      <OtField id="ot-task" label="งานที่ต้องมาทำ" required error={errors.task}>
        <textarea
          id="ot-task" rows={3} value={form.task} maxLength={1000}
          onChange={(e) => set("task", e.target.value)}
          aria-invalid={errors.task ? true : undefined}
          aria-describedby={errors.task ? "ot-task-err" : undefined}
          className={cx(inputCls, "resize-y", errors.task && ERR)}
        />
      </OtField>

      {submitError && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
          {submitError}
        </p>
      )}

      <button
        type="submit"
        disabled={save.saving || pastDeadline}
        className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-sm transition-colors duration-200 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-gray-800 focus-visible:ring-indigo-500"
      >
        {save.saving && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />}
        {save.saving ? "กำลังส่ง..." : "ส่งคำขอ"}
      </button>
    </form>
  )
}

// ─── Sheet รายงานผล ─────────────────────────────────────────────────────────
function ReportSheet({ target, onClose, onSaved }) {
  const [f, setF] = useState({ actual_start: "", actual_end: "", result: "", target_met: "" })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState("")
  const save = useSaveStatus()
  const bodyRef = useRef(null)

  useEffect(() => {
    if (!target) return
    setErrors({})
    setServerError("")
    setF({
      actual_start: hhmm(target.actual_start !== undefined && target.actual_start ? target.actual_start : target.start_time),
      actual_end: hhmm(target.actual_end ? target.actual_end : target.end_time),
      result: target.result || "",
      target_met: target.target_met == null ? "" : String(target.target_met),
    })
  }, [target])

  const set = (k, v) => {
    setF((p) => ({ ...p, [k]: v }))
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e))
    setServerError("")
  }

  const submit = async () => {
    const e = {}
    if (!f.actual_start) e.actual_start = "ระบุเวลาเริ่มจริง"
    if (!f.actual_end) e.actual_end = "ระบุเวลาสิ้นสุดจริง"
    else if (f.actual_start === f.actual_end) e.actual_end = "เวลาเริ่มและสิ้นสุดต้องไม่เท่ากัน"
    if (!f.result.trim()) e.result = "ระบุผลที่เกิดขึ้น"
    if (f.target_met === "") e.target_met = "เลือกตามเป้า หรือ ไม่ตามเป้า"
    setErrors(e)
    if (Object.keys(e).length) { revealFirstInvalid(bodyRef); return }
    save.start()
    try {
      await otApi.report(target.id, {
        actual_start: f.actual_start,
        actual_end: f.actual_end,
        result: f.result.trim(),
        target_met: f.target_met === "true",
      })
      toast.success("บันทึกรายงานผลแล้ว")
      save.succeed(() => { onSaved(); onClose() }, SHEET_SAVED_MS)
    } catch (err) {
      save.fail()
      setServerError(err?.message || "บันทึกรายงานผลไม่สำเร็จ")
    }
  }

  const corrected = !!target?.reported_at
  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      busy={save.saving}
      size="md"
      title={corrected ? "แก้ไขรายงานผล OT" : "รายงานผล OT"}
      subtitle={target ? `${fmtThaiDate(target.work_date)} · แผน ${hhmm(target.start_time)}–${hhmm(target.end_time)} น.` : undefined}
      footer={
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={save.saving} className={cx(neutralBtnCls, "h-12 md:h-10")}>ยกเลิก</button>
          <SaveButton status={save.status} onClick={submit} className="h-12 md:h-10">บันทึกรายงาน</SaveButton>
        </div>
      }
    >
      <div ref={bodyRef} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <OtField id="rp-start" label="เวลาเริ่มจริง" required error={errors.actual_start}>
            <input
              id="rp-start" type="time" value={f.actual_start} onChange={(e) => set("actual_start", e.target.value)}
              aria-invalid={errors.actual_start ? true : undefined}
              className={cx(inputCls, errors.actual_start && ERR)}
            />
          </OtField>
          <OtField id="rp-end" label="เวลาสิ้นสุดจริง" required error={errors.actual_end}>
            <input
              id="rp-end" type="time" value={f.actual_end} onChange={(e) => set("actual_end", e.target.value)}
              aria-invalid={errors.actual_end ? true : undefined}
              className={cx(inputCls, errors.actual_end && ERR)}
            />
          </OtField>
        </div>
        <OtField id="rp-result" label="ผลเป็นอย่างไร" required error={errors.result}>
          <textarea
            id="rp-result" rows={3} value={f.result} maxLength={1000} onChange={(e) => set("result", e.target.value)}
            aria-invalid={errors.result ? true : undefined}
            className={cx(inputCls, "resize-y", errors.result && ERR)}
          />
        </OtField>
        <OtChoice
          id="rp-target" legend="ผลเทียบเป้า" name="target_met"
          value={f.target_met} options={targetOptions} onChange={(v) => set("target_met", v)} error={errors.target_met}
        />
        {corrected && (
          <p className="text-xs text-gray-500 dark:text-gray-400">ส่งซ้ำได้เพื่อแก้ไขรายงาน — ระบบจะบันทึกเวลารายงานล่าสุด</p>
        )}
        {serverError && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{serverError}</p>
        )}
      </div>
    </Sheet>
  )
}

// ─── รายการของฉัน ───────────────────────────────────────────────────────────
function MyList({ reloadKey, now, onReport, onCancel }) {
  const today = new Date()
  const [year, setYear] = useState(String(today.getFullYear()))
  const [month, setMonth] = useState(String(today.getMonth() + 1))
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const data = await otApi.mine(year, month)
      setItems(Array.isArray(data) ? data : [])
    } catch (e) {
      setError(e?.message || "โหลดรายการไม่สำเร็จ")
    } finally {
      setLoading(false)
    }
  }, [year, month])
  useEffect(() => { load() }, [load, reloadKey])

  const yearOptions = useMemo(() => {
    const y = new Date().getFullYear()
    return [y + 1, y, y - 1, y - 2].map((v) => ({ value: String(v), label: `พ.ศ. ${v + 543}` }))
  }, [])
  const monthOptions = THAI_MONTHS.map((label, i) => ({ value: String(i + 1), label }))

  return (
    <section className={`${cardCls} space-y-4`} aria-labelledby="ot-mine-h">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="ot-mine-h" className="text-base font-semibold text-gray-900 dark:text-gray-100">
          คำขอของฉัน
          {!loading && !error && (
            <span className="ml-2 text-sm font-normal text-gray-500 dark:text-gray-400 tabular-nums">{items.length} รายการ</span>
          )}
        </h2>
        <div className="flex gap-2">
          <div className="w-36"><SelectDropdown options={monthOptions} value={month} onChange={setMonth} placeholder="เดือน" /></div>
          <div className="w-32"><SelectDropdown options={yearOptions} value={year} onChange={setYear} placeholder="ปี" /></div>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="กำลังโหลดรายการ">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
      ) : !error && items.length === 0 ? (
        <EmptyState title="ไม่มีคำขอในช่วงนี้" description="ยังไม่มีคำขอ OT ในเดือนนี้ ยื่นคำขอได้จากฟอร์มด้านซ้าย" />
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700/70">
          {items.map((r) => {
            const cancellable = canCancelOt(r, now)
            const reportable = canReportOt(r, now)
            const started = hasStarted(r, now)
            return (
              <li key={r.id} className="space-y-2.5 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 dark:text-gray-100">{fmtThaiDate(r.work_date)}</p>
                    <p className="tabular-nums text-sm text-gray-700 dark:text-gray-300">
                      {hhmm(r.start_time)}–{hhmm(r.end_time)} น.
                      {crossesMidnight(r.start_time, r.end_time) && <span className="text-gray-500 dark:text-gray-400"> (ถึงวันถัดไป)</span>}
                    </p>
                    <OtTypeLine r={r} />
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <OtStatusBadge status={r.status} />
                    <OtLateBadge r={r} />
                  </div>
                </div>
                <p className="break-words text-sm text-gray-800 dark:text-gray-200">{r.task}</p>
                {r.status === "rejected" && r.reject_reason && (
                  <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
                    เหตุผลที่ไม่อนุมัติ: {r.reject_reason}
                  </p>
                )}
                <OtResultBlock r={r} />
                {(cancellable || reportable) && (
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    {cancellable && (
                      <button type="button" onClick={() => onCancel(r)} className={cx(neutralBtnCls, "h-11 md:h-9")}>ยกเลิกคำขอ</button>
                    )}
                    {reportable && (
                      <button type="button" onClick={() => onReport(r)} className={cx(primaryBtnCls, "h-11 md:h-9")}>
                        {r.reported_at ? "แก้ไขรายงานผล" : "รายงานผล"}
                      </button>
                    )}
                  </div>
                )}
                {r.status === "approved" && started && !r.reported_at && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">เริ่มงานแล้ว — อย่าลืมรายงานผลหลังทำงานเสร็จ</p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ─── page ───────────────────────────────────────────────────────────────────
export default function Overtime() {
  const now = useNow()
  const [reloadKey, setReloadKey] = useState(0)
  const [reportTarget, setReportTarget] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState("")
  const reload = () => setReloadKey((k) => k + 1)

  const doCancel = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    setCancelError("")
    try {
      await otApi.cancel(cancelTarget.id)
      toast.success("ยกเลิกคำขอ OT แล้ว")
      setCancelTarget(null)
      reload()
    } catch (e) {
      setCancelError(e?.message || "ยกเลิกไม่สำเร็จ")
    } finally {
      setCancelling(false)
    }
  }

  return (
    <div className="w-full space-y-5 pb-12">
      <PageTitle title="ขออนุมัติทำงานล่วงเวลา" />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] items-start">
        <OtForm now={now} onCreated={reload} />
        <MyList reloadKey={reloadKey} now={now} onReport={setReportTarget} onCancel={(r) => { setCancelError(""); setCancelTarget(r) }} />
      </div>

      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} onSaved={reload} />

      <ConfirmDialog
        open={!!cancelTarget}
        title="ยกเลิกคำขอ OT นี้?"
        description={cancelTarget ? `${fmtThaiDate(cancelTarget.work_date)} ${hhmm(cancelTarget.start_time)}–${hhmm(cancelTarget.end_time)} น. — ยกเลิกได้จนกว่าจะถึงเวลาเริ่มงาน` : ""}
        confirmLabel="ยกเลิกคำขอ"
        cancelLabel="ไม่ยกเลิก"
        tone="danger"
        initialFocus="cancel"
        loading={cancelling}
        error={cancelError}
        onConfirm={doCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  )
}
