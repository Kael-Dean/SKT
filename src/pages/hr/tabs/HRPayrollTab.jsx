// src/pages/hr/tabs/HRPayrollTab.jsx
// ─────────────────────────────────────────────────────────────────────────────
// จ่ายเงินเดือน (งวด 3 · 3C) — งวดประจำเดือน ร่าง → หัวหน้าฝ่ายอำนวยการตรวจ → ผช.ผจก.ตรวจ → ผจก.อนุมัติ → อนุมัติ → ปิดงวด
//   GET  /hr/payroll?month&year                      รายการเงินเดือนของเดือน
//   GET  /hr/payroll/periods/{y}/{m}                  สถานะงวด (404 = ยังไม่มีงวด → ถือเป็นร่าง)
//   POST /hr/payroll/generate {employee_id,month,year} · POST /hr/payroll/generate-bulk {month,year}
//   POST /hr/payroll/periods/{y}/{m}/recalculate | submit | admin-check | asst-check | approve | close   (+ return ใน ReturnPeriodSheet)
//   ปีเป็น ค.ศ. ทุก route · สร้าง/แก้ได้เฉพาะงวดร่าง (นอกนั้น backend ตอบ 409 — ปุ่มปิดไว้ก่อน)
//   ใครกดอะไรได้ตัดสินที่ periodActionOf (lib/payroll.js) จุดเดียว — หัวหน้าฝ่ายบัญชี (view.accounting) ไม่มีปุ่มเลย
//   ผู้ตรวจ/ผู้อนุมัติมีแท็บย่อย "รอตรวจสอบ/อนุมัติ" (HRPayrollReviewPanel) · รายการหักภายนอกอยู่ใน HRPayrollExternalPanel
//   ภาษี / เงินสะสม + ยอดเฉพาะเดือน (PR 116) อยู่ใน HRPayrollTaxReservePanel (?sub=taxReserve, hr.payroll.monthOverride.view)
//     หัวหน้าฝ่ายบัญชีเปิดงวดร่างได้เฉพาะแท็บนั้น — แท็บงวดประจำเดือน/หักภายนอกยังได้ 403 จาก backend เหมือนเดิม
//   ส่งตรวจสอบได้เมื่อ period.external_missing = 0 (ไม่มี field = backend รุ่นเก่า ไม่บล็อก)
//   403 = ผช.ผจก./หัวหน้าฝ่ายบัญชีเปิดเดือนที่ยังไม่ผ่านการตรวจขั้นแรก → แจ้งข้อความ backend ไม่ใช่ error และไม่ถือเป็นร่าง
//   นำเข้าไฟล์ สกอ. / กยศ. (PR #119/#120): PayrollImportBox — งวดร่าง + payroll.generate + backend รองรับ
//     การนำเข้าไม่นับว่าบันทึกแล้ว (external_missing / external_keyed ยังนับคนนั้น)
//   ลูกจ้างรายวัน (3C daily-paid): GET/PUT /hr/payroll/days-worked/{y}/{m} ผ่าน DaysWorkedSheet — ต้องบันทึกวันก่อนสร้าง
//     generate-bulk / recalculate ตอบ `errors` = คนที่ถูกข้าม (เช่น ยังไม่บันทึกวัน) → แสดงรายชื่อใต้การ์ดงวด
//     settings.daily_wage ใช้แสดงค่าจ้างโดยประมาณ · backend ยังไม่ migrate (404) → ซ่อนส่วนรายวันทั้งหมด
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { AlertTriangle, CalendarDays, ChevronRight, Info, RotateCcw, Search, X } from "lucide-react"
import { apiAuth, apiDownload } from "../../../lib/api"
import { saveBlob } from "../../../lib/files"
import { useCan } from "../../../lib/permissions"
import { useIsPhone } from "../../../hooks/useMediaQuery"
import {
  PERIOD_STEP_ACTIONS, PERIOD_TONE, daysWorkedText, exitInfo, fmtDateTime, fmtPayMonth, money, netOf, periodActionOf, periodLabel, periodList, periodPerms,
  periodWaitingOn, skippedFrom, toNum, totalDeductions,
} from "../../../lib/payroll"
import { cx, baseField, neutralBtnCls, primaryBtnCls, focusRingCls } from "../../../lib/styles"
import SelectDropdown from "../../../components/SelectDropdown"
import PayrollEmployeeField from "../../../components/hr/PayrollEmployeeField"
import GenerateSelectedSheet from "../../../components/hr/GenerateSelectedSheet"
import {
  Badge, ConfirmDialog, DataList, EmptyState, ErrorState, Sheet, Skeleton, SkeletonTableRows, Tabs, panelId, tabId, toast,
} from "../../../components/ui"
import PayPeriodStepper from "../../../components/hr/PayPeriodStepper"
import ReturnPeriodSheet from "../../../components/hr/ReturnPeriodSheet"
import DaysWorkedSheet from "../../../components/hr/DaysWorkedSheet"
import InlineDaysCell from "../../../components/hr/InlineDaysCell"
import StatusMsg from "../../../components/hr/StatusMsg"
import HRPayrollPayoutSheet from "./HRPayrollPayoutSheet"
import { EstimatedChip } from "../../../components/hr/PayslipEstimated"
import PayrollShortfallSheet, { ShortfallPaidChip } from "../../../components/hr/PayrollShortfall"
import { downloadShortfallPdf } from "../../../lib/shortfall"
import HRPayrollReviewPanel from "./HRPayrollReviewPanel"
import HRPayrollExternalPanel from "./HRPayrollExternalPanel"
import PayrollImportBox from "../../../components/hr/PayrollImportBox"
import useImportSupport from "../../../hooks/useImportSupport"
import HRPayrollTaxReservePanel from "./HRPayrollTaxReservePanel"
import HRPayrollClubPanel from "./HRPayrollClubPanel"
import { PayrollExcludeSheet, PayrollExclusionsPanel } from "../../../components/hr/PayrollExclusions"
import { EMPTY_EXCLUSIONS, loadExclusions, undoSkip } from "../../../lib/payrollExclusions"
import { keepBackState, useDrill } from "../../../lib/drill"
import { ActiveFilterChips, FilterSheet, HeaderCell, MobileControls } from "../../../components/hr/EmployeeTable"
import { enumOptions, isFilterActive, matchFilter } from "../../../components/hr/columnFilters"
import { sortRows, thaiCollator } from "../../../lib/tableSort"
import { loadPersonnel } from "../../../components/hr/personnelCache"
import { employeeName } from "../../../components/hr/positionUtils"

const PAYROLL_COLS = 8

// แถวที่มี days_worked = ลูกจ้างรายวัน (ค่าจ้างรายวัน × วันที่บันทึกในปุ่ม "วันทำงานรายวัน") · ไม่มี = พนักงานประจำ
const isDailyRow = (p) => (p?._pending === true && p?._regular !== true) || p?.days_worked != null
const EMP_TYPE_DAILY = "ลูกจ้างรายวัน"
const EMP_TYPE_REGULAR = "พนักงานประจำ"

// ตัวกรอง/เรียงรายคอลัมน์ — ชุดเดียวกับตารางรายชื่อเจ้าหน้าที่ (HeaderCell → ColumnHeaderMenu)
const PAY_COLUMNS = [
  { key: "name", label: "เจ้าหน้าที่", type: "text", get: (p) => p.employee_name },
  { key: "branch", label: "สาขา", type: "enum", get: (p) => p.branch_name },
  {
    key: "empType", label: "ประเภทพนักงาน", type: "enum",
    get: (p) => (isDailyRow(p) ? EMP_TYPE_DAILY : EMP_TYPE_REGULAR),
    enumOrder: (p) => (isDailyRow(p) ? 1 : 0),
  },
  { key: "days", label: "วันทำงาน", type: "number", align: "right", get: (p) => (isDailyRow(p) && Number.isFinite(Number(p.days_worked)) ? Number(p.days_worked) : null) },
  { key: "gross", label: "รายได้รวม", type: "number", align: "right", get: (p) => (p.gross_income == null ? null : toNum(p.gross_income)) },
  { key: "ded", label: "รายการหัก", type: "number", align: "right", get: (p) => { const d = totalDeductions(p); return d == null ? null : toNum(d) } },
  { key: "net", label: "สุทธิ", type: "number", align: "right", get: (p) => toNum(netOf(p)) },
]
const PAY_COL = Object.fromEntries(PAY_COLUMNS.map((c) => [c.key, c]))
const byEmpName = (a, b) => thaiCollator.compare(a.employee_name ?? "", b.employee_name ?? "") || Number(a.id) - Number(b.id)
function sortPayrolls(rows, sort) {
  const col = sort && PAY_COL[sort.key]
  if (!col) return rows
  return sortRows(rows, sort, { get: col.get, text: col.type !== "number", tiebreak: byEmpName })
}
const ID_BASE = "payroll"
const inputCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const sheetBtn = "h-12 md:pointer-fine:h-10"

