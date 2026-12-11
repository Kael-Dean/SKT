// src/pages/club/ClubDesk.jsx
// งานชมรมเจ้าหน้าที่ (กรรมการ · เจ้าหน้าที่ชมรม · หัวหน้า · club.view) — เงินกู้ชมรม P1–P3, P5, P7
//   GET /club/me (ที่นั่ง + จำนวนงานรอ) · GET /club/queue · GET /club/members?status= · GET /club/loans?status=&loan_type=
//   สิทธิ์จริงอยู่ที่ backend: ผู้ที่ไม่มีที่นั่ง/club.view เห็นเฉพาะรายการของลูกน้อง (หัวหน้า) หรือไม่เห็นอะไร
import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ChevronRight } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { useCan } from "../../lib/permissions"
import { cardCls, cx, focusRingCls } from "../../lib/styles"
import { EmptyState, ErrorState, SkeletonText, Tabs, panelId, tabId } from "../../components/ui"
import PageTitle from "../../components/PageTitle"
import SelectDropdown from "../../components/SelectDropdown"
import { fmtDate } from "../../components/hr/positionUtils"
import ClubLoanSheet from "../../components/club/ClubLoanSheet"
import ClubMemberSheet from "../../components/club/ClubMemberSheet"
import ClubFundPanel from "../../components/club/ClubFundPanel"
import ClubReportsPanel from "../../components/club/ClubReportsPanel"
import ClubWelfarePanel from "../../components/club/ClubWelfarePanel"
import ClubSettingsPanel from "../../components/club/ClubSettingsPanel"
import { Amt, StatusBadge } from "../../components/club/ClubBits"
import { LOAN_STATUS, LOAN_TYPES, MEMBER_STATUS, SEAT_LABEL, clubError, useClubMe } from "../../lib/club"
import { keepBackState } from "../../lib/drill"

const ID_BASE = "club"
const list = (d) => (Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [])

function MemberRow({ m, onOpen }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(m.id)} className={cx("group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-gray-50 dark:hover:bg-white/[.03]", focusRingCls)}>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-gray-900 dark:text-gray-100">{m.name}</span>
            <StatusBadge map={MEMBER_STATUS} status={m.status} />
            {m.can_act && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">รอคุณ</span>}
          </span>
          <span className="mt-0.5 block text-sm text-gray-500 dark:text-gray-400">
            {[m.branch_name, m.reg_no && `เลขสมาชิก ${m.reg_no}`, m.applied_at && `สมัคร ${fmtDate(m.applied_at)}`].filter(Boolean).join(" · ")}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
      </button>
    </li>
  )
}

function LoanRowItem({ l, onOpen }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(l.id)} className={cx("group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-gray-50 dark:hover:bg-white/[.03]", focusRingCls)}>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-gray-900 dark:text-gray-100">{l.name}</span>
            <span className="text-sm text-gray-600 dark:text-gray-400">{l.loan_type_label} · สัญญา {l.id}</span>
            <StatusBadge map={LOAN_STATUS} status={l.status} />
            {l.can_act && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">รอคุณ</span>}
          </span>
          <span className="mt-0.5 block text-sm text-gray-500 dark:text-gray-400">
            {l.branch_name && <>{l.branch_name} · </>}วงเงิน <Amt v={l.amount} /> · {l.terms} งวด
            {l.status === "active" && <> · คงเหลือ <Amt v={l.outstanding} bold /></>}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
      </button>
    </li>
  )
}

const Box = ({ children }) => <ul className={cx(cardCls, "divide-y divide-gray-100 overflow-hidden dark:divide-line")}>{children}</ul>

function Fetched({ path, empty, children }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState("")
  const load = useCallback(() => {
    setError("")
    apiAuth(path).then((d) => setRows(d)).catch((e) => setError(clubError(e, "โหลดรายการไม่สำเร็จ")))
  }, [path])
  useEffect(() => { setRows(null); load() }, [load])
  if (error) return <ErrorState message={error} onRetry={load} />
  if (rows == null) return <SkeletonText lines={5} />
  return children(rows, load, empty)
}

