// src/pages/hr/tabs/HRPayrollExternalPanel.jsx
// ─────────────────────────────────────────────────────────────────────────────
// บันทึกรายการรายเดือนจากเอกสาร — แท็บย่อย ?sub=external
//   GET /hr/payroll/external/{y}/{m}   [{ employee_id, employee_name, branch_name, keyed, slf, coop, club_loan, other, other_note, total,
//         #118: work_guarantee, bonus, add_other, add_other_note, extra_leave_system, extra_leave_override, extra_leave_note, extra_leave, additions_total
//         #119: imported_only (ไฟล์นำเข้าเติมยอดแล้ว HR ยังไม่ได้บันทึก — backend นับว่ายังไม่บันทึก) }]
//   PUT /hr/payroll/external/{y}/{m}   { entries: [...] } → ตอบรายการเดียวกับ GET
//     รูปร่าง entry ต่างกันตามรุ่น backend — ตัดสินที่ lib/payrollExternal.js จุดเดียว (externalCaps / externalEntry)
//     ทำได้เฉพาะงวดร่าง (อื่น ๆ 409) · ยอดสุทธิของคนนั้นเปลี่ยนทันที · คำนวณใหม่ทั้งงวดไม่ล้างยอดที่บันทึกแล้ว
//     ทุกคนต้อง keyed ก่อนส่งตรวจสอบ (external_missing บนการ์ดงวดโหลดใหม่เมื่อกลับไปแท็บงวด)
//   GET /hr/payroll/coop/{y}/{m}  (#119) ใครมียอดสหกรณ์จากไฟล์ — บันทึกยอดต่างจากไฟล์ = ส่วนแยกถูกลบ
//   403 (ผช.ผจก./หัวหน้าฝ่ายบัญชี ก่อนการตรวจขั้นแรก) → แจ้งข้อความ backend แบบไม่ใช่ error · 404 = backend ยังไม่ deploy
//
//   backend #118: คอลัมน์แบ่งเป็น 3 ชุด (รายการหัก / รายได้เพิ่ม / งดจ่ายวันลา) — บันทึกครั้งเดียวรวมทุกชุด
//   ตัวเลขที่พิมพ์ค้าง: สลับเดือน/แท็บย่อยถาม ConfirmDialog (guardRef → HRPayrollTab). ปิดแท็บเบราว์เซอร์ → beforeunload.
//   ออกจากหน้าทางอื่น (เมนู, ปุ่มย้อนกลับ) ดักไม่ได้เพราะแอปใช้ BrowserRouter ไม่ใช่ data router
//   → เก็บเฉพาะช่องที่แก้ไว้ในหน่วยความจำ (ไม่ลง storage) แล้วกู้คืนพร้อมแจ้งเมื่อกลับมา (externalRestore)
// ─────────────────────────────────────────────────────────────────────────────
import { focusAtStart } from "../../../lib/gridNav"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Info } from "lucide-react"
import { apiAuth } from "../../../lib/api"
import { getUser } from "../../../lib/auth"
import { useCan } from "../../../lib/permissions"
import { useIsPhone } from "../../../hooks/useMediaQuery"
import { fmtPayMonth, money, moneyFromCents, periodLabel } from "../../../lib/payroll"
import {
  FIELD_VIEW, amountCents, effectiveLeaveCents, externalCaps, externalDraftFrom, externalEntry, externalErrors, externalFormFrom,
  externalHasSaved, externalIsBlank, externalIsDirty, externalRestore, externalTotals, savedCents,
} from "../../../lib/payrollExternal"
import {
  cardCls, cellInput, cx, baseField, fieldDisabled, labelCls, neutralBtnCls, segmentedCls, segmentedItemActiveCls, segmentedItemCls,
} from "../../../lib/styles"
import SelectDropdown from "../../../components/SelectDropdown"
import { Badge, ConfirmDialog, EmptyState, ErrorState, SkeletonCard, StickyActionBar, revealFirstInvalid, toast } from "../../../components/ui"
import StatusMsg from "../../../components/hr/StatusMsg"
import HRPayrollInternalPanel from "./HRPayrollInternalPanel"
import BranchFilter from "../../../components/hr/BranchFilter"
import { useBranchFilter } from "../../../components/hr/useBranchFilter"
import { NameHeaderCell } from "../../../components/hr/nameFilter"
import { useNameFilter } from "../../../components/hr/useNameFilter"

const rowsOf = (d) => (Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [])
const nameOf = (r) => r.employee_name || `รหัส ${r.employee_id}`
const NOTE_MAX = 200

const denseAmountCls = cx(cellInput, "!py-1.5")
const denseNoteCls = cx(cellInput, "!py-1.5 !text-left")
const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm min-h-11 md:pointer-fine:min-h-0")
const errorCls = "mt-1 block text-xs font-medium text-red-600 dark:text-red-400"
const invalidCls = "!border-red-500 dark:!border-red-400"
const smallBtnCls = cx(neutralBtnCls, "!h-11 !rounded-lg !px-3 !text-xs md:pointer-fine:!h-8")
const mutedCls = "text-xs text-gray-500 dark:text-gray-400"

/** ร่างที่ยังไม่บันทึกของแต่ละผู้ใช้+เดือน — อยู่ในหน่วยความจำเท่านั้น หายเมื่อรีเฟรช (ซึ่งมี beforeunload เตือนแล้ว) */
const drafts = new Map()

const CLUB_HINT = "เงินกู้ชมรมบันทึกไว้เรียกเก็บหลังจ่ายเงินเดือน ไม่หักในสลิป และไม่รวมในยอดรายการหัก"

// รายการหักภายนอกแต่ละตัว — เลือกดู/แก้ทีละรายการได้ (ตารางเดียวต่อรายการ) หรือ "ทุกรายการ" ที่แสดงครบทุกคอลัมน์
const ITEM_VIEWS = [
  { value: "slf", label: "กยศ." },
  { value: "coop", label: "สหกรณ์ออมทรัพย์" },
  { value: "work_guarantee", label: "ค้ำประกันการทำงาน" },
  { value: "other", label: "อื่นๆ (หัก)", hint: "ใส่ยอดแล้วต้องระบุรายละเอียดด้วย" },
  { value: "club_loan", label: "เงินกู้ชมรม", hint: CLUB_HINT },
]

/** แท็บ "รายการหักภายนอก": ทุกรายการ → รายการหักทีละตัว → งดจ่ายวันลา */
const DEDUCT_VIEWS = [
  { value: "deduct", label: "ทุกรายการ", hint: CLUB_HINT },
  ...ITEM_VIEWS,
  { value: "leave", label: "งดจ่ายวันลา", hint: "เว้นว่าง = ใช้ยอดที่ระบบคิด · ใส่ 0 = เดือนนี้ไม่งดจ่าย" },
]

/** แท็บ "รายได้เพิ่ม" (แยกออกมาเป็นแท็บบนสุดของจ่ายเงินเดือน) */
const INCOME_VIEW = { value: "income", label: "รายได้เพิ่ม", hint: "โบนัสจ่ายปีละครั้ง กรอกเฉพาะเดือนที่จ่าย ไม่ยกไปเดือนถัดไป" }

