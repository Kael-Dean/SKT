// src/components/club/ClubLoanRequestSheet.jsx
// ขอกู้เงินชมรม (ฟอร์ม 2.1 + 2.2) — เกณฑ์ตรวจแบบสด GET /personnel/me/club/loans/check แล้ว POST /personnel/me/club/loans
//   การยื่น = ลงนามฟอร์ม 2.1/2.2 ด้วยลายเซ็นของฉัน · กู้ฉุกเฉินซ้ำได้เมื่อเหลือ ≤ ครึ่งหนึ่ง (หักชำระหนี้เก่าจากเงินกู้ใหม่)
import { useEffect, useMemo, useRef, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { Sheet, toast } from "../ui"
import SelectDropdown from "../SelectDropdown"
import { baseField, cx, iconBtnCls, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { LOAN_TYPES, clubError, money, requestClubRefresh, toNum, ymLabel, useMySignature } from "../../lib/club"
import { Amt, ChecksList, ScheduleTable, Section, SignStamp } from "./ClubBits"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const PAY_TO = [{ value: "own", label: "จ่ายให้ผู้กู้" }, { value: "coop", label: "จ่ายให้สหกรณ์ (ค่าสินค้า)" }]
const blankContact = () => ({ name: "", relation: "", phone: "", address: "" })

function monthOptions() {
  const now = new Date()
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1)
    return { value: `${d.getFullYear()}-${d.getMonth() + 1}`, label: ymLabel(d.getFullYear(), d.getMonth() + 1) }
  })
}

