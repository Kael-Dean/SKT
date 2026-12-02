// src/pages/hr/tabs/HRPayrollPayoutSheet.jsx
// ─────────────────────────────────────────────────────────────────────────────
// รายละเอียดเงินเดือนหนึ่งคน + ปรับรายการด้วยมือ (เฉพาะงวด "ร่าง")
//   GET   /hr/employees/{user_id}/payroll   ประวัติ (หา record ตาม id — มีบรรทัดครบ รวม add_holiday_pay)
//   PR #118: add_pending = โบนัส · extra_leave_system = ยอดงดจ่ายวันลาที่ระบบคิด (HR กำหนดยอดเองได้ที่แท็บหักภายนอก)
//   GET   /hr/payroll/override-fields       บรรทัดที่ override ได้ (field, label) ตามลำดับสลิป
//   PATCH /hr/payroll/{id}                  { reason*, <field>: amount, clear: [field], days_worked }
//                                           ทุกบรรทัด override ได้ · ค่าคงอยู่ผ่านคำนวณใหม่/คีย์หักภายนอก/นำเข้า · ไม่ข้ามเดือน
//                                           gross/net คำนวณจากบรรทัด — ห้ามส่ง final_payout (422)
//   แถวจาก GET /hr/payroll มี overrides[] { field, label, amount, system_amount, reason, set_by, set_at }
//   งวดที่ไม่ใช่ร่าง → backend ตอบ 409 (หน้าเว็บปิดฟอร์มไว้ก่อน)
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useId, useState } from "react"
import { apiAuth } from "../../../lib/api"
import { useCan } from "../../../lib/permissions"
import { EXTRA_LEAVE_LABEL, OVERRIDE_FIELDS_FALLBACK, fmtDateTime, fmtPayMonth, hasMonthlyLines, money, overrideMap, parsePayMonth, toNum } from "../../../lib/payroll"
import { cx, baseField, errorTextCls, helpTextCls, labelCls, neutralBtnCls, primaryBtnCls, submitBtnCls } from "../../../lib/styles"
import { Sheet, toast, SkeletonText } from "../../../components/ui"
import PayoutLines from "../../../components/hr/PayoutLines"
import StatusMsg from "../../../components/hr/StatusMsg"

const inputCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm tabular-nums")
const btnCls = "h-12 md:pointer-fine:h-10"

const LOAN_WARNING = "ปิดงวดแล้วงวดเงินกู้จะถูกบันทึกว่าชำระครบ ถ้ายอดมากกว่า 0"

const str = (v) => (v == null ? "" : String(Number(v)))
const historyList = (d) => (Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [])

/**
 * payout   แถวจาก GET /hr/payroll (id, user_id, employee_name, branch_name, month, net_payout, …)
 * isDraft  งวดของเดือนนี้ยังเป็นร่าง → ปรับรายการได้
 */