const now = new Date()
const MONTH_OPTIONS = Array.from({ length: 24 }, (_, i) => {
  const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
  return {
    value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    label: fmtPayMonth(d.getFullYear(), d.getMonth() + 1),
  }
})
const splitMonth = (v) => { const [y, m] = v.split("-"); return { year: Number(y), month: Number(m) } }

/** ปุ่มขั้นงวด — ข้อความยืนยันทั้งหมดอยู่ที่นี่ที่เดียว */
const ACTIONS = {
  recalc: {
    path: ({ year, month }) => `/hr/payroll/periods/${year}/${month}/recalculate`,
    title: (l) => `คำนวณเงินเดือน ${l} ใหม่ทั้งงวด`,
    description: "ระบบจะคำนวณทุกรายการใหม่จากข้อมูลและการตั้งค่าปัจจุบัน การปรับรายการด้วยมือในงวดนี้จะถูกเขียนทับทั้งหมด และย้อนคืนไม่ได้ ส่วนยอดที่บันทึกในแท็บรายการหักภายนอกยังอยู่ครบ",
    confirmLabel: "คำนวณใหม่ทั้งงวด", loadingLabel: "กำลังคำนวณ…", tone: "danger", success: "คำนวณใหม่แล้ว",
  },
  submit: {
    path: ({ year, month }) => `/hr/payroll/periods/${year}/${month}/submit`,
    title: (l) => `ส่งงวด ${l} ให้หัวหน้าฝ่ายอำนวยการตรวจสอบ`,
    description: "ระหว่างรอตรวจสอบจะสร้างหรือแก้ไขเงินเดือนของเดือนนี้ไม่ได้ ถ้าผู้ตรวจส่งกลับ งวดจะกลับเป็นร่างพร้อมเหตุผล และต้องตรวจใหม่ตั้งแต่ขั้นแรก",
    confirmLabel: "ส่งตรวจสอบ", loadingLabel: "กำลังส่ง…", success: "ส่งตรวจสอบแล้ว",
  },
  ...PERIOD_STEP_ACTIONS,
  close: {
    path: ({ year, month }) => `/hr/payroll/periods/${year}/${month}/close`,
    title: (l) => `ปิดงวด ${l}`,
    description: "ยืนยันว่าธนาคารโอนครบทุกรายการแล้ว — ปิดงวดเป็นขั้นสุดท้าย ย้อนกลับไม่ได้ และระบบจะบันทึกค่างวดเงินกู้ (3K และชมรม) ของเดือนนี้เป็น \"ชำระแล้ว\"",
    confirmLabel: "ปิดงวด", loadingLabel: "กำลังปิดงวด…", tone: "danger", success: "ปิดงวดแล้ว",
  },
}

// ─── Period card ─────────────────────────────────────────────────────────────

