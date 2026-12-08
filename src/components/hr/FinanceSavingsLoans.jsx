// src/components/hr/FinanceSavingsLoans.jsx
// ─────────────────────────────────────────────────────────────────────────────
// เงินสะสม + เงินกู้กองทุนสงเคราะห์ — แสดงจาก financial object เดิม (api-handoff PR 105, 2026-11-20)
//   ใช้ร่วม: MyFinancial (GET /personnel/me/financial) และ HRPersonnelDetail (GET /hr/personnel/{id})
//   field ใหม่: savings_balance, savings_monthly, savings{…recent[]}, loan_outstanding, loan_monthly, loans[]
//   PR #118: work_guarantee_balance = เงินค้ำประกันการทำงานสะสม (ยอดยกมา + ที่หักในงวดอนุมัติ/ปิดแล้ว)
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react"
import { ChevronDown } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { money } from "../../lib/payroll"
import { asList, thaiDate } from "../../lib/loans"
import { cx, focusRingCls } from "../../lib/styles"

const KIND_LABEL = {
  opening: "ยอดยกมา",
  deposit: "ฝากเงินสะสม",
  interest: "ดอกเบี้ย",
  withdrawal: "ถอน",
  adjustment: "ปรับปรุงยอด",
}

const H3 = "text-xs font-semibold text-gray-500 dark:text-gray-400"
const TH = "px-2 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400"
const TD = "px-2 py-2 tabular-nums"

function Line({ label, value, strong, hint }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className={cx(strong ? "font-medium text-gray-900 dark:text-gray-100" : "text-gray-700 dark:text-gray-300")}>
        {label}
        {hint && <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">{hint}</span>}
      </dt>
      <dd className={cx("tabular-nums text-right text-gray-900 dark:text-gray-100", strong && "text-base font-semibold")}>{value}</dd>
    </div>
  )
}

function ExpandBtn({ open, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={cx("mt-1 inline-flex min-h-touch md:pointer-fine:min-h-0 items-center gap-1 rounded px-1 text-sm font-medium text-indigo-700 hover:underline dark:text-indigo-300 cursor-pointer", focusRingCls)}
    >
      {children}
      <ChevronDown aria-hidden="true" className={cx("size-4 transition-transform duration-200", open && "rotate-180")} />
    </button>
  )
}