const ALL_VIEWS = [...DEDUCT_VIEWS, INCOME_VIEW]
const ITEM_KEYS = new Set(ITEM_VIEWS.map((v) => v.value))

/** ช่องหนึ่งอยู่ในมุมมองไหนบ้าง — รายการหักอยู่ทั้ง "ทุกรายการ" และมุมมองของรายการตัวเอง */
function viewsOfField(key) {
  const base = FIELD_VIEW[key]
  if (base !== "deduct") return [base]
  const item = key === "other_note" ? "other" : key
  return ITEM_KEYS.has(item) ? ["deduct", item] : ["deduct"]
}

// ─── ผังคอลัมน์ ──────────────────────────────────────────────────────────────
//   type: amount (ช่องตัวเลข) · note (รายละเอียดของ owner) · total (ยอดรวมแถว) · system/effective/reset (งดจ่ายวันลา)

const amount = (key, label, short = label, extra) => ({ id: key, type: "amount", key, label, short, w: 11, ...extra })

function layoutFor(view, caps) {
  if (view === "income") {
    return [
      amount("bonus", "โบนัส"),
      amount("add_other", "อื่นๆ (รายได้)"),
      { id: "add_other_note", type: "note", key: "add_other_note", owner: "add_other", ownerLabel: "อื่นๆ (รายได้)", label: "รายละเอียดรายได้อื่นๆ", short: "รายละเอียด", w: 24 },
      { id: "total", type: "total", sumKey: "additions", label: "รวมรายได้เพิ่ม", short: "รวมรายได้เพิ่ม", w: 12 },
    ]
  }
  if (view === "leave") {
    return [
      { id: "system", type: "system", label: "ระบบคิดได้", short: "ระบบคิดได้", w: 12 },
      amount("extra_leave_override", "กำหนดเอง", "กำหนดเอง", { placeholder: "ใช้ระบบ", w: 12 }),
      { id: "extra_leave_note", type: "note", key: "extra_leave_note", owner: "extra_leave_override", label: "หมายเหตุงดจ่ายวันลา", short: "หมายเหตุ", w: 22 },
      { id: "effective", type: "effective", label: "ยอดงดจ่ายเดือนนี้", short: "ยอดงดจ่าย", w: 12 },
      { id: "reset", type: "reset", label: "ใช้ค่าระบบ", short: "", w: 11 },
    ]
  }
  const monthly = !!caps.monthly
  if (monthly && ITEM_KEYS.has(view)) {
    // ตารางแก้ไขของรายการเดียว: ชื่อ + ช่องยอด (+ รายละเอียดของ "อื่นๆ")
    const item = ITEM_VIEWS.find((v) => v.value === view)
    const col = amount(view, item.label, item.label, { w: 16, ...(view === "club_loan" ? { sub: "เรียกเก็บหลังจ่ายเงินเดือน" } : {}) })
    if (view !== "other") return [col]
    return [col, { id: "other_note", type: "note", key: "other_note", owner: "other", ownerLabel: "อื่นๆ", label: "รายละเอียดอื่นๆ", short: "รายละเอียด", w: 34 }]
  }
  const note = { id: "other_note", type: "note", key: "other_note", owner: "other", ownerLabel: "อื่นๆ", label: "รายละเอียดอื่นๆ", short: "รายละเอียด", w: 18 }
  const total = { id: "total", type: "total", sumKey: "deduct", label: monthly ? "รวมรายการหัก" : "รวม", short: monthly ? "รวมหัก" : "รวม", w: 12 }
  if (!monthly) {
    return [
      amount("slf", "กยศ."),
      amount("coop", "เงินนำส่งสหกรณ์ออมทรัพย์", "สหกรณ์ออมทรัพย์", { w: 12 }),
      amount("club_loan", "เงินกู้ชมรมเจ้าหน้าที่", "ชมรมเจ้าหน้าที่", { w: 12 }),
      amount("other", "อื่นๆ"),
      note,
      total,
    ]
  }
  return [
    amount("slf", "กยศ.", "กยศ.", { w: 10 }),
    amount("coop", "เงินนำส่งสหกรณ์ออมทรัพย์", "สหกรณ์ออมทรัพย์", { w: 13 }),
    amount("work_guarantee", "เงินค้ำประกันการทำงาน", "ค้ำประกันการทำงาน", { w: 12 }),
    amount("other", "อื่นๆ (หัก)", "อื่นๆ", { w: 10 }),
    { ...note, w: 15 },
    total,
    // อยู่หลังยอดรวม เพราะไม่ถูกหักและไม่นับรวม
    amount("club_loan", "เงินกู้ชมรม (เรียกเก็บหลังจ่ายเงินเดือน)", "เงินกู้ชมรม", { sub: "เรียกเก็บหลังจ่ายเงินเดือน", w: 13 }),
  ]
}

const noteIsOn = (col, value) =>
  col.owner === "extra_leave_override" ? String(value.extra_leave_override ?? "").trim() !== "" : amountCents(value[col.owner]) > 0

const notePlaceholder = (col, on) => {
  if (col.owner === "extra_leave_override") return on ? "เหตุผล (ถ้ามี)" : "—"
  return on ? "ระบุรายละเอียด" : "—"
}

/** ยอดรวมของแถว/กลุ่มที่แสดงในคอลัมน์ — "—" เมื่อยังไม่มีอะไรเลย */
function rowFigure(col, row, value, caps) {
  if (col.type === "system") return money(row.extra_leave_system)
  if (col.type === "effective") {
    const c = effectiveLeaveCents(row, value)
    return Number.isNaN(c) ? "—" : moneyFromCents(c)
  }
  if (externalIsBlank(value, caps) && !externalHasSaved(row)) return "—"
  return moneyFromCents(externalTotals([[row, value]], caps)[col.sumKey])
}

/** ค่าอ่านอย่างเดียวของช่องหนึ่ง */
function readText(col, row, value) {
  if (col.key === "extra_leave_override") return row.extra_leave_override == null ? "ใช้ระบบ" : money(row.extra_leave_override)
  if (col.type === "note") return value[col.key] || "—"
  return externalHasSaved(row) ? money(row[col.key]) : "—"
}

/** สรุปยอดของชุดอื่นที่ไม่ได้เปิดอยู่ — ให้ HR เห็นก่อนยืนยันว่าคนนี้มีอะไรอีก */
function otherViewsText(view, row, value, caps) {
  if (!caps.monthly) return ""
  const t = externalTotals([[row, value]], caps)
  return [
    view !== "deduct" && t.deduct > 0 && `หัก ${moneyFromCents(t.deduct)}`,
    view !== "income" && t.additions > 0 && `รายได้เพิ่ม ${moneyFromCents(t.additions)}`,
    view !== "leave" && t.leave > 0 && `งดจ่ายวันลา ${moneyFromCents(t.leave)}`,
  ].filter(Boolean).join(" · ")
}

