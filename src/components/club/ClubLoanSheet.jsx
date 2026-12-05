// src/components/club/ClubLoanSheet.jsx
// รายละเอียดเงินกู้ชมรม + ปุ่มลงมือ (รับรอง · ตรวจ · อนุมัติ · ไม่อนุมัติ · โอนเงิน · ปิดบัญชี · ยกเลิก) + พิมพ์คำขอกู้/สัญญา
//   mode="mine"  → GET /personnel/me/club/loans/{id} · ยกเลิกได้จนกว่ากรรมการจะอนุมัติครบ
//   mode="club"  → GET /club/loans/{id} · ใช้ can_act ตัดสินว่าฉันลงมือขั้นนี้ได้ไหม
// ทุกปุ่มที่เซ็นแสดงลายเซ็นของฉันก่อน — ไม่มีลายเซ็น = ปิดปุ่มพร้อมลิงก์ไปขอเพิ่ม
import { useCallback, useEffect, useMemo, useState } from "react"
import { apiAuth } from "../../lib/api"
import { ConfirmDialog, ErrorState, Sheet, SkeletonText, toast } from "../ui"
import ThaiDateField from "../ThaiDateField"
import { fmtDate } from "../hr/positionUtils"
import { baseField, cx, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { LOAN_STATUS, clubError, loanFormPdf, requestClubRefresh, todayIso, useMySignature } from "../../lib/club"
import { Amt, ChecksList, CommitteeBox, KV, PdfButton, ScheduleTable, Section, SignStamp, StatusBadge, StepList } from "./ClubBits"
import ClubSettleSheet from "./ClubSettleSheet"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const btn = "h-12 md:pointer-fine:h-10"

const ACTIONS = {
  certify: { title: "รับรองคำขอกู้", confirm: "รับรอง", success: "รับรองแล้ว", sign: true, tone: "primary" },
  check: { title: "ยืนยันตรวจสอบคำขอกู้", confirm: "ตรวจสอบแล้ว", success: "บันทึกการตรวจสอบแล้ว", sign: true, tone: "primary" },
  approve: { title: "อนุมัติเงินกู้", confirm: "อนุมัติ", success: "อนุมัติแล้ว", sign: true, tone: "primary" },
  reject: { title: "ไม่อนุมัติ / ส่งคืนคำขอ", confirm: "ไม่อนุมัติ", success: "บันทึกแล้ว", sign: true, tone: "danger", noteRequired: true },
  transfer: { title: "บันทึกการโอนเงินกู้", confirm: "บันทึกโอนเงิน", success: "บันทึกการโอนแล้ว", sign: true, tone: "primary", date: true },
  cancel: { title: "ยกเลิกคำขอกู้", confirm: "ยกเลิกคำขอ", success: "ยกเลิกคำขอแล้ว", sign: false, tone: "danger" },
}

export default function ClubLoanSheet({ loanId, mode = "club", me, onClose, onChanged }) {
  const open = loanId != null
  const base = mode === "mine" ? `/personnel/me/club/loans/${loanId}` : `/club/loans/${loanId}`
  const [loan, setLoan] = useState(null)
  const [state, setState] = useState("loading")
  const [error, setError] = useState("")
  const sig = useMySignature()

  const [act, setAct] = useState(null) // key ของ ACTIONS
  const [note, setNote] = useState("")
  const [date, setDate] = useState(todayIso())
  const [busy, setBusy] = useState(false)
  const [actErr, setActErr] = useState("")
  const [settleOpen, setSettleOpen] = useState(false)

  const load = useCallback(() => {
    if (loanId == null) return
    setState("loading")
    apiAuth(base)
      .then((d) => { setLoan(d); setState("ready") })
      .catch((e) => { setError(clubError(e, "โหลดข้อมูลเงินกู้ไม่สำเร็จ")); setState("error") })
  }, [base, loanId])
  useEffect(() => { if (open) { setLoan(null); load() } }, [open, load])

  const status = loan?.status
  const isTreasurerOrOfficer = !!(me && (me.is_officer || me.seat === "treasurer"))
  const canAct = mode === "club" && !!loan?.can_act

  // ปุ่มที่ฉันกดได้ตอนนี้
  const buttons = useMemo(() => {
    if (!loan) return []
    const out = []
    if (mode === "mine") {
      if (["pending_head", "pending_officer", "pending_committee"].includes(status) && !loan.committee_done) out.push("cancel")
      return out
    }
    if (canAct) {
      if (status === "pending_head") out.push("certify")
      if (status === "pending_officer") out.push("check")
      if (status === "pending_committee") out.push("approve")
      if (status === "approved") out.push("transfer")
      out.push("reject")
    } else if (status === "approved" && isTreasurerOrOfficer) {
      out.push("transfer")
    }
    return out
  }, [loan, mode, status, canAct, isTreasurerOrOfficer])
  const canSettle = mode === "club" && status === "active" && isTreasurerOrOfficer

  const openAct = (k) => { setAct(k); setNote(""); setDate(todayIso()); setActErr("") }
  const spec = act ? ACTIONS[act] : null
  const needsSig = !!spec?.sign
  const sigBlocked = needsSig && sig.ready && !sig.has
  const checksBlock = act === "check" && loan && loan.checks_ok === false

  const run = async () => {
    if (!spec) return
    if (spec.noteRequired && !note.trim()) { setActErr("กรุณาระบุเหตุผล"); return }
    setBusy(true)
    setActErr("")
    try {
      const path = act === "cancel" ? `/personnel/me/club/loans/${loanId}/cancel` : `/club/loans/${loanId}/${act}`
      const body = act === "transfer" ? { transferred_on: date, ...(note.trim() ? { note: note.trim() } : {}) }
        : act === "reject" ? { note: note.trim() }
          : note.trim() ? { note: note.trim() } : {}
      const res = await apiAuth(path, { method: act === "cancel" ? "PATCH" : "POST", body })
      toast.success(spec.success)
      setAct(null)
      if (res && typeof res === "object" && res.id) setLoan((l) => ({ ...(l || {}), ...res }))
      load()
      onChanged?.()
      requestClubRefresh()
    } catch (e) {
      setActErr(clubError(e))
      if (e?.status === 409) load()
    } finally {
      setBusy(false)
    }
  }

  const footer = loan && (
    <div className="flex flex-wrap gap-2 md:justify-end">
      <PdfButton path={loanFormPdf(loan.id)} label="พิมพ์คำขอกู้/สัญญา" fallbackName={`club-loan-${loan.id}.pdf`} className={cx(neutralBtnCls, btn, "flex-1 md:flex-none")} />
      {canSettle && <button type="button" onClick={() => setSettleOpen(true)} className={cx(neutralBtnCls, btn, "flex-1 md:flex-none")}>ปิดบัญชี (ลาออก / ชำระก่อนกำหนด)</button>}
      {buttons.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => openAct(k)}
          className={cx(k === "reject" || k === "cancel" ? neutralBtnCls : primaryBtnCls, btn, "flex-1 md:flex-none")}
        >
          {ACTIONS[k].confirm}
        </button>
      ))}
    </div>
  )

  const s = loan?.settlement
  return (
    <>
      <Sheet open={open} onClose={onClose} title={loan ? `${loan.loan_type_label ?? "เงินกู้ชมรม"} · สัญญา ${loan.id}` : "รายละเอียดเงินกู้ชมรม"} subtitle={loan?.name} size="lg" footer={footer}>
        {state === "loading" ? <SkeletonText lines={8} /> : state === "error" ? <ErrorState message={error} onRetry={load} /> : loan && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge map={LOAN_STATUS} status={status} />
              {loan.branch_name && <span className="text-sm text-gray-500 dark:text-gray-400">{loan.branch_name}</span>}
              {loan.waiting_for?.length > 0 && (
                <span className="text-sm text-gray-500 dark:text-gray-400">รอ: {loan.waiting_for.map((w) => w.name).join(", ")}</span>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <KV label="วงเงินกู้"><Amt v={loan.amount} bold /></KV>
              <KV label="จำนวนงวด">{loan.terms} งวด</KV>
              <KV label="ต้นต่องวด"><Amt v={loan.monthly_principal} /></KV>
              {status === "active" && <KV label="ต้นคงเหลือ"><Amt v={loan.outstanding} bold /></KV>}
              <KV label="เริ่มหัก">{loan.start_month && loan.start_year ? `${loan.start_month}/${loan.start_year + 543}` : "—"}</KV>
              <KV label="วันโอนเงิน">{loan.transferred_on ? fmtDate(loan.transferred_on) : "—"}</KV>
              <KV label="วัตถุประสงค์" className="col-span-2 sm:col-span-3">{loan.purpose}</KV>
              {loan.pay_to && <KV label="จ่ายให้">{loan.pay_to === "coop" ? "สหกรณ์ (ค่าสินค้า)" : "ผู้กู้"}</KV>}
              {loan.farm_note && <KV label="รายการปัจจัยการผลิต" className="col-span-2">{loan.farm_note}</KV>}
              <KV label="เงินสะสม"><Amt v={loan.savings_balance} /></KV>
              <KV label="เงินเดือนสุทธิล่าสุด"><Amt v={loan.net_pay} /></KV>
              {loan.bank_no && <KV label="บัญชีรับเงิน">{loan.bank_no}</KV>}
            </dl>

            {loan.consolidates_id && (
              <div className="rounded-xl bg-indigo-50 px-3 py-2.5 text-sm text-indigo-900 ring-1 ring-inset ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-200 dark:ring-indigo-400/20">
                หักชำระหนี้ค้างสัญญา {loan.consolidates_id} จำนวน <Amt v={loan.payoff_old} bold /> บาท · คงเหลือโอนจ่าย <Amt v={loan.net_transfer} bold /> บาท
              </div>
            )}
            {loan.reject_reason && (
              <p className="rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-inset ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-400/20">เหตุผล: {loan.reject_reason}</p>
            )}

            {s && (
              <Section title="ปิดบัญชีแล้ว">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-gray-50 p-3 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line sm:grid-cols-3">
                  <KV label="เหตุผล">{s.reason === "exit" ? "ลาออก / พ้นสภาพ" : "ชำระก่อนกำหนด"}</KV>
                  <KV label="วันที่ปิดบัญชี">{fmtDate(s.settled_on)}</KV>
                  <KV label="ยอดชำระรวม"><Amt v={s.total} bold /></KV>
                  <KV label="ต้น"><Amt v={s.principal} /></KV>
                  <KV label={`ดอก (${s.days} วัน)`}><Amt v={s.interest} /></KV>
                  <KV label="บันทึกโดย">{s.recorded_by}</KV>
                  <KV label="จากเงินเดือน"><Amt v={s.from_pay} /></KV>
                  <KV label="จากเงินสะสม"><Amt v={s.from_savings} /></KV>
                  <KV label="จากบำเหน็จ"><Amt v={s.from_gratuity} /></KV>
                  {Number(s.from_other) > 0 && <KV label="อื่น ๆ"><Amt v={s.from_other} /></KV>}
                  {s.note && <KV label="หมายเหตุ" className="col-span-2">{s.note}</KV>}
                </dl>
              </Section>
            )}

            {loan.checks?.length > 0 && (
              <Section title="เกณฑ์ตรวจสอบ">
                <ChecksList checks={loan.checks} />
              </Section>
            )}
            <CommitteeBox committee={loan.committee} />
            {loan.contacts && (loan.contacts.people?.length > 0 || loan.contacts.places?.length > 0) && (
              <Section title="บุคคล/สถานที่ติดต่อ (ข้อตกลงการติดต่อ)">
                <ul className="space-y-1 text-sm text-gray-700 dark:text-gray-300">
                  {loan.contacts.people?.map((p, i) => (
                    <li key={i}>{[p.name, p.relation && `(${p.relation})`, p.phone, p.address].filter(Boolean).join(" ")}</li>
                  ))}
                  {loan.contacts.places?.map((p, i) => <li key={`pl${i}`}>สถานที่: {p}</li>)}
                </ul>
              </Section>
            )}
            {loan.schedule?.length > 0 && <Section title="ตารางผ่อนชำระ"><ScheduleTable rows={loan.schedule} /></Section>}
            <Section title="ลำดับขั้นตอน"><StepList steps={loan.steps} /></Section>
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={!!spec}
        title={spec?.title ?? ""}
        confirmLabel={spec?.confirm}
        tone={spec?.tone === "danger" ? "danger" : "primary"}
        loading={busy}
        error={actErr}
        onConfirm={() => { if (!sigBlocked && !checksBlock) run() }}
        onCancel={() => setAct(null)}
      >
        <div className="space-y-3">
          {act === "check" && loan?.checks && <ChecksList checks={loan.checks} />}
          {checksBlock && <p className="text-sm font-medium text-red-700 dark:text-red-300">มีข้อที่ไม่ผ่านเกณฑ์ — ถ้าไม่ผ่านให้เลือก "ไม่อนุมัติ" แทน</p>}
          {spec?.date && (
            <div>
              <label htmlFor="club-transfer-date" className={labelCls}>วันที่โอนเงิน</label>
              <ThaiDateField id="club-transfer-date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
            </div>
          )}
          {act && act !== "cancel" && (
            <div>
              <label htmlFor="club-act-note" className={labelCls}>{spec?.noteRequired ? "เหตุผล (จำเป็น)" : "หมายเหตุ (ไม่บังคับ)"}</label>
              <textarea id="club-act-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} />
            </div>
          )}
          {needsSig && <SignStamp sig={sig} />}
        </div>
      </ConfirmDialog>

      <ClubSettleSheet
        loan={settleOpen ? loan : null}
        onClose={() => setSettleOpen(false)}
        onDone={() => { setSettleOpen(false); load(); onChanged?.(); requestClubRefresh() }}
      />
    </>
  )
}
