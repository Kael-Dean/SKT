// src/components/club/ClubMemberSheet.jsx
// รายละเอียดใบสมัครสมาชิกชมรม (ฟอร์ม 1.1 + 1.2) + ปุ่มลงมือ: หัวหน้ารับรอง → กรรมการอนุมัติครบทุกคน → เจ้าหน้าที่/เหรัญญิกรับค่าสมัคร ฿100
//   GET /club/members/{id} · POST …/certify | approve | reject | fee · พิมพ์ GET /club/members/{id}/form-pdf
import { useCallback, useEffect, useState } from "react"
import { apiAuth } from "../../lib/api"
import { ConfirmDialog, ErrorState, Sheet, SkeletonText, toast } from "../ui"
import ThaiDateField from "../ThaiDateField"
import { fmtDate } from "../hr/positionUtils"
import { baseField, cx, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { MEMBER_STATUS, clubError, memberFormPdf, requestClubRefresh, todayIso, useMySignature } from "../../lib/club"
import { CommitteeBox, KV, PdfButton, SignStamp, StatusBadge, StepList, Section } from "./ClubBits"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const btn = "h-12 md:pointer-fine:h-10"

export default function ClubMemberSheet({ memberId, me, onClose, onChanged }) {
  const open = memberId != null
  const [m, setM] = useState(null)
  const [state, setState] = useState("loading")
  const [error, setError] = useState("")
  const sig = useMySignature()
  const [act, setAct] = useState(null) // certify | approve | reject | fee
  const [note, setNote] = useState("")
  const [fee, setFee] = useState({ fee_book: "", fee_no: "", fee_paid_on: todayIso(), reg_no: "" })
  const [busy, setBusy] = useState(false)
  const [actErr, setActErr] = useState("")

  const load = useCallback(() => {
    if (memberId == null) return
    setState("loading")
    apiAuth(`/club/members/${memberId}`)
      .then((d) => { setM(d); setState("ready") })
      .catch((e) => { setError(clubError(e, "โหลดใบสมัครไม่สำเร็จ")); setState("error") })
  }, [memberId])
  useEffect(() => { if (open) { setM(null); load() } }, [open, load])

  const isFeeActor = !!(me && (me.is_officer || me.seat === "treasurer"))
  const buttons = []
  if (m?.can_act) {
    if (m.status === "pending_head") buttons.push("certify")
    if (m.status === "pending_committee") buttons.push("approve")
    if (m.status === "pending_fee") buttons.push("fee")
    buttons.push("reject")
  } else if (m?.status === "pending_fee" && isFeeActor) {
    buttons.push("fee")
  }

  const openAct = (k) => { setAct(k); setNote(""); setActErr(""); setFee({ fee_book: "", fee_no: "", fee_paid_on: todayIso(), reg_no: "" }) }
  const TITLES = { certify: "รับรองใบสมัครสมาชิก", approve: "อนุมัติใบสมัครสมาชิก", reject: "ไม่อนุมัติใบสมัคร", fee: `บันทึกรับค่าสมัคร ${m?.fee_amount ?? "100.00"} บาท` }
  const CONFIRM = { certify: "รับรอง", approve: "อนุมัติ", reject: "ไม่อนุมัติ", fee: "บันทึกรับค่าสมัคร" }
  const sigBlocked = sig.ready && !sig.has

  const run = async () => {
    if (sigBlocked) return
    if (act === "reject" && !note.trim()) { setActErr("กรุณาระบุเหตุผล"); return }
    if (act === "fee" && (!fee.fee_book.trim() || !fee.fee_no.trim())) { setActErr("กรุณากรอกเล่มที่และเลขที่ใบเสร็จ"); return }
    setBusy(true)
    setActErr("")
    try {
      const body = act === "fee"
        ? { fee_book: fee.fee_book.trim(), fee_no: fee.fee_no.trim(), fee_paid_on: fee.fee_paid_on, ...(fee.reg_no.trim() ? { reg_no: fee.reg_no.trim() } : {}) }
        : act === "reject" ? { note: note.trim() } : note.trim() ? { note: note.trim() } : {}
      await apiAuth(`/club/members/${memberId}/${act}`, { method: "POST", body })
      toast.success(act === "fee" ? "รับค่าสมัครแล้ว — เป็นสมาชิกชมรมแล้ว" : "บันทึกแล้ว")
      setAct(null)
      load()
      onChanged?.()
      requestClubRefresh()
    } catch (e) {
      setActErr(clubError(e))
      if (e?.status === 409 && act !== "fee") load()
    } finally {
      setBusy(false)
    }
  }

  const footer = m && (
    <div className="flex flex-wrap gap-2 md:justify-end">
      <PdfButton path={memberFormPdf(m.id)} label="พิมพ์ใบสมัคร" fallbackName={`club-member-${m.id}.pdf`} className={cx(neutralBtnCls, btn, "flex-1 md:flex-none")} />
      {buttons.map((k) => (
        <button key={k} type="button" onClick={() => openAct(k)} className={cx(k === "reject" ? neutralBtnCls : primaryBtnCls, btn, "flex-1 md:flex-none")}>
          {CONFIRM[k]}
        </button>
      ))}
    </div>
  )

  return (
    <>
      <Sheet open={open} onClose={onClose} title="ใบสมัครสมาชิกชมรมเจ้าหน้าที่" subtitle={m?.name} size="lg" footer={footer}>
        {state === "loading" ? <SkeletonText lines={7} /> : state === "error" ? <ErrorState message={error} onRetry={load} /> : m && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge map={MEMBER_STATUS} status={m.status} />
              {m.branch_name && <span className="text-sm text-gray-500 dark:text-gray-400">{m.branch_name}</span>}
              {m.waiting_for?.length > 0 && <span className="text-sm text-gray-500 dark:text-gray-400">รอ: {m.waiting_for.map((w) => w.name).join(", ")}</span>}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <KV label="ยื่นสมัคร">{m.applied_at ? fmtDate(m.applied_at) : "—"}</KV>
              <KV label="เลขสมาชิก">{m.reg_no}</KV>
              <KV label="วันที่เป็นสมาชิก">{m.joined_on ? fmtDate(m.joined_on) : "—"}</KV>
              <KV label="ค่าสมัคร">{m.fee_paid_on ? `${m.fee_amount} บาท · ${fmtDate(m.fee_paid_on)}` : "ยังไม่ชำระ"}</KV>
              <KV label="ใบเสร็จ">{m.fee_book ? `เล่มที่ ${m.fee_book} เลขที่ ${m.fee_no}` : "—"}</KV>
              {m.note && <KV label="หมายเหตุ" className="col-span-2 sm:col-span-3">{m.note}</KV>}
            </dl>
            {m.reject_reason && (
              <p className="rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-inset ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-400/20">เหตุผล: {m.reject_reason}</p>
            )}
            <CommitteeBox committee={m.committee} />
            <Section title="ลำดับขั้นตอน"><StepList steps={m.steps} /></Section>
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={!!act}
        title={act ? TITLES[act] : ""}
        confirmLabel={act ? CONFIRM[act] : undefined}
        tone="primary"
        loading={busy}
        error={actErr}
        onConfirm={run}
        onCancel={() => setAct(null)}
      >
        <div className="space-y-3">
          {act === "fee" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="mf-book" className={labelCls}>เล่มที่</label><input id="mf-book" value={fee.fee_book} onChange={(e) => setFee((f) => ({ ...f, fee_book: e.target.value }))} className={fieldCls} /></div>
              <div><label htmlFor="mf-no" className={labelCls}>เลขที่</label><input id="mf-no" value={fee.fee_no} onChange={(e) => setFee((f) => ({ ...f, fee_no: e.target.value }))} className={fieldCls} /></div>
              <div><label htmlFor="mf-date" className={labelCls}>วันที่รับเงิน</label><ThaiDateField id="mf-date" value={fee.fee_paid_on} max={todayIso()} onChange={(e) => setFee((f) => ({ ...f, fee_paid_on: e.target.value }))} className={fieldCls} /></div>
              <div><label htmlFor="mf-reg" className={labelCls}>เลขสมาชิก (เว้นว่าง = เลขถัดไป)</label><input id="mf-reg" value={fee.reg_no} onChange={(e) => setFee((f) => ({ ...f, reg_no: e.target.value }))} className={fieldCls} /></div>
            </div>
          ) : (
            <div>
              <label htmlFor="mf-note" className={labelCls}>{act === "reject" ? "เหตุผล (จำเป็น)" : "หมายเหตุ (ไม่บังคับ)"}</label>
              <textarea id="mf-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} />
            </div>
          )}
          <SignStamp sig={sig} />
        </div>
      </ConfirmDialog>
    </>
  )
}
