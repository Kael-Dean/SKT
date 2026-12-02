// src/components/hr/PayoutLines.jsx
// รายละเอียดสลิปเงินเดือนหนึ่งรายการ: รายได้ / รายการหักภายใน / รายการหักภายนอก / งดจ่าย / รับสุทธิ (gross − หัก = สุทธิ)
// ใช้ทั้งหน้า HR (HRPayrollTab) และหน้าสลิปของพนักงาน (MyPayslips) — ลำดับและป้ายเดียวกับสลิป PDF
import {
  EXTERNAL_DEDUCTION_LINES, INTERNAL_DEDUCTION_LINES, UNPAID_DEDUCTION_LINES,
  coopPartLines, daysWorkedText, incomeLinesFor, money, netOf, overrideMap, toNum, totalDeductions,
} from "../../lib/payroll"
import { cx } from "../../lib/styles"
import { EstimatedBanner } from "./PayslipEstimated"
import { thaiDate } from "../../lib/loans"


function lineLabel(l, record) {
  if (l.key === "base_salary" && record.days_worked != null) {
    // ลูกจ้างรายวัน (3C daily-paid): ค่าจ้าง = ค่าจ้างรายวัน × จำนวนวัน เช่น "22 วัน × 351"
    return <>ค่าจ้างรายวัน <span className="tabular-nums text-gray-500 dark:text-gray-400">({daysWorkedText(record)})</span></>
  }
  // อื่นๆ แสดงรายละเอียดในวงเล็บ เช่น "อื่นๆ (ค่าเสื้อทีม)"
  const note = l.noteKey ? String(record[l.noteKey] ?? "").trim() : ""
  return note ? `${l.label} (${note})` : l.label
}

/** PR #119 — เงินนำส่งสหกรณ์ฯ แยกรายการ (มีเฉพาะสลิปของพนักงานที่ยอดมาจากไฟล์ · ซ่อนยอด 0) · สลิป PDF ยังเป็นบรรทัดเดียว */
function CoopParts({ record }) {
  const parts = coopPartLines(record.coop_parts, record.coop_part_labels)
  if (!parts.length) return null
  return (
    <dd className="mt-1 w-full">
      <ul aria-label="รายการแยกของเงินนำส่งสหกรณ์ออมทรัพย์" className="space-y-0.5 pl-4 text-xs text-gray-600 dark:text-gray-400">
        {parts.map((p) => (
          <li key={p.key} className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 break-words">{p.label}</span>
            <span className="shrink-0 tabular-nums">{money(p.amount)}</span>
          </li>
        ))}
      </ul>
    </dd>
  )
}

/** ป้ายบอกว่าบรรทัดนี้ HR แก้เอง — tooltip บอกยอดที่ระบบคิดและเหตุผล (หน้า HR เท่านั้น) */
function OverrideBadge({ o }) {
  const tip = `ระบบ: ${money(o.system_amount ?? 0)}${o.reason ? ` · ${o.reason}` : ""}`
  return (
    <span
      title={tip}
      className="ml-2 inline-flex cursor-help items-center rounded-full bg-amber-100 px-2 py-0.5 align-middle text-[11px] font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
    >
      แก้โดย HR<span className="sr-only"> ({tip})</span>
    </span>
  )
}
function Lines({ title, lines, record, tone, hideWhenEmpty = false, overrides }) {
  // บรรทัดที่เป็น 0 / ไม่มีค่า ซ่อนไว้ ยกเว้นเงินเดือน (อ่านสลิปง่ายขึ้น) — บรรทัดที่ถูก override แสดงเสมอ
  const shown = lines.filter((l) => l.key === "base_salary" || toNum(record[l.key]) !== 0 || overrides?.[l.key])
  if (hideWhenEmpty && shown.length === 0) return null
  return (
    <section aria-label={title}>
      <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400">{title}</h4>
      {shown.length === 0 ? (
        <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400">ไม่มีรายการ</p>
      ) : (
        <dl className="mt-1.5 divide-y divide-gray-100 dark:divide-line">
          {shown.map((l) => (
            <div key={l.key} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5 text-sm">
              <dt className="min-w-0 flex-1 break-words text-gray-700 dark:text-gray-300">{lineLabel(l, record)}{overrides?.[l.key] && <OverrideBadge o={overrides[l.key]} />}</dt>
              <dd className="shrink-0 tabular-nums text-gray-900 dark:text-gray-100">
                {tone === "minus" && toNum(record[l.key]) !== 0 ? "−" : ""}
                {money(record[l.key] ?? 0)}
              </dd>
              {l.key === "deduct_coop" && <CoopParts record={record} />}
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

/**
 * overrides     รายการ override ของแถว (HR เท่านั้น — พนักงานไม่เห็น)
 * hideClubLoan  ซ่อนเงินกู้ชมรม (ไม่แสดงให้พนักงาน — Vivid 2026-11-30)
 */
export default function PayoutLines({ record, className = "", overrides, hideClubLoan = false }) {
  if (!record) return null
  const ovMap = overrides ? overrideMap(overrides) : undefined
  const externalLines = hideClubLoan ? EXTERNAL_DEDUCTION_LINES.filter((l) => l.key !== "deduct_club_loan") : EXTERNAL_DEDUCTION_LINES
  const deductions = totalDeductions(record)
  return (
    <div className={cx("space-y-4", className)}>
      <EstimatedBanner record={record} />
      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        <Lines title="รายได้" lines={incomeLinesFor(record)} record={record} overrides={ovMap} />
        <div className="space-y-4">
          <Lines title="รายการหักภายใน" lines={INTERNAL_DEDUCTION_LINES} record={record} tone="minus" overrides={ovMap} />
          <Lines title="รายการหักภายนอก" lines={externalLines} record={record} tone="minus" hideWhenEmpty overrides={ovMap} />
          <Lines title="งดจ่าย" lines={UNPAID_DEDUCTION_LINES} record={record} tone="minus" hideWhenEmpty overrides={ovMap} />
        </div>
      </div>
      <dl className="rounded-xl bg-gray-50 px-4 py-3 text-sm ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line">
        <div className="flex items-baseline justify-between gap-4 py-0.5">
          <dt className="text-gray-600 dark:text-gray-400">รายได้รวม</dt>
          <dd className="tabular-nums text-gray-900 dark:text-gray-100">{money(record.gross_income)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-0.5">
          <dt className="text-gray-600 dark:text-gray-400">รายการหักรวม</dt>
          <dd className="tabular-nums text-gray-900 dark:text-gray-100">{deductions == null ? "—" : `−${money(deductions)}`}</dd>
        </div>
        {toNum(record.shortfall_paid) > 0 && (
          <div className="flex items-baseline justify-between gap-4 py-0.5">
            <dt className="min-w-0 break-words text-gray-600 dark:text-gray-400">
              อื่นๆ — เจ้าหน้าที่ชำระส่วนขาด
              {(record.shortfall_paid_note || record.shortfall_paid_on) && (
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  {[record.shortfall_paid_note, record.shortfall_paid_on && thaiDate(record.shortfall_paid_on)].filter(Boolean).join(" · ")}
                </span>
              )}
            </dt>
            <dd className="shrink-0 tabular-nums text-gray-900 dark:text-gray-100">+{money(record.shortfall_paid)}</dd>
          </div>
        )}
        <div className="mt-1.5 flex items-baseline justify-between gap-4 border-t border-gray-200 pt-2 dark:border-line">
          <dt className="font-semibold text-gray-900 dark:text-gray-100">รับสุทธิ</dt>
          <dd className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{money(netOf(record))}</dd>
        </div>
      </dl>
    </div>
  )
}