function PeriodCard({ ym, period, loading, error, onRetry, rows, perms, daily, hasImport, onAction, onReturn, onGenerateOne, onDaysWorked, onOpenExternal, onOpenShortfall, onPrintShortfall }) {
  const status = period?.status ?? "draft"
  const isDraft = status === "draft"
  const label = fmtPayMonth(ym.year, ym.month, { long: true })
  const count = period?.payouts ?? rows.length
  const totalNet = period?.total_net ?? (rows.length ? rows.reduce((s, r) => s + toNum(netOf(r)), 0) : null)
  // ยังไม่รู้สถานะงวดจริง (กำลังโหลด/โหลดพลาด) → ห้ามแสดงปุ่มของงวดร่างเป็นค่าเริ่มต้น
  const known = !loading && !error
  const step = known ? periodActionOf(period ?? { status }, perms) : { action: null, canReturn: false }
  const externalMissing = toNum(period?.external_missing)
  // จำนวนคนที่เงินเดือนสุทธิติดลบ (PR 107) — ส่งตรวจไม่ได้จนกว่าจะบันทึกการชำระส่วนขาดครบ
  const negativeNet = toNum(period?.negative_net)
  const waitingOn = periodWaitingOn(period ?? { status })

  const meta = [
    period?.submitted_at && `ส่งตรวจสอบ ${fmtDateTime(period.submitted_at)}`,
    period?.admin_checked_at && `หัวหน้าฝ่ายอำนวยการตรวจ ${fmtDateTime(period.admin_checked_at)}`,
    period?.asst_checked_at && `ผช.ผจก.ตรวจ ${fmtDateTime(period.asst_checked_at)}`,
    period?.approved_at && `อนุมัติ ${fmtDateTime(period.approved_at)}`,
    period?.closed_at && `ปิดงวด ${fmtDateTime(period.closed_at)}`,
  ].filter(Boolean)

  const hrBtns = []
  const mgrBtns = []
  if (known && isDraft) {
    if (perms.generate && count > 0) {
      hrBtns.push(<button key="external" type="button" onClick={onOpenExternal} className={neutralBtnCls}>รายการหักภายนอก</button>)
    }
    if (perms.daysWorked && daily?.total > 0) {
      hrBtns.push(
        <button key="days" type="button" onClick={onDaysWorked} className={neutralBtnCls}>
          <CalendarDays aria-hidden="true" className="size-4" strokeWidth={1.75} /> วันทำงานรายวัน
        </button>,
      )
    }
    // เข้าดู/ยกเลิกการชำระส่วนขาดได้เสมอ แม้ไม่มีใครติดลบแล้ว (negative_net = 0 หลังชำระครบ)
    if (perms.generate && count > 0) hrBtns.push(<button key="shortfall" type="button" onClick={onOpenShortfall} className={neutralBtnCls}>ส่วนขาดติดลบ</button>)
    if (perms.generate) hrBtns.push(<button key="one" type="button" onClick={onGenerateOne} className={neutralBtnCls}>สร้างรายคน</button>)
    if (perms.bulk) hrBtns.push(<button key="bulk" type="button" onClick={() => onAction("bulk")} className={neutralBtnCls}>สร้างทั้งหมด</button>)
    if (perms.generate && count > 0) {
      hrBtns.push(
        <button key="recalc" type="button" onClick={() => onAction("recalc")} className={neutralBtnCls}>
          <RotateCcw aria-hidden="true" className="size-4" strokeWidth={1.75} /> คำนวณใหม่
        </button>,
      )
      hrBtns.push(
        <button
          key="submit"
          type="button"
          onClick={() => onAction("submit")}
          disabled={externalMissing > 0 || negativeNet > 0}
          title={negativeNet > 0 ? `เงินเดือนสุทธิติดลบ ${negativeNet} คน — บันทึกการชำระส่วนขาดก่อนส่งตรวจ` : undefined}
          aria-describedby={negativeNet > 0 ? "payroll-negative-net" : externalMissing > 0 ? "payroll-external-missing" : undefined}
          className={primaryBtnCls}
        >
          ส่งตรวจสอบ
        </button>,
      )
    }
  }
  // ปิดงวด = หัวหน้าฝ่ายบัญชีเท่านั้น (payroll.close, เงินกู้ชมรม P0) — HR ได้ 403
  if (known && status === "approved" && perms.close) {
    hrBtns.push(<button key="close" type="button" onClick={() => onAction("close")} className={primaryBtnCls}>ปิดงวด</button>)
  }
  if (step.canReturn) mgrBtns.push(<button key="return" type="button" onClick={onReturn} className={neutralBtnCls}>ส่งกลับแก้ไข</button>)
  if (step.action) {
    mgrBtns.push(
      <button key={step.action} type="button" onClick={() => onAction(step.action)} className={primaryBtnCls}>{PERIOD_STEP_ACTIONS[step.action].confirmLabel}</button>,
    )
  }
  const buttons = [...hrBtns, ...mgrBtns]

  let note = null
  if (known) {
    if (waitingOn && !step.action) note = `${waitingOn} — ระหว่างนี้สร้างหรือแก้ไขเงินเดือนของเดือนนี้ไม่ได้`
    else if (status === "approved" && !perms.close) note = "อนุมัติแล้ว รอหัวหน้าฝ่ายบัญชีปิดงวด (หลังธนาคารโอนครบทุกรายการ)"
    else if (status === "approved") note = "อนุมัติแล้ว — เจ้าหน้าที่เห็นสลิปของเดือนนี้แล้ว แก้ไขไม่ได้จนกว่าผู้จัดการจะส่งกลับ"
    else if (status === "closed") note = "ปิดงวดแล้ว — ค่างวดเงินกู้ของเดือนนี้ถูกบันทึกเป็นชำระแล้ว"
    else if (isDraft && count === 0 && (perms.bulk || perms.generate)) note = "ยังไม่มีรายการ — สร้างเงินเดือนก่อน แล้วจึงส่งตรวจสอบได้"
  }

  return (
    <section aria-labelledby="payroll-period-h" className="rounded-2xl bg-white p-4 ring-1 ring-gray-200/70 shadow-sm dark:bg-surface dark:ring-line dark:shadow-none md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="payroll-period-h" className="text-base font-semibold text-gray-900 dark:text-gray-100">งวด {label}</h3>
            {loading ? <Skeleton className="h-5 w-14 rounded-full" /> : <Badge tone={PERIOD_TONE[status] ?? "neutral"}>{periodLabel(period ?? { status })}</Badge>}
          </div>
          {meta.length > 0 && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{meta.join(" · ")}</p>}
        </div>
        <dl className="flex gap-6 text-sm sm:text-right">
          <div>
            <dt className="text-xs text-gray-500 dark:text-gray-400">จำนวนคน</dt>
            <dd className="font-medium tabular-nums text-gray-900 dark:text-gray-100">{loading ? "…" : count}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500 dark:text-gray-400">ยอดจ่ายสุทธิรวม</dt>
            <dd className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{loading ? "…" : money(totalNet)}</dd>
          </div>
        </dl>
      </div>

      <PayPeriodStepper status={status} className="mt-4" />

      {error && <ErrorState message={error} onRetry={onRetry} className="mt-4" />}

      {isDraft && period?.returned_reason && (
        <div role="note" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-100 dark:ring-amber-400/25">
          <p className="font-semibold">งวดนี้ถูกส่งกลับให้แก้ไข</p>
          <p className="mt-0.5 whitespace-pre-line">{period.returned_reason}</p>
        </div>
      )}

      {daily?.total > 0 && (
        <p className={cx(
          "mt-4 flex items-start gap-1.5 text-sm",
          isDraft && daily.missing > 0 ? "text-amber-800 dark:text-amber-200" : "text-gray-600 dark:text-gray-400",
        )}>
          {isDraft && daily.missing > 0
            ? <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
            : <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />}
          <span>
            ลูกจ้างรายวัน <span className="tabular-nums">{daily.total}</span> คน
            {daily.missing > 0
              ? <> · ยังไม่บันทึกวันทำงาน <span className="font-semibold tabular-nums">{daily.missing}</span> คน{isDraft && " — จะถูกข้ามตอนสร้างเงินเดือน"}</>
              : " · บันทึกวันทำงานครบแล้ว"}
          </span>
        </p>
      )}

      {known && isDraft && perms.generate && count > 0 && externalMissing > 0 && (
        <p id="payroll-external-missing" className="mt-4 flex flex-wrap items-start gap-x-2 gap-y-1 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <span>ยังไม่ได้บันทึกรายการหักภายนอก <span className="font-semibold tabular-nums">{externalMissing}</span> คน{hasImport && " (รวมคนที่นำเข้าแล้วรอตรวจ)"} — ส่งตรวจสอบได้เมื่อบันทึกครบ</span>
          <button type="button" onClick={onOpenExternal} className={cx("inline-flex min-h-touch items-center rounded font-semibold underline md:pointer-fine:min-h-0 underline-offset-2 hover:no-underline cursor-pointer", focusRingCls)}>
            ไปบันทึก
          </button>
        </p>
      )}

      {known && isDraft && negativeNet > 0 && (
        <div id="payroll-negative-net" role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-inset ring-red-200 dark:bg-red-500/10 dark:text-red-100 dark:ring-red-400/30">
          <p className="flex items-start gap-1.5 font-semibold">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
            <span>เงินเดือนสุทธิติดลบ <span className="tabular-nums">{negativeNet}</span> คน — ต้องให้เจ้าหน้าที่ชำระส่วนขาดก่อนส่งตรวจ</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2 pl-5.5">
            <button type="button" onClick={onPrintShortfall} className={cx(primaryBtnCls, "!h-10 !px-3 !text-sm")}>พิมพ์รายชื่อส่งการเงิน</button>
            <button type="button" onClick={onOpenShortfall} className={cx(neutralBtnCls, "!h-10 !px-3 !text-sm")}>ดูรายชื่อและบันทึกการชำระ</button>
          </div>
        </div>
      )}

      {(buttons.length > 0 || note) && (
        <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 dark:border-line md:flex-row md:items-center md:justify-between">
          {note ? (
            <p className="flex items-start gap-1.5 text-sm text-gray-600 dark:text-gray-400">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
              <span>{note}</span>
            </p>
          ) : <span />}
          {buttons.length > 0 && <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end [&>*:last-child:nth-child(odd)]:col-span-2">{buttons}</div>}
        </div>
      )}
    </section>
  )
}

// ─── คนที่ถูกข้ามจากการสร้าง/คำนวณใหม่ ─────────────────────────────────────────

function SkippedPanel({ items, onDismiss, onDaysWorked }) {
  if (!items?.length) return null
  return (
    <section
      aria-labelledby="payroll-skipped-h"
      role="alert"
      className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-100 dark:ring-amber-400/25"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id="payroll-skipped-h" className="flex items-center gap-1.5 font-semibold">
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
          ข้าม {items.length} คน — ยังไม่ได้สร้างเงินเดือน
        </h3>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="ปิดรายการที่ถูกข้าม"
          className={cx("-m-1 rounded-lg p-1 text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-400/15 cursor-pointer", focusRingCls)}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <ul className="mt-2 space-y-1">
        {items.map((it) => (
          <li key={it.key} className="flex flex-col sm:flex-row sm:gap-2">
            {it.name && <span className="font-medium sm:w-48 sm:shrink-0">{it.name}</span>}
            <span className="text-amber-900/90 dark:text-amber-100/85">{it.text}</span>
          </li>
        ))}
      </ul>
      {onDaysWorked && (
        <button
          type="button"
          onClick={onDaysWorked}
          className={cx("mt-2.5 rounded text-sm font-semibold text-amber-900 underline underline-offset-2 hover:no-underline dark:text-amber-100 cursor-pointer", focusRingCls)}
        >
          บันทึกวันทำงานรายวัน แล้วกดสร้างหรือคำนวณใหม่อีกครั้ง
        </button>
      )}
    </section>
  )
}

// ─── Generate one ────────────────────────────────────────────────────────────

function GenerateOneSheet({ open, ym, rows, onClose, onDone }) {
  const id = useId()
  const [employeeId, setEmployeeId] = useState("")
  const [employeeLabel, setEmployeeLabel] = useState(null) // ชื่อของคนที่เลือก (null = กรอกรหัสเอง)
  const [err, setErr] = useState("")
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const label = fmtPayMonth(ym.year, ym.month, { long: true })

  useEffect(() => { if (open) { setEmployeeId(""); setEmployeeLabel(null); setErr(""); setMsg(null) } }, [open])
  // คนที่มีรายการของงวดนี้อยู่แล้ว (backend ตอบ 409 ถ้าสร้างซ้ำ)
  const existingIds = useMemo(() => new Set(rows.map((r) => String(r.user_id))), [rows])

  const submit = async () => {
    if (!/^\d+$/.test(employeeId.trim())) { setErr("เลือกเจ้าหน้าที่ หรือกรอกรหัสเป็นตัวเลข"); return }
    setErr("")
    setBusy(true)
    setMsg(null)
    try {
      await apiAuth("/hr/payroll/generate", { method: "POST", body: { employee_id: Number(employeeId), month: ym.month, year: ym.year } })
      const who = employeeLabel ? `${employeeLabel} (รหัส ${employeeId})` : `รหัส ${employeeId}`
      toast.success("สร้างเงินเดือนแล้ว", { description: `${who} · ${label}` })
      onDone()
      onClose()
    } catch (e) {
      setMsg({ tone: "error", text: e.message || "สร้างไม่สำเร็จ" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="สร้างเงินเดือนรายคน"
      subtitle={`งวด ${label}`}
      size="sm"
      busy={busy}
      footer={
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, sheetBtn)}>ยกเลิก</button>
          <button type="button" onClick={submit} disabled={busy} className={cx(primaryBtnCls, sheetBtn)}>{busy ? "กำลังสร้าง…" : "สร้างเงินเดือน"}</button>
        </div>
      }
    >
      <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        <PayrollEmployeeField
          id={id}
          value={employeeId}
          onChange={(v, name) => { setEmployeeId(v); setEmployeeLabel(name); setErr(""); setMsg(null) }}
          existingIds={existingIds}
          error={err}
          disabled={busy}
        />
        {msg && <StatusMsg msg={msg} />}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  )
}

// ─── Month view ──────────────────────────────────────────────────────────────

function PayrollMonthPanel({ filterMonth, setFilterMonth, onOpenExternal, onOpenTaxReserve, onPeriodChanged }) {
  const { can } = useCan()
  const isPhone = useIsPhone()
  const perms = {
    generate: can("hr.payroll.generate"),
    close: can("hr.payroll.close"),
    bulk: can("hr.payroll.generateBulk"),
    ...periodPerms(can),
    slip: can("hr.payroll.payslip"),
    daysWorked: can("hr.payroll.daysWorked"),
  }
  const canSettings = can("hr.payroll.settings.view")
  const ym = splitMonth(filterMonth)
  const monthLabel = fmtPayMonth(ym.year, ym.month, { long: true })

  const [payrolls, setPayrolls] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [period, setPeriod] = useState(null)
  const [periodLoading, setPeriodLoading] = useState(false)
  const [periodError, setPeriodError] = useState("")
  // เดือนที่ period ใน state เป็นของมันจริง — กันกล่องนำเข้าโผล่ด้วยสถานะของเดือนก่อน
  const [periodFor, setPeriodFor] = useState(null)

  const [action, setAction] = useState(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionErr, setActionErr] = useState("")
  const [returning, setReturning] = useState(null)
  const [genOpen, setGenOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [shortfallOpen, setShortfallOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [downloading, setDownloading] = useState(null)
  const [skipped, setSkipped] = useState([])
  const [daysOpen, setDaysOpen] = useState(false)
  // นำคนออกจากงวด (section51A1): ข้ามเดือนนี้ + ไม่อยู่ในระบบเงินเดือน
  const [excl, setExcl] = useState(EMPTY_EXCLUSIONS)
  const [exclTarget, setExclTarget] = useState(null)
  // ลูกจ้างรายวันของเดือน { total, missing } — null = ไม่มีสิทธิ์ / backend ยังไม่รองรับ
  const [daily, setDaily] = useState(null)
  const [dailyWage, setDailyWage] = useState(null)
  // รายชื่อลูกจ้างรายวัน + วันทำงานของเดือน (GET days-worked) — ใช้เติมแถวที่ยังไม่สร้างเงินเดือนในตาราง
  const [dailyList, setDailyList] = useState({ ym: "", list: [] })
  // เจ้าหน้าที่ที่ยังปฏิบัติงานทั้งหมด + ชื่อสาขา — เติมแถวพนักงานประจำที่ยังไม่สร้างเงินเดือน (ไม่มีสิทธิ์ดูรายชื่อ/โหลดไม่ได้ = ไม่เติม)
  const [people, setPeople] = useState(null)
  const [branchNames, setBranchNames] = useState(null)
  // ข้อความ 403 จาก backend — เดือนนี้ยังไม่ผ่านการตรวจขั้นแรก (ผช.ผจก./หัวหน้าฝ่ายบัญชี)
  const [notVisible, setNotVisible] = useState("")
  // กันคำตอบของเดือนก่อนมาทับเดือนที่เพิ่งเลือก
  const latest = useRef({ list: 0, period: 0 })

  // เรียง/กรองฝั่ง client — คงไว้ตอนเปลี่ยนเดือน (ดูสาขาเดิมข้ามงวดได้)
  const [sort, setSort] = useState(null) // { key, dir } | null = ลำดับจาก server
  const [filters, setFilters] = useState({})
  const [filterSheet, setFilterSheet] = useState(false)
  const setFilter = useCallback((key, value) => {
    setFilters((f) => {
      const next = { ...f }
      if (value == null) delete next[key]
      else next[key] = value
      return next
    })
  }, [])
  // ตาราง = รายการเงินเดือนที่สร้างแล้ว + ลูกจ้างรายวันที่ยังไม่มีรายการ (แสดงวันทำงานรอไว้ก่อนสร้าง)
  const tableRows = useMemo(() => {
    const have = new Set(payrolls.map((p) => String(p.user_id ?? p.employee_id)))
    const offRoster = new Set(excl.off_roster.map((r) => String(r.employee_id)))
    const skipReason = new Map(excl.skipped.map((r) => [String(r.employee_id), r.reason]))
    const dailyIds = new Set()
    const dailyNow = dailyList.ym === filterMonth ? dailyList.list : []
    const pending = dailyNow
      .filter((r) => r?.employee_id != null && !have.has(String(r.employee_id)) && !offRoster.has(String(r.employee_id)))
      .map((r) => ({
        id: `daily-${r.employee_id}`, _pending: true, user_id: r.employee_id,
        employee_name: r.employee_name, branch_name: r.branch_name, days_worked: r.days ?? null,
      }))
    for (const r of pending) dailyIds.add(String(r.user_id))
    for (const r of dailyNow) if (r?.employee_id != null) dailyIds.add(String(r.employee_id))
    // พนักงานประจำที่ยังไม่มีรายการเงินเดือน (ไม่ใช่รายวัน) — ต้องรอรายชื่อรายวันก่อน กันแถวรายวันโผล่เป็นพนักงานประจำ
    if (people && (daily != null || !perms.daysWorked) && !loading) {
      for (const e of people) {
        const key = String(e.id)
        if (have.has(key) || dailyIds.has(key) || offRoster.has(key)) continue
        pending.push({
          id: `emp-${key}`, _pending: true, _regular: true, user_id: e.id,
          employee_name: employeeName(e), branch_name: branchNames?.get(String(e.branch_location)) ?? null, days_worked: null,
        })
      }
    }
    // คนที่ถูกข้ามเดือนนี้: แถวสีจาง + เหตุผล (เติมให้ถ้ายังไม่มีแถวรออยู่)
    const seen = new Set(pending.map((r) => String(r.user_id)))
    for (const r of excl.skipped) {
      const key = String(r.employee_id)
      if (have.has(key) || seen.has(key)) continue
      pending.push({ id: `skip-${key}`, _pending: true, _regular: true, user_id: r.employee_id, employee_name: r.employee_name || `รหัส ${key}`, branch_name: null, days_worked: null })
    }
    for (const r of pending) if (skipReason.has(String(r.user_id))) r._skipped = skipReason.get(String(r.user_id)) || "ไม่ระบุเหตุผล"
    return pending.length ? [...payrolls, ...pending] : payrolls
  }, [payrolls, dailyList, filterMonth, people, branchNames, daily, loading, perms.daysWorked, excl])
  const filterOptions = useMemo(
    () => ({ branch: enumOptions(PAY_COL.branch, tableRows), empType: enumOptions(PAY_COL.empType, tableRows) }),
    [tableRows],
  )
  const activeFilters = useMemo(
    () => PAY_COLUMNS.filter((c) => isFilterActive(c.type, filters[c.key])).map((c) => ({ col: c, value: filters[c.key] })),
    [filters],
  )
  const shownRows = useMemo(() => {
    const list = activeFilters.length
      ? tableRows.filter((p) => activeFilters.every(({ col, value }) => matchFilter(col, p, value)))
      : tableRows
    return sortPayrolls(list, sort)
  }, [tableRows, activeFilters, sort])
  const filtering = activeFilters.length > 0

  const fetchPayrolls = useCallback(() => {
    const { year, month } = splitMonth(filterMonth)
    const req = ++latest.current.list
    const current = () => req === latest.current.list
    setLoading(true)
    setError("")
    apiAuth(`/hr/payroll?month=${month}&year=${year}`)
      .then((data) => { if (current()) setPayrolls(Array.isArray(data) ? data : []) })
      .catch((e) => {
        if (!current()) return
        setPayrolls([])
        if (e.status === 403) setNotVisible(e.message || "ยังดูงวดนี้ไม่ได้")
        else setError(e.message || "โหลดข้อมูลไม่สำเร็จ")
      })
      .finally(() => { if (current()) setLoading(false) })
  }, [filterMonth])

  const fetchPeriod = useCallback(() => {
    const { year, month } = splitMonth(filterMonth)
    const req = ++latest.current.period
    const current = () => req === latest.current.period
    setPeriodLoading(true)
    setPeriodError("")
    apiAuth(`/hr/payroll/periods/${year}/${month}`)
      .then((d) => { if (current()) { setPeriod(d && typeof d === "object" ? d : null); setPeriodFor(filterMonth) } })
      .catch((e) => {
        if (!current()) return
        setPeriod(null)
        if (e.status === 404) setPeriodFor(filterMonth)
        if (e.status === 403) setNotVisible(e.message || "ยังดูงวดนี้ไม่ได้")
        else if (e.status !== 404) setPeriodError(e.message || "โหลดสถานะงวดไม่สำเร็จ") // 404 = ยังไม่มีงวด → ร่าง
      })
      .finally(() => { if (current()) setPeriodLoading(false) })
  }, [filterMonth])

  const summarizeDaily = useCallback((list) => {
    const arr = Array.isArray(list) ? list : []
    setDailyList({ ym: filterMonth, list: arr })
    setDaily({ total: arr.length, missing: arr.filter((r) => r?.days == null).length })
  }, [filterMonth])

  const fetchDaily = useCallback(() => {
    if (!perms.daysWorked) { setDaily(null); return }
    const { year, month } = splitMonth(filterMonth)
    apiAuth(`/hr/payroll/days-worked/${year}/${month}`)
      .then((d) => summarizeDaily(Array.isArray(d) ? d : d?.items))
      .catch(() => setDaily(null)) // 404 = backend ยังไม่ migrate → ซ่อนส่วนรายวัน
  }, [filterMonth, perms.daysWorked, summarizeDaily])

  // อ่านรายชื่อที่นำออกได้เฉพาะ payroll.view / generate — 403 = ไม่มีรายการ (ไม่แจ้ง error)
  const fetchExclusions = useCallback(() => {
    const target = splitMonth(filterMonth)
    loadExclusions(target).then((d) => setExcl(d)).catch(() => setExcl(EMPTY_EXCLUSIONS))
  }, [filterMonth])

  const refresh = useCallback(() => { setNotVisible(""); fetchPayrolls(); fetchPeriod(); fetchDaily(); fetchExclusions() }, [fetchPayrolls, fetchPeriod, fetchDaily, fetchExclusions])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => { setSkipped([]); setExcl(EMPTY_EXCLUSIONS) }, [filterMonth])

  // ค่าจ้างรายวันจากการตั้งค่า — ใช้แสดงค่าจ้างโดยประมาณในหน้าบันทึกวัน (ไม่มี field = ไม่แสดง)
  useEffect(() => {
    if (!canSettings || !perms.daysWorked) return
    let alive = true
    apiAuth("/hr/payroll/settings")
      .then((s) => { if (alive && s?.daily_wage != null && Number.isFinite(Number(s.daily_wage))) setDailyWage(Number(s.daily_wage)) })
      .catch(() => {})
    return () => { alive = false }
  }, [canSettings, perms.daysWorked])

  const canList = can("hr.employees.list")
  useEffect(() => {
    if (!canList) return
    let alive = true
    loadPersonnel().then((d) => { if (alive) setPeople(d) }).catch(() => {})
    apiAuth("/order/branch/search")
      .then((d) => { if (alive && Array.isArray(d)) setBranchNames(new Map(d.map((b) => [String(b.id), b.branch_name]))) })
      .catch(() => {})
    return () => { alive = false }
  }, [canList])

  const status = period?.status ?? "draft"
  const isDraft = status === "draft"
  // ไม่ผูกกับ periodLoading — โหลดสถานะซ้ำหลังนำเข้าต้องไม่ถอดกล่อง (ผลการนำเข้ายังเปิดอยู่)
  const canImport = perms.generate && isDraft && periodFor === filterMonth && !periodError && !notVisible
  const importSupport = useImportSupport(ym, canImport)

  const runAction = async () => {
    const a = ACTIONS[action]
    setActionBusy(true)
    setActionErr("")
    try {
      const res = await apiAuth(a.path(ym), { method: "POST", ...(a.body ? { body: a.body(ym) } : {}) })
      const n = res && typeof res === "object" ? (res.created ?? res.generated ?? res.count ?? null) : null
      const skip = skippedFrom(res)
      if (skip.length) toast.warning(a.success, { description: `${monthLabel} · ข้าม ${skip.length} คน ดูรายชื่อใต้การ์ดงวด` })
      else toast.success(a.success, { description: n != null ? `${monthLabel} · ${n} รายการ` : monthLabel })
      if (action === "recalc") setSkipped(skip)
      setAction(null)
      refresh()
      onPeriodChanged?.()
    } catch (err) {
      setActionErr(err.message || "ทำรายการไม่สำเร็จ")
      if (err.status === 409) { fetchPeriod(); onPeriodChanged?.() } // สถานะงวด/ยอดที่ค้างอาจเปลี่ยนไปแล้ว
    } finally {
      setActionBusy(false)
    }
  }

  // แก้จำนวนวันของลูกจ้างรายวันคนเดียวในตารางเลย (PUT days-worked) — งวดร่างเท่านั้น
  const canEditDays = isDraft && perms.daysWorked
  // ลูกจ้างรายวันที่ลาออกในงวด (exit_date จาก days-worked) → ชิป "ลาออก <วันที่>" + กันกรอกวันเกินวันที่ออก
  const exitById = useMemo(() => {
    const list = dailyList.ym === filterMonth ? dailyList.list : []
    const { year, month } = splitMonth(filterMonth)
    return new Map(list.filter((r) => r?.exit_date).map((r) => [String(r.employee_id), exitInfo(r.exit_date, year, month)]))
  }, [dailyList, filterMonth])
  const exitOf = (p) => exitById.get(String(p.user_id ?? p.employee_id)) ?? null
  const saveDays = async (p, days) => {
    const res = await apiAuth(`/hr/payroll/days-worked/${ym.year}/${ym.month}`, {
      method: "PUT", body: { entries: [{ employee_id: p.user_id, days }] },
    })
    const list = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : []
    if (list.length) summarizeDaily(list)
    else fetchDaily()
    setPayrolls((rows) => rows.map((r) => (String(r.user_id ?? r.employee_id) === String(p.user_id) ? { ...r, days_worked: days } : r)))
    if (p._pending) toast.success("บันทึกจำนวนวันแล้ว", { description: p.employee_name })
    else toast.success("บันทึกจำนวนวันแล้ว", { description: `${p.employee_name} · กด "คำนวณใหม่" เพื่อให้ยอดเงินเดือนตามจำนวนวันใหม่` })
  }

  const downloadPayslip = async (id) => {
    setDownloading(id)
    try {
      const { blob, filename } = await apiDownload(`/hr/payroll/${id}/payslip`)
      await saveBlob(blob, filename && filename !== "download" ? filename : `payslip_${id}.pdf`)
    } catch (err) {
      toast.error("ดาวน์โหลดสลิปไม่สำเร็จ", { description: err.message || undefined })
    } finally {
      setDownloading(null)
    }
  }

  const gross = (p) => p.gross_income ?? null
  // ค่าจ้างโดยประมาณของลูกจ้างรายวันที่ยังไม่สร้างเงินเดือน = วัน × ค่าจ้างรายวัน (ไม่นับรวมในยอดรวมท้ายตาราง)
  const estimateOf = (p) => (p._pending && !p._regular && dailyWage != null && p.days_worked != null && Number.isFinite(Number(p.days_worked)) ? Number(p.days_worked) * dailyWage : null)
  const grossCell = (p) => {
    const est = estimateOf(p)
    return est == null ? money(gross(p)) : (
      <span className="text-gray-500 dark:text-gray-400" title="ค่าจ้างโดยประมาณ = จำนวนวัน × ค่าจ้างรายวัน (ยังไม่สร้างเงินเดือน)">≈ {money(est)}</span>
    )
  }
  const ded = (p) => totalDeductions(p)
  const sum = (fn) => {
    const vals = shownRows.filter((r) => !r._pending).map(fn)
    return vals.some((v) => v == null) ? null : vals.reduce((s, v) => s + Number(v), 0)
  }
  // ยอดรวมท้ายตารางรวมค่าจ้างโดยประมาณของรายวันที่ยังไม่สร้างเงินเดือนด้วย (ไม่มีรายการหัก)
  const estTotal = shownRows.reduce((s, r) => s + (estimateOf(r) ?? 0), 0)
  const sumWithEst = (fn, addEst) => {
    const base = sum(fn)
    return base == null ? null : base + (addEst ? estTotal : 0)
  }
  const emptyState = (
    <EmptyState
      title="ยังไม่มีรายการเงินเดือน"
      description={
        isDraft && (perms.bulk || perms.generate)
          ? `กด "สร้างทั้งหมด" เพื่อคำนวณเงินเดือนของทุกคนในงวด ${monthLabel}`
          : `ยังไม่มีรายการเงินเดือนของงวด ${monthLabel}`
      }
    />
  )
  const a = action ? ACTIONS[action] : null
  // นำคนออกจากงวด / นำกลับ — งวดร่าง + payroll.generate เท่านั้น (นอกนั้น backend ตอบ 409)
  const canExclude = isDraft && perms.generate
  const rowTarget = (p) => ({ employee_id: p.user_id, name: p.employee_name || `รหัส ${p.user_id}` })
  const restoreSkip = async (p) => {
    try { await undoSkip(ym, p.user_id); toast.success("นำกลับเข้างวดแล้ว", { description: "กดสร้างเงินเดือนของคนนี้ต่อ" }); fetchExclusions() }
    catch (err) { toast.error("นำกลับไม่สำเร็จ", { description: err.message || undefined }) }
  }
  const rowActions = (p) => {
    if (!canExclude) return null
    if (p._skipped) return <button type="button" onClick={() => restoreSkip(p)} className={cx(neutralBtnCls, "!h-9 !px-3 text-xs")}>นำกลับ</button>
    return <button type="button" onClick={() => setExclTarget(rowTarget(p))} className={cx(neutralBtnCls, "!h-9 !px-3 text-xs")}>นำออกจากงวดนี้</button>
  }
  // แถวที่ยังไม่บันทึกหักภายนอกในงวดร่าง — false จริง ๆ เท่านั้น (backend รุ่นเก่าไม่มี field นี้)
  const notKeyed = (p) => isDraft && p.external_keyed === false

  const monthPicker = (
    <div className="flex flex-wrap items-center gap-3">
      <div className="w-44">
        <SelectDropdown value={filterMonth} onChange={setFilterMonth} options={MONTH_OPTIONS} placeholder="เลือกเดือน" />
      </div>
      {!notVisible && (
        <div className="relative order-last w-full min-w-0 sm:order-none sm:w-64">
          <label htmlFor={`${ID_BASE}-q`} className="sr-only">ค้นหาชื่อเจ้าหน้าที่</label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" strokeWidth={1.75} />
          <input
            id={`${ID_BASE}-q`}
            type="search"
            value={filters.name ?? ""}
            onChange={(e) => setFilter("name", e.target.value === "" ? null : e.target.value)}
            placeholder="ค้นหาชื่อเจ้าหน้าที่"
            autoComplete="off"
            className={cx(inputCls, "!pl-9")}
          />
        </div>
      )}
      {!notVisible && (
        <p className="text-sm tabular-nums text-gray-500 dark:text-gray-400" role="status" aria-live="polite">
          {loading
            ? "กำลังโหลด…"
            : filtering
              ? `แสดง ${shownRows.length.toLocaleString("th-TH")} จาก ${tableRows.length.toLocaleString("th-TH")} รายการ`
              : `${tableRows.length.toLocaleString("th-TH")} รายการ`}
        </p>
      )}
    </div>
  )
  const filteredEmpty = (
    <EmptyState
      title="ไม่พบรายการตามตัวกรอง"
      description="ลองเปลี่ยนคำค้นหรือสาขา หรือล้างตัวกรองเพื่อดูทั้งหมด"
      action={<button type="button" onClick={() => setFilters({})} className={neutralBtnCls}>ล้างตัวกรอง</button>}
    />
  )
  const hasRows = tableRows.length > 0

  if (notVisible) {
    return (
      <div className="space-y-4">
        {monthPicker}
        <EmptyState
          title={`ยังดูงวด ${monthLabel} ไม่ได้`}
          description={notVisible}
          action={onOpenTaxReserve && can("hr.payroll.monthOverride.edit")
            ? <button type="button" onClick={onOpenTaxReserve} className={neutralBtnCls}>ไปกำหนดภาษี / เงินสะสม</button>
            : undefined}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {monthPicker}

      <PeriodCard
        ym={ym}
        period={period}
        loading={periodLoading}
        error={periodError}
        onRetry={fetchPeriod}
        rows={payrolls}
        perms={perms}
        daily={daily}
        hasImport={importSupport.coop || importSupport.slf}
        onAction={(k) => { if (k === "bulk") { setBulkOpen(true); return } setActionErr(""); setAction(k) }}
        onReturn={() => setReturning(ym)}
        onGenerateOne={() => setGenOpen(true)}
        onDaysWorked={() => setDaysOpen(true)}
        onOpenExternal={onOpenExternal}
        onOpenShortfall={() => setShortfallOpen(true)}
        onPrintShortfall={() => downloadShortfallPdf(ym)}
      />
      {canImport && (
        <PayrollImportBox
          key={filterMonth}
          ym={ym}
          support={importSupport}
          noPayouts={!loading && !error && payrolls.length === 0}
          onApplied={() => { fetchPeriod(); fetchPayrolls(); onPeriodChanged?.() }}
          onLocked={() => { fetchPeriod(); fetchPayrolls(); onPeriodChanged?.() }}
          onReview={onOpenExternal}
        />
      )}

      <PayrollShortfallSheet
        open={shortfallOpen}
        onClose={() => setShortfallOpen(false)}
        year={ym.year}
        month={ym.month}
        canPay={can("hr.payroll.adjust") && isDraft}
        onChanged={() => { fetchPeriod(); fetchPayrolls(); onPeriodChanged?.() }}
      />

      <SkippedPanel
        items={skipped}
        onDismiss={() => setSkipped([])}
        onDaysWorked={isDraft && perms.daysWorked && daily?.total > 0 ? () => setDaysOpen(true) : null}
      />

      <PayrollExclusionsPanel data={excl} ym={ym} canEdit={canExclude} onChanged={refresh} />
      <PayrollExcludeSheet target={exclTarget} ym={ym} onClose={() => setExclTarget(null)} onDone={refresh} />

      {error && <ErrorState message={error} onRetry={fetchPayrolls} />}

      {isPhone && hasRows && (
        <MobileControls
          columns={PAY_COLUMNS}
          sort={sort}
          onSort={setSort}
          filterCount={activeFilters.length}
          onOpenFilters={() => setFilterSheet(true)}
        />
      )}
      <ActiveFilterChips
        active={activeFilters}
        onClear={(key) => setFilter(key, null)}
        onClearAll={() => setFilters({})}
      />
      {isPhone && (
        <FilterSheet
          open={filterSheet}
          onClose={() => setFilterSheet(false)}
          columns={PAY_COLUMNS}
          filters={filters}
          onFilter={setFilter}
          options={filterOptions}
          shown={shownRows.length}
          onClearAll={() => setFilters({})}
          hasFilters={filtering}
        />
      )}

      {isPhone ? (
        <DataList
          items={shownRows}
          keyOf={(p) => p.id}
          title={(p) => p.employee_name}
          subtitle={(p) => (
            <>
              {toNum(p.shortfall_paid) > 0 && <ShortfallPaidChip record={p} className="mr-2" />}
              {toNum(netOf(p)) < 0 && <span className="mr-2 font-medium text-red-700 dark:text-red-300">สุทธิติดลบ</span>}
              {[p.branch_name || `รหัส ${p.user_id}`, p.days_worked != null && `รายวัน ${daysWorkedText(p)}`].filter(Boolean).join(" · ")}
              {p._skipped
                ? <span className="block text-gray-500 dark:text-gray-400">ไม่จ่ายเดือนนี้: {p._skipped}</span>
                : p._pending && <span className="block text-amber-700 dark:text-amber-300">ยังไม่สร้างเงินเดือน</span>}
              {notKeyed(p) && <span className="block text-amber-700 dark:text-amber-300">ยังไม่บันทึกหักภายนอก</span>}
            </>
          )}
          fields={[
            { label: "ประเภท", value: (p) => (isDailyRow(p) ? EMP_TYPE_DAILY : EMP_TYPE_REGULAR) },
            {
              label: "วันทำงาน", align: "right",
              value: (p) => (isDailyRow(p)
                ? <InlineDaysCell value={p.days_worked} name={p.employee_name || `รหัส ${p.user_id}`} editable={canEditDays} exit={exitOf(p)} onSave={(d) => saveDays(p, d)} />
                : "—"),
            },
            { label: "รายได้รวม", value: (p) => grossCell(p), align: "right" },
            { label: "รายการหัก", value: (p) => (ded(p) == null ? "—" : money(ded(p))), align: "right" },
            { label: "สุทธิ", value: (p) => money(netOf(p)), align: "right", emphasis: true, span: 2 },
          ]}
          onClick={(p) => (p._pending ? undefined : setDetail(p))}
          actions={canExclude ? rowActions : undefined}
          loading={loading}
          skeletonRows={4}
          emptyState={hasRows ? filteredEmpty : emptyState}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-gray-200/70 shadow-sm dark:bg-surface dark:ring-line dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">รายการเงินเดือนงวด {monthLabel}</caption>
              <thead>
                <tr>
                  {PAY_COLUMNS.map((c) => (
                    <HeaderCell
                      key={c.key}
                      col={c}
                      sort={sort}
                      onSort={(key, dir) => setSort(dir ? { key, dir } : null)}
                      filter={filters[c.key]}
                      onFilter={setFilter}
                      options={filterOptions[c.key]}
                    />
                  ))}
                  <th scope="col" className="w-28 border-b border-gray-200 bg-gray-50 px-4 py-3 dark:border-line-strong dark:bg-gray-900"><span className="sr-only">สลิป</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-line">
                {loading ? (
                  <SkeletonTableRows rows={6} cols={PAYROLL_COLS} />
                ) : tableRows.length === 0 ? (
                  <tr><td colSpan={PAYROLL_COLS} className="p-0">{emptyState}</td></tr>
                ) : shownRows.length === 0 ? (
                  <tr><td colSpan={PAYROLL_COLS} className="p-0">{filteredEmpty}</td></tr>
                ) : shownRows.map((p) => (
                  <tr key={p.id} className={cx("transition-colors duration-150 hover:bg-gray-50 dark:hover:bg-white/[.03]", p._skipped && "opacity-60")}>
                    <td className="px-3 py-2.5">
                      {p._pending ? (
                        <span className="block">
                          <span className="block font-medium text-gray-900 dark:text-gray-100">{p.employee_name || `รหัส ${p.user_id}`}</span>
                          {p._skipped
                            ? <span className="block text-xs text-gray-600 dark:text-gray-400">ไม่จ่ายเดือนนี้: {p._skipped}</span>
                            : <span className="block text-xs text-amber-700 dark:text-amber-300">ยังไม่สร้างเงินเดือน</span>}
                        </span>
                      ) : (
                      <button type="button" onClick={() => setDetail(p)} className={cx("group flex items-center gap-1 rounded text-left cursor-pointer", focusRingCls)}>
                        <span>
                          <span className="block font-medium text-gray-900 group-hover:text-indigo-700 dark:text-gray-100 dark:group-hover:text-indigo-300">{p.employee_name}<EstimatedChip record={p} className="ml-2 align-middle" /><ShortfallPaidChip record={p} className="ml-2 align-middle" /></span>
                          {(!p.branch_name || notKeyed(p)) && (
                            <span className="block text-xs text-gray-500 dark:text-gray-400">
                              {!p.branch_name && `รหัส ${p.user_id}`}
                              {notKeyed(p) && (
                                <span className="text-amber-700 dark:text-amber-300">{!p.branch_name ? " · " : ""}ยังไม่บันทึกหักภายนอก</span>
                              )}
                            </span>
                          )}
                        </span>
                        <ChevronRight aria-hidden="true" className="size-4 text-gray-400 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100" />
                      </button>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-gray-700 dark:text-gray-300">{p.branch_name || <span className="text-gray-400 dark:text-gray-500">—</span>}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-700 dark:text-gray-300">
                      {isDailyRow(p)
                        ? <Badge tone="info">{EMP_TYPE_DAILY}</Badge>
                        : EMP_TYPE_REGULAR}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-gray-700 dark:text-gray-300">
                      {isDailyRow(p)
                        ? <InlineDaysCell value={p.days_worked} name={p.employee_name || `รหัส ${p.user_id}`} editable={canEditDays} exit={exitOf(p)} onSave={(d) => saveDays(p, d)} />
                        : <span className="text-gray-400 dark:text-gray-500">—</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-gray-700 dark:text-gray-300">{grossCell(p)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-gray-700 dark:text-gray-300">{ded(p) == null ? "—" : money(ded(p))}</td>
                    <td className={cx("px-3 py-2.5 text-right font-semibold tabular-nums", toNum(netOf(p)) < 0 ? "text-red-700 dark:text-red-300" : "text-gray-900 dark:text-gray-100")}>{money(netOf(p))}</td>
                    <td className="px-4 py-2.5 text-right">
                      {rowActions(p)}
                      {perms.slip && !p._pending && (
                        <button
                          type="button"
                          onClick={() => downloadPayslip(p.id)}
                          disabled={downloading === p.id}
                          className={cx("rounded text-xs font-medium text-indigo-700 hover:underline cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 dark:text-indigo-300", focusRingCls)}
                        >
                          {downloading === p.id ? "กำลังโหลด…" : "สลิป PDF"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              {!loading && shownRows.length > 0 && (
                <tfoot>
                  <tr className="border-t border-gray-200 bg-gray-50 font-semibold dark:border-line-strong dark:bg-white/[.03]">
                    <th scope="row" colSpan={4} className="px-3 py-3 text-left text-gray-700 dark:text-gray-300">
                      รวม {shownRows.length.toLocaleString("th-TH")} คน{shownRows.some((r) => r._pending) && <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">(ยอดรวมนับค่าจ้างโดยประมาณ ≈ ของรายวันที่ยังไม่สร้างเงินเดือนด้วย · พนักงานประจำที่ยังไม่สร้างยังไม่นับ)</span>}
                      {filtering && <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">(ตามตัวกรอง)</span>}
                    </th>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-900 dark:text-gray-100">{money(sumWithEst(gross, true))}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-900 dark:text-gray-100">{money(sum(ded))}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-900 dark:text-gray-100">{money(sumWithEst(netOf, true))}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!a}
        title={a ? a.title(monthLabel) : ""}
        description={a?.description}
        confirmLabel={a?.confirmLabel}
        loadingLabel={a?.loadingLabel}
        tone={a?.tone ?? "primary"}
        loading={actionBusy}
        error={actionErr}
        onConfirm={runAction}
        onCancel={() => setAction(null)}
      />

      <GenerateSelectedSheet
        open={bulkOpen}
        monthLabel={monthLabel}
        ym={ym}
        rows={tableRows.filter((r) => r._pending && !r._skipped)}
        bulkAll={!people}
        onClose={() => setBulkOpen(false)}
        onDone={({ response, skipped: list, created }) => {
          const skip = list ? skippedFrom({ errors: list }) : skippedFrom(response)
          if (skip.length) toast.warning("สร้างเงินเดือนแล้ว", { description: `${monthLabel} · ข้าม ${skip.length} คน ดูรายชื่อใต้การ์ดงวด` })
          else toast.success("สร้างเงินเดือนแล้ว", { description: created != null ? `${monthLabel} · ${created} รายการ` : monthLabel })
          setSkipped(skip)
          // generate-bulk ตอบ excluded = คนที่ถูกนำออกจากงวด (ข้ามเดือนนี้/ไม่อยู่ในระบบ) — แจ้งให้รู้ว่าไม่ได้ถูกสร้าง
          const ex = response?.excluded
          const exN = Array.isArray(ex) ? ex.length : Number.isFinite(Number(ex)) ? Number(ex) : 0
          if (exN > 0) toast.info("มีคนที่ถูกนำออกจากงวด", { description: `${exN} คน — ไม่ได้สร้างเงินเดือนให้ (ดูรายชื่อใต้การ์ดงวด)` })
          refresh()
          onPeriodChanged?.()
        }}
      />
      <GenerateOneSheet open={genOpen} ym={ym} rows={loading ? [] : payrolls} onClose={() => setGenOpen(false)} onDone={refresh} />
      {perms.daysWorked && (
        <DaysWorkedSheet
          open={daysOpen}
          ym={ym}
          canEdit={perms.daysWorked}
          isDraft={isDraft}
          dailyWage={dailyWage}
          hasPayouts={payrolls.length > 0}
          onClose={() => setDaysOpen(false)}
          onSaved={(list) => (list.length ? summarizeDaily(list) : fetchDaily())}
        />
      )}
      <ReturnPeriodSheet period={returning} onClose={() => setReturning(null)} onDone={refresh} />
      <HRPayrollPayoutSheet
        payout={detail}
        isDraft={isDraft}
        periodLabel={periodLabel(period ?? { status })}
        onClose={() => setDetail(null)}
        onSaved={refresh}
        onDownload={downloadPayslip}
        downloading={detail != null && downloading === detail.id}
      />
    </div>
  )
}

// ─── Tab root ────────────────────────────────────────────────────────────────

export default function HRPayrollTab() {
  const { can } = useCan()
  const actor = periodPerms(can)
  const canAct = actor.checkAdmin || actor.checkAsst || actor.approve
  const canView = can("hr.payroll.month.view")
  const canTaxReserve = can("hr.payroll.monthOverride.view")
  const [params, setParams] = useSearchParams()
  const [filterMonth, setFilterMonth] = useState(MONTH_OPTIONS[0].value)
  const [reviewCount, setReviewCount] = useState(null)
  const [countTick, setCountTick] = useState(0)
  // ตัวเลขที่ยังไม่บันทึกในแผงหักภายนอก — ถามก่อนสลับเดือน/แท็บย่อย
  const externalGuard = useRef(null)
  const [pendingLeave, setPendingLeave] = useState(null)
  const guarded = (go) => {
    if (externalGuard.current?.dirty > 0) setPendingLeave({ go, count: externalGuard.current.dirty })
    else go()
  }

  // แท็บย่อย "รอตรวจสอบ/อนุมัติ" เฉพาะผู้ตรวจ/ผู้อนุมัติ — คนที่ไม่ได้สร้างเงินเดือนเริ่มที่แท็บนี้
  // (หัวหน้าฝ่ายบัญชีไม่มีแท็บนี้จึงเริ่มที่งวดประจำเดือน)
  const subs = [
    ...(canView ? [{ value: "month", label: "งวดประจำเดือน" }] : []),
    ...(canView ? [{ value: "external", label: "รายการหัก" }] : []),
    ...(canView ? [{ value: "income", label: "รายได้เพิ่ม" }] : []),
    ...(canView ? [{ value: "club", label: "เงินกู้ชมรม / โอนธนาคาร" }] : []),
    ...(canTaxReserve ? [{ value: "taxReserve", label: "ภาษี / เงินสะสม" }] : []),
    ...(canAct ? [{ value: "review", label: "รอตรวจสอบ/อนุมัติ", count: reviewCount || undefined }] : []),
  ]
  const fallback = canAct && !can("hr.payroll.generate") ? "review" : subs[0]?.value
  const raw = params.get("sub")
  const sub = subs.some((s) => s.value === raw) ? raw : fallback

  const setSubParam = (next) =>
    setParams((prev) => { const p = new URLSearchParams(prev); p.set("sub", String(next)); return p }, { replace: true, state: keepBackState() })
  const changeSub = (next) => guarded(() => setSubParam(next))

  // รอตรวจสอบ/อนุมัติ → งวดของเดือนนั้น = drill-down: Topbar "‹ รอตรวจสอบ/อนุมัติ" พากลับ
  const { drillParams } = useDrill()
  const openMonth = (year, month) => {
    setFilterMonth(`${year}-${String(month).padStart(2, "0")}`)
    drillParams((p) => { p.set("sub", "month"); return p }, "รอตรวจสอบ/อนุมัติ")
  }
  const openExternal = () => drillParams((p) => { p.set("sub", "external"); return p }, "งวดประจำเดือน")
  const openTaxReserve = () => drillParams((p) => { p.set("sub", "taxReserve"); return p }, "งวดประจำเดือน")

  const onCountChange = useCallback((n) => setReviewCount(n), [])
  const onPeriodChanged = useCallback(() => setCountTick((t) => t + 1), [])
  const { checkAdmin, checkAsst, approve } = actor

  // จำนวนงวดที่รอผู้ใช้คนนี้ของปีนี้ บนหัวแท็บย่อย (แผงรอตรวจสอบ/อนุมัติ อัปเดตต่อเองเมื่อลงมือ)
  useEffect(() => {
    if (!canAct) return
    let alive = true
    apiAuth(`/hr/payroll/periods?year=${now.getFullYear()}`)
      .then((d) => { if (alive) setReviewCount(periodList(d).filter((p) => periodActionOf(p, { checkAdmin, checkAsst, approve }).action).length) })
      .catch(() => {})
    return () => { alive = false }
  }, [canAct, checkAdmin, checkAsst, approve, countTick])

  const panel = sub === "review"
    ? <HRPayrollReviewPanel onOpenMonth={openMonth} onCountChange={onCountChange} />
    : sub === "taxReserve"
      ? (
        <HRPayrollTaxReservePanel
          filterMonth={filterMonth}
          ym={splitMonth(filterMonth)}
          monthOptions={MONTH_OPTIONS}
          onMonthChange={(v) => guarded(() => setFilterMonth(v))}
          onOpenMonth={() => setSubParam("month")}
          onChanged={onPeriodChanged}
        />
      )
    : sub === "club"
      ? (
        <HRPayrollClubPanel
          filterMonth={filterMonth}
          ym={splitMonth(filterMonth)}
          monthOptions={MONTH_OPTIONS}
          onMonthChange={(v) => guarded(() => setFilterMonth(v))}
        />
      )
    : sub === "external" || sub === "income"
      ? (
        <HRPayrollExternalPanel
          group={sub === "income" ? "income" : "deduct"}
          filterMonth={filterMonth}
          ym={splitMonth(filterMonth)}
          monthOptions={MONTH_OPTIONS}
          onMonthChange={(v) => guarded(() => setFilterMonth(v))}
          guardRef={externalGuard}
          guard={guarded}
          onOpenMonth={() => setSubParam("month")}
        />
      )
      : <PayrollMonthPanel filterMonth={filterMonth} setFilterMonth={setFilterMonth} onOpenExternal={openExternal} onOpenTaxReserve={canTaxReserve ? openTaxReserve : null} onPeriodChanged={onPeriodChanged} />

  return (
    <div className="space-y-5">
      {subs.length > 1 && <Tabs items={subs} value={sub} onChange={changeSub} ariaLabel="จ่ายเงินเดือน" idBase={ID_BASE} />}
      {subs.length > 1 ? (
        <div role="tabpanel" id={panelId(ID_BASE, sub)} aria-labelledby={tabId(ID_BASE, sub)} tabIndex={0}
          className="rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40">
          {panel}
        </div>
      ) : panel}
      <ConfirmDialog
        open={!!pendingLeave}
        title="ทิ้งตัวเลขที่ยังไม่บันทึก?"
        description={`รายการที่แก้ไว้ ${pendingLeave?.count ?? 0} คนยังไม่ได้บันทึก ถ้าออกตอนนี้ตัวเลขที่พิมพ์จะหายไป`}
        confirmLabel="ทิ้งแล้วออก"
        cancelLabel="กลับไปบันทึก"
        tone="danger"
        onConfirm={() => {
          externalGuard.current?.discard()
          pendingLeave?.go()
          setPendingLeave(null)
        }}
        onCancel={() => setPendingLeave(null)}
      />
    </div>
  )
}
