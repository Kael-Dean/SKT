// src/components/hr/SavingsStatement.jsx
// ─────────────────────────────────────────────────────────────────────────────
// รายการเดินบัญชีเงินสะสม (ใช้ร่วม HR + self-service)
//   SavingsStatement      ตาราง/รายการ ของ transactions[] (TxnOut) เรียงใหม่ → เก่า
//   SavingsLedgerBlock    บล็อก "เงินสะสม" ที่โหลดบัญชีเต็มจาก AccountDetail[]
//                         (GET /hr/employees/{id}/savings หรือ GET /personnel/me/savings)
//                         โหลดไม่ได้ (เช่น 403 ไม่มี savings.view) → แสดง SavingsBlock เดิมจาก financial object
// TxnOut: { id, txn_date, kind, amount (±), interest_paid, balance_after, payroll_month, fiscal_year, source, note }
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useState } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { money, thaiDate } from "../../lib/loans"
import { fetchEmployeeSavings, fetchMySavings, kindLabel, newestFirst, sourceLabel, statusLabel, statusTone, toNum } from "../../lib/savings"
import { useCan } from "../../lib/permissions"
import { useDrill } from "../../lib/drill"
import { cx, focusRingCls } from "../../lib/styles"
import { Badge, SkeletonText } from "../ui"
import { useIsPhone } from "../../hooks/useMediaQuery"
import { SavingsBlock } from "./FinanceSavingsLoans"

const H3 = "text-xs font-semibold text-gray-500 dark:text-gray-400"
const TH = "px-2 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap"
const TD = "px-2 py-2 tabular-nums whitespace-nowrap"
const TH_MONTH = "ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.".split(" ")

/** "2026-11-01" → "งวด พ.ย. 2569" */
function payrollMonthText(iso) {
  const m = String(iso ?? "").match(/^(\d{4})-(\d{2})/)
  if (!m) return null
  return `งวด ${TH_MONTH[Number(m[2]) - 1]} ${Number(m[1]) + 543}`
}

/** บรรทัดรองของรายการ: ที่มา · งวด · ปีบัญชี · หมายเหตุ */
function detailText(t) {
  return [
    t.kind === "deposit" ? sourceLabel(t.source) : null,
    payrollMonthText(t.payroll_month),
    t.kind === "interest" && t.fiscal_year ? `ปีบัญชี ${t.fiscal_year}` : null,
    t.kind === "withdrawal" && toNum(t.interest_paid) ? `จ่ายดอกเบี้ยพร้อมถอน ${money(t.interest_paid)} บาท` : null,
    t.note && t.note !== `ดอกเบี้ยเงินสะสม ปีบัญชี ${t.fiscal_year}` ? t.note : null,
  ].filter(Boolean).join(" · ")
}