export default function ClubDesk() {
  const { can } = useCan()
  const { me, loading, hasDesk } = useClubMe({ poll: true })
  const [params, setParams] = useSearchParams()
  const [openMember, setOpenMember] = useState(null)
  const [openLoan, setOpenLoan] = useState(null)
  const [openWelfare, setOpenWelfare] = useState(null)
  const [tick, setTick] = useState(0)
  const [mStatus, setMStatus] = useState("")
  const [lStatus, setLStatus] = useState("")
  const [lType, setLType] = useState("")

  const canSeeAll = !!(me?.can_view_all || me?.seat)
  const subs = useMemo(() => [
    { value: "queue", label: "งานของฉัน", count: me?.waiting ? Number(me.waiting.members || 0) + Number(me.waiting.loans || 0) || undefined : undefined },
    { value: "members", label: "สมาชิก" },
    { value: "loans", label: "เงินกู้" },
    { value: "welfare", label: "สวัสดิการ" },
    ...(hasDesk ? [{ value: "fund", label: "สมุดบัญชีกองทุน" }] : []),
    ...(hasDesk ? [{ value: "reports", label: "รายงานชมรม" }] : []),
    ...(can("club.manage") ? [{ value: "settings", label: "ตั้งค่า" }] : []),
  ], [me, hasDesk, can])
  const raw = params.get("sub")
  const sub = subs.some((s) => s.value === raw) ? raw : "queue"
  const setSub = (v) => setParams((p) => { const n = new URLSearchParams(p); n.set("sub", v); return n }, { replace: true, state: keepBackState() })
  const bump = () => setTick((t) => t + 1)
  // จากแถวสมุดบัญชีที่ระบบลงให้ → เปิดต้นทาง
  const openSource = (kind, id) => {
    if (id == null) return
    if (kind === "welfare") { setSub("welfare"); setOpenWelfare(Number(id)) }
    else if (kind === "loan") setOpenLoan(Number(id))
  }

  const memberPath = `/club/members${mStatus ? `?status=${mStatus}` : ""}`
  const loanQs = new URLSearchParams()
  if (lStatus) loanQs.set("status", lStatus)
  if (lType) loanQs.set("loan_type", lType)
  const loanPath = `/club/loans${loanQs.toString() ? `?${loanQs}` : ""}`

  const memberStatusOpts = [{ value: "", label: "ทุกสถานะ" }, ...Object.entries(MEMBER_STATUS).map(([value, v]) => ({ value, label: v.label }))]
  const loanStatusOpts = [{ value: "", label: "ทุกสถานะ" }, ...Object.entries(LOAN_STATUS).map(([value, v]) => ({ value, label: v.label }))]
  const loanTypeOpts = [{ value: "", label: "ทุกประเภท" }, ...LOAN_TYPES]

  const panel = sub === "queue" ? (
    <Fetched key={`q${tick}`} path="/club/queue">
      {(q) => {
        const members = list(q?.members)
        const loans = list(q?.loans)
        if (!members.length && !loans.length) return <EmptyState title="ไม่มีงานรอคุณ" description="เมื่อมีใบสมัครหรือคำขอกู้ที่ต้องรับรอง ตรวจ หรืออนุมัติ จะแสดงที่นี่" />
        return (
          <div className="space-y-5">
            {members.length > 0 && (<section><h2 className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">ใบสมัครสมาชิก ({members.length})</h2><Box>{members.map((m) => <MemberRow key={m.id} m={m} onOpen={setOpenMember} />)}</Box></section>)}
            {loans.length > 0 && (<section><h2 className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">คำขอกู้ ({loans.length})</h2><Box>{loans.map((l) => <LoanRowItem key={l.id} l={l} onOpen={setOpenLoan} />)}</Box></section>)}
          </div>
        )
      }}
    </Fetched>
  ) : sub === "members" ? (
    <div className="space-y-3">
      <div className="w-56"><SelectDropdown size="sm" value={mStatus} onChange={setMStatus} options={memberStatusOpts} ariaLabel="กรองสถานะสมาชิก" /></div>
      <Fetched key={`m${tick}${mStatus}`} path={memberPath}>
        {(d) => (list(d).length ? <Box>{list(d).map((m) => <MemberRow key={m.id} m={m} onOpen={setOpenMember} />)}</Box> : <EmptyState title="ไม่มีรายการสมาชิก" />)}
      </Fetched>
    </div>
  ) : sub === "loans" ? (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <div className="w-56"><SelectDropdown size="sm" value={lStatus} onChange={setLStatus} options={loanStatusOpts} ariaLabel="กรองสถานะเงินกู้" /></div>
        <div className="w-56"><SelectDropdown size="sm" value={lType} onChange={setLType} options={loanTypeOpts} ariaLabel="กรองประเภทเงินกู้" /></div>
      </div>
      <Fetched key={`l${tick}${loanPath}`} path={loanPath}>
        {(d) => (list(d).length ? <Box>{list(d).map((l) => <LoanRowItem key={l.id} l={l} onOpen={setOpenLoan} />)}</Box> : <EmptyState title="ไม่มีรายการเงินกู้" />)}
      </Fetched>
    </div>
  ) : sub === "welfare" ? <ClubWelfarePanel me={me} openId={openWelfare} onOpenChange={setOpenWelfare} />
    : sub === "fund" ? <ClubFundPanel me={me} onOpenSource={openSource} />
      : sub === "reports" ? <ClubReportsPanel /> : <ClubSettingsPanel />

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <PageTitle title="งานชมรมเจ้าหน้าที่" />
      {loading ? <SkeletonText lines={3} /> : (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {me?.seat
              ? <>ที่นั่งของคุณ: <strong className="font-semibold text-gray-900 dark:text-gray-100">{me.seat_label ?? SEAT_LABEL[me.seat]}</strong>{canSeeAll ? " — เห็นรายการทั้งหมด" : ""}</>
              : me?.can_view_all ? "ดูข้อมูลชมรมทั้งหมดได้แบบอ่านอย่างเดียว"
                : "คุณเห็นเฉพาะรายการของผู้ใต้บังคับบัญชาที่ต้องรับรอง"}
          </p>
          <Tabs items={subs} value={sub} onChange={setSub} ariaLabel="งานชมรม" idBase={ID_BASE} />
          <div role="tabpanel" id={panelId(ID_BASE, sub)} aria-labelledby={tabId(ID_BASE, sub)} tabIndex={0} className="rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40">
            {panel}
          </div>
        </>
      )}
      <ClubMemberSheet memberId={openMember} me={me} onClose={() => setOpenMember(null)} onChanged={bump} />
      <ClubLoanSheet loanId={openLoan} mode="club" me={me} onClose={() => setOpenLoan(null)} onChanged={bump} />
    </div>
  )
}
