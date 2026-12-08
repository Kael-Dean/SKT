// src/components/hr/SavingsAccountSheet.jsx
// ─────────────────────────────────────────────────────────────────────────────
// บัญชีเงินสะสมหนึ่งบัญชี (HR) — Sheet เดียวสลับมุมมอง:
//   view      ข้อมูลบัญชี + ยอด + รายการเดินบัญชีทั้งหมด       GET  /hr/savings/accounts/{id}
//   deposit   ฝากเงิน (บันทึกเอง — งวดเงินเดือนลงให้อัตโนมัติ)    POST /hr/savings/accounts/{id}/deposits
//   adjust    ปรับปรุงยอด (±, ต้องระบุเหตุผล)                    POST /hr/savings/accounts/{id}/adjustments
//   withdraw  ถอนทั้งหมด + ปิดบัญชี (ดูยอดก่อนด้วย payoff)       GET  …/payoff?on= → POST …/withdraw
//   edit      เลขที่บัญชี / ชื่อเจ้าของ / เชื่อมกับเจ้าหน้าที่ / หมายเหตุ   PATCH /hr/savings/accounts/{id}
//   create    เปิดบัญชีใหม่ (accountId = null)                   POST /hr/savings/accounts
// การบันทึกทุกแบบต้องมี hr.savings.record — ผู้ที่มีแค่ hr.savings.view เห็นเฉพาะ view
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useId, useMemo, useState } from "react"
import { ArrowDownToLine, Link2Off, PencilLine, Scale, Wallet } from "lucide-react"
import {
  adjustSavings, depositSavings, fetchSavingsAccount, fetchSavingsPayoff, openSavingsAccount,
  parseAmount, patchSavingsAccount, statusLabel, statusTone, toNum, withdrawSavings,
} from "../../lib/savings"
import { money, thaiDate, todayIso } from "../../lib/loans"
import { apiErrorText } from "../../lib/apiErrors"
import { useCan } from "../../lib/permissions"
import { useDrill } from "../../lib/drill"
import {
  cx, baseField, errorTextCls, fieldErrorCls, focusRingCls, helpTextCls, labelCls, neutralBtnCls, dangerBtnCls,
} from "../../lib/styles"
import { Badge, ConfirmDialog, ErrorState, SaveButton, SHEET_SAVED_MS, Sheet, SkeletonText, toast, useSaveStatus } from "../ui"
import ThaiDateField from "../ThaiDateField"
import EmployeePicker from "./EmployeePicker"
import { employeeName } from "./positionUtils"
import StatusMsg from "./StatusMsg"
import { SavingsStatement } from "./SavingsStatement"

const inputCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const btnCls = "h-12 md:pointer-fine:h-10 md:!px-5 md:!py-0 md:!text-sm"
const actionBtn = cx(
  "inline-flex min-h-touch cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium ring-1 ring-inset transition-colors duration-200 md:pointer-fine:min-h-9",
  "bg-white text-gray-800 ring-gray-300 hover:bg-gray-50 dark:bg-white/[.04] dark:text-gray-100 dark:ring-line-strong dark:hover:bg-white/[.08]",
  focusRingCls,
)

const TITLES = {
  view: "บัญชีเงินสะสม",
  deposit: "ฝากเงินสะสม",
  adjust: "ปรับปรุงยอด",
  withdraw: "ถอนเงินสะสมและปิดบัญชี",
  edit: "แก้ไขข้อมูลบัญชี",
  create: "เปิดบัญชีเงินสะสม",
}

const blankForm = () => ({
  txn_date: todayIso(), amount: "", note: "",
  account_no: "", holder_name: "", user_id: "", opened_on: todayIso(), opening_balance: "",
})

function Field({ id, label, error, hint, children }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={cx(labelCls, "md:!text-sm")}>{label}</label>
      {children}
      {error ? <p id={`${id}-err`} className={errorTextCls}>{error}</p> : hint ? <p id={`${id}-hint`} className={cx(helpTextCls, "md:text-xs")}>{hint}</p> : null}
    </div>
  )
}