function Amount({ value }) {
  const n = toNum(value)
  if (n == null) return <span>—</span>
  return (
    <span className={cx(n < 0 ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300")}>
      {n > 0 ? "+" : n < 0 ? "−" : ""}{money(Math.abs(n))}
    </span>
  )
}

function ExpandBtn({ open, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={cx("mt-1 inline-flex min-h-touch cursor-pointer items-center gap-1 rounded px-1 text-sm font-medium text-indigo-700 hover:underline md:pointer-fine:min-h-0 dark:text-indigo-300", focusRingCls)}
    >
      {children}
      <ChevronDown aria-hidden="true" className={cx("size-4 transition-transform duration-200", open && "rotate-180")} />
    </button>
  )
}

/**
 * @param {{ transactions: object[], limit?: number|null, emptyText?: string, caption?: string }} props
 *   limit = จำนวนแถวที่แสดงก่อนกด "ดูทั้งหมด" (null = แสดงครบ)
 */
export function SavingsStatement({ transactions, limit = null, emptyText = "ยังไม่มีรายการ", caption = "รายการเดินบัญชีเงินสะสม" }) {
  const isPhone = useIsPhone()
  const [all, setAll] = useState(false)
  const rows = newestFirst(transactions)
  if (rows.length === 0) return <p className="py-3 text-sm text-gray-500 dark:text-gray-400">{emptyText}</p>
  const shown = limit && !all ? rows.slice(0, limit) : rows
  const more = limit && rows.length > limit

  return (
    <div>
      {isPhone ? (
        <ul aria-label={caption} className="divide-y divide-gray-100 border-y border-gray-100 dark:divide-line dark:border-line">
          {shown.map((t) => {
            const detail = detailText(t)
            return (
              <li key={t.id} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-sm font-medium text-gray-900 dark:text-gray-100">{kindLabel(t.kind)}</p>
                  <p className="shrink-0 text-sm font-semibold tabular-nums"><Amount value={t.amount} /></p>
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
                  <p className="min-w-0 [overflow-wrap:anywhere]">{thaiDate(t.txn_date)}{detail ? ` · ${detail}` : ""}</p>
                  <p className="shrink-0 tabular-nums">คงเหลือ {money(t.balance_after)}</p>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr className="border-b border-gray-200 text-left dark:border-line">
                <th scope="col" className={TH}>วันที่</th>
                <th scope="col" className={TH}>รายการ</th>
                <th scope="col" className={cx(TH, "text-right")}>จำนวน (บาท)</th>
                <th scope="col" className={cx(TH, "text-right")}>คงเหลือ (บาท)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-line">
              {shown.map((t) => {
                const detail = detailText(t)
                return (
                  <tr key={t.id} className="align-top text-gray-800 dark:text-gray-200">
                    <td className={TD}>{thaiDate(t.txn_date)}</td>
                    <td className="px-2 py-2">
                      <span className="font-medium text-gray-900 dark:text-gray-100">{kindLabel(t.kind)}</span>
                      {detail && <span className="block text-xs text-gray-500 [overflow-wrap:anywhere] dark:text-gray-400">{detail}</span>}
                    </td>
                    <td className={cx(TD, "text-right")}><Amount value={t.amount} /></td>
                    <td className={cx(TD, "text-right font-medium text-gray-900 dark:text-gray-100")}>{money(t.balance_after)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {more && (
        <ExpandBtn open={all} onClick={() => setAll((v) => !v)}>
          {all ? "แสดงน้อยลง" : `ดูทั้งหมด ${rows.length} รายการ`}
        </ExpandBtn>
      )}
    </div>
  )
}

function Line({ label, value, strong, hint }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className={cx(strong ? "font-medium text-gray-900 dark:text-gray-100" : "text-gray-700 dark:text-gray-300")}>
        {label}
        {hint && <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">{hint}</span>}
      </dt>
      <dd className={cx("text-right tabular-nums text-gray-900 dark:text-gray-100", strong && "text-base font-semibold")}>{value}</dd>
    </div>
  )
}

/**
 * บล็อกเงินสะสมพร้อมรายการเดินบัญชีเต็ม
 * @param {{ load: () => Promise<object[]>, fin?: object, onOpenAccount?: (account: object) => void }} props
 *   load           ฟังก์ชันโหลด AccountDetail[] (fetchEmployeeSavings / fetchMySavings)
 *   fin            financial object เดิม — ใช้ยอดหักต่อเดือน และเป็นทางสำรองเมื่อโหลดไม่ได้
 *   onOpenAccount  (HR) เปิดบัญชีในหน้า "เงินสะสมเจ้าหน้าที่"
 */
export function SavingsLedgerBlock({ load, fin, onOpenAccount }) {
  const [state, setState] = useState({ loading: true, accounts: null, failed: false })

  useEffect(() => {
    let alive = true
    setState({ loading: true, accounts: null, failed: false })
    Promise.resolve()
      .then(load)
      .then((d) => { if (alive) setState({ loading: false, accounts: Array.isArray(d) ? d : [], failed: false }) })
      .catch(() => { if (alive) setState({ loading: false, accounts: null, failed: true }) })
    return () => { alive = false }
  }, [load])

  if (state.failed) return <SavingsBlock fin={fin} />
  if (state.loading) {
    return (
      <section aria-label="เงินสะสม" aria-busy="true">
        <h3 className={H3}>เงินสะสม</h3>
        <SkeletonText lines={3} className="mt-2" />
      </section>
    )
  }

  const accounts = state.accounts
  const monthly = fin?.savings_monthly ?? fin?.savings?.monthly_deposit
  if (accounts.length === 0) {
    return (
      <section aria-label="เงินสะสม">
        <h3 className={H3}>เงินสะสม</h3>
        <p className="mt-1.5 py-2 text-sm text-gray-500 dark:text-gray-400">ยังไม่มีบัญชีเงินสะสม</p>
      </section>
    )
  }

  return (
    <section aria-label="เงินสะสม" className="space-y-4">
      <h3 className={H3}>เงินสะสม</h3>
      {accounts.map((a, i) => (
        <div key={a.id} className={cx(i > 0 && "border-t border-gray-100 pt-4 dark:border-line")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 text-sm text-gray-700 dark:text-gray-300">
              บัญชี <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">{a.account_no || "ยังไม่มีเลขที่บัญชี"}</span>
              <span className="text-gray-500 dark:text-gray-400"> · เปิด {thaiDate(a.opened_on)}</span>
            </p>
            <span className="inline-flex items-center gap-2">
              <Badge tone={statusTone(a.status)}>{statusLabel(a.status)}{a.status === "closed" && a.closed_on ? ` ${thaiDate(a.closed_on)}` : ""}</Badge>
              {onOpenAccount && (
                <button type="button" onClick={() => onOpenAccount(a)}
                  className={cx("inline-flex min-h-touch cursor-pointer items-center gap-0.5 rounded px-1 text-sm font-medium text-indigo-700 hover:underline md:pointer-fine:min-h-0 dark:text-indigo-300", focusRingCls)}>
                  จัดการบัญชี<ChevronRight aria-hidden="true" className="size-4" />
                </button>
              )}
            </span>
          </div>
          <dl className="mt-1 divide-y divide-gray-100 dark:divide-line">
            <Line label="ยอดเงินสะสม" value={money(a.balance)} strong />
            {i === 0 && a.status === "active" && monthly != null && <Line label="หักต่อเดือน" value={money(monthly)} />}
            {a.status === "active" && (
              <Line label="ดอกเบี้ยค้างรับ" hint="ยังไม่เข้าบัญชี — เข้าตอนสิ้นปีบัญชี 31 มี.ค. หรือจ่ายพร้อมการถอน" value={money(a.accrued_interest)} />
            )}
          </dl>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">ยอด ณ {thaiDate(a.as_of)}</p>
          <div className="mt-3">
            <p className={H3}>รายการเดินบัญชี ({(a.transactions ?? []).length} รายการ)</p>
            <div className="mt-1">
              <SavingsStatement transactions={a.transactions} limit={6} />
            </div>
          </div>
        </div>
      ))}
    </section>
  )
}

/**
 * เงินสะสมในหน้าประวัติเจ้าหน้าที่ (HR) — ประวัติเต็มจาก GET /hr/employees/{id}/savings
 * ไม่มี hr.savings.view → SavingsBlock เดิม (financial object, 12 รายการล่าสุด)
 * ปุ่ม "จัดการบัญชี" → แท็บเงินสะสมเจ้าหน้าที่ เปิดบัญชีนั้น (มีปุ่มย้อนกลับมาหน้านี้)
 */
export function EmployeeSavingsBlock({ employeeId, fin }) {
  const { can } = useCan()
  const { drillTo } = useDrill()
  const allowed = can("hr.savings.view")
  const load = useCallback(() => fetchEmployeeSavings(employeeId), [employeeId])
  if (!allowed || employeeId == null) return <SavingsBlock fin={fin} />
  return (
    <SavingsLedgerBlock
      load={load}
      fin={fin}
      onOpenAccount={(a) => drillTo(`/hr/dashboard?tab=savings&account=${a.id}`, "ข้อมูลเจ้าหน้าที่")}
    />
  )
}

/** เงินสะสมของฉัน (self-service) — ประวัติเต็มจาก GET /personnel/me/savings */
export function MySavingsBlock({ fin }) {
  return <SavingsLedgerBlock load={fetchMySavings} fin={fin} />
}