// ─── เงินสะสม ────────────────────────────────────────────────────────────────
export function SavingsBlock({ fin }) {
  const [all, setAll] = useState(false)
  const s = fin?.savings
  const balance = fin?.savings_balance ?? s?.balance
  const monthly = fin?.savings_monthly ?? s?.monthly_deposit
  if (balance == null && !s) {
    return (
      <section aria-label="เงินสะสม">
        <h3 className={H3}>เงินสะสม</h3>
        <p className="mt-1.5 py-2 text-sm text-gray-500 dark:text-gray-400">ยังไม่มีบัญชีเงินสะสม</p>
      </section>
    )
  }
  const recent = Array.isArray(s?.recent) ? s.recent : []
  const rows = all ? recent : recent.slice(0, 6)
  return (
    <section aria-label="เงินสะสม">
      <h3 className={H3}>เงินสะสม</h3>
      <dl className="mt-1.5 divide-y divide-gray-100 dark:divide-line">
        <Line label="ยอดเงินสะสมทั้งหมด" value={money(balance)} strong />
        <Line label="หักต่อเดือน" value={monthly == null ? "—" : money(monthly)} />
        {s?.accrued_interest != null && (
          <Line label="ดอกเบี้ยสะสม" hint="ยังไม่เข้าบัญชี — เข้าตอนสิ้นปีบัญชี 31 มี.ค." value={money(s.accrued_interest)} />
        )}
        {s?.deposits_this_fy != null && <Line label="ฝากในปีบัญชีนี้" value={money(s.deposits_this_fy)} />}
      </dl>
      {s?.as_of && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">ยอด ณ {thaiDate(s.as_of)}</p>}

      {recent.length > 0 && (
        <div className="mt-3">
          <p className={H3}>รายการล่าสุด</p>
          <div className="mt-1 overflow-x-auto">
            <table className="w-full min-w-[26rem] text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left dark:border-line">
                  <th scope="col" className={TH}>วันที่</th>
                  <th scope="col" className={TH}>รายการ</th>
                  <th scope="col" className={cx(TH, "text-right")}>จำนวน</th>
                  <th scope="col" className={cx(TH, "text-right")}>คงเหลือ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-line">
                {rows.map((r, i) => (
                  <tr key={`${r.txn_date}-${i}`} className="text-gray-800 dark:text-gray-200">
                    <td className={cx(TD, "whitespace-nowrap")}>{thaiDate(r.txn_date)}</td>
                    <td className="px-2 py-2">{KIND_LABEL[r.kind] ?? r.kind}</td>
                    <td className={cx(TD, "text-right")}>{money(r.amount)}</td>
                    <td className={cx(TD, "text-right")}>{money(r.balance_after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {recent.length > 6 && (
            <ExpandBtn open={all} onClick={() => setAll((v) => !v)}>
              {all ? "แสดงน้อยลง" : `ดูทั้งหมด ${recent.length} รายการ`}
            </ExpandBtn>
          )}
        </div>
      )}
    </section>
  )
}

// ─── ตารางผ่อนทั้งสัญญา (ชำระแล้ว / คงเหลือ) — โหลดเมื่อเปิดดู ───────────────────
// แถว: { due_date, principal, interest, installment_amount, remaining_balance, paid, paid_on }
export function LoanScheduleTable({ url }) {
  const [state, setState] = useState({ loading: true, rows: [], error: "" })
  useEffect(() => {
    let alive = true
    apiAuth(url)
      .then((d) => alive && setState({ loading: false, rows: asList(d), error: "" }))
      .catch((e) => alive && setState({ loading: false, rows: [], error: e?.message || "โหลดตารางผ่อนไม่สำเร็จ" }))
    return () => { alive = false }
  }, [url])
  const { loading, rows, error } = state
  if (loading) return <p role="status" className="mt-1 text-sm text-gray-500 dark:text-gray-400">กำลังโหลดตารางผ่อน…</p>
  if (error) return <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>
  if (!rows.length) return <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">ยังไม่มีตารางผ่อน</p>
  const paid = rows.filter((r) => r.paid).length
  return (
    <div className="mt-1">
      <p className="text-xs text-gray-600 dark:text-gray-300">
        ชำระแล้ว <span className="font-semibold tabular-nums">{paid}</span> งวด · คงเหลือ <span className="font-semibold tabular-nums">{rows.length - paid}</span> งวด จาก {rows.length} งวด
      </p>
      <div className="mt-1 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left dark:border-line">
              <th scope="col" className={TH}>งวด</th>
              <th scope="col" className={TH}>ครบกำหนด</th>
              <th scope="col" className={cx(TH, "text-right")}>ต้น</th>
              <th scope="col" className={cx(TH, "text-right")}>ดอกเบี้ย</th>
              <th scope="col" className={cx(TH, "text-right")}>รวม</th>
              <th scope="col" className={cx(TH, "text-right")}>คงเหลือ</th>
              <th scope="col" className={TH}>สถานะ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-line">
            {rows.map((r, i) => (
              <tr key={r.id ?? r.due_date ?? i} className={cx("text-gray-800 dark:text-gray-200", r.paid && "bg-emerald-50/50 dark:bg-emerald-500/[.06]")}>
                <td className={TD}>{r.instalment_no ?? r.no ?? i + 1}</td>
                <td className={cx(TD, "whitespace-nowrap")}>{thaiDate(r.due_date)}</td>
                <td className={cx(TD, "text-right")}>{money(r.principal)}</td>
                <td className={cx(TD, "text-right")}>{money(r.interest)}</td>
                <td className={cx(TD, "text-right")}>{money(r.installment_amount ?? r.installment)}</td>
                <td className={cx(TD, "text-right")}>{money(r.remaining_balance)}</td>
                <td className="px-2 py-2 whitespace-nowrap">
                  {r.paid
                    ? <span className="text-emerald-700 dark:text-emerald-300">ชำระแล้ว{r.paid_on ? ` ${thaiDate(r.paid_on)}` : ""}</span>
                    : <span className="text-gray-500 dark:text-gray-400">รอชำระ</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── เงินกู้ (หนึ่งสัญญา) ─────────────────────────────────────────────────────
function LoanItem({ loan, scheduleUrl }) {
  const [all, setAll] = useState(false)
  const [openHist, setOpenHist] = useState(false)
  const [openSched, setOpenSched] = useState(false)
  const loanId = loan.loan_id ?? loan.id
  const schedUrl = scheduleUrl && loanId != null ? scheduleUrl(loanId) : null
  const next = loan.next_instalment
  const hist = Array.isArray(loan.paid_history) ? loan.paid_history : []
  const rows = all ? hist : hist.slice(0, 6)
  return (
    <div className="py-3 first:pt-1">
      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
        สัญญาเลขที่ {loan.contract_no ?? "—"}
        {loan.disbursed_on && <span className="font-normal text-gray-500 dark:text-gray-400"> · รับเงิน {thaiDate(loan.disbursed_on)}</span>}
      </p>
      <dl className="mt-1 divide-y divide-gray-100 dark:divide-line">
        <Line label="ต้นเงินคงเหลือ" value={money(loan.outstanding)} strong />
        <Line label="วงเงินกู้" value={money(loan.amount)} />
        <Line
          label="ชำระต้นแล้ว"
          hint={loan.instalments_total ? `${loan.instalments_paid ?? 0}/${loan.instalments_total} งวด` : undefined}
          value={money(loan.repaid)}
        />
        <Line label="ต้นเงินหักต่อเดือน" value={money(loan.monthly_principal)} />
        {next && (
          <Line
            label="งวดถัดไป (ต้น + ดอกเบี้ย)"
            hint={`ครบกำหนด ${thaiDate(next.due_date)} · ดอกเบี้ย ${money(next.interest)}`}
            value={money(next.installment)}
          />
        )}
        {loan.last_due_date && <Line label="งวดสุดท้าย" value={thaiDate(loan.last_due_date)} />}
      </dl>

      {schedUrl && (
        <div className="mt-2">
          <ExpandBtn open={openSched} onClick={() => setOpenSched((v) => !v)}>
            ตารางผ่อนทั้งสัญญา{loan.instalments_total ? ` (${loan.instalments_total} งวด)` : ""}
          </ExpandBtn>
          {openSched && <LoanScheduleTable url={schedUrl} />}
        </div>
      )}

      {hist.length > 0 ? (
        <div className="mt-2">
          <ExpandBtn open={openHist} onClick={() => setOpenHist((v) => !v)}>
            ประวัติการหัก ({hist.length} งวด)
          </ExpandBtn>
          {openHist && (
            <div className="mt-1">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 text-left dark:border-line">
                      <th scope="col" className={TH}>เดือน</th>
                      <th scope="col" className={cx(TH, "text-right")}>ต้น</th>
                      <th scope="col" className={cx(TH, "text-right")}>ดอกเบี้ย</th>
                      <th scope="col" className={cx(TH, "text-right")}>รวม</th>
                      <th scope="col" className={cx(TH, "text-right")}>คงเหลือ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-line">
                    {rows.map((r) => (
                      <tr key={r.due_date} className="text-gray-800 dark:text-gray-200">
                        <td className={cx(TD, "whitespace-nowrap")}>{thaiDate(r.due_date)}</td>
                        <td className={cx(TD, "text-right")}>{money(r.principal)}</td>
                        <td className={cx(TD, "text-right")}>{money(r.interest)}</td>
                        <td className={cx(TD, "text-right")}>{money(r.installment)}</td>
                        <td className={cx(TD, "text-right")}>{money(r.remaining_balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {hist.length > 6 && (
                <ExpandBtn open={all} onClick={() => setAll((v) => !v)}>
                  {all ? "แสดงน้อยลง" : `ดูทั้งหมด ${hist.length} งวด`}
                </ExpandBtn>
              )}
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                ข้อมูลก่อน ต.ค. 2569 คำนวณจากยอดคงเหลือ — ยอดรวมและยอดคงเหลือปัจจุบันเป็นตัวเลขจริงจาก AMC
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">ยังไม่มีงวดที่หักแล้ว</p>
      )}
    </div>
  )
}

/** scheduleUrl: (loanId) => path ของตารางผ่อน — พนักงาน /personnel/me/loans/{id}/schedule · HR /hr/loans/{id}/schedule */
export function LoansBlock({ fin, scheduleUrl }) {
  const loans = Array.isArray(fin?.loans) ? fin.loans : []
  return (
    <section aria-label="เงินกู้กองทุนสงเคราะห์">
      <h3 className={H3}>เงินกู้กองทุนสงเคราะห์</h3>
      {loans.length === 0 ? (
        <p className="mt-1.5 py-2 text-sm text-gray-500 dark:text-gray-400">ไม่มีเงินกู้</p>
      ) : (
        <div className="mt-1 divide-y divide-gray-200 dark:divide-line">
          {loans.map((l) => <LoanItem key={l.loan_id ?? l.contract_no} loan={l} scheduleUrl={scheduleUrl} />)}
        </div>
      )}
    </section>
  )
}

// ─── เงินกู้ชมรมเจ้าหน้าที่ (P0 + P7) ───────────────────────────────────────────
// field: club_membership {status,reg_no,joined_on} | null · club_loans[] (เฉพาะสัญญา active) · club_deductions[] (เดือนที่อนุมัติ/ปิดแล้ว ≤12 เดือน)
// เงินกู้ชมรมไม่รวมใน loans / loan_outstanding / loan_monthly (นั่นคือ 3K) และไม่ขึ้นสลิป — ไม่มีสักอย่างเลย (backend เดิม / ไม่เคยสมัคร) = ไม่แสดงการ์ด
export function ClubLoansBlock({ fin }) {
  const mem = fin?.club_membership ?? null
  const loans = Array.isArray(fin?.club_loans) ? fin.club_loans : []
  const months = Array.isArray(fin?.club_deductions) ? fin.club_deductions : []
  if (!mem && loans.length === 0 && months.length === 0) return null
  return (
    <section aria-label="เงินกู้ชมรมเจ้าหน้าที่" className="rounded-xl bg-gray-50/70 p-3 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className={H3}>เงินกู้ชมรมเจ้าหน้าที่</h3>
        {mem && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {mem.status === "active" ? "สมาชิกชมรม" : "ชมรม"}{mem.reg_no ? ` · เลขสมาชิก ${mem.reg_no}` : ""}{mem.joined_on ? ` · ตั้งแต่ ${thaiDate(mem.joined_on)}` : ""}
          </p>
        )}
      </div>
      {loans.length === 0 ? (
        <p className="mt-1.5 py-1 text-sm text-gray-500 dark:text-gray-400">ไม่มีเงินกู้ชมรมที่ผ่อนอยู่</p>
      ) : (
        <div className="mt-1 divide-y divide-gray-200 dark:divide-line">
          {loans.map((l) => (
            <div key={l.loan_id} className="py-2.5">
              <dl>
                <Line label={`${l.label ?? "เงินกู้ชมรม"} · สัญญา ${l.loan_id}`} hint={`วงเงิน ${money(l.amount)}${l.transferred_on ? ` · โอน ${thaiDate(l.transferred_on)}` : ""}`} value={money(l.outstanding)} strong />
                <Line label={`งวดที่ผ่อนแล้ว`} value={`${l.instalments_paid ?? 0}/${l.instalments_total ?? "—"}`} />
                {l.next_instalment && (
                  <Line
                    label={`งวดถัดไป: งวดที่ ${l.next_instalment.no}`}
                    hint={`${l.next_instalment.due_date ? `ครบ ${thaiDate(l.next_instalment.due_date)} · ` : ""}ต้น ${money(l.next_instalment.principal)} + ดอก ${money(l.next_instalment.interest)}`}
                    value={money(l.next_instalment.installment)}
                  />
                )}
              </dl>
            </div>
          ))}
        </div>
      )}
      {months.length > 0 && (
        <div className="mt-2 border-t border-gray-200 pt-2 dark:border-line">
          <h4 className={H3}>ยอดที่หักแต่ละเดือน (ไม่ขึ้นในสลิป)</h4>
          <ul className="mt-1 divide-y divide-gray-200 dark:divide-line">
            {months.map((m) => (
              <li key={`${m.year}-${m.month}`} className="py-2 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-medium text-gray-900 dark:text-gray-100">{new Date(m.year, m.month - 1, 1).toLocaleDateString("th-TH", { month: "long", year: "numeric" })}</span>
                  <span className="tabular-nums font-semibold text-gray-900 dark:text-gray-100">{money(m.total)}</span>
                </div>
                {(m.lines ?? []).map((ln) => (
                  <p key={ln.loan_type} className="mt-0.5 flex justify-between gap-4 text-xs text-gray-500 dark:text-gray-400">
                    <span>{ln.label}</span>
                    <span className="tabular-nums">ต้น {money(ln.principal)} + ดอก {money(ln.interest)}</span>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

// ─── เงินค้ำประกันการทำงาน ────────────────────────────────────────────────────
/** ไม่มี field (backend เดิม) = ไม่แสดง */
export function WorkGuaranteeBlock({ fin }) {
  if (fin?.work_guarantee_balance == null) return null
  return (
    <section aria-label="เงินค้ำประกันการทำงาน">
      <h3 className={H3}>เงินค้ำประกันการทำงาน</h3>
      <dl className="mt-1.5">
        <Line label="ยอดสะสม" hint="ยอดยกมา + ที่หักจากเงินเดือนงวดที่อนุมัติแล้ว" value={money(fin.work_guarantee_balance)} strong />
      </dl>
    </section>
  )
}

// ─── ค่าตำแหน่ง ───────────────────────────────────────────────────────────────
/** financial.position_allowance (บาท/เดือน, จ่ายพร้อมเงินเดือน) — ไม่มี field / 0 = ไม่แสดง */
export function PositionAllowanceBlock({ fin }) {
  const v = Number(fin?.position_allowance)
  if (fin?.position_allowance == null || !Number.isFinite(v) || v <= 0) return null
  return (
    <section aria-label="ค่าตำแหน่ง">
      <h3 className={H3}>ค่าตำแหน่ง</h3>
      <dl className="mt-1.5">
        <Line label="ต่อเดือน" hint="จ่ายพร้อมเงินเดือน ดูยอดจริงแต่ละเดือนในสลิป" value={money(v)} strong />
      </dl>
    </section>
  )
}

/** ทุกบล็อกต่อกัน — ใช้ใน HRPersonnelDetail
 *  savings: ใส่บล็อกเงินสะสมแทน (เช่น SavingsLedgerBlock ที่โหลดประวัติเต็ม) — ไม่ส่ง = SavingsBlock จาก fin */
export default function FinanceSavingsLoans({ fin, className, scheduleUrl, savings }) {
  return (
    <div className={cx("space-y-5", className)}>
      <PositionAllowanceBlock fin={fin} />
      {savings ?? <SavingsBlock fin={fin} />}
      <WorkGuaranteeBlock fin={fin} />
      <LoansBlock fin={fin} scheduleUrl={scheduleUrl} />
      <ClubLoansBlock fin={fin} />
    </div>
  )
}