export default function ClubLoanRequestSheet({ open, settings, onClose, onDone }) {
  const sig = useMySignature()
  const months = useMemo(monthOptions, [])
  const [f, setF] = useState({ loan_type: "emergency", amount: "", terms: "", monthly_principal: "", start: months[0].value, purpose: "", pay_to: "own", farm_branch_id: "", farm_note: "" })
  const [contacts, setContacts] = useState([blankContact()])
  const [places, setPlaces] = useState([""])
  const [branches, setBranches] = useState([])
  const [check, setCheck] = useState(null)
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const tick = useRef(0)

  useEffect(() => {
    if (!open) return
    setF((p) => ({ ...p, amount: "", terms: "", monthly_principal: "", purpose: "", farm_note: "" }))
    setContacts([blankContact()]); setPlaces([""]); setCheck(null); setErr("")
  }, [open])

  useEffect(() => {
    if (!open || f.loan_type !== "farm" || branches.length) return
    apiAuth("/order/branch/search").then((d) => Array.isArray(d) && setBranches(d.map((b) => ({ value: String(b.id), label: b.branch_name })))).catch(() => {})
  }, [open, f.loan_type, branches.length])

  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v?.target ? v.target.value : v }))
  const isFarm = f.loan_type === "farm"
  const maxAmount = toNum(isFarm ? settings?.farm_max : settings?.emergency_max) || 20000
  const maxTerms = (isFarm ? settings?.farm_max_terms : settings?.emergency_max_terms) || (isFarm ? 12 : 10)

  // เกณฑ์ตรวจแบบสด (หน่วง 450ms)
  const amountN = toNum(f.amount)
  const termsN = Math.floor(toNum(f.terms))
  useEffect(() => {
    if (!open || amountN <= 0 || termsN <= 0) { setCheck(null); return }
    const my = ++tick.current
    setChecking(true)
    const t = setTimeout(() => {
      const [sy, sm] = f.start.split("-")
      const qs = new URLSearchParams({ loan_type: f.loan_type, amount: String(amountN), terms: String(termsN), start_year: sy, start_month: sm })
      if (toNum(f.monthly_principal) > 0) qs.set("monthly_principal", String(toNum(f.monthly_principal)))
      apiAuth(`/personnel/me/club/loans/check?${qs}`)
        .then((d) => { if (my === tick.current) setCheck(d) })
        .catch(() => { if (my === tick.current) setCheck(null) })
        .finally(() => { if (my === tick.current) setChecking(false) })
    }, 450)
    return () => clearTimeout(t)
  }, [open, f.loan_type, f.start, f.monthly_principal, amountN, termsN])

  const submit = async () => {
    setBusy(true)
    setErr("")
    try {
      const [sy, sm] = f.start.split("-")
      const body = {
        loan_type: f.loan_type, amount: String(amountN), terms: termsN,
        ...(toNum(f.monthly_principal) > 0 ? { monthly_principal: String(toNum(f.monthly_principal)) } : {}),
        start_year: Number(sy), start_month: Number(sm),
        purpose: f.purpose.trim(), pay_to: f.pay_to,
        ...(isFarm && f.farm_branch_id ? { farm_branch_id: Number(f.farm_branch_id) } : {}),
        ...(isFarm && f.farm_note.trim() ? { farm_note: f.farm_note.trim() } : {}),
        contacts: contacts.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), relation: c.relation.trim(), phone: c.phone.trim(), address: c.address.trim() })),
        places: places.map((p) => p.trim()).filter(Boolean),
      }
      const loan = await apiAuth("/personnel/me/club/loans", { method: "POST", body })
      toast.success("ยื่นคำขอกู้แล้ว", { description: "ลงนามฟอร์ม 2.1 และ 2.2 ด้วยลายเซ็นของคุณแล้ว รอหัวหน้ารับรอง" })
      requestClubRefresh()
      onDone?.(loan)
    } catch (e) {
      setErr(clubError(e))
    } finally {
      setBusy(false)
    }
  }

  const canSubmit = !busy && amountN > 0 && termsN > 0 && f.purpose.trim() && (!check || check.ok) && !(sig.ready && !sig.has)
  const patchContact = (i, k) => (e) => setContacts((cs) => cs.map((c, j) => (j === i ? { ...c, [k]: e.target.value } : c)))

  return (
    <Sheet
      open={open}
      onClose={onClose}
      busy={busy}
      title="ขอกู้เงินชมรมเจ้าหน้าที่"
      subtitle="คำขอกู้และหนังสือสัญญา (2.1) + บันทึกข้อตกลงในการติดต่อ (2.2)"
      size="lg"
      footer={(
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, "h-12 md:pointer-fine:h-10")}>ยกเลิก</button>
          <button type="button" onClick={submit} disabled={!canSubmit} className={cx(primaryBtnCls, "h-12 md:pointer-fine:h-10")}>{busy ? "กำลังยื่น…" : "ยื่นคำขอและลงนาม"}</button>
        </div>
      )}
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="cl-type" className={labelCls}>ประเภทเงินกู้</label>
            <SelectDropdown id="cl-type" size="sm" value={f.loan_type} onChange={(v) => { set("loan_type")(v); if (v === "farm") set("pay_to")("coop"); else set("pay_to")("own") }} options={LOAN_TYPES} />
          </div>
          <div>
            <label htmlFor="cl-start" className={labelCls}>เริ่มหักงวดแรกเดือน</label>
            <SelectDropdown id="cl-start" size="sm" value={f.start} onChange={set("start")} options={months} />
          </div>
          <div>
            <label htmlFor="cl-amount" className={labelCls}>จำนวนเงินกู้ (บาท) <span className="text-xs font-normal text-gray-500">ไม่เกิน {money(maxAmount)}</span></label>
            <input id="cl-amount" type="number" inputMode="decimal" min="1" max={maxAmount} step="100" value={f.amount} onChange={set("amount")} className={cx(fieldCls, "text-right tabular-nums")} />
          </div>
          <div>
            <label htmlFor="cl-terms" className={labelCls}>จำนวนงวด <span className="text-xs font-normal text-gray-500">ไม่เกิน {maxTerms} งวด</span></label>
            <input id="cl-terms" type="number" inputMode="numeric" min="1" max={maxTerms} step="1" value={f.terms} onChange={set("terms")} className={cx(fieldCls, "text-right tabular-nums")} />
          </div>
          <div>
            <label htmlFor="cl-mp" className={labelCls}>ต้นต่องวด (เว้นว่าง = หารเท่ากัน)</label>
            <input id="cl-mp" type="number" inputMode="decimal" min="0" step="100" value={f.monthly_principal} onChange={set("monthly_principal")} className={cx(fieldCls, "text-right tabular-nums")} />
          </div>
          <div>
            <label htmlFor="cl-payto" className={labelCls}>รับเงิน</label>
            <SelectDropdown id="cl-payto" size="sm" value={f.pay_to} onChange={set("pay_to")} options={PAY_TO} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="cl-purpose" className={labelCls}>วัตถุประสงค์</label>
            <input id="cl-purpose" value={f.purpose} onChange={set("purpose")} className={fieldCls} placeholder={isFarm ? "เช่น ซื้อปุ๋ยเคมีทำนาปี" : "เช่น ค่ารักษาพยาบาล"} />
          </div>
          {isFarm && (
            <>
              <div>
                <label htmlFor="cl-fbranch" className={labelCls}>สาขาที่รับปัจจัยการผลิต</label>
                <SelectDropdown id="cl-fbranch" size="sm" value={f.farm_branch_id} onChange={set("farm_branch_id")} options={branches} placeholder="เลือกสาขา" searchable />
              </div>
              <div>
                <label htmlFor="cl-fnote" className={labelCls}>รายการสินค้า</label>
                <input id="cl-fnote" value={f.farm_note} onChange={set("farm_note")} className={fieldCls} placeholder="เช่น ปุ๋ย 10 กระสอบ" />
              </div>
            </>
          )}
        </div>

        {(checking || check) && (
          <Section title="เกณฑ์ตรวจสอบเบื้องต้น">
            {check ? (
              <div className={cx("space-y-3 rounded-xl p-3 ring-1 ring-inset", check.ok ? "bg-emerald-50/60 ring-emerald-200 dark:bg-emerald-500/5 dark:ring-emerald-400/20" : "bg-gray-50 ring-gray-200/70 dark:bg-white/[.03] dark:ring-line")}>
                <ChecksList checks={check.checks} />
                <p className="text-sm text-gray-700 dark:text-gray-300">ต้นต่องวด <Amt v={check.monthly_principal} bold /> · เงินสะสม <Amt v={check.savings_balance} /> · เงินเดือนสุทธิล่าสุด <Amt v={check.net_pay} /></p>
                {check.consolidates_id && (
                  <p className="rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900 dark:bg-indigo-500/10 dark:text-indigo-200">
                    กู้ฉุกเฉินซ้ำ: หักชำระหนี้เดิม (สัญญา {check.consolidates_id}) <Amt v={check.payoff_old} bold /> บาท · คงเหลือโอนจ่ายให้คุณ <Amt v={check.net_transfer} bold /> บาท
                  </p>
                )}
              </div>
            ) : <p className="text-sm text-gray-500">กำลังตรวจสอบ…</p>}
            {check?.schedule?.length > 0 && (
              <>
                <p className="text-xs text-gray-500 dark:text-gray-400">ตัวอย่างตารางผ่อน (สมมติว่าโอนเงินวันนี้ — วันจริงอาจต่างเล็กน้อย)</p>
                <ScheduleTable rows={check.schedule} caption="ตัวอย่างตารางผ่อนชำระ" />
              </>
            )}
          </Section>
        )}

        <Section title="บุคคลที่ติดต่อได้ (ฟอร์ม 2.2 · ไม่เกิน 3 คน)">
          <div className="space-y-3">
            {contacts.map((c, i) => (
              <div key={i} className="grid gap-2 rounded-xl bg-gray-50 p-3 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line sm:grid-cols-2">
                <input aria-label={`ชื่อบุคคลติดต่อ ${i + 1}`} placeholder="ชื่อ-สกุล" value={c.name} onChange={patchContact(i, "name")} className={fieldCls} />
                <input aria-label={`ความสัมพันธ์ ${i + 1}`} placeholder="ความสัมพันธ์ เช่น มารดา" value={c.relation} onChange={patchContact(i, "relation")} className={fieldCls} />
                <input aria-label={`โทรศัพท์ ${i + 1}`} inputMode="tel" placeholder="โทรศัพท์" value={c.phone} onChange={patchContact(i, "phone")} className={fieldCls} />
                <div className="flex gap-2">
                  <input aria-label={`ที่อยู่ ${i + 1}`} placeholder="ที่อยู่" value={c.address} onChange={patchContact(i, "address")} className={cx(fieldCls, "min-w-0 flex-1")} />
                  {contacts.length > 1 && (
                    <button type="button" aria-label={`ลบบุคคลติดต่อ ${i + 1}`} onClick={() => setContacts((cs) => cs.filter((_, j) => j !== i))} className={iconBtnCls}><Trash2 aria-hidden="true" className="size-4" /></button>
                  )}
                </div>
              </div>
            ))}
            {contacts.length < 3 && (
              <button type="button" onClick={() => setContacts((cs) => [...cs, blankContact()])} className={cx(neutralBtnCls, "!h-10")}><Plus aria-hidden="true" className="size-4" /> เพิ่มบุคคลติดต่อ</button>
            )}
          </div>
        </Section>

        <Section title="สถานที่ที่ติดต่อได้ (ไม่เกิน 3 แห่ง)">
          <div className="space-y-2">
            {places.map((p, i) => (
              <div key={i} className="flex gap-2">
                <input aria-label={`สถานที่ติดต่อ ${i + 1}`} placeholder="ที่อยู่ / สถานที่" value={p} onChange={(e) => setPlaces((ps) => ps.map((x, j) => (j === i ? e.target.value : x)))} className={cx(fieldCls, "min-w-0 flex-1")} />
                {places.length > 1 && <button type="button" aria-label={`ลบสถานที่ ${i + 1}`} onClick={() => setPlaces((ps) => ps.filter((_, j) => j !== i))} className={iconBtnCls}><Trash2 aria-hidden="true" className="size-4" /></button>}
              </div>
            ))}
            {places.length < 3 && <button type="button" onClick={() => setPlaces((ps) => [...ps, ""])} className={cx(neutralBtnCls, "!h-10")}><Plus aria-hidden="true" className="size-4" /> เพิ่มสถานที่</button>}
          </div>
        </Section>

        <SignStamp sig={sig} />
        {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      </div>
    </Sheet>
  )
}