export default function HRPayrollPayoutSheet({ payout, isDraft, periodLabel, onClose, onSaved, onDownload, downloading }) {
  const uid = useId()
  const { can } = useCan()
  const canAdjust = can("hr.payroll.adjust")
  const canSlip = can("hr.payroll.payslip")
  const [record, setRecord] = useState(null)
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  const [fields, setFields] = useState(OVERRIDE_FIELDS_FALLBACK)
  const [overrides, setOverrides] = useState([])
  const [cleared, setCleared] = useState([]) // บรรทัดที่กด "ใช้ค่าของระบบ" ในฟอร์ม
  const [days, setDays] = useState("")

  // รายการบรรทัดที่ override ได้ — โหลดครั้งเดียวเมื่อเปิดฟอร์ม; ไม่สำเร็จใช้รายการสำรอง
  useEffect(() => {
    if (!editing || !canAdjust) return
    apiAuth("/hr/payroll/override-fields")
      .then((d) => {
        const list = (Array.isArray(d) ? d : d?.items || []).filter((f) => f?.field)
        if (list.length) setFields(list)
      })
      .catch(() => { /* ใช้รายการสำรอง */ })
  }, [editing, canAdjust])

  const load = (keepOverrides = false) => {
    if (!payout) return
    setRecord(payout)
    if (!keepOverrides) setOverrides(Array.isArray(payout.overrides) ? payout.overrides : [])
    if (!payout.user_id || !can("hr.payroll.history")) return
    setLoading(true)
    apiAuth(`/hr/employees/${payout.user_id}/payroll`)
      .then((d) => {
        const full = historyList(d).find((r) => String(r.id) === String(payout.id))
        if (full) setRecord({ ...payout, ...full })
      })
      .catch(() => { /* ใช้ข้อมูลจากแถวในตาราง */ })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    setEditing(false)
    setMsg(null)
    setErrors({})
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดใหม่เมื่อเปลี่ยนรายการเท่านั้น
  }, [payout?.id])

  const startEdit = () => {
    setForm(Object.fromEntries(fields.map((f) => [f.field, str(record?.[f.field] ?? 0)])))
    setCleared([])
    setDays(record?.days_worked != null ? String(Number(record.days_worked)) : "")
    setReason("")
    setErrors({})
    setMsg(null)
    setEditing(true)
  }

  const save = async () => {
    const errs = {}
    const body = {}
    for (const f of fields) {
      if (cleared.includes(f.field)) continue // ใช้ค่าของระบบ — ส่งใน clear แทน
      const v = (form[f.field] ?? "").trim()
      const n = Number(v === "" ? 0 : v)
      if (!Number.isFinite(n) || n < 0) { errs[f.field] = "กรอกตัวเลขตั้งแต่ 0 ขึ้นไป"; continue }
      if (n !== Number(record?.[f.field] ?? 0)) body[f.field] = n
    }
    if (isDaily) {
      const dv = days.trim()
      const dn = Number(dv)
      if (dv === "" || !Number.isFinite(dn) || dn < 0 || dn > 31) errs.days_worked = "กรอกจำนวนวัน 0–31"
      else if (dn !== Number(record.days_worked)) body.days_worked = dn
    }
    if (cleared.length) body.clear = cleared
    if (!reason.trim()) errs.reason = "ระบุเหตุผลของการปรับรายการ"
    setErrors(errs)
    if (Object.keys(errs).length) return
    if (Object.keys(body).length === 0) {
      setMsg({ tone: "warning", text: "ยังไม่ได้เปลี่ยนตัวเลขช่องใด" })
      return
    }
    body.reason = reason.trim()
    setSaving(true)
    setMsg(null)
    try {
      const res = await apiAuth(`/hr/payroll/${payout.id}`, { method: "PATCH", body })
      if (Array.isArray(res?.overrides)) setOverrides(res.overrides)
      toast.success("ปรับรายการเงินเดือนแล้ว", { description: payout.employee_name })
      setEditing(false)
      load(true)
      onSaved?.()
    } catch (err) {
      setMsg({ tone: "error", text: err.message || "บันทึกไม่สำเร็จ" })
    } finally {
      setSaving(false)
    }
  }

  const isDaily = record?.days_worked != null
  const ovMap = overrideMap(overrides)
  const toggleClear = (field) => setCleared((p) => (p.includes(field) ? p.filter((x) => x !== field) : [...p, field]))
  const monthly = hasMonthlyLines(record)
  const leaveOverridden = record?.extra_leave_system != null && toNum(record.extra_leave_system) !== toNum(record.deduct_extra_leave)

  const pm = parsePayMonth(payout?.month)
  const subtitle = [payout?.branch_name, pm ? fmtPayMonth(pm.year, pm.month, { long: true }) : null].filter(Boolean).join(" · ")

  const footer = editing ? (
    <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
      <button type="button" onClick={() => setEditing(false)} disabled={saving} className={cx(neutralBtnCls, btnCls)}>ยกเลิก</button>
      <button type="button" onClick={save} disabled={saving} className={cx(submitBtnCls, btnCls, "!rounded-xl !px-4 !py-0 md:!text-sm")}>
        {saving ? "กำลังบันทึก…" : "บันทึกการปรับ"}
      </button>
    </div>
  ) : (
    <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
      {canSlip ? (
        <button type="button" onClick={() => onDownload(payout.id)} disabled={downloading} className={cx(neutralBtnCls, btnCls)}>
          {downloading ? "กำลังโหลด…" : "สลิป PDF"}
        </button>
      ) : <span className="md:hidden" />}
      {canAdjust && isDraft ? (
        <button type="button" onClick={startEdit} disabled={loading} className={cx(primaryBtnCls, btnCls)}>ปรับรายการ</button>
      ) : (
        <button type="button" onClick={onClose} className={cx(neutralBtnCls, btnCls)}>ปิด</button>
      )}
    </div>
  )

  return (
    <Sheet
      open={!!payout}
      onClose={onClose}
      title={payout?.employee_name || "รายละเอียดเงินเดือน"}
      subtitle={subtitle || undefined}
      size="lg"
      busy={saving}
      footer={footer}
    >
      {loading && !record?.base_salary ? (
        <SkeletonText lines={6} />
      ) : editing ? (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); save() }}>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            แก้ได้ทุกบรรทัด · ยอดที่แก้จะอยู่ต่อแม้กด &quot;คำนวณใหม่&quot; คีย์รายการหักภายนอก หรือนำเข้าไฟล์ จนกว่าจะกด &quot;ใช้ค่าของระบบ&quot; · ไม่ข้ามไปเดือนถัดไป ·
            รายได้รวมและยอดสุทธิ (รายได้ − รายการหัก) คำนวณเองจากบรรทัด
          </p>
          {isDaily && (
            <div>
              <label htmlFor={`${uid}-days`} className={cx(labelCls, "md:!text-sm")}>จำนวนวันทำงาน (วัน)</label>
              <input
                id={`${uid}-days`}
                type="number"
                inputMode="decimal"
                min="0"
                max="31"
                step="0.5"
                value={days}
                onChange={(e) => setDays(e.target.value)}
                aria-invalid={errors.days_worked ? true : undefined}
                aria-describedby={`${uid}-days-hint`}
                className={cx(inputCls, errors.days_worked && "!border-red-500 dark:!border-red-400")}
              />
              {errors.days_worked
                ? <p className={errorTextCls}>{errors.days_worked}</p>
                : <p id={`${uid}-days-hint`} className={cx(helpTextCls, "md:text-xs")}>ลูกจ้างรายวัน — เปลี่ยนวันแล้วระบบคำนวณค่าจ้างใหม่จากจำนวนวัน</p>}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => {
              const key = f.field
              const id = `${uid}-${key}`
              const ov = ovMap[key]
              const willClear = cleared.includes(key)
              const label = key === "add_pending" && !monthly ? "เงินเพิ่มอื่น ๆ" : f.label
              return (
                <div key={key}>
                  <label htmlFor={id} className={cx(labelCls, "md:!text-sm")}>
                    {label} (บาท)
                    {ov && !willClear && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">แก้โดย HR</span>}
                  </label>
                  <input
                    id={id}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={willClear ? "" : form[key] ?? ""}
                    placeholder={willClear ? "ใช้ค่าของระบบ" : undefined}
                    disabled={willClear}
                    onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.value }))}
                    aria-invalid={errors[key] ? true : undefined}
                    aria-describedby={errors[key] ? `${id}-err` : key === "deduct_loan" ? `${id}-hint` : undefined}
                    className={cx(inputCls, errors[key] && "!border-red-500 dark:!border-red-400")}
                  />
                  {errors[key] && <p id={`${id}-err`} className={errorTextCls}>{errors[key]}</p>}
                  {ov && (
                    <p className={cx(helpTextCls, "md:text-xs")}>
                      ระบบ: <span className="tabular-nums">{money(ov.system_amount ?? 0)}</span>
                      {ov.reason ? ` · ${ov.reason}` : ""}{" "}
                      <button type="button" onClick={() => toggleClear(key)} className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900 dark:text-indigo-300 dark:hover:text-indigo-200">
                        {willClear ? "ยกเลิกการใช้ค่าของระบบ" : "ใช้ค่าของระบบ"}
                      </button>
                    </p>
                  )}
                  {key === "deduct_loan" && <p id={`${id}-hint`} className={cx(helpTextCls, "md:text-xs")}>{LOAN_WARNING}</p>}
                </div>
              )
            })}
          </div>
          <div>
            <label htmlFor={`${uid}-reason`} className={cx(labelCls, "md:!text-sm")}>เหตุผล <span className="text-red-600 dark:text-red-400">*</span></label>
            <input
              id={`${uid}-reason`}
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="เช่น เจ้าหน้าที่แจ้งเปลี่ยนยอดภาษี"
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={errors.reason ? `${uid}-reason-err` : `${uid}-reason-hint`}
              className={cx(inputCls, errors.reason && "!border-red-500 dark:!border-red-400")}
            />
            {errors.reason
              ? <p id={`${uid}-reason-err`} className={errorTextCls}>{errors.reason}</p>
              : <p id={`${uid}-reason-hint`} className={cx(helpTextCls, "md:text-xs")}>บันทึกไว้เป็นเหตุผลของทุกบรรทัดที่แก้ครั้งนี้</p>}
          </div>
          {msg && <StatusMsg msg={msg} />}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
      ) : (
        <div className="space-y-4">
          <PayoutLines record={record} overrides={overrides} />
          {overrides.length > 0 && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              บรรทัดที่มีป้าย &quot;แก้โดย HR&quot; ใช้ยอดที่แก้ — เอาเมาส์ชี้เพื่อดูยอดที่ระบบคิดและเหตุผล
            </p>
          )}
          {leaveOverridden && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {EXTRA_LEAVE_LABEL} ใช้ยอด <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">{money(record.deduct_extra_leave ?? 0)}</span>{" "}
              ต่างจากที่ระบบคิดได้ <span className="tabular-nums">{money(record.extra_leave_system)}</span>
            </p>
          )}
          {canAdjust && !isDraft && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              งวดนี้อยู่ในขั้น <span className="font-medium text-gray-900 dark:text-gray-100">{periodLabel}</span> — ปรับรายการได้เฉพาะงวดที่เป็นร่าง
            </p>
          )}
          {record?.processed_at && (
            <p className="text-xs text-gray-500 dark:text-gray-400">คำนวณเมื่อ {fmtDateTime(record.processed_at)}</p>
          )}
          {msg && <StatusMsg msg={msg} />}
        </div>
      )}
    </Sheet>
  )
}

