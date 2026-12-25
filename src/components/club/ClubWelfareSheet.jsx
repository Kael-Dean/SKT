// src/components/club/ClubWelfareSheet.jsx
// รายละเอียดคำขอเบิกสวัสดิการ + ปุ่มลงมือตามขั้น: โหวต (กรรมการ) → รับ (ผู้รับเงิน) → จ่าย (เจ้าหน้าที่ที่ไม่ใช่ผู้รับ) → คืน (ข้อ 6) · ยกเลิก (ผู้ขอ ขณะรอกรรมการ)
//   GET /club/welfare/{id} · POST .../vote | receive | pay | return | cancel · พิมพ์ GET .../form-pdf
//   can_act = ฉันอยู่ใน waiting_for → ใช้ตัดสินว่าแสดงปุ่มขั้นปัจจุบันไหม (สิทธิ์จริง backend ตรวจเอง · ข้อความ 403 เป็นภาษาไทย แสดงตรง ๆ)
import { useCallback, useEffect, useState } from "react"
import { Check, CircleDashed, X } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { getUser } from "../../lib/auth"
import { useCan } from "../../lib/permissions"
import { baseField, cx, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { Badge, ConfirmDialog, ErrorState, Sheet, SkeletonText, toast } from "../ui"
import ThaiDateField from "../ThaiDateField"
import { fmtDate } from "../hr/positionUtils"
import { SEAT_LABEL, WELFARE_DETAIL_FIELDS, WELFARE_STATUS, clubError, moneyBody, requestClubRefresh, todayIso, useMySignature, welfareFormPdf } from "../../lib/club"
import { Amt, KV, PdfButton, Section, SignStamp, StatusBadge, StepList } from "./ClubBits"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const btn = "h-12 md:pointer-fine:h-10"

const ACTIONS = {
  approve: { title: "อนุมัติคำขอเบิกสวัสดิการ", confirm: "อนุมัติ", success: "อนุมัติแล้ว", sign: true, tone: "primary" },
  reject: { title: "ไม่อนุมัติคำขอเบิกสวัสดิการ", confirm: "ไม่อนุมัติ", success: "บันทึกแล้ว", sign: true, tone: "danger", noteRequired: true },
  receive: { title: "ลงนามรับเงิน", confirm: "ลงนามรับ", success: "ลงนามรับแล้ว", sign: true, tone: "primary" },
  pay: { title: "ลงนามจ่ายเงิน", confirm: "บันทึกการจ่าย", success: "บันทึกการจ่ายแล้ว", sign: true, tone: "primary", date: true },
  return: { title: "บันทึกรับคืนเงินสำรองจ่าย", confirm: "บันทึกรับคืน", success: "บันทึกรับคืนแล้ว", sign: false, tone: "primary", date: true, amount: true },
  cancel: { title: "ยกเลิกคำขอ", confirm: "ยกเลิกคำขอ", success: "ยกเลิกคำขอแล้ว", sign: false, tone: "danger" },
}

const DETAIL_LABEL = Object.fromEntries(Object.values(WELFARE_DETAIL_FIELDS).flat().map((f) => [f.key, f.label]))

function VotePanel({ committee }) {
  const members = committee?.members
  if (!members?.length) return null
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
        คณะกรรมการ <span className="font-normal tabular-nums text-gray-500 dark:text-gray-400">อนุมัติแล้ว {committee.approved ?? 0}/{committee.needed ?? 3}{committee.rejected ? ` · ไม่อนุมัติ ${committee.rejected}` : ""}</span>
      </p>
      <ul className="grid gap-1.5">
        {members.map((m) => (
          <li key={m.user_id} className="flex items-start gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line">
            <span className="mt-0.5 shrink-0">
              {m.decision === "approve" ? <Check aria-label="อนุมัติ" className="size-4 text-emerald-600 dark:text-emerald-400" strokeWidth={2.5} />
                : m.decision === "reject" ? <X aria-label="ไม่อนุมัติ" className="size-4 text-red-600 dark:text-red-400" strokeWidth={2.5} />
                  : <CircleDashed aria-label="รอลงมติ" className="size-4 text-gray-400" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-medium text-gray-900 dark:text-gray-100">{m.name}</span>
                <span className="text-xs text-gray-500 dark:text-gray-400">{m.seat_label ?? SEAT_LABEL[m.seat] ?? ""}</span>
                {m.auto && <Badge tone="info">อนุมัติอัตโนมัติ</Badge>}
                {m.signature_id != null && <span className="text-xs text-gray-500 dark:text-gray-400">ลงลายเซ็นแล้ว</span>}
              </span>
              {(m.note || m.at) && <span className="block text-xs text-gray-500 dark:text-gray-400">{[m.at && fmtDate(m.at), m.note].filter(Boolean).join(" · ")}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function ClubWelfareSheet({ welfareId, me, onClose, onChanged }) {
  const open = welfareId != null
  const { can } = useCan()
  const [req, setReq] = useState(null)
  const [state, setState] = useState("loading")
  const [error, setError] = useState("")
  const sig = useMySignature()

  const [act, setAct] = useState(null)
  const [note, setNote] = useState("")
  const [date, setDate] = useState(todayIso())
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)
  const [actErr, setActErr] = useState("")

  const load = useCallback(() => {
    if (welfareId == null) return
    setState("loading")
    apiAuth(`/club/welfare/${welfareId}`)
      .then((d) => { setReq(d); setState("ready") })
      .catch((e) => { setError(clubError(e, "โหลดคำขอไม่สำเร็จ")); setState("error") })
  }, [welfareId])
  useEffect(() => { if (open) { setReq(null); load() } }, [open, load])

  const status = req?.status
  const meId = me?.user_id ?? getUser()?.id ?? getUser()?.user_id
  const isRequester = meId != null ? String(req?.requested_by) === String(meId) : true // รู้ id ไม่ได้ → ให้ backend ตัดสิน
  const canAct = !!req?.can_act
  const canReturn = req?.item === 6 && status === "paid" && (canAct || me?.seat === "treasurer" || can("club.manage"))

  const buttons = []
  if (req) {
    if (status === "pending_committee" && canAct) buttons.push("approve", "reject")
    if (status === "approved" && canAct) buttons.push("receive")
    if (status === "received" && canAct) buttons.push("pay")
    if (canReturn) buttons.push("return")
    if (status === "pending_committee" && isRequester) buttons.push("cancel")
  }

  const openAct = (k) => {
    setAct(k); setNote(""); setDate(todayIso()); setActErr("")
    setAmount(k === "return" ? String(req?.paid_amount ?? "") : k === "approve" ? "" : "")
  }
  const spec = act ? ACTIONS[act] : null
  const sigBlocked = !!spec?.sign && sig.ready && !sig.has

  const run = async () => {
    if (!spec || sigBlocked) return
    if (spec.noteRequired && !note.trim()) { setActErr("กรุณาระบุเหตุผล"); return }
    let body = {}
    if (act === "approve") {
      if (amount.trim()) {
        const a = moneyBody(amount)
        if (!a) { setActErr("จำนวนเงินต้องมากกว่า 0"); return }
        if (Number(a) > Number(req.amount_requested)) { setActErr("จำนวนเงินที่อนุมัติต้องไม่เกินที่ขอเบิก"); return }
        body.amount = a
      }
      body.decision = "approve"
      if (note.trim()) body.note = note.trim()
    } else if (act === "reject") body = { decision: "reject", note: note.trim() }
    else if (act === "pay") body = { paid_on: date, note: note.trim() || null }
    else if (act === "return") {
      const a = moneyBody(amount)
      if (!a) { setActErr("จำนวนเงินที่คืนต้องมากกว่า 0"); return }
      if (req.paid_amount != null && Number(a) > Number(req.paid_amount)) { setActErr(`คืนได้ไม่เกินที่จ่าย ${Number(req.paid_amount).toLocaleString("th-TH", { minimumFractionDigits: 2 })} บาท`); return }
      body = { returned_on: date, amount: a, ...(note.trim() ? { note: note.trim() } : {}) }
    }
    const path = act === "approve" || act === "reject" ? "vote" : act
    setBusy(true); setActErr("")
    try {
      await apiAuth(`/club/welfare/${welfareId}/${path}`, { method: "POST", ...(Object.keys(body).length ? { body } : {}) })
      toast.success(spec.success)
      setAct(null)
      load(); onChanged?.(); requestClubRefresh()
    } catch (e) {
      setActErr(clubError(e))
      if (e?.status === 409) load()
    } finally { setBusy(false) }
  }

  const footer = req && (
    <div className="flex flex-wrap gap-2 md:justify-end">
      <PdfButton path={welfareFormPdf(req.id)} label="พิมพ์แบบฟอร์ม" fallbackName={`club-welfare-${req.id}.pdf`} className={cx(neutralBtnCls, btn, "flex-1 md:flex-none")} />
      {buttons.map((k) => (
        <button key={k} type="button" onClick={() => openAct(k)} className={cx(k === "reject" || k === "cancel" ? neutralBtnCls : primaryBtnCls, btn, "flex-1 md:flex-none")}>
          {k === "return" ? "รับคืนเงิน" : ACTIONS[k].confirm}
        </button>
      ))}
    </div>
  )

  const detailEntries = req?.details ? Object.entries(req.details).filter(([, v]) => v != null && v !== "") : []

  return (
    <>
      <Sheet open={open} onClose={onClose} title={req ? `${req.item_label} · #${req.id}` : "รายละเอียดคำขอสวัสดิการ"} subtitle={req?.beneficiary_name ?? req?.requested_by_name} size="lg" footer={footer}>
        {state === "loading" ? <SkeletonText lines={8} /> : state === "error" ? <ErrorState message={error} onRetry={load} /> : req && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge map={WELFARE_STATUS} status={status} />
              {req.overdue && <Badge tone="danger">เกินกำหนดคืน</Badge>}
              {req.branch_name && <span className="text-sm text-gray-500 dark:text-gray-400">{req.branch_name}</span>}
              {req.waiting_for?.length > 0 && <span className="text-sm text-gray-500 dark:text-gray-400">รอ: {req.waiting_for.map((w) => w.name).join(", ")}</span>}
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <KV label="ผู้ขอเบิก">{req.requested_by_name}</KV>
              {req.beneficiary_name && <KV label="ผู้รับสวัสดิการ">{req.beneficiary_name}</KV>}
              <KV label="ผู้รับเงิน">{req.payee_name}</KV>
              <KV label="ยอดที่ขอ"><Amt v={req.amount_requested} bold /></KV>
              <KV label="ยอดที่อนุมัติ">{req.amount_approved != null ? <Amt v={req.amount_approved} bold /> : "—"}</KV>
              {req.return_by && <KV label="กำหนดคืน">{fmtDate(req.return_by)}</KV>}
              {req.paid_on && <KV label="จ่ายเมื่อ">{fmtDate(req.paid_on)}{req.paid_amount != null && <> · <Amt v={req.paid_amount} /></>}</KV>}
              {req.returned_on && <KV label="คืนเมื่อ">{fmtDate(req.returned_on)}{req.returned_amount != null && <> · <Amt v={req.returned_amount} /></>}</KV>}
              {req.created_at && <KV label="ยื่นเมื่อ">{fmtDate(req.created_at)}</KV>}
            </dl>

            {detailEntries.length > 0 && (
              <Section title="รายละเอียด">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-gray-50 p-3 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line sm:grid-cols-3">
                  {detailEntries.map(([k, v]) => (
                    <KV key={k} label={DETAIL_LABEL[k] ?? (k === "host" ? "ค่าเจ้าภาพ" : k === "wreath" ? "ค่าพวงหรีด" : k)}>
                      {k === "admitted_on" ? fmtDate(v) : (k === "host" || k === "wreath") ? <Amt v={v} /> : String(v)}
                    </KV>
                  ))}
                </dl>
              </Section>
            )}

            {req.reject_reason && (
              <p className="rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-inset ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-400/20">เหตุผล: {req.reject_reason}</p>
            )}

            <VotePanel committee={req.committee} />
            <Section title="ลำดับขั้นตอน"><StepList steps={req.steps} /></Section>
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={!!spec} title={spec?.title ?? ""} confirmLabel={spec?.confirm} tone={spec?.tone === "danger" ? "danger" : "primary"}
        loading={busy} error={actErr} onConfirm={run} onCancel={() => setAct(null)}
      >
        <div className="space-y-3">
          {act === "approve" && (
            <div>
              <label htmlFor="wf-vote-amt" className={labelCls}>ยอดที่อนุมัติ (บาท) — เว้นว่าง = ตามที่ขอ <Amt v={req?.amount_requested} /></label>
              <input id="wf-vote-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={cx(fieldCls, "text-right tabular-nums")} placeholder="0.00" />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">ถ้าอนุมัติน้อยกว่าที่ขอ มติอนุมัติของกรรมการคนอื่นที่ลงเองจะถูกล้างและต้องลงมติใหม่</p>
            </div>
          )}
          {spec?.date && (
            <div>
              <label htmlFor="wf-act-date" className={labelCls}>{act === "pay" ? "วันที่จ่ายเงิน" : "วันที่รับคืน"}</label>
              <ThaiDateField id="wf-act-date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
              {act === "pay" && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">ต้องไม่ก่อนวันที่ผู้รับลงนาม และไม่เกินวันนี้</p>}
            </div>
          )}
          {spec?.amount && (
            <div>
              <label htmlFor="wf-ret-amt" className={labelCls}>จำนวนที่รับคืน (บาท)</label>
              <input id="wf-ret-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={cx(fieldCls, "text-right tabular-nums")} />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">คืนบางส่วนได้ — ส่วนที่ยังไม่คืนนับเป็นรายจ่ายต่อไป</p>
            </div>
          )}
          {act && act !== "cancel" && act !== "receive" && (
            <div>
              <label htmlFor="wf-act-note" className={labelCls}>{spec?.noteRequired ? "เหตุผล (จำเป็น)" : "หมายเหตุ (ไม่บังคับ)"}</label>
              <textarea id="wf-act-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} />
            </div>
          )}
          {spec?.sign && <SignStamp sig={sig} />}
        </div>
      </ConfirmDialog>
    </>
  )
}