/** ป้ายใต้ช่องสหกรณ์: ยอดมาจากไฟล์ สกอ. หรือกำลังจะทับยอดจากไฟล์ */
function CoopSource({ part, value }) {
  if (!part) return null
  const typed = amountCents(value)
  if (Number.isNaN(typed)) return null
  if (typed === savedCents(part.total)) return <span className={cx("mt-1 block", mutedCls)}>จากไฟล์ สกอ.</span>
  return (
    <span className="mt-1 block text-xs text-amber-800 dark:text-amber-200">
      ไฟล์ {money(part.total)} · บันทึกแล้วรายการแยกถูกลบ
    </span>
  )
}

// ─── ช่องกรอก ────────────────────────────────────────────────────────────────

function CellInput({ row, col, index, label, value, err, className, disabled, readOnly, numeric, onCell, onNav, register, placeholder }) {
  const id = `ext-${row.employee_id}-${col}`
  return (
    <>
      <input
        ref={(el) => register(`${index}:${col}`, el)}
        id={id}
        type="text"
        inputMode={numeric ? "decimal" : "text"}
        enterKeyHint="next"
        autoComplete="off"
        maxLength={numeric ? undefined : NOTE_MAX}
        value={value ?? ""}
        disabled={disabled}
        readOnly={readOnly}
        placeholder={placeholder}
        onChange={(e) => onCell(row.employee_id, col, e.target.value)}
        onKeyDown={(e) => onNav(e, index, col)}
        aria-label={label ? `${label} ของ ${nameOf(row)}` : undefined}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `${id}-err` : undefined}
        className={cx(className, numeric && "tabular-nums", disabled && fieldDisabled, err && invalidCls)}
      />
      {err && <span id={`${id}-err`} className={errorCls}>{err}</span>}
    </>
  )
}

function KeyedBadge({ row }) {
  if (row.keyed) return <Badge tone="success">บันทึกแล้ว</Badge>
  if (row.imported_only) return <Badge tone="info">นำเข้าแล้ว — รอตรวจ</Badge>
  return <Badge tone="pending">ยังไม่บันทึก</Badge>
}

/** คนที่นำเข้าแล้วรอตรวจและยังไม่ได้แก้อะไร → ยืนยันได้เลยโดยไม่แก้ (แก้แล้วใช้ปุ่มบันทึกด้านล่าง) */
function ConfirmImported({ row, dirty, busy, confirming, onConfirm, className }) {
  if (!row.imported_only || row.keyed || dirty) return null
  return (
    <button
      type="button"
      data-confirm={row.employee_id}
      disabled={busy}
      onClick={() => onConfirm(row)}
      aria-label={`ยืนยันยอดที่นำเข้าของ ${nameOf(row)}`}
      className={cx(smallBtnCls, className)}
    >
      {confirming ? "กำลังยืนยัน…" : "ยืนยันยอดนี้"}
    </button>
  )
}

const ResetLeave = ({ row, value, disabled, onCell }) =>
  String(value.extra_leave_override ?? "").trim() === "" ? null : (
    <button
      type="button"
      disabled={disabled}
      onClick={() => { onCell(row.employee_id, "extra_leave_override", ""); onCell(row.employee_id, "extra_leave_note", "") }}
      aria-label={`ใช้ค่าระบบสำหรับงดจ่ายวันลาของ ${nameOf(row)}`}
      className={smallBtnCls}
    >
      ใช้ค่าระบบ
    </button>
  )

// ─── Desktop: หนึ่งแถว ────────────────────────────────────────────────────────

const DesktopRow = memo(function DesktopRow({
  row, value, errs, index, view, layout, caps, coopPart, editable, readOnly, dirty, confirming, onCell, onNav, onConfirm, register,
}) {
  const shared = { row, index, readOnly, onCell, onNav, register }
  const others = otherViewsText(view, row, value, caps)
  return (
    <tr className={cx("divide-x divide-gray-200 dark:divide-line", dirty && "bg-indigo-50/50 dark:bg-indigo-500/[.06]")}>
      <th scope="row" className="px-3 py-2 text-left align-top font-normal">
        <span className="block break-words font-medium text-gray-900 dark:text-gray-100">{nameOf(row)}</span>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <KeyedBadge row={row} />
          {editable && <ConfirmImported row={row} dirty={dirty} busy={readOnly} confirming={confirming} onConfirm={onConfirm} />}
        </span>
        {others && <span className={cx("mt-1 block tabular-nums", mutedCls)}>{others}</span>}
      </th>
      <td className="px-2 py-2 align-top text-gray-700 dark:text-gray-300"><span className="inline-block break-words py-1.5">{row.branch_name || "—"}</span></td>
      {layout.map((col) => {
        if (col.type === "note") {
          const on = noteIsOn(col, value)
          return (
            <td key={col.id} className="px-2 py-2 align-top">
              {editable ? (
                <CellInput {...shared} col={col.key} label={col.label} value={value[col.key]} err={errs?.[col.key]} className={denseNoteCls} disabled={!on} placeholder={notePlaceholder(col, on)} />
              ) : (
                <span className="inline-block break-words py-1.5 text-gray-700 dark:text-gray-300">{readText(col, row, value)}</span>
              )}
            </td>
          )
        }
        if (col.type === "amount") {
          return (
            <td key={col.id} className={cx("px-2 py-2 text-right align-top", col.sub && "bg-gray-50/70 dark:bg-white/[.02]")}>
              {editable ? (
                <CellInput {...shared} col={col.key} numeric label={col.label} value={value[col.key]} err={errs?.[col.key]} className={denseAmountCls} placeholder={col.placeholder ?? "—"} />
              ) : (
                <span className="inline-block py-1.5 tabular-nums text-gray-700 dark:text-gray-300">{readText(col, row, value)}</span>
              )}
              {col.key === "coop" && <CoopSource part={coopPart} value={value.coop} />}
            </td>
          )
        }
        if (col.type === "reset") {
          return (
            <td key={col.id} className="px-2 py-2 text-right align-top">
              {editable && <ResetLeave row={row} value={value} disabled={readOnly} onCell={onCell} />}
            </td>
          )
        }
        return (
          <td key={col.id} className="px-2 py-2 text-right align-top last:pr-3">
            <span className={cx("inline-block py-1.5 tabular-nums", col.type === "system" ? "text-gray-600 dark:text-gray-400" : "font-semibold text-gray-900 dark:text-gray-100")}>
              {rowFigure(col, row, value, caps)}
            </span>
          </td>
        )
      })}
    </tr>
  )
})

// ─── Phone: หนึ่งการ์ด ────────────────────────────────────────────────────────

