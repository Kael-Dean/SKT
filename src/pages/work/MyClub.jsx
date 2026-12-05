// src/pages/work/MyClub.jsx
// ชมรมเจ้าหน้าที่ของฉัน (self-service) — เงินกู้ชมรม P1–P3 / P7
//   GET /personnel/me/club → { membership, may_join, may_join_reason, loans, settings }
//   POST /personnel/me/club/apply · PATCH …/apply/cancel · POST …/club/loans · GET …/club/loans/{id}
//   พิมพ์ GET /club/members/{id}/form-pdf · /club/loans/{id}/form-pdf · /club/reports/ledger/{user_id}/pdf
import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { ChevronRight, HandCoins, Users } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { cardCls, cx, focusRingCls, labelCls, baseField, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { ConfirmDialog, EmptyState, ErrorState, SkeletonText, toast } from "../../components/ui"
import PageTitle from "../../components/PageTitle"
import { fmtDate } from "../../components/hr/positionUtils"
import ClubLoanSheet from "../../components/club/ClubLoanSheet"
import ClubLoanRequestSheet from "../../components/club/ClubLoanRequestSheet"
import { Amt, KV, PdfButton, SignStamp, StatusBadge, StepList } from "../../components/club/ClubBits"
import { LOAN_STATUS, MEMBER_STATUS, clubError, ledgerPdf, memberFormPdf, requestClubRefresh, useMySignature } from "../../lib/club"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")

function MembershipCard({ data, onChanged }) {
  const m = data.membership
  const sig = useMySignature()
  const [applyOpen, setApplyOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const pending = m && ["pending_head", "pending_committee", "pending_fee"].includes(m.status)
  const canApply = (!m || ["rejected", "cancelled", "left"].includes(m.status)) && data.may_join

  const apply = async () => {
    setBusy(true); setErr("")
    try {
      await apiAuth("/personnel/me/club/apply", { method: "POST", body: note.trim() ? { note: note.trim() } : {} })
      toast.success("ยื่นใบสมัครแล้ว", { description: "ลงนามฟอร์ม 1.1 และ 1.2 ด้วยลายเซ็นของคุณแล้ว" })
      setApplyOpen(false); setNote(""); onChanged(); requestClubRefresh()
    } catch (e) { setErr(clubError(e)) } finally { setBusy(false) }
  }
  const cancel = async () => {
    setBusy(true); setErr("")
    try {
      await apiAuth("/personnel/me/club/apply/cancel", { method: "PATCH" })
      toast.success("ยกเลิกใบสมัครแล้ว")
      setCancelOpen(false); onChanged(); requestClubRefresh()
    } catch (e) { setErr(clubError(e)) } finally { setBusy(false) }
  }

  return (
    <section aria-labelledby="club-mem-h" className={cx(cardCls, "p-5")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users aria-hidden="true" className="size-5 text-indigo-600 dark:text-indigo-300" strokeWidth={1.75} />
          <h2 id="club-mem-h" className="text-base font-semibold text-gray-900 dark:text-gray-100">สมาชิกชมรม</h2>
          {m && <StatusBadge map={MEMBER_STATUS} status={m.status} />}
        </div>
        <div className="flex flex-wrap gap-2">
          {m && <PdfButton path={memberFormPdf(m.id)} label="พิมพ์ใบสมัคร" fallbackName={`club-member-${m.id}.pdf`} />}
          {pending && <button type="button" onClick={() => { setErr(""); setCancelOpen(true) }} className={neutralBtnCls}>ยกเลิกใบสมัคร</button>}
          {canApply && <button type="button" onClick={() => { setErr(""); setApplyOpen(true) }} className={primaryBtnCls}>สมัครสมาชิกชมรม</button>}
        </div>
      </div>

      {!m && (
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
          {data.may_join
            ? `ยังไม่ได้เป็นสมาชิก — สมัครได้ที่นี่ ค่าสมัคร ${data.settings?.membership_fee ?? "100.00"} บาท ชำระกับเจ้าหน้าที่ชมรมเมื่อคณะกรรมการอนุมัติ`
            : data.may_join_reason || "ยังสมัครสมาชิกไม่ได้"}
        </p>
      )}
      {m && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <KV label="เลขสมาชิก">{m.reg_no}</KV>
            <KV label="ยื่นสมัคร">{m.applied_at ? fmtDate(m.applied_at) : "—"}</KV>
            <KV label="เป็นสมาชิกเมื่อ">{m.joined_on ? fmtDate(m.joined_on) : "—"}</KV>
            <KV label="ค่าสมัคร">{m.fee_paid_on ? `ชำระแล้ว ${fmtDate(m.fee_paid_on)}` : "ยังไม่ชำระ"}</KV>
          </dl>
          {m.reject_reason && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-inset ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-400/20">เหตุผล: {m.reject_reason}</p>}
          {pending && m.waiting_for?.length > 0 && <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">ตอนนี้รอ: {m.waiting_for.map((w) => w.name).join(", ")}</p>}
          {m.steps?.length > 0 && (
            <details className="mt-3">
              <summary className={cx("cursor-pointer rounded text-sm font-medium text-indigo-700 dark:text-indigo-300", focusRingCls)}>ดูลำดับขั้นตอน</summary>
              <div className="mt-3"><StepList steps={m.steps} /></div>
            </details>
          )}
        </>
      )}

      <ConfirmDialog open={applyOpen} title="สมัครสมาชิกชมรมเจ้าหน้าที่" confirmLabel="สมัครและลงนาม" loading={busy} error={err}
        onConfirm={() => { if (!(sig.ready && !sig.has)) apply() }} onCancel={() => setApplyOpen(false)}>
        <div className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-gray-400">การสมัครเป็นการลงนามใบสมัครสมาชิก (1.1) และหนังสือยินยอมให้หักเงิน (1.2) ด้วยลายเซ็นอิเล็กทรอนิกส์ของคุณ</p>
          <div>
            <label htmlFor="club-apply-note" className={labelCls}>หมายเหตุ (ไม่บังคับ)</label>
            <textarea id="club-apply-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} />
          </div>
          <SignStamp sig={sig} />
        </div>
      </ConfirmDialog>
      <ConfirmDialog open={cancelOpen} title="ยกเลิกใบสมัครสมาชิก?" description="ยื่นสมัครใหม่ได้ภายหลัง" confirmLabel="ยกเลิกใบสมัคร" tone="danger" loading={busy} error={err} onConfirm={cancel} onCancel={() => setCancelOpen(false)} />
    </section>
  )
}

function LoanRow({ loan, onOpen }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(loan.id)} className={cx("group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors duration-150 hover:bg-gray-50 dark:hover:bg-white/[.03]", focusRingCls)}>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-gray-900 dark:text-gray-100">{loan.loan_type_label} · สัญญา {loan.id}</span>
            <StatusBadge map={LOAN_STATUS} status={loan.status} />
          </span>
          <span className="mt-0.5 block text-sm text-gray-500 dark:text-gray-400">
            วงเงิน <Amt v={loan.amount} /> · {loan.terms} งวด
            {loan.status === "active" && <> · คงเหลือ <Amt v={loan.outstanding} bold /></>}
            {loan.transferred_on && <> · โอน {fmtDate(loan.transferred_on)}</>}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-gray-400 transition-transform duration-200 group-hover:translate-x-0.5" />
      </button>
    </li>
  )
}

export default function MyClub() {
  const [data, setData] = useState(null)
  const [state, setState] = useState("loading")
  const [error, setError] = useState("")
  const [openLoan, setOpenLoan] = useState(null)
  const [reqOpen, setReqOpen] = useState(false)

  const load = useCallback(() => {
    setState((s) => (s === "ready" ? s : "loading"))
    apiAuth("/personnel/me/club")
      .then((d) => { setData(d); setState("ready") })
      .catch((e) => { setError(clubError(e, "โหลดข้อมูลชมรมไม่สำเร็จ")); setState("error") })
  }, [])
  useEffect(() => { load() }, [load])

  const m = data?.membership
  const loans = data?.loans ?? []
  const userId = m?.user_id ?? loans[0]?.user_id
  const isMember = m?.status === "active"
  const hasOpen = loans.some((l) => ["pending_head", "pending_officer", "pending_committee", "approved"].includes(l.status))

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <PageTitle title="ชมรมเจ้าหน้าที่ของฉัน" />
      {state === "loading" ? <SkeletonText lines={8} /> : state === "error" ? <ErrorState message={error} onRetry={load} /> : data && (
        <>
          <MembershipCard data={data} onChanged={load} />

          <section aria-labelledby="club-loans-h" className={cx(cardCls, "p-5")}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HandCoins aria-hidden="true" className="size-5 text-emerald-600 dark:text-emerald-300" strokeWidth={1.75} />
                <h2 id="club-loans-h" className="text-base font-semibold text-gray-900 dark:text-gray-100">เงินกู้ชมรมของฉัน</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {userId && loans.some((l) => ["active", "closed", "settled", "consolidated"].includes(l.status)) && (
                  <PdfButton path={ledgerPdf(userId)} label="พิมพ์บัญชีเงินกู้" fallbackName="club-ledger.pdf" />
                )}
                {isMember && <button type="button" onClick={() => setReqOpen(true)} className={primaryBtnCls}>ขอกู้เงิน</button>}
              </div>
            </div>
            {isMember && (
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
                ฉุกเฉินไม่เกิน {Number(data.settings?.emergency_max ?? 20000).toLocaleString("th-TH")} บาท ({data.settings?.emergency_max_terms ?? 10} งวด) · ปุ๋ยไม่เกิน {Number(data.settings?.farm_max ?? 20000).toLocaleString("th-TH")} บาท ({data.settings?.farm_max_terms ?? 12} งวด) · ดอกเบี้ย {(Number(data.settings?.monthly_rate ?? 0.01) * 100).toFixed(0)}% ต่อเดือน
                {hasOpen && " · มีคำขอที่ยังดำเนินการอยู่"}
              </p>
            )}
            {!isMember && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">ต้องเป็นสมาชิกชมรมและชำระค่าสมัครแล้วจึงขอกู้ได้</p>}
            <ul className="mt-3 divide-y divide-gray-100 dark:divide-line">
              {loans.map((l) => <LoanRow key={l.id} loan={l} onOpen={setOpenLoan} />)}
            </ul>
            {loans.length === 0 && <EmptyState title="ยังไม่มีรายการเงินกู้ชมรม" description={isMember ? 'กด "ขอกู้เงิน" เพื่อยื่นคำขอ' : undefined} />}
            <p className="mt-4 border-t border-gray-100 pt-3 text-sm text-gray-600 dark:border-line dark:text-gray-400">
              ยอดผ่อนชำระหักจากเงินเดือนก่อนโอน (ไม่แสดงในสลิป) ดูยอดแต่ละเดือนและยอดคงเหลือได้ที่{" "}
              <Link to="/my-financial" className={cx("font-medium text-indigo-700 hover:underline dark:text-indigo-300", focusRingCls)}>ข้อมูลการเงินของฉัน</Link>
            </p>
            {data.settings?.fund_account_no && (
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">บัญชีกองทุน: {data.settings.fund_bank} {data.settings.fund_account_no} ({data.settings.fund_account_name})</p>
            )}
          </section>
        </>
      )}

      <ClubLoanSheet loanId={openLoan} mode="mine" onClose={() => setOpenLoan(null)} onChanged={load} />
      <ClubLoanRequestSheet open={reqOpen} settings={data?.settings} onClose={() => setReqOpen(false)} onDone={(loan) => { setReqOpen(false); load(); if (loan?.id) setOpenLoan(loan.id) }} />
    </div>
  )
}