function Stat({ label, value, strong, hint }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className={cx("mt-0.5 tabular-nums text-gray-900 [overflow-wrap:anywhere] dark:text-gray-100", strong ? "text-lg font-bold" : "text-sm font-medium")}>{value}</dd>
      {hint && <dd className="text-xs text-gray-500 dark:text-gray-400">{hint}</dd>}
    </div>
  )
}

/**
 * @param {{ open: boolean, accountId: number|null, onClose: () => void, onChanged?: (detail: object) => void, initialMode?: string }} props
 *   accountId null = เปิดบัญชีใหม่
 */
export default function SavingsAccountSheet({ open, accountId, onClose, onChanged, initialMode = "view" }) {
  const uid = useId()
  const { can } = useCan()
  const { drillTo } = useDrill()
  const canRecord = can("hr.savings.record")
  const canOpenProfile = can("hr.employees.view")
  const creating = accountId == null

  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [mode, setMode] = useState(creating ? "create" : initialMode)
  const [form, setForm] = useState(blankForm)
  const [touched, setTouched] = useState(false)
  const [msg, setMsg] = useState(null)
  const saveState = useSaveStatus()
  const saving = saveState.saving

  // payoff (ถอน)
  const [payoff, setPayoff] = useState(null)
  const [payoffLoading, setPayoffLoading] = useState(false)
  const [payoffError, setPayoffError] = useState("")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [withdrawError, setWithdrawError] = useState("")

  const load = useCallback(() => {
    if (!open || creating) return undefined
    let alive = true
    setLoading(true)
    setError("")
    fetchSavingsAccount(accountId)
      .then((d) => { if (alive) setDetail(d) })
      .catch((e) => { if (alive) setError(apiErrorText(e, { action: "โหลดบัญชีเงินสะสม" })) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [open, creating, accountId])
  useEffect(() => load(), [load])

  // เปิดใหม่ → เริ่มที่มุมมองที่ขอ, ปิด → ล้างค่า
  useEffect(() => {
    if (open) {
      setMode(creating ? "create" : initialMode)
      setForm(blankForm())
      setTouched(false)
      setMsg(null)
      return
    }
    setDetail(null)
    setPayoff(null)
    setConfirmOpen(false)
  }, [open, creating, initialMode])

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))

  const goto = (next) => {
    setTouched(false)
    setMsg(null)
    const base = blankForm()
    if (next === "edit" && detail) {
      setForm({ ...base, account_no: detail.account_no ?? "", holder_name: detail.holder_name ?? "", user_id: detail.user_id != null ? String(detail.user_id) : "", note: detail.note ?? "" })
    } else {
      setForm(base)
    }
    setPayoff(null)
    setPayoffError("")
    setMode(next)
  }

  // ── ตรวจฟอร์ม ──
  const errors = useMemo(() => {
    const e = {}
    if (mode === "deposit" || mode === "adjust" || mode === "withdraw") {
      if (!form.txn_date) e.txn_date = "เลือกวันที่รายการ"
      else if (detail?.opened_on && form.txn_date < String(detail.opened_on).slice(0, 10)) e.txn_date = "วันที่ต้องไม่ก่อนวันเปิดบัญชี"
    }
    if (mode === "deposit") {
      const a = parseAmount(form.amount)
      if (!form.amount.trim()) e.amount = "กรอกจำนวนเงิน"
      else if (a == null || Number(a) <= 0) e.amount = "กรอกตัวเลขมากกว่า 0 ทศนิยมไม่เกิน 2 ตำแหน่ง"
    }
    if (mode === "adjust") {
      const a = parseAmount(form.amount, { signed: true })
      if (!form.amount.trim()) e.amount = "กรอกจำนวนเงิน (ติดลบ = ลดยอด)"
      else if (a == null || Number(a) === 0) e.amount = "กรอกตัวเลขที่ไม่เป็น 0 เช่น 150 หรือ -150"
      else if (toNum(detail?.balance) != null && toNum(detail.balance) + Number(a) < 0) e.amount = "ยอดคงเหลือหลังปรับปรุงติดลบไม่ได้"
      if (!form.note.trim()) e.note = "ระบุเหตุผลการปรับปรุง"
    }
    if (mode === "create") {
      if (!form.opened_on) e.opened_on = "เลือกวันที่เปิดบัญชี"
      if (!form.user_id && !form.holder_name.trim()) e.holder_name = "ระบุชื่อเจ้าของบัญชี หรือเลือกเจ้าหน้าที่"
      if (form.opening_balance.trim()) {
        const a = parseAmount(form.opening_balance)
        if (a == null) e.opening_balance = "กรอกตัวเลข 0 ขึ้นไป ทศนิยมไม่เกิน 2 ตำแหน่ง"
      }
    }
    if (mode === "edit") {
      if (!form.holder_name.trim()) e.holder_name = "ระบุชื่อเจ้าของบัญชี"
    }
    return e
  }, [mode, form, detail])
  const showErr = (k) => (touched ? errors[k] : undefined)
  const errProps = (k, id) => ({
    "aria-invalid": showErr(k) ? true : undefined,
    "aria-describedby": showErr(k) ? `${id}-err` : undefined,
  })

  // ── payoff preview ──
  useEffect(() => {
    if (mode !== "withdraw" || !open || creating || !form.txn_date) return undefined
    let alive = true
    setPayoffLoading(true)
    setPayoffError("")
    const t = setTimeout(() => {
      fetchSavingsPayoff(accountId, form.txn_date)
        .then((d) => { if (alive) setPayoff(d) })
        .catch((e) => { if (alive) { setPayoff(null); setPayoffError(apiErrorText(e, { action: "คำนวณยอดถอน" })) } })
        .finally(() => { if (alive) setPayoffLoading(false) })
    }, 200)
    return () => { alive = false; clearTimeout(t) }
  }, [mode, open, creating, accountId, form.txn_date])

  const afterSave = (updated, text) => {
    toast.success(text, { description: updated?.holder_name || detail?.holder_name || undefined })
    saveState.succeed(() => {
      if (updated) setDetail(updated)
      onChanged?.(updated)
      if (creating) onClose()
      else setMode("view")
    }, SHEET_SAVED_MS)
  }

  /** PATCH เฉพาะช่องที่เปลี่ยน (user_id null = ยกเลิกการเชื่อม) */
  const editChanges = () => {
    const body = {}
    const accNo = form.account_no.trim() || null
    if (accNo !== (detail?.account_no || null)) body.account_no = accNo
    if (form.holder_name.trim() !== (detail?.holder_name ?? "")) body.holder_name = form.holder_name.trim()
    const uidNew = form.user_id ? Number(form.user_id) : null
    if (uidNew !== (detail?.user_id ?? null)) body.user_id = uidNew
    const note = form.note.trim() || null
    if (note !== (detail?.note || null)) body.note = note
    return body
  }

  const submit = async () => {
    setTouched(true)
    setMsg(null)
    if (Object.keys(errors).length) return
    if (mode === "withdraw") { setWithdrawError(""); setConfirmOpen(true); return }
    const editBody = mode === "edit" ? editChanges() : null
    if (editBody && Object.keys(editBody).length === 0) { setMode("view"); return }
    saveState.start()
    try {
      if (mode === "deposit") {
        const d = await depositSavings(accountId, { txn_date: form.txn_date, amount: parseAmount(form.amount), note: form.note.trim() || null })
        afterSave(d, `บันทึกฝาก ${money(parseAmount(form.amount))} บาทแล้ว`)
      } else if (mode === "adjust") {
        const d = await adjustSavings(accountId, { txn_date: form.txn_date, amount: parseAmount(form.amount, { signed: true }), note: form.note.trim() })
        afterSave(d, "บันทึกการปรับปรุงยอดแล้ว")
      } else if (mode === "edit") {
        const d = await patchSavingsAccount(accountId, editBody)
        afterSave(d, "บันทึกข้อมูลบัญชีแล้ว")
      } else if (mode === "create") {
        const d = await openSavingsAccount({
          user_id: form.user_id ? Number(form.user_id) : null,
          account_no: form.account_no.trim() || null,
          holder_name: form.holder_name.trim() || null,
          opened_on: form.opened_on,
          opening_balance: parseAmount(form.opening_balance) ?? "0",
          note: form.note.trim() || null,
        })
        afterSave(d, "เปิดบัญชีเงินสะสมแล้ว")
      }
    } catch (err) {
      saveState.fail()
      setMsg({ tone: "error", text: apiErrorText(err) })
    }
  }

  const doWithdraw = async () => {
    setWithdrawing(true)
    setWithdrawError("")
    try {
      const d = await withdrawSavings(accountId, { txn_date: form.txn_date, note: form.note.trim() || null })
      toast.success("ถอนเงินสะสมและปิดบัญชีแล้ว", { description: `${d?.holder_name ?? ""} · จ่าย ${money(payoff?.total)} บาท`.trim() })
      setConfirmOpen(false)
      setDetail(d)
      onChanged?.(d)
      setMode("view")
    } catch (e) {
      setWithdrawError(apiErrorText(e))
    } finally {
      setWithdrawing(false)
    }
  }

  const isActive = detail?.status === "active"
  const busy = saving || withdrawing
  const subtitle = creating
    ? "บัญชีที่สร้างจากการปิดงวดเงินเดือนมีอยู่แล้ว — เปิดใหม่เฉพาะกรณีนำเข้าหรือบัญชีนอกระบบ"
    : detail ? `${detail.holder_name} · ${detail.account_no || "ยังไม่มีเลขที่บัญชี"}` : undefined

  // ── footer ──
  let footer
  if (mode === "view") {
    footer = (
      <div className="flex justify-end">
        <button type="button" onClick={onClose} className={cx(neutralBtnCls, btnCls, "w-full md:w-auto")}>ปิด</button>
      </div>
    )
  } else {
    const backLabel = creating ? "ยกเลิก" : "ย้อนกลับ"
    footer = (
      <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
        <button type="button" onClick={creating ? onClose : () => goto("view")} disabled={busy} className={cx(neutralBtnCls, btnCls)}>{backLabel}</button>
        {mode === "withdraw" ? (
          <button type="button" onClick={submit} disabled={busy || payoffLoading || !payoff} className={cx(dangerBtnCls, btnCls)}>ถอนและปิดบัญชี</button>
        ) : (
          <SaveButton status={saveState.status} onClick={submit} className={cx(btnCls, "!rounded-xl")}>
            {mode === "create" ? "เปิดบัญชี" : "บันทึก"}
          </SaveButton>
        )}
      </div>
    )
  }

  // ── body per mode ──
  const txnDateField = (
    <Field id={`${uid}-date`} label="วันที่รายการ" error={showErr("txn_date")}
      hint={mode === "withdraw" ? "ดอกเบี้ยคิดถึงวันนี้ — ต้องไม่มีรายการหลังวันถอน" : "ลงย้อนหลังก่อนวันลงดอกเบี้ยครั้งล่าสุดไม่ได้"}>
      <ThaiDateField id={`${uid}-date`} value={form.txn_date} onChange={(e) => set("txn_date")(e.target.value)}
        min={detail?.opened_on ? String(detail.opened_on).slice(0, 10) : undefined}
        error={!!showErr("txn_date")} {...errProps("txn_date", `${uid}-date`)} />
    </Field>
  )

  const noteField = (required, hint) => (
    <Field id={`${uid}-note`} label={required ? "เหตุผล" : "หมายเหตุ"} error={showErr("note")} hint={hint}>
      <textarea id={`${uid}-note`} rows={2} value={form.note} onChange={(e) => set("note")(e.target.value)}
        aria-required={required || undefined} {...errProps("note", `${uid}-note`)}
        aria-describedby={showErr("note") ? `${uid}-note-err` : hint ? `${uid}-note-hint` : undefined}
        className={cx(inputCls, "resize-y leading-relaxed", showErr("note") && fieldErrorCls)} />
    </Field>
  )

  const accountFields = (
    <>
      <div className="min-w-0">
        <EmployeePicker id={`${uid}-emp`} label="เชื่อมกับเจ้าหน้าที่" value={form.user_id}
          onChange={(v, p) => setForm((f) => ({
            ...f, user_id: v,
            holder_name: f.holder_name.trim() ? f.holder_name : (p ? employeeName(p) || f.holder_name : f.holder_name),
          }))} className="!max-w-none" />
        {form.user_id ? (
          <button type="button" onClick={() => set("user_id")("")}
            className={cx("mt-1 inline-flex min-h-touch cursor-pointer items-center gap-1 rounded px-1 text-sm text-gray-600 hover:text-red-700 hover:underline md:pointer-fine:min-h-0 dark:text-gray-400 dark:hover:text-red-300", focusRingCls)}>
            <Link2Off aria-hidden="true" className="size-4" />ไม่เชื่อมกับเจ้าหน้าที่
          </button>
        ) : (
          <p className={cx(helpTextCls, "md:text-xs")}>บัญชีที่ไม่เชื่อมจะไม่รับยอดหักจากงวดเงินเดือน และไม่แสดงในหน้าของเจ้าหน้าที่</p>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id={`${uid}-no`} label="เลขที่บัญชี" hint="ไม่ซ้ำกับบัญชีอื่น · เว้นว่างได้">
          <input id={`${uid}-no`} type="text" autoComplete="off" value={form.account_no} onChange={(e) => set("account_no")(e.target.value)}
            aria-describedby={`${uid}-no-hint`} className={cx(inputCls, "tabular-nums")} />
        </Field>
        <Field id={`${uid}-name`} label="ชื่อเจ้าของบัญชี" error={showErr("holder_name")}>
          <input id={`${uid}-name`} type="text" autoComplete="off" value={form.holder_name} onChange={(e) => set("holder_name")(e.target.value)}
            {...errProps("holder_name", `${uid}-name`)} className={cx(inputCls, showErr("holder_name") && fieldErrorCls)} />
        </Field>
      </div>
    </>
  )

  let body
  if (mode === "create") {
    body = (
      <>
        {accountFields}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id={`${uid}-opened`} label="วันที่เปิดบัญชี" error={showErr("opened_on")}>
            <ThaiDateField id={`${uid}-opened`} value={form.opened_on} onChange={(e) => set("opened_on")(e.target.value)}
              error={!!showErr("opened_on")} {...errProps("opened_on", `${uid}-opened`)} />
          </Field>
          <Field id={`${uid}-ob`} label="ยอดยกมา (บาท)" error={showErr("opening_balance")} hint="ไม่บังคับ — ลงเป็นรายการ “ยอดยกมา” วันเปิดบัญชี">
            <input id={`${uid}-ob`} type="text" inputMode="decimal" autoComplete="off" value={form.opening_balance}
              onChange={(e) => set("opening_balance")(e.target.value)} {...errProps("opening_balance", `${uid}-ob`)}
              aria-describedby={showErr("opening_balance") ? `${uid}-ob-err` : `${uid}-ob-hint`}
              className={cx(inputCls, "text-right tabular-nums", showErr("opening_balance") && fieldErrorCls)} />
          </Field>
        </div>
        {noteField(false)}
      </>
    )
  } else if (mode === "edit") {
    body = (
      <>
        {accountFields}
        {noteField(false)}
      </>
    )
  } else if (mode === "deposit" || mode === "adjust") {
    const signed = mode === "adjust"
    const amt = parseAmount(form.amount, { signed })
    const after = amt != null && toNum(detail?.balance) != null ? toNum(detail.balance) + Number(amt) : null
    body = (
      <>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {txnDateField}
          <Field id={`${uid}-amt`} label="จำนวนเงิน (บาท)" error={showErr("amount")}
            hint={signed ? "เพิ่มยอดใส่ตัวเลขปกติ ลดยอดใส่เครื่องหมายลบ เช่น -150" : "ยอดหักจากงวดเงินเดือนลงให้อัตโนมัติตอนปิดงวด"}>
            <input id={`${uid}-amt`} type="text" inputMode={signed ? "text" : "decimal"} autoComplete="off" value={form.amount}
              onChange={(e) => set("amount")(e.target.value)} {...errProps("amount", `${uid}-amt`)}
              aria-describedby={showErr("amount") ? `${uid}-amt-err` : `${uid}-amt-hint`}
              className={cx(inputCls, "text-right tabular-nums", showErr("amount") && fieldErrorCls)} />
          </Field>
        </div>
        <p className="flex items-baseline justify-between gap-3 rounded-xl bg-gray-50 px-4 py-2.5 text-sm ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line" aria-live="polite">
          <span className="text-gray-600 dark:text-gray-400">ยอดคงเหลือหลังบันทึก</span>
          <span className={cx("font-semibold tabular-nums", after != null && after < 0 ? "text-red-700 dark:text-red-300" : "text-gray-900 dark:text-gray-100")}>
            {after == null ? "—" : `${money(after)} บาท`}
          </span>
        </p>
        {noteField(signed, signed ? "บังคับ — เก็บไว้ในประวัติการแก้ไข" : undefined)}
      </>
    )
  } else if (mode === "withdraw") {
    body = (
      <>
        {txnDateField}
        <div aria-live="polite" aria-busy={payoffLoading || undefined}
          className="rounded-xl bg-gray-50 px-4 py-3 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line">
          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">ยอดที่ต้องจ่าย ณ {thaiDate(form.txn_date)}</p>
          {payoffError ? (
            <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{payoffError}</p>
          ) : !payoff ? (
            <SkeletonText lines={3} className="mt-2" />
          ) : (
            <dl className={cx("mt-1 divide-y divide-gray-200/70 text-sm dark:divide-line", payoffLoading && "opacity-60 transition-opacity duration-200")}>
              <div className="flex justify-between gap-3 py-1.5"><dt className="text-gray-600 dark:text-gray-400">เงินต้น</dt><dd className="tabular-nums text-gray-900 dark:text-gray-100">{money(payoff.principal)}</dd></div>
              <div className="flex justify-between gap-3 py-1.5"><dt className="text-gray-600 dark:text-gray-400">ดอกเบี้ยถึงวันถอน</dt><dd className="tabular-nums text-gray-900 dark:text-gray-100">{money(payoff.interest)}</dd></div>
              <div className="flex justify-between gap-3 py-1.5"><dt className="font-medium text-gray-900 dark:text-gray-100">รวมจ่าย (บาท)</dt><dd className="text-base font-bold tabular-nums text-gray-900 dark:text-gray-100">{money(payoff.total)}</dd></div>
            </dl>
          )}
        </div>
        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          ถอนได้ครั้งเดียวทั้งจำนวน (เงินต้น + ดอกเบี้ยถึงวันถอน) แล้วบัญชีจะปิด ลงรายการเพิ่มไม่ได้อีก
        </p>
        {noteField(false)}
      </>
    )
  } else {
    // view
    body = loading && !detail ? (
      <SkeletonText lines={6} />
    ) : error ? (
      <ErrorState message={error} onRetry={load} />
    ) : detail ? (
      <>
        {!detail.account_no && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/30">
            <span>บัญชีนี้สร้างตอนปิดงวดเงินเดือน ยังไม่มีเลขที่บัญชี</span>
            {canRecord && <button type="button" onClick={() => goto("edit")} className={cx("cursor-pointer rounded font-medium underline", focusRingCls)}>กรอกเลขที่บัญชี</button>}
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <Stat label="ยอดคงเหลือ (บาท)" value={money(detail.balance)} strong />
          <Stat label="ดอกเบี้ยค้างรับ (บาท)" value={detail.status === "active" ? money(detail.accrued_interest) : "—"} hint={detail.status === "active" ? `ถึง ${thaiDate(detail.as_of)}` : null} />
          <Stat label="เปิดบัญชี" value={thaiDate(detail.opened_on)} />
          <Stat label="สถานะ" value={<Badge tone={statusTone(detail.status)}>{statusLabel(detail.status)}{detail.closed_on ? ` ${thaiDate(detail.closed_on)}` : ""}</Badge>} />
        </dl>
        <p className="text-sm text-gray-700 dark:text-gray-300">
          เจ้าหน้าที่:{" "}
          {detail.user_id == null ? (
            <span className="text-gray-500 dark:text-gray-400">ยังไม่เชื่อม</span>
          ) : canOpenProfile ? (
            <button type="button" onClick={() => { onClose(); drillTo(`/hr/personnel/${detail.user_id}`, "เงินสะสมเจ้าหน้าที่") }}
              className={cx("cursor-pointer rounded font-medium text-indigo-700 hover:underline dark:text-indigo-300", focusRingCls)}>
              {detail.holder_name} (รหัส {detail.user_id})
            </button>
          ) : (
            <span className="font-medium">{detail.holder_name} (รหัส {detail.user_id})</span>
          )}
          {detail.note && <span className="block text-xs text-gray-500 dark:text-gray-400">{detail.note}</span>}
        </p>
        {canRecord && (
          <div className="flex flex-wrap gap-2">
            {isActive && <button type="button" onClick={() => goto("deposit")} className={actionBtn}><ArrowDownToLine aria-hidden="true" className="size-4" />ฝาก</button>}
            {isActive && <button type="button" onClick={() => goto("adjust")} className={actionBtn}><Scale aria-hidden="true" className="size-4" />ปรับปรุงยอด</button>}
            {isActive && <button type="button" onClick={() => goto("withdraw")} className={actionBtn}><Wallet aria-hidden="true" className="size-4" />ถอนปิดบัญชี</button>}
            <button type="button" onClick={() => goto("edit")} className={actionBtn}><PencilLine aria-hidden="true" className="size-4" />แก้ไขข้อมูลบัญชี</button>
          </div>
        )}
        <div>
          <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400">รายการเดินบัญชี ({(detail.transactions ?? []).length} รายการ · ใหม่ → เก่า)</h3>
          <div className="mt-1">
            <SavingsStatement transactions={detail.transactions} caption={`รายการเดินบัญชีเงินสะสม ${detail.holder_name}`} />
          </div>
        </div>
      </>
    ) : null
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={TITLES[mode]}
        subtitle={subtitle}
        size={mode === "view" ? "xl" : "md"}
        busy={busy}
        initialFocus={mode === "view" ? null : undefined}
        footer={footer}
      >
        {mode === "view" ? (
          <div className="space-y-4">{body}</div>
        ) : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit() }} noValidate>
            {body}
            {msg && <StatusMsg msg={msg} />}
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        title="ถอนเงินสะสมและปิดบัญชี"
        description="จ่ายเงินต้นพร้อมดอกเบี้ยถึงวันถอนทั้งหมด แล้วปิดบัญชี — ย้อนกลับไม่ได้"
        confirmLabel="ถอนและปิดบัญชี"
        tone="danger"
        initialFocus="cancel"
        loading={withdrawing}
        error={withdrawError}
        onConfirm={doWithdraw}
        onCancel={() => { if (!withdrawing) setConfirmOpen(false) }}
      >
        <p className="text-sm tabular-nums text-gray-700 dark:text-gray-300">
          {detail?.holder_name} · {thaiDate(form.txn_date)} · รวมจ่าย {money(payoff?.total)} บาท
        </p>
      </ConfirmDialog>
    </>
  )
}