const PhoneCard = memo(function PhoneCard({
  row, value, errs, index, view, layout, caps, coopPart, editable, readOnly, dirty, confirming, onCell, onNav, onConfirm, register,
}) {
  const shared = { row, index, readOnly, onCell, onNav, register }
  const others = otherViewsText(view, row, value, caps)
  const inputs = layout.filter((c) => c.type === "amount" || c.type === "note")
  const figures = layout.filter((c) => c.type === "total" || c.type === "system" || c.type === "effective")
  const hasReset = layout.some((c) => c.type === "reset")
  return (
    <li className={cx(cardCls, "p-4", dirty && "!bg-indigo-50/60 dark:!bg-indigo-500/[.08]")}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <p className="break-words font-medium text-gray-900 dark:text-gray-100">{nameOf(row)}</p>
          {row.branch_name && <p className={mutedCls}>{row.branch_name}</p>}
        </div>
        <KeyedBadge row={row} />
      </div>
      {others && <p className={cx("mt-1 tabular-nums", mutedCls)}>{others}</p>}
      {editable ? (
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3">
          {inputs.map((col) => {
            const isNote = col.type === "note"
            const on = isNote && noteIsOn(col, value)
            const wide = isNote || !!col.sub
            return (
              <div key={col.id} className={cx("flex min-w-0 flex-col justify-end", wide && "col-span-2")}>
                <label htmlFor={`ext-${row.employee_id}-${col.key}`} className={cx(labelCls, "!mb-1 !text-xs")}>{col.label}</label>
                <CellInput
                  {...shared}
                  col={col.key}
                  numeric={!isNote}
                  value={value[col.key]}
                  err={errs?.[col.key]}
                  className={cx(fieldCls, !isNote && "text-right")}
                  disabled={isNote && !on}
                  placeholder={isNote ? (on ? notePlaceholder(col, on) : col.owner === "extra_leave_override" ? "กำหนดยอดเองก่อน" : `ใส่ยอด ${col.ownerLabel} ก่อน`) : col.placeholder ?? "—"}
                />
                {col.key === "coop" && <CoopSource part={coopPart} value={value.coop} />}
              </div>
            )
          })}
        </div>
      ) : (
        <dl className="mt-2 divide-y divide-gray-100 text-sm dark:divide-line">
          {inputs.filter((c) => c.type === "amount" || value[c.key]).map((col) => (
            <div key={col.id} className="flex items-baseline justify-between gap-4 py-1.5">
              <dt className="min-w-0 break-words text-gray-600 dark:text-gray-400">{col.label}</dt>
              <dd className={cx("tabular-nums text-gray-900 dark:text-gray-100", col.type === "note" ? "min-w-0 break-words text-right" : "shrink-0")}>
                {readText(col, row, value)}
                {col.key === "coop" && <CoopSource part={coopPart} value={value.coop} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {figures.length > 0 && (
        <dl className="mt-3 space-y-1 border-t border-gray-100 pt-2 text-sm dark:border-line">
          {figures.map((col) => (
            <div key={col.id} className="flex items-baseline justify-between gap-4">
              <dt className="text-gray-600 dark:text-gray-400">{col.label}</dt>
              <dd className={cx("tabular-nums text-gray-900 dark:text-gray-100", col.type !== "system" && "font-semibold")}>{rowFigure(col, row, value, caps)}</dd>
            </div>
          ))}
        </dl>
      )}
      {editable && (
        <div className="mt-3 flex flex-wrap justify-end gap-2 empty:hidden">
          {hasReset && <ResetLeave row={row} value={value} disabled={readOnly} onCell={onCell} />}
          <ConfirmImported row={row} dirty={dirty} busy={readOnly} confirming={confirming} onConfirm={onConfirm} />
        </div>
      )}
    </li>
  )
})

// ─── หนึ่งเดือน ───────────────────────────────────────────────────────────────

function ExternalMonth({ ym, guardRef, onOpenMonth, group }) {
  const isIncome = group === "income"
  const what = isIncome ? "รายได้เพิ่ม" : "รายการหักภายนอก"
  const { can } = useCan()
  const isPhone = useIsPhone()
  const canKey = can("hr.payroll.generate")
  const label = fmtPayMonth(ym.year, ym.month, { long: true })
  const draftKey = `${getUser()?.id ?? ""}:${ym.year}-${ym.month}`

  const [rows, setRows] = useState([])
  const [form, setForm] = useState({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [unsupported, setUnsupported] = useState(false)
  const [forbidden, setForbidden] = useState("")
  const [period, setPeriod] = useState(null)
  const [periodState, setPeriodState] = useState("loading") // loading | ready | error
  const [periodError, setPeriodError] = useState("")
  const [errors, setErrors] = useState({})
  const [msg, setMsg] = useState(null)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(null) // employee_id ที่กำลังยืนยันยอดนำเข้า
  const [restored, setRestored] = useState({ restored: 0, stale: 0 })
  const [query, setQuery] = useState("")
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [viewState, setView] = useState("deduct")
  const [coopById, setCoopById] = useState(() => new Map())
  const rootRef = useRef(null)
  const cells = useRef(new Map())
  const focusConfirm = useRef(null)

  const caps = useMemo(() => externalCaps(rows), [rows])
  const view = isIncome ? "income" : caps.monthly ? viewState : "deduct"
  const layout = useMemo(() => layoutFor(view, caps), [view, caps])

  const applyRows = useCallback((list, draft, { announce = true } = {}) => {
    const result = externalRestore(list, draft, externalCaps(list))
    setRows(list)
    setForm(result.form)
    setErrors({})
    setRestored({ restored: announce ? result.restored : 0, stale: result.stale })
  }, [])

  const load = useCallback(() => {
    setLoading(true)
    setLoadError("")
    apiAuth(`/hr/payroll/external/${ym.year}/${ym.month}`)
      .then((d) => applyRows(rowsOf(d), drafts.get(draftKey)))
      .catch((e) => {
        if (e.status === 404) setUnsupported(true)
        else if (e.status === 403) setForbidden(e.message || "ยังดูงวดนี้ไม่ได้")
        else setLoadError(e.message || `โหลด${what}ไม่สำเร็จ`)
      })
      .finally(() => setLoading(false))
  }, [ym.year, ym.month, draftKey, applyRows, what])

  // silent = โหลดสถานะซ้ำหลังบันทึก — ไม่สลับตารางเป็นอ่านอย่างเดียวชั่วครู่ (โฟกัสไม่หลุด)
  const fetchPeriod = useCallback(({ silent = false } = {}) => {
    if (!silent) setPeriodState("loading")
    apiAuth(`/hr/payroll/periods/${ym.year}/${ym.month}`)
      .then((d) => { setPeriod(d && typeof d === "object" ? d : null); setPeriodState("ready") })
      .catch((e) => {
        setPeriod(null)
        if (e.status === 404) setPeriodState("ready") // ยังไม่มีงวด = ร่าง
        else if (e.status === 403) { setForbidden(e.message || "ยังดูงวดนี้ไม่ได้"); setPeriodState("ready") }
        else { setPeriodError(e.message || "โหลดสถานะงวดไม่สำเร็จ"); setPeriodState("error") }
      })
  }, [ym.year, ym.month])

  useEffect(() => { load(); fetchPeriod() }, [load, fetchPeriod])

  // ป้าย "จากไฟล์ สกอ." — มีเฉพาะ backend #119 · โหลดไม่สำเร็จ = ไม่แสดงป้าย (ไม่ขวางการกรอก)
  const coopReq = useRef(0)
  const fetchCoop = useCallback(() => {
    const req = ++coopReq.current
    apiAuth(`/hr/payroll/coop/${ym.year}/${ym.month}`)
      .then((d) => { if (req === coopReq.current) setCoopById(new Map(rowsOf(d).map((r) => [r.employee_id, r]))) })
      .catch(() => { if (req === coopReq.current) setCoopById(new Map()) })
  }, [ym.year, ym.month])
  useEffect(() => { if (caps.partial) fetchCoop() }, [caps.partial, fetchCoop])

  const status = periodState === "ready" ? (period?.status ?? "draft") : null
  const editable = canKey && status === "draft" && !forbidden

  const dirtyRows = useMemo(
    () => (editable ? rows.filter((r) => externalIsDirty(r, form[r.employee_id], caps)) : []),
    [editable, rows, form, caps],
  )
  const dirtyCount = dirtyRows.length
  const dirtyIds = useMemo(() => new Set(dirtyRows.map((r) => r.employee_id)), [dirtyRows])
  /** จำนวนคนที่มีช่องแก้ค้างในแต่ละชุดคอลัมน์ */
  const dirtyByView = useMemo(() => {
    const count = Object.fromEntries(ALL_VIEWS.map((v) => [v.value, 0]))
    for (const edits of Object.values(externalDraftFrom(dirtyRows, form, caps))) {
      for (const v of new Set(Object.keys(edits).flatMap(viewsOfField))) count[v] += 1
    }
    return count
  }, [dirtyRows, form, caps])

  // เก็บร่างทุกครั้งที่พิมพ์ — โหลดไม่สำเร็จ/ยังไม่รู้สถานะงวด ห้ามแตะร่างที่มีอยู่
  useEffect(() => {
    if (loading || loadError || unsupported || forbidden || periodState !== "ready") return
    if (dirtyCount === 0) { drafts.delete(draftKey); return }
    drafts.set(draftKey, externalDraftFrom(dirtyRows, form, caps))
  }, [loading, loadError, unsupported, forbidden, periodState, dirtyRows, dirtyCount, draftKey, form, caps])

  const discard = useCallback(() => {
    drafts.delete(draftKey)
    setForm(Object.fromEntries(rows.map((r) => [r.employee_id, externalFormFrom(r, caps)])))
    setErrors({})
    setRestored({ restored: 0, stale: 0 })
    setMsg(null)
  }, [draftKey, rows, caps])

  // ให้ HRPayrollTab ถามก่อนสลับเดือน/แท็บย่อย
  useEffect(() => {
    if (!guardRef) return undefined
    guardRef.current = { dirty: dirtyCount, discard }
    return () => { guardRef.current = null }
  }, [guardRef, dirtyCount, discard])

  useEffect(() => {
    if (dirtyCount === 0) return undefined
    const warn = (e) => { e.preventDefault(); e.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirtyCount])

  const onCell = useCallback((id, key, value) => {
    setForm((p) => ({ ...p, [id]: { ...p[id], [key]: value } }))
    setMsg(null)
    setErrors((e) => {
      const had = e[id]
      const noteKey = key === "other" ? "other_note" : key === "add_other" ? "add_other_note" : null
      if (!had || !(had[key] || (noteKey && had[noteKey]))) return e
      const next = { ...e }
      const rest = { ...had }
      delete rest[key]
      if (noteKey) delete rest[noteKey]
      if (Object.keys(rest).length) next[id] = rest
      else delete next[id]
      return next
    })
  }, [])

  const register = useCallback((key, el) => {
    if (el) cells.current.set(key, el)
    else cells.current.delete(key)
  }, [])

  // Enter / ลูกศรขึ้น-ลง = ไปช่องเดียวกันของคนถัดไป (ข้ามช่องรายละเอียดที่ปิดอยู่) — กรอกจากเอกสารได้โดยไม่ใช้เมาส์
  const onNav = useCallback((e, index, col) => {
    if (e.nativeEvent.isComposing) return
    const step = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
    if (!step) return
    e.preventDefault()
    for (let i = index + step; ; i += step) {
      const el = cells.current.get(`${i}:${col}`)
      if (!el) return
      if (!el.disabled) { focusAtStart(el); return }
    }
  }, [])

  // ─── จัดกลุ่ม ───
  const displayForm = useCallback((r) => (editable ? form[r.employee_id] : externalFormFrom(r, caps)), [editable, form, caps])

  const q = query.trim().toLowerCase()
  const bf = useBranchFilter(rows)
  const isVisible = useCallback(
    (r) => (!onlyMissing || !r.keyed) && bf.matches(r) && (!q || nameOf(r).toLowerCase().includes(q) || String(r.employee_id).includes(q)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onlyMissing, q, bf.branch],
  )

  // ตัวกรอง/เรียงชื่อจากหัวคอลัมน์ "เจ้าหน้าที่" (ใช้ร่วมกันทุกตารางสาขา) — กรอง/เรียงภายในแต่ละสาขา
  const nameNf = useNameFilter(rows, { get: (r) => `${nameOf(r)} ${r.employee_id ?? ""}`, label: "เจ้าหน้าที่" })
  const nameIds = useMemo(() => new Set(nameNf.rows.map((r) => r.employee_id)), [nameNf.rows])

  // รวมยอดทุกคนในสาขาเสมอ — ตัวกรองซ่อนแถว แต่ไม่เปลี่ยนยอดรวม
  const groups = useMemo(() => {
    const byBranch = new Map()
    for (const r of rows) {
      const name = r.branch_name || "ไม่ระบุสาขา"
      if (!byBranch.has(name)) byBranch.set(name, [])
      byBranch.get(name).push(r)
    }
    const shown = new Map()
    for (const r of nameNf.rows) {
      if (!isVisible(r)) continue
      const name = r.branch_name || "ไม่ระบุสาขา"
      if (!shown.has(name)) shown.set(name, [])
      shown.get(name).push(r)
    }
    let index = 0
    return [...byBranch].map(([name, all]) => {
      const visible = (shown.get(name) ?? []).map((row) => ({ row, index: index++ }))
      return { name, all, visible, totals: externalTotals(all.map((r) => [r, displayForm(r)]), caps) }
    })
  }, [rows, nameNf.rows, isVisible, displayForm, caps])

  const grand = useMemo(() => externalTotals(rows.map((r) => [r, displayForm(r)]), caps), [rows, displayForm, caps])
  const keyedCount = rows.filter((r) => r.keyed).length
  const importedCount = rows.filter((r) => r.imported_only && !r.keyed).length
  const hiddenDirty = dirtyRows.filter((r) => !isVisible(r) || !nameIds.has(r.employee_id)).length
  const visibleCount = groups.reduce((n, g) => n + g.visible.length, 0)

  const blankRows = useCallback(
    (list) => (editable ? list.filter((r) => !externalHasSaved(r) && externalIsBlank(form[r.employee_id], caps)) : []),
    [editable, form, caps],
  )
  const blankTotal = blankRows(rows).length

  const fillZero = (list) => {
    setForm((p) => {
      const next = { ...p }
      for (const r of list) {
        next[r.employee_id] = {
          ...p[r.employee_id], slf: "0", coop: "0", club_loan: "0", other: "0", other_note: "",
          ...(caps.monthly ? { work_guarantee: "0", bonus: "0", add_other: "0", add_other_note: "" } : {}),
        }
      }
      return next
    })
    setMsg(null)
  }

  const put = (entries) => apiAuth(`/hr/payroll/external/${ym.year}/${ym.month}`, { method: "PUT", body: { entries } })

  /** หลังบันทึก: ใช้รายการที่ตอบกลับ แล้ววางช่องที่ยังแก้ค้างของคนอื่นกลับ */
  const afterPut = (res, keep) => {
    if (Object.keys(keep).length) drafts.set(draftKey, keep)
    else drafts.delete(draftKey)
    const list = rowsOf(res)
    if (list.length) applyRows(list, keep, { announce: false })
    else load()
    fetchPeriod({ silent: true })
    if (caps.partial) fetchCoop()
  }

  const save = async () => {
    const errs = {}
    const entries = []
    for (const r of dirtyRows) {
      const f = form[r.employee_id]
      const e = externalErrors(f, caps)
      if (Object.keys(e).length) errs[r.employee_id] = e
      else entries.push(externalEntry(r, f, caps))
    }
    setErrors(errs)
    const badCount = Object.keys(errs).length
    if (badCount) {
      setQuery("")
      setOnlyMissing(false)
      nameNf.setFilter(null)
      const badViews = new Set(Object.values(errs).flatMap((e) => Object.keys(e).flatMap(viewsOfField)))
      const mine = isIncome ? [INCOME_VIEW] : DEDUCT_VIEWS
      const target = badViews.has(view) ? view : mine.find((v) => badViews.has(v.value))?.value
      if (target) {
        setView(target)
        setMsg({ tone: "warning", text: `ตรวจช่องที่มีข้อความสีแดงก่อนบันทึก (${badCount} คน)` })
        revealFirstInvalid(rootRef)
      } else {
        // ช่องผิดอยู่อีกแท็บ (ร่างที่กู้คืนมาจากการออกจากหน้าไปก่อน)
        setMsg({ tone: "warning", text: `มีช่องใน${isIncome ? "แท็บรายการหักภายนอก" : "แท็บรายได้เพิ่ม"}ที่กรอกไม่ถูกต้อง (${badCount} คน) — ไปแก้ที่แท็บนั้นก่อนบันทึก` })
      }
      return
    }
    if (entries.length === 0) return
    setSaving(true)
    setMsg(null)
    try {
      afterPut(await put(entries), {})
      toast.success(`บันทึก ${entries.length} คนแล้ว`, { description: `งวด ${label} · ยอดสุทธิของคนที่แก้ปรับตามแล้ว` })
    } catch (err) {
      setMsg({ tone: "error", text: err.message || "บันทึกไม่สำเร็จ" })
      if (err.status === 409) fetchPeriod()
    } finally {
      setSaving(false)
    }
  }

  // ยืนยันยอดที่นำเข้า: { employee_id } อย่างเดียว = เก็บยอดเดิมและนับว่าบันทึกแล้ว (backend #119)
  const confirmImported = async (row) => {
    if (!caps.partial) return
    const keep = externalDraftFrom(dirtyRows, form, caps)
    delete keep[row.employee_id]
    const ordered = groups.flatMap((g) => g.visible.map((v) => v.row))
    const at = ordered.findIndex((r) => r.employee_id === row.employee_id)
    const nextRow = [...ordered.slice(at + 1), ...ordered.slice(0, at)].find((r) => r.imported_only && !r.keyed && !dirtyIds.has(r.employee_id))
    setConfirming(row.employee_id)
    setMsg(null)
    try {
      const res = await put([{ employee_id: row.employee_id }])
      focusConfirm.current = nextRow?.employee_id ?? null
      afterPut(res, keep)
      toast.success("ยืนยันยอดที่นำเข้าแล้ว", { description: nameOf(row) })
    } catch (err) {
      setMsg({ tone: "error", text: `${nameOf(row)}: ${err.message || "ยืนยันไม่สำเร็จ"}` })
      toast.error("ยืนยันยอดไม่สำเร็จ", { description: err.message || undefined })
      if (err.status === 409) fetchPeriod()
    } finally {
      setConfirming(null)
    }
  }
  // memo ของแถว: ต้องส่ง callback ตัวเดิมเสมอ
  const confirmRef = useRef(confirmImported)
  useEffect(() => { confirmRef.current = confirmImported })
  const onConfirm = useCallback((row) => confirmRef.current(row), [])

  // ยืนยันเสร็จ → โฟกัสปุ่มของคนถัดไปที่รอตรวจ (ไล่ยืนยันด้วยคีย์บอร์ดได้)
  useEffect(() => {
    if (focusConfirm.current == null || confirming != null || periodState !== "ready") return
    rootRef.current?.querySelector(`[data-confirm="${focusConfirm.current}"]`)?.focus()
    focusConfirm.current = null
  }, [rows, confirming, periodState])

  // ─── สถานะที่ไม่มีตาราง ───
  if (unsupported) {
    return <EmptyState title="ยังไม่เปิดใช้" description={`ระบบเบื้องหลังยังไม่รองรับการบันทึก${what} ติดต่อผู้ดูแลระบบ`} />
  }
  if (forbidden) return <EmptyState title="ยังดูงวดนี้ไม่ได้" description={forbidden} />
  if (loadError) return <ErrorState message={loadError} onRetry={load} />
  if (loading) return <div className="space-y-3"><SkeletonCard /><SkeletonCard /></div>
  if (rows.length === 0) {
    return (
      <EmptyState
        title="สร้างเงินเดือนก่อน"
        description={`งวด ${label} ยังไม่มีรายการเงินเดือน — ${what}บันทึกได้เมื่อสร้างเงินเดือนของเดือนนี้แล้ว`}
        action={canKey && onOpenMonth ? <button type="button" onClick={onOpenMonth} className={neutralBtnCls}>ไปงวดประจำเดือน</button> : undefined}
      />
    )
  }
  if (isIncome && !caps.monthly) {
    return <EmptyState title="ยังไม่เปิดใช้" description="ระบบเบื้องหลังยังไม่รองรับการบันทึกรายได้เพิ่ม ติดต่อผู้ดูแลระบบ" />
  }

  const notice = periodState === "ready" && !editable
    ? (status === "draft"
      ? `ดูได้อย่างเดียว — ฝ่ายบุคคลเป็นผู้บันทึก${what}`
      : `งวด ${label} อยู่ในขั้น "${periodLabel(period)}" — ดูได้อย่างเดียว`)
    : null

  const busy = saving || confirming != null
  const rowProps = { view, layout, caps, editable, readOnly: busy, onCell, onNav, onConfirm, register }
  const propsFor = (row, index) => ({
    row, index, value: displayForm(row), errs: errors[row.employee_id], dirty: dirtyIds.has(row.employee_id),
    confirming: confirming === row.employee_id, coopPart: coopById.get(row.employee_id), ...rowProps,
  })
  const nameWidth = 22
  const branchWidth = 12
  const weight = layout.reduce((s, c) => s + c.w, 0)
  const footFigure = (col, totals) => {
    if (col.type === "amount") return col.key === "extra_leave_override" ? "" : moneyFromCents(totals[col.key])
    if (col.type === "total") return moneyFromCents(totals[col.sumKey])
    if (col.type === "system") return moneyFromCents(totals.leaveSystem)
    if (col.type === "effective") return moneyFromCents(totals.leave)
    return ""
  }
  const groupSumKey = view === "income" ? "additions" : view === "leave" ? "leave" : ITEM_KEYS.has(view) ? view : "deduct"
  const viewLabel = ALL_VIEWS.find((v) => v.value === view)?.label
  const viewHint = ALL_VIEWS.find((v) => v.value === view)?.hint
  const grandItems = isIncome
    ? [
      { label: "โบนัส", value: grand.bonus },
      { label: "อื่นๆ (รายได้)", value: grand.add_other },
      { label: "รวมรายได้เพิ่ม", value: grand.additions, strong: true },
    ]
    : caps.monthly
    ? [
      { label: "กยศ.", value: grand.slf },
      { label: "สหกรณ์ออมทรัพย์", value: grand.coop },
      { label: "ค้ำประกันการทำงาน", value: grand.work_guarantee },
      { label: "อื่นๆ (หัก)", value: grand.other },
      { label: "รวมรายการหัก", value: grand.deduct, strong: true },
      { label: "งดจ่ายวันลา", value: grand.leave },
      { label: "เงินกู้ชมรม (เรียกเก็บหลังจ่าย)", value: grand.club_loan },
    ]
    : [
      { label: "กยศ.", value: grand.slf },
      { label: "สหกรณ์ออมทรัพย์", value: grand.coop },
      { label: "ชมรมเจ้าหน้าที่", value: grand.club_loan },
      { label: "อื่นๆ", value: grand.other },
      { label: "รวมรายการหักภายนอก", value: grand.deduct, strong: true },
    ]

  return (
    <div ref={rootRef} className="space-y-4">
      {periodState === "error" && <ErrorState message={periodError} onRetry={fetchPeriod} />}

      {notice && (
        <p className="flex items-start gap-1.5 text-sm text-gray-600 dark:text-gray-400">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </p>
      )}

      {restored.restored > 0 && editable && (
        <StatusMsg msg={{ tone: "warning", text: `กู้คืนยอดที่พิมพ์ค้างไว้ ${restored.restored} คน — ยังไม่ได้บันทึก` }} />
      )}
      {restored.stale > 0 && editable && (
        <StatusMsg msg={{ tone: "warning", text: `ยอดในระบบของ ${restored.stale} คนเปลี่ยนไปแล้ว จึงใช้ยอดล่าสุดแทนตัวเลขที่พิมพ์ค้างไว้ — ตรวจอีกครั้ง` }} />
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-sm text-gray-600 dark:text-gray-400" aria-live="polite">
          บันทึกแล้ว <span className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{keyedCount}</span> จาก{" "}
          <span className="tabular-nums">{rows.length}</span> คน
          {importedCount > 0 && <> · นำเข้าแล้วรอตรวจ <span className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{importedCount}</span> คน</>}
        </p>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="ค้นหาชื่อหรือรหัสเจ้าหน้าที่"
          placeholder="ค้นหาชื่อหรือรหัส"
          className={cx(fieldCls, "!w-full sm:!w-56")}
        />
        <BranchFilter bf={bf} />
        <button
          type="button"
          aria-pressed={onlyMissing}
          onClick={() => setOnlyMissing((v) => !v)}
          className={cx(neutralBtnCls, onlyMissing && "!border-indigo-400 !text-indigo-700 !ring-indigo-500 dark:!border-indigo-400 dark:!text-indigo-200 dark:!ring-indigo-400")}
        >
          เฉพาะยังไม่บันทึก
        </button>
        {blankTotal > 0 && (
          <button type="button" disabled={busy} onClick={() => fillZero(blankRows(rows))} className={cx(neutralBtnCls, "sm:ml-auto")}>
            ใส่ 0 ให้ {blankTotal} คนที่ยังว่าง
          </button>
        )}
      </div>

      {isIncome && <p className={mutedCls}>{viewHint}</p>}

      {caps.monthly && !isIncome && (
        <div className="space-y-1.5">
          <div role="group" aria-label="เลือกตารางแก้ไข" className={cx(segmentedCls, "max-w-full flex-wrap sm:!w-auto")}>
            {DEDUCT_VIEWS.map((v) => (
              <button
                key={v.value}
                type="button"
                aria-pressed={view === v.value}
                onClick={() => setView(v.value)}
                className={cx(segmentedItemCls, "whitespace-nowrap", view === v.value && segmentedItemActiveCls)}
              >
                {v.label}
                {dirtyByView[v.value] > 0 && (
                  <span className="ml-1.5 tabular-nums text-indigo-700 dark:text-indigo-300">
                    <span aria-hidden="true">({dirtyByView[v.value]})</span>
                    <span className="sr-only">แก้ค้าง {dirtyByView[v.value]} คน</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          {viewHint && <p className={mutedCls}>{viewHint}</p>}
        </div>
      )}

      {visibleCount === 0 && (
        <EmptyState
          title="ไม่พบรายชื่อตามตัวกรอง"
          description="ยอดที่พิมพ์ค้างไว้ยังอยู่ — ล้างตัวกรองเพื่อดูรายชื่อทั้งหมด"
          action={<button type="button" onClick={() => { setQuery(""); setOnlyMissing(false); bf.setBranch(""); nameNf.setFilter(null) }} className={neutralBtnCls}>ล้างตัวกรอง</button>}
        />
      )}

      {groups.filter((g) => g.visible.length > 0).map((g) => {
        const blanks = blankRows(g.all)
        const heading = (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {g.name} <span className="font-normal tabular-nums text-gray-500 dark:text-gray-400">({g.all.length})</span>
            </h3>
            {blanks.length > 0 && groups.length > 1 && (
              <button type="button" disabled={busy} onClick={() => fillZero(blanks)} className="min-h-touch rounded text-sm font-medium text-indigo-700 hover:underline cursor-pointer md:pointer-fine:min-h-0 dark:text-indigo-300">
                ใส่ 0 ให้ {blanks.length} คนที่ยังว่างในสาขานี้
              </button>
            )}
          </div>
        )

        if (isPhone) {
          return (
            <section key={g.name} aria-label={g.name} className="space-y-2">
              {heading}
              <ul className="space-y-3">
                {g.visible.map(({ row, index }) => <PhoneCard key={row.employee_id} {...propsFor(row, index)} />)}
              </ul>
              <p className="flex items-baseline justify-between gap-4 px-4 text-sm">
                <span className="min-w-0 break-words text-gray-600 dark:text-gray-400">รวม {g.name}</span>
                <span className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{moneyFromCents(g.totals[groupSumKey])}</span>
              </p>
            </section>
          )
        }

        return (
          <section key={g.name} aria-label={g.name} className={cardCls}>
            <div className="sticky top-(--topbar-h) z-10 rounded-t-2xl border-b border-gray-100 bg-white dark:border-line dark:bg-surface">
              {heading}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[62rem] table-fixed text-sm">
                <caption className="sr-only">{caps.monthly ? viewLabel : "รายการหักภายนอก"} {g.name} งวด {label}</caption>
                <colgroup>
                  <col style={{ width: `${nameWidth}%` }} />
                  <col style={{ width: `${branchWidth}%` }} />
                  {layout.map((c) => <col key={c.id} style={{ width: `${((100 - nameWidth - branchWidth) * c.w) / weight}%` }} />)}
                </colgroup>
                <thead>
                  <tr className="divide-x divide-gray-200 dark:divide-line border-b border-gray-100 bg-gray-50 dark:border-line dark:bg-white/[.03]">
                    <NameHeaderCell nf={nameNf} label="เจ้าหน้าที่" />
                    <th scope="col" className="px-2 py-2.5 text-left align-bottom text-xs font-semibold text-gray-600 dark:text-gray-400">สาขา</th>
                    {layout.map((c) => (
                      <th key={c.id} scope="col" className={cx("px-2 py-2.5 align-bottom text-xs font-semibold text-gray-600 last:pr-3 dark:text-gray-400", c.type === "note" ? "text-left" : "text-right")}>
                        {c.short || <span className="sr-only">{c.label}</span>}
                        {c.sub && <span className="block font-normal">{c.sub}</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-line">
                  {g.visible.map(({ row, index }) => <DesktopRow key={row.employee_id} {...propsFor(row, index)} />)}
                </tbody>
                <tfoot>
                  <tr className="divide-x divide-gray-200 dark:divide-line border-t border-gray-200 bg-gray-50 font-semibold dark:border-line-strong dark:bg-white/[.03]">
                    <th scope="row" className="px-3 py-2.5 text-left text-gray-700 dark:text-gray-300">รวม {g.all.length} คน</th>
                    <td />
                    {layout.map((c) => (
                      <td key={c.id} className="px-2 py-2.5 text-right tabular-nums text-gray-900 last:pr-3 dark:text-gray-100">{footFigure(c, g.totals)}</td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )
      })}

      <section aria-label="รวมทุกสาขา" className={cx(cardCls, "p-4")}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">รวมทุกสาขา <span className="font-normal tabular-nums text-gray-500 dark:text-gray-400">({rows.length} คน)</span></h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:flex sm:flex-wrap sm:justify-between">
          {grandItems.map((it) => (
            <div key={it.label} className={cx(it.strong && "col-span-2 sm:col-auto")}>
              <dt className="text-xs text-gray-500 dark:text-gray-400">{it.label}</dt>
              <dd className={cx("tabular-nums text-gray-900 dark:text-gray-100", it.strong && "font-semibold")}>{moneyFromCents(it.value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {editable && (
        <StickyActionBar
          className="md:sticky md:bottom-3 md:z-20 md:rounded-2xl md:bg-white md:px-4 md:py-3 md:shadow-md md:ring-1 md:ring-gray-200/70 md:dark:bg-raised md:dark:shadow-none md:dark:ring-line"
          summary={
            <div className="space-y-1">
              <p className="text-sm text-gray-600 dark:text-gray-400" aria-live="polite">
                {dirtyCount ? `แก้ไข ${dirtyCount} คน ยังไม่บันทึก` : "ยังไม่มีการแก้ไข"}
                {hiddenDirty > 0 && ` (${hiddenDirty} คนถูกตัวกรองซ่อนอยู่)`}
              </p>
              {msg && <StatusMsg msg={msg} />}
            </div>
          }
          secondary={dirtyCount ? { label: "คืนค่าเดิม", onClick: () => setConfirmReset(true), disabled: busy } : undefined}
          primary={{ label: saving ? "กำลังบันทึก…" : caps.monthly ? "บันทึกรายการ" : "บันทึก" + what, onClick: save, disabled: dirtyCount === 0 || busy, loading: saving }}
        />
      )}

      <ConfirmDialog
        open={confirmReset}
        title="คืนค่าเดิม"
        description={`ยอดที่พิมพ์ของ ${dirtyCount} คนจะหายไปและกู้คืนไม่ได้`}
        confirmLabel="คืนค่าเดิม"
        cancelLabel="กลับไปแก้ต่อ"
        tone="danger"
        onConfirm={() => { discard(); setConfirmReset(false) }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  )
}

/**
 * filterMonth ใช้ร่วมกับแท็บงวดประจำเดือน — onMonthChange ผ่านด่าน ConfirmDialog ของ HRPayrollTab
 * guardRef.current = { dirty, discard } ให้ HRPayrollTab ถามก่อนออกจากแท็บนี้
 */
const KINDS = [
  { value: "all", label: "ทั้งหมด" },
  { value: "out", label: "รายการหักภายนอก" },
  { value: "in", label: "รายการหักภายใน" },
]

export default function HRPayrollExternalPanel({ filterMonth, ym, monthOptions, onMonthChange, guardRef, onOpenMonth, group = "deduct", guard }) {
  const [kind, setKind] = useState("out")
  const showKinds = group !== "income"
  const current = showKinds ? kind : "out"
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-44">
          <SelectDropdown value={filterMonth} onChange={onMonthChange} options={monthOptions} placeholder="เลือกเดือน" />
        </div>
        {showKinds && (
          <div role="group" aria-label="ประเภทรายการหัก" className={cx(segmentedCls, "max-w-full flex-wrap sm:!w-auto")}>
            {KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                aria-pressed={kind === k.value}
                onClick={() => (k.value === kind ? undefined : guard ? guard(() => setKind(k.value)) : setKind(k.value))}
                className={cx(segmentedItemCls, "whitespace-nowrap", kind === k.value && segmentedItemActiveCls)}
              >
                {k.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* key: เปลี่ยนเดือน = เริ่ม state ใหม่หมด ไม่มีทางที่ตัวเลขเดือนหนึ่งจะค้างไปอีกเดือน */}
      {current === "out"
        ? <ExternalMonth key={`${filterMonth}:${group}`} ym={ym} guardRef={guardRef} onOpenMonth={onOpenMonth} group={group} />
        : <HRPayrollInternalPanel key={`${filterMonth}:${current}`} ym={ym} kind={current} guardRef={guardRef} onOpenMonth={onOpenMonth} />}
    </div>
  )
}
