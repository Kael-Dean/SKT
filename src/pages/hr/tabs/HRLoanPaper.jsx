// src/pages/hr/tabs/HRLoanPaper.jsx
// 3K ข้อมูลเอกสารกู้ (กระดาษ) — backend Phase3/loan_paper_router.py
//   GET  /hr/loans/{id}/paper                          อ่าน: loan.record.paper / loan.view / loan.check.finance
//   PUT  /hr/loans/{id}/paper                          เขียน: loan.record.paper (หัวหน้าฝ่ายตรวจสอบ 105)
//   POST /hr/loans/{id}/guarantor-changes              บันทึกคำขอเปลี่ยนผู้ค้ำประกัน (สัญญา active เท่านั้น)
//   PUT  /hr/loans/{id}/guarantor-changes/{change_id}  แก้/บันทึกผล — ผล "อนุมัติ" สลับผู้ค้ำในสัญญาทันที แก้ไม่ได้อีก
//   GET  /hr/loans/{id}/application-pdf · /guarantor-changes/{change_id}/pdf  (reports_router.py)
// PUT /paper: ช่องของสัญญาที่ส่งไปจะถูกบันทึกทับ · list ที่ส่งไปแทนที่ของเดิม (ไม่ส่ง = คงเดิม)
// — หน้านี้ส่งทุกช่อง + prior_debts + guarantees ทุกครั้ง; collateral ไม่ส่ง (คงค่าเดิมใน backend)
import { useCallback, useEffect, useId, useMemo, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { apiAuth } from "../../../lib/api"
import { apiDetail } from "../../../lib/apiErrors"
import { fmtDateTimeTh } from "../../../lib/approvalActions"
import {
  cx, baseField, fieldDisabled, labelCls, helpTextCls, errorTextCls, primaryBtnCls, submitBtnCls, neutralBtnCls, iconBtnCls,
} from "../../../lib/styles"
import { Badge, ConfirmDialog, ErrorState, Skeleton, toast } from "../../../components/ui"
import ThaiDateField from "../../../components/ThaiDateField"
import SelectDropdown from "../../../components/SelectDropdown"
import { can } from "../../../lib/permissions"
import { money, thaiDate, todayIso } from "../../../lib/loans"
import { LoanPdfButton } from "./HRLoanSheets"

const fieldCls = cx(baseField, "!rounded-xl !px-3 !py-2 md:!text-sm")
const dateCls = "!rounded-xl !px-3 !py-2 md:!text-sm"
const errBorder = "!border-red-500 dark:!border-red-400"
const errText = (err, fallback) => apiDetail(err) || fallback

// ─── ช่องของแต่ละฟอร์ม ───────────────────────────────────────────────────────
// t: text | date | money | int · wide = กินสองคอลัมน์
const APPLICATION_FIELDS = [
  { k: "application_written_at", label: "เขียนที่" },
  { k: "application_date", label: "วันที่ในคำขอกู้", t: "date" },
  { k: "employment_contract_date", label: "วันที่ทำสัญญาจ้าง (ผู้กู้)", t: "date" },
  { k: "savings_balance", label: "เงินสะสมคงเหลือ (บาท)", t: "money" },
  { k: "savings_monthly", label: "ส่งเงินสะสมเดือนละ (บาท)", t: "money" },
  { k: "committee_secretary", label: "เลขานุการคณะทำงานกองทุนฯ" },
  { k: "committee_resolution", label: "บันทึกการวินิจฉัยของคณะทำงานฯ", wide: true },
]
const CONTRACT_FIELDS = [
  { k: "contract_no", label: "เลขที่หนังสือกู้" },
  { k: "loan_account_no", label: "เลขที่บัญชีเงินกู้" },
  { k: "contract_written_at", label: "เขียนที่" },
  { k: "net_received", label: "จำนวนเงินที่ผู้กู้ได้รับ (บาท)", t: "money" },
  { k: "paid_out_by", label: "ผู้จ่ายเงิน" },
  { k: "paid_out_amount", label: "จำนวนเงินที่จ่าย (บาท)", t: "money" },
  { k: "contract_witness_1", label: "พยาน คนที่ 1" },
  { k: "contract_witness_2", label: "พยาน คนที่ 2" },
]
const SPOUSE_FIELDS = [
  { k: "spouse_consent_name", label: "ชื่อคู่สมรสผู้ให้ความยินยอม" },
  { k: "spouse_consent_written_at", label: "เขียนที่" },
  { k: "spouse_consent_date", label: "วันที่", t: "date" },
  { k: "spouse_consent_witness_1", label: "พยาน คนที่ 1" },
  { k: "spouse_consent_witness_2", label: "พยาน คนที่ 2" },
]
const LOAN_FIELDS = [...APPLICATION_FIELDS, ...CONTRACT_FIELDS, ...SPOUSE_FIELDS]

const LETTER_FIELDS = [
  { k: "letter_no", label: "เลขที่หนังสือค้ำประกัน" },
  { k: "written_at", label: "เขียนที่" },
  { k: "letter_date", label: "วันที่", t: "date" },
  { k: "position", label: "ตำแหน่งผู้ค้ำประกัน" },
  { k: "employment_contract_date", label: "วันที่ทำสัญญาจ้าง (ผู้ค้ำ)", t: "date" },
  { k: "house_no", label: "บ้านเลขที่" },
  { k: "moo", label: "หมู่ที่" },
  { k: "village", label: "หมู่บ้าน" },
  { k: "sub_district", label: "ตำบล" },
  { k: "district", label: "อำเภอ" },
  { k: "province", label: "จังหวัด" },
  { k: "witness_1", label: "พยาน คนที่ 1" },
  { k: "witness_2", label: "พยาน คนที่ 2" },
]

const DEBT_KIND_OPTIONS = [
  { value: "consolidated", label: "หนี้ที่ขอรวม (ข้อ 2)" },
  { value: "existing", label: "หนี้เดิมที่ยังมีอยู่ (ข้อ 4)" },
]
const DEBT_FIELDS = [
  { k: "loan_type", label: "ประเภทเงินกู้" },
  { k: "contract_no", label: "เลขที่สัญญา" },
  { k: "contract_date", label: "วันที่สัญญา", t: "date" },
  { k: "remaining_principal", label: "ต้นเงินคงเหลือ (บาท)", t: "money" },
  { k: "purpose", label: "วัตถุประสงค์", wide: true },
]

const CHANGE_FIELDS_A = [
  { k: "request_date", label: "วันที่ยื่นคำขอ", t: "date" },
  { k: "outstanding", label: "หนี้คงเหลือ ณ วันยื่น (บาท)", t: "money" },
  { k: "letters_attached", label: "หนังสือค้ำประกันที่แนบ (ฉบับ)", t: "int" },
]
const CHANGE_FIELDS_B = [
  { k: "checked_by", label: "ผู้ตรวจสอบ" },
  { k: "checked_on", label: "วันที่ตรวจสอบ", t: "date" },
  { k: "meeting_no", label: "ประชุมคณะทำงานฯ ครั้งที่" },
  { k: "meeting_date", label: "วันที่ประชุม (วันที่มีผล)", t: "date" },
  { k: "manager_name", label: "ชื่อผู้จัดการ" },
]
const RESULT_OPTIONS = [
  { value: "pending", label: "รอพิจารณา" },
  { value: "approved", label: "อนุมัติ" },
  { value: "rejected", label: "ไม่อนุมัติ" },
]
const RESULT_TONE = { pending: "pending", approved: "success", rejected: "danger" }
const RESULT_LABEL = Object.fromEntries(RESULT_OPTIONS.map((o) => [o.value, o.label]))

// ─── helpers ──────────────────────────────────────────────────────────────────

const str = (v) => (v == null ? "" : String(v))

/** "" → null · ตัวเลขไม่ถูกต้อง → NaN */
function parseNum(v, int = false) {
  const s = String(v ?? "").replace(/,/g, "").trim()
  if (!s) return null
  const n = Number(s)
  if (!Number.isFinite(n) || (int && !Number.isInteger(n))) return NaN
  return n
}

/** ค่าที่จะส่งให้ backend ตามชนิดช่อง (ตัวเลขส่งเป็น string เพื่อไม่ให้ Decimal เพี้ยน) */
function toApi(f, v) {
  if (f.t === "money") { const n = parseNum(v); return n == null ? null : n.toFixed(2) }
  if (f.t === "int") return parseNum(v, true)
  const s = String(v ?? "").trim()
  return s || null
}

/** ข้อความ error ของช่องตัวเลข (null = ผ่าน) */
function numError(f, v) {
  if (f.t !== "money" && f.t !== "int") return null
  const n = parseNum(v, f.t === "int")
  if (n == null) return null
  if (Number.isNaN(n)) return f.t === "int" ? "กรอกเป็นจำนวนเต็ม" : "กรอกเป็นตัวเลข"
  if (n < 0) return "ต้องไม่ติดลบ"
  return null
}

const pick = (src, fields) => Object.fromEntries(fields.map((f) => [f.k, str(src?.[f.k])]))
const hasAny = (obj, fields) => fields.some((f) => String(obj?.[f.k] ?? "").trim() !== "")

function fromPaper(p) {
  const current = (p?.guarantees ?? []).filter((g) => !g.ended_on)
  const letterOf = (gid) => pick(current.find((g) => String(g.guarantor_id) === String(gid)), LETTER_FIELDS)
  return {
    loan: pick(p, LOAN_FIELDS),
    debts: (p?.prior_debts ?? []).map((d, i) => ({ _key: `d${d.id ?? i}`, kind: d.kind || "existing", linked_loan_id: d.linked_loan_id ?? null, ...pick(d, DEBT_FIELDS) })),
    letters: Object.fromEntries([p?.guarantor_1_id, p?.guarantor_2_id].filter((g) => g != null).map((g) => [String(g), letterOf(g)])),
  }
}

// ─── ช่องกรอก ─────────────────────────────────────────────────────────────────

function Field({ f, id, value, onChange, disabled, error }) {
  const errId = error ? `${id}-err` : undefined
  return (
    <div className={cx("min-w-0", f.wide && "sm:col-span-2")}>
      <label htmlFor={id} className={labelCls}>{f.label}</label>
      {f.t === "date" ? (
        <ThaiDateField id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={dateCls} />
      ) : (
        <input
          id={id}
          type="text"
          inputMode={f.t === "money" ? "decimal" : f.t === "int" ? "numeric" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={errId}
          className={cx(fieldCls, (f.t === "money" || f.t === "int") && "tabular-nums", disabled && fieldDisabled, error && errBorder)}
        />
      )}
      {error && <p id={errId} className={errorTextCls}>{error}</p>}
    </div>
  )
}

function FieldGrid({ fields, values, onChange, disabled, idBase, errors = {} }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {fields.map((f) => (
        <Field key={f.k} f={f} id={`${idBase}-${f.k}`} value={values[f.k] ?? ""} onChange={(v) => onChange(f.k, v)}
          disabled={disabled} error={errors[f.k]} />
      ))}
    </div>
  )
}

function Section({ title, hint, children, action }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="space-y-3 rounded-xl bg-gray-50 p-4 dark:bg-white/[.03]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={id} className="text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
          {hint && <p className={helpTextCls}>{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

// ─── แผงหลัก ──────────────────────────────────────────────────────────────────

/**
 * ข้อมูลเอกสาร (กระดาษ) ของสัญญาหนึ่งฉบับ — แสดงในแท็บของ LoanDetailSheet
 * startChange = เปิดฟอร์มเปลี่ยนผู้ค้ำประกันทันที (ลิงก์จากหน้าบันทึกออกจากงาน)
 */
export function LoanPaperPanel({ loanId, startChange = false, onChanged }) {
  const uid = useId()
  const canRecord = can("hr.loans.paper.record")
  const canPdf = can("hr.loans.paper.pdf")
  const [paper, setPaper] = useState(null)
  const [form, setForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [forbidden, setForbidden] = useState(false)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState("")
  const [dirty, setDirty] = useState(false)
  const [change, setChange] = useState(null) // null | { id?: number, initial?: object }

  const apply = useCallback((p) => {
    setPaper(p)
    setForm(fromPaper(p))
    setErrors({})
    setDirty(false)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      apply(await apiAuth(`/hr/loans/${loanId}/paper`))
    } catch (err) {
      if (err?.status === 403) setForbidden(true)
      else setError(errText(err, "โหลดข้อมูลเอกสารไม่สำเร็จ"))
    } finally {
      setLoading(false)
    }
  }, [loanId, apply])

  useEffect(() => { load() }, [load])

  const active = paper?.status === "active"
  useEffect(() => {
    if (startChange && active && canRecord) setChange((c) => c ?? {})
  }, [startChange, active, canRecord])

  const names = useMemo(() => {
    const m = new Map()
    for (const g of paper?.guarantees ?? []) if (g.guarantor_name) m.set(String(g.guarantor_id), g.guarantor_name)
    return m
  }, [paper])
  const personText = (id) => (id == null ? "—" : names.get(String(id)) ? `${names.get(String(id))} (รหัส ${id})` : `รหัส ${id}`)

  if (forbidden) return <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">บัญชีนี้ไม่มีสิทธิ์ดูข้อมูลเอกสารของสัญญา</p>
  if (loading && !paper) return <Skeleton className="h-64" rounded="rounded-xl" />
  if (error && !paper) return <ErrorState message={error} onRetry={load} />
  if (!paper || !form) return null

  const ro = !canRecord
  const setLoanField = (k, v) => { setForm((f) => ({ ...f, loan: { ...f.loan, [k]: v } })); setDirty(true) }
  const setLetterField = (gid) => (k, v) => { setForm((f) => ({ ...f, letters: { ...f.letters, [gid]: { ...f.letters[gid], [k]: v } } })); setDirty(true) }
  const setDebt = (i, k, v) => { setForm((f) => ({ ...f, debts: f.debts.map((d, j) => (j === i ? { ...d, [k]: v } : d)) })); setDirty(true) }
  const addDebt = () => { setForm((f) => ({ ...f, debts: [...f.debts, { _key: `n${Date.now()}`, kind: "existing", linked_loan_id: null, ...pick({}, DEBT_FIELDS) }] })); setDirty(true) }
  const removeDebt = (i) => { setForm((f) => ({ ...f, debts: f.debts.filter((_, j) => j !== i) })); setDirty(true) }

  const validate = () => {
    const e = {}
    for (const f of LOAN_FIELDS) { const m = numError(f, form.loan[f.k]); if (m) e[f.k] = m }
    form.debts.forEach((d, i) => { for (const f of DEBT_FIELDS) { const m = numError(f, d[f.k]); if (m) e[`debt${i}-${f.k}`] = m } })
    setErrors(e)
    const first = Object.keys(e)[0]
    if (first) {
      const id = first.startsWith("debt") ? `${uid}-${first}` : `${uid}-loan-${first}`
      document.getElementById(id)?.focus()
      return false
    }
    return true
  }

  const save = async () => {
    setSaveErr("")
    if (!validate()) return
    setSaving(true)
    try {
      const body = Object.fromEntries(LOAN_FIELDS.map((f) => [f.k, toApi(f, form.loan[f.k])]))
      body.prior_debts = form.debts.map((d) => ({
        kind: d.kind,
        ...Object.fromEntries(DEBT_FIELDS.map((f) => [f.k, toApi(f, d[f.k])])),
        ...(d.linked_loan_id != null ? { linked_loan_id: d.linked_loan_id } : {}),
      }))
      body.guarantees = Object.entries(form.letters)
        .filter(([, l]) => hasAny(l, LETTER_FIELDS))
        .map(([gid, l]) => ({ guarantor_id: Number(gid), ...Object.fromEntries(LETTER_FIELDS.map((f) => [f.k, toApi(f, l[f.k])])) }))
      apply(await apiAuth(`/hr/loans/${loanId}/paper`, { method: "PUT", body }))
      toast.success("บันทึกข้อมูลเอกสารแล้ว")
    } catch (err) {
      setSaveErr(errText(err, "บันทึกข้อมูลเอกสารไม่สำเร็จ"))
    } finally {
      setSaving(false)
    }
  }

  const current = (paper.guarantees ?? []).filter((g) => !g.ended_on)
  const ended = (paper.guarantees ?? []).filter((g) => g.ended_on)
  const guarantorIds = [paper.guarantor_1_id, paper.guarantor_2_id].filter((g) => g != null).map(String)
  const changes = paper.guarantor_changes ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600 dark:text-gray-300">
          {paper.paper_recorded_at
            ? <>บันทึกล่าสุด <span className="tabular-nums">{fmtDateTimeTh(paper.paper_recorded_at)}</span></>
            : "ยังไม่ได้บันทึกข้อมูลเอกสาร"}
          {ro && <span className="text-gray-500 dark:text-gray-400"> · ดูอย่างเดียว (หัวหน้าฝ่ายตรวจสอบเป็นผู้บันทึก)</span>}
        </p>
        {canPdf && (
          <LoanPdfButton path={`/hr/loans/${loanId}/application-pdf`} label="คำขอกู้ PDF" fallbackName={`loan_application_${loanId}.pdf`} />
        )}
      </div>

      <Section title="คำขอกู้เงินกองทุนสงเคราะห์" hint="ข้อ 1–5 และบันทึกการวินิจฉัย ตามแบบฟอร์มกระดาษ">
        <FieldGrid fields={APPLICATION_FIELDS} values={form.loan} onChange={setLoanField} disabled={ro} idBase={`${uid}-loan`} errors={errors} />
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-gray-800 dark:text-gray-200">หนี้เดิม / หนี้ที่ขอรวม</p>
            {!ro && (
              <button type="button" onClick={addDebt} className={neutralBtnCls}>
                <Plus aria-hidden="true" className="size-4" /> เพิ่มรายการ
              </button>
            )}
          </div>
          {form.debts.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">ไม่มีรายการ</p>}
          {form.debts.map((d, i) => (
            <div key={d._key} className="space-y-3 rounded-lg bg-white p-3 ring-1 ring-gray-200/70 dark:bg-surface dark:ring-line">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor={`${uid}-debt${i}-kind`} className={labelCls}>ชนิดหนี้</label>
                  <SelectDropdown id={`${uid}-debt${i}-kind`} size="sm" value={d.kind} options={DEBT_KIND_OPTIONS}
                    onChange={(v) => setDebt(i, "kind", v)} disabled={ro} />
                </div>
                {!ro && (
                  <button type="button" onClick={() => removeDebt(i)} aria-label={`ลบรายการหนี้ที่ ${i + 1}`} title="ลบรายการ" className={iconBtnCls}>
                    <Trash2 aria-hidden="true" className="size-4" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DEBT_FIELDS.map((f) => (
                  <Field key={f.k} f={f} id={`${uid}-debt${i}-${f.k}`} value={d[f.k]} onChange={(v) => setDebt(i, f.k, v)}
                    disabled={ro} error={errors[`debt${i}-${f.k}`]} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="หนังสือกู้เงิน" hint={`วันที่หนังสือกู้ = วันที่จ่ายเงิน: ${paper.contract_date ? thaiDate(paper.contract_date, { long: true }) : "ยังไม่จ่ายเงิน"} (กำหนดโดยมติคณะทำงานฯ แก้ที่นี่ไม่ได้)`}>
        <FieldGrid fields={CONTRACT_FIELDS} values={form.loan} onChange={setLoanField} disabled={ro} idBase={`${uid}-loan`} errors={errors} />
      </Section>

      <Section title="คำยินยอมของคู่สมรส" hint="เว้นว่างได้ถ้าผู้กู้ไม่มีคู่สมรส">
        <FieldGrid fields={SPOUSE_FIELDS} values={form.loan} onChange={setLoanField} disabled={ro} idBase={`${uid}-loan`} errors={errors} />
      </Section>

      <Section title="หนังสือค้ำประกัน" hint="หนึ่งฉบับต่อผู้ค้ำประกันปัจจุบันหนึ่งคน · เว้นว่างทั้งฉบับ = ไม่บันทึกฉบับนั้น">
        {guarantorIds.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">สัญญานี้ไม่มีผู้ค้ำประกัน</p>}
        {guarantorIds.map((gid, i) => (
          <div key={gid} className="space-y-3 rounded-lg bg-white p-3 ring-1 ring-gray-200/70 dark:bg-surface dark:ring-line">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              ผู้ค้ำประกันคนที่ {i + 1}: {personText(gid)}
              {current.find((g) => String(g.guarantor_id) === gid)?.started_on && (
                <span className="font-normal text-gray-500 dark:text-gray-400"> · เริ่มค้ำ {thaiDate(current.find((g) => String(g.guarantor_id) === gid).started_on)}</span>
              )}
            </p>
            <FieldGrid fields={LETTER_FIELDS} values={form.letters[gid] ?? {}} onChange={setLetterField(gid)} disabled={ro} idBase={`${uid}-letter${gid}`} />
          </div>
        ))}
        {ended.length > 0 && (
          <div className="space-y-1">
            <p className="text-sm font-medium text-gray-800 dark:text-gray-200">หนังสือค้ำประกันที่สิ้นสุดแล้ว</p>
            <ul className="space-y-0.5 text-sm text-gray-600 dark:text-gray-300">
              {ended.map((g) => (
                <li key={g.id}>
                  {personText(g.guarantor_id)}{g.letter_no ? ` · เลขที่ ${g.letter_no}` : ""} · สิ้นสุด {thaiDate(g.ended_on)}
                  {g.change_id != null && ` (คำขอเปลี่ยนผู้ค้ำ #${g.change_id})`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {!ro && (
        <div className="space-y-2">
          {saveErr && <p role="alert" className={errorTextCls}>{saveErr}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {dirty && <span className="text-sm text-amber-700 dark:text-amber-300">มีการแก้ไขที่ยังไม่บันทึก</span>}
            <button type="button" onClick={save} disabled={saving} aria-busy={saving || undefined} className={submitBtnCls}>
              {saving ? "กำลังบันทึก…" : "บันทึกข้อมูลเอกสาร"}
            </button>
          </div>
        </div>
      )}

      <Section
        title="การเปลี่ยนผู้ค้ำประกัน"
        hint={active ? "บันทึกคำขอตามแบบฟอร์มกระดาษ · ผล “อนุมัติ” จะเปลี่ยนผู้ค้ำในสัญญาทันที (มีผลตั้งแต่วันที่ประชุม)" : "เปลี่ยนผู้ค้ำประกันได้เฉพาะสัญญาที่ยังมีหนี้อยู่"}
        action={canRecord && active && !change ? (
          <button type="button" onClick={() => setChange({})} className={primaryBtnCls}>
            <Plus aria-hidden="true" className="size-4" /> บันทึกคำขอเปลี่ยนผู้ค้ำ
          </button>
        ) : null}
      >
        {changes.length === 0 && !change && <p className="text-sm text-gray-500 dark:text-gray-400">ยังไม่มีคำขอเปลี่ยนผู้ค้ำประกัน</p>}
        {changes.length > 0 && (
          <ul className="divide-y divide-gray-200 rounded-lg bg-white ring-1 ring-gray-200/70 dark:divide-line dark:bg-surface dark:ring-line">
            {changes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0 space-y-0.5 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-gray-900 dark:text-gray-100">
                    คำขอ #{c.id}
                    <Badge tone={RESULT_TONE[c.result] || "neutral"}>{RESULT_LABEL[c.result] ?? c.result}</Badge>
                    {c.request_date && <span className="font-normal text-gray-500 dark:text-gray-400">ยื่น {thaiDate(c.request_date)}</span>}
                  </p>
                  {c.new_guarantor_1_id != null && <p className="text-gray-700 dark:text-gray-300">คนที่ 1: {personText(c.old_guarantor_1_id)} → {personText(c.new_guarantor_1_id)}</p>}
                  {c.new_guarantor_2_id != null && <p className="text-gray-700 dark:text-gray-300">คนที่ 2: {personText(c.old_guarantor_2_id)} → {personText(c.new_guarantor_2_id)}</p>}
                  {c.applied_on && <p className="text-emerald-700 dark:text-emerald-300">มีผลตั้งแต่ {thaiDate(c.applied_on, { long: true })}</p>}
                  {c.result === "rejected" && c.reason && <p className="text-red-700 dark:text-red-300">เหตุผล: {c.reason}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {canPdf && (
                    <LoanPdfButton path={`/hr/loans/${loanId}/guarantor-changes/${c.id}/pdf`} label="คำขอเปลี่ยนผู้ค้ำ PDF"
                      fallbackName={`loan_guarantor_change_${loanId}_${c.id}.pdf`} />
                  )}
                  {canRecord && active && !c.applied_on && change?.id !== c.id && (
                    <button type="button" onClick={() => setChange({ id: c.id, initial: c })} className={neutralBtnCls}>แก้ไข / บันทึกผล</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {change && (
          <GuarantorChangeForm
            key={change.id ?? "new"}
            loanId={loanId}
            paper={paper}
            changeId={change.id}
            initial={change.initial}
            personText={personText}
            onCancel={() => setChange(null)}
            onSaved={(p, result) => {
              apply(p)
              setChange(null)
              toast.success(result === "approved" ? "เปลี่ยนผู้ค้ำประกันในสัญญาแล้ว" : "บันทึกคำขอเปลี่ยนผู้ค้ำประกันแล้ว")
              if (result === "approved") onChanged?.()
            }}
          />
        )}
      </Section>
    </div>
  )
}

// ─── ฟอร์มคำขอเปลี่ยนผู้ค้ำประกัน ──────────────────────────────────────────────

function GuarantorChangeForm({ loanId, paper, changeId, initial, personText, onCancel, onSaved }) {
  const uid = useId()
  const [v, setV] = useState(() => ({
    ...pick(initial, [...CHANGE_FIELDS_A, ...CHANGE_FIELDS_B]),
    request_date: str(initial?.request_date) || todayIso(),
    new_guarantor_1_id: str(initial?.new_guarantor_1_id),
    new_guarantor_2_id: str(initial?.new_guarantor_2_id),
    result: initial?.result || "pending",
    reason: str(initial?.reason),
  }))
  const [letters, setLetters] = useState({ 1: pick({}, LETTER_FIELDS), 2: pick({}, LETTER_FIELDS) })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState("")
  const [confirming, setConfirming] = useState(false)

  const set = (k, val) => setV((s) => ({ ...s, [k]: val }))
  const setLetter = (slot) => (k, val) => setLetters((s) => ({ ...s, [slot]: { ...s[slot], [k]: val } }))
  const slots = [1, 2].filter((n) => v[`new_guarantor_${n}_id`].trim() !== "")
  const approved = v.result === "approved"

  const validate = () => {
    const e = {}
    for (const f of [...CHANGE_FIELDS_A, ...CHANGE_FIELDS_B]) { const m = numError(f, v[f.k]); if (m) e[f.k] = m }
    const g1 = v.new_guarantor_1_id.trim()
    const g2 = v.new_guarantor_2_id.trim()
    for (const [k, g] of [["new_guarantor_1_id", g1], ["new_guarantor_2_id", g2]]) {
      if (g && !/^\d+$/.test(g)) e[k] = "กรอกรหัสเจ้าหน้าที่เป็นตัวเลข"
      else if (g && g === String(paper.borrower_id)) e[k] = "ผู้กู้ค้ำประกันตนเองไม่ได้"
    }
    if (!g1 && !g2) e.new_guarantor_1_id = "ระบุผู้ค้ำประกันใหม่อย่างน้อย 1 คน"
    const final1 = g1 || str(paper.guarantor_1_id)
    const final2 = g2 || str(paper.guarantor_2_id)
    if (!e.new_guarantor_1_id && !e.new_guarantor_2_id && final1 && final1 === final2) {
      e[g2 ? "new_guarantor_2_id" : "new_guarantor_1_id"] = "ผู้ค้ำประกันทั้งสองคนต้องไม่ใช่คนเดียวกัน"
    }
    if (v.result === "rejected" && !v.reason.trim()) e.reason = "ไม่อนุมัติ ต้องระบุเหตุผล"
    setErrors(e)
    const first = Object.keys(e)[0]
    if (first) { document.getElementById(`${uid}-${first}`)?.focus(); return false }
    return true
  }

  const submit = async () => {
    setSaving(true)
    setSaveErr("")
    try {
      const body = {
        ...Object.fromEntries([...CHANGE_FIELDS_A, ...CHANGE_FIELDS_B].map((f) => [f.k, toApi(f, v[f.k])])),
        new_guarantor_1_id: v.new_guarantor_1_id.trim() ? Number(v.new_guarantor_1_id) : null,
        new_guarantor_2_id: v.new_guarantor_2_id.trim() ? Number(v.new_guarantor_2_id) : null,
        result: v.result,
        reason: v.reason.trim() || null,
        new_letters: approved
          ? slots.filter((n) => hasAny(letters[n], LETTER_FIELDS)).map((n) => ({
            guarantor_id: Number(v[`new_guarantor_${n}_id`]),
            ...Object.fromEntries(LETTER_FIELDS.map((f) => [f.k, toApi(f, letters[n][f.k])])),
          }))
          : [],
      }
      const path = changeId != null ? `/hr/loans/${loanId}/guarantor-changes/${changeId}` : `/hr/loans/${loanId}/guarantor-changes`
      const p = await apiAuth(path, { method: changeId != null ? "PUT" : "POST", body })
      setConfirming(false)
      onSaved(p, v.result)
    } catch (err) {
      setSaveErr(errText(err, "บันทึกคำขอเปลี่ยนผู้ค้ำประกันไม่สำเร็จ"))
    } finally {
      setSaving(false)
    }
  }

  const onSubmit = () => {
    setSaveErr("")
    if (!validate()) return
    if (approved) setConfirming(true)
    else submit()
  }

  const guarantorField = (n) => {
    const k = `new_guarantor_${n}_id`
    const errId = errors[k] ? `${uid}-${k}-err` : `${uid}-${k}-hint`
    return (
      <div key={k} className="min-w-0">
        <label htmlFor={`${uid}-${k}`} className={labelCls}>ผู้ค้ำประกันใหม่ แทนคนที่ {n} (รหัสเจ้าหน้าที่)</label>
        <input id={`${uid}-${k}`} type="text" inputMode="numeric" value={v[k]} onChange={(e) => set(k, e.target.value.replace(/\D/g, ""))}
          aria-invalid={errors[k] ? true : undefined} aria-describedby={errId}
          className={cx(fieldCls, "tabular-nums", errors[k] && errBorder)} placeholder="เว้นว่าง = คงคนเดิม" />
        {errors[k]
          ? <p id={errId} className={errorTextCls}>{errors[k]}</p>
          : <p id={errId} className={helpTextCls}>คนเดิม: {personText(paper[`guarantor_${n}_id`])}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-4 rounded-lg bg-white p-4 ring-1 ring-indigo-200 dark:bg-surface dark:ring-indigo-400/30">
      <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
        {changeId != null ? `แก้ไขคำขอเปลี่ยนผู้ค้ำประกัน #${changeId}` : "คำขอเปลี่ยนผู้ค้ำประกันใหม่"}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CHANGE_FIELDS_A.map((f) => (
          <Field key={f.k} f={f} id={`${uid}-${f.k}`} value={v[f.k]} onChange={(val) => set(f.k, val)} error={errors[f.k]} />
        ))}
        {guarantorField(1)}
        {guarantorField(2)}
        {CHANGE_FIELDS_B.map((f) => (
          <Field key={f.k} f={f} id={`${uid}-${f.k}`} value={v[f.k]} onChange={(val) => set(f.k, val)} error={errors[f.k]} />
        ))}
        <div className="min-w-0">
          <label htmlFor={`${uid}-result`} className={labelCls}>ผลการพิจารณา</label>
          <SelectDropdown id={`${uid}-result`} size="sm" value={v.result} options={RESULT_OPTIONS} onChange={(val) => set("result", val)} />
        </div>
        {v.result === "rejected" && (
          <div className="min-w-0 sm:col-span-2">
            <label htmlFor={`${uid}-reason`} className={labelCls}>เหตุผลที่ไม่อนุมัติ</label>
            <input id={`${uid}-reason`} type="text" value={v.reason} onChange={(e) => set("reason", e.target.value)} aria-required="true"
              aria-invalid={errors.reason ? true : undefined} aria-describedby={errors.reason ? `${uid}-reason-err` : undefined}
              className={cx(fieldCls, errors.reason && errBorder)} />
            {errors.reason && <p id={`${uid}-reason-err`} className={errorTextCls}>{errors.reason}</p>}
          </div>
        )}
      </div>

      {approved && slots.length > 0 && (
        <div className="space-y-3">
          <p className={helpTextCls}>หนังสือค้ำประกันฉบับใหม่ของผู้ค้ำประกันใหม่ (บันทึกพร้อมผลอนุมัติ — หลังอนุมัติแก้คำขอนี้ไม่ได้)</p>
          {slots.map((n) => (
            <div key={n} className="space-y-3 rounded-lg bg-gray-50 p-3 dark:bg-white/[.03]">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">หนังสือค้ำประกัน — ผู้ค้ำใหม่ แทนคนที่ {n} (รหัส {v[`new_guarantor_${n}_id`]})</p>
              <FieldGrid fields={LETTER_FIELDS} values={letters[n]} onChange={setLetter(n)} idBase={`${uid}-nl${n}`} />
            </div>
          ))}
        </div>
      )}

      {saveErr && !confirming && <p role="alert" className={errorTextCls}>{saveErr}</p>}
      <div className="grid grid-cols-2 gap-3 sm:flex sm:justify-end">
        <button type="button" onClick={onCancel} disabled={saving} className={neutralBtnCls}>ยกเลิก</button>
        <button type="button" onClick={onSubmit} disabled={saving} aria-busy={saving || undefined} className={submitBtnCls}>
          {saving ? "กำลังบันทึก…" : "บันทึกคำขอ"}
        </button>
      </div>

      <ConfirmDialog
        open={confirming}
        title="ยืนยันผลอนุมัติเปลี่ยนผู้ค้ำประกัน"
        description="ระบบจะเปลี่ยนผู้ค้ำประกันในสัญญาทันที และสิ้นสุดหนังสือค้ำประกันของคนเดิม — บันทึกแล้วแก้คำขอนี้ไม่ได้"
        confirmLabel="ยืนยันอนุมัติ"
        loading={saving}
        error={saveErr}
        onConfirm={submit}
        onCancel={() => setConfirming(false)}
      >
        <ul className="space-y-0.5 text-sm text-gray-700 dark:text-gray-300">
          {slots.map((n) => (
            <li key={n}>คนที่ {n}: {personText(paper[`guarantor_${n}_id`])} → รหัส {v[`new_guarantor_${n}_id`]}</li>
          ))}
          <li>มีผลตั้งแต่ {thaiDate(v.meeting_date || todayIso(), { long: true })}</li>
          {v.outstanding && <li>หนี้คงเหลือ {money(v.outstanding)} บาท</li>}
        </ul>
      </ConfirmDialog>
    </div>
  )
}
