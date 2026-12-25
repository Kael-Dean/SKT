// src/pages/Documents.jsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { apiAuth, apiDownload } from "../../lib/api"   // helper แนบ token + BASE URL
import { cx, cardCls, baseField, labelCls, helpTextCls, errorTextCls, secondaryBtnCls } from "../../lib/styles"
import ExcelDownloadButton from "../../components/ExcelDownloadButton"
import AllTimeToggle from "../../components/AllTimeToggle"
import { ALL_TIME_START, allTimeEnd, cropYearStartIso, firstOfMonthIso, todayIso } from "../../lib/allTime"
import { can } from "../../lib/permissions"
import { checkDocumentReports } from "../../lib/functionCatalogue"
import ComboBox from "../../components/ComboBox"
import BranchLockNote from "../../components/BranchLockNote"
import useBranchLock, { scopedBranchId } from "../../hooks/useBranchLock"
import { toast } from "../../components/ui"
import { closeDocWindow, prepareDocWindow, saveBlob, showBlob } from "../../lib/files"
import DateInput from "../../components/ThaiDateField"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import PageTitle from "../../components/PageTitle"
import { canGoBack, useDrill } from "../../lib/drill"
import SelectDropdown from "../../components/SelectDropdown"
import { STATUS, STATUS_LABEL } from "../../lib/approval"
import { SPEC_API, SPECIES_LABEL_KEY, mapIdLabel, speciesUrl } from "../../lib/riceSpec"
import PurchaseTotalPanel from "../../components/reports/PurchaseTotalPanel"
import { useHrBusinesses } from "../../lib/hrBusinesses"

/** ---------- Utils ---------- */

const safeQS = () => {
  try {
    if (typeof window === "undefined") return new URLSearchParams()
    return new URLSearchParams(window.location.search)
  } catch {
    return new URLSearchParams()
  }
}

const pickQS = (qs, keys) => {
  for (const k of keys) {
    const v = qs.get(k)
    if (v !== null && v !== undefined && String(v).trim() !== "") return String(v)
  }
  return ""
}

const toggleCsvId = (csv, id) => {
  const raw = String(csv || "")
  const tokens = raw
    .split(/[,\s]+/)
    .map((x) => x.trim())
    .filter(Boolean)

  const s = String(id)
  const has = tokens.includes(s)
  const next = has ? tokens.filter((x) => x !== s) : [...tokens, s]

  // unique + stable
  const uniq = Array.from(new Set(next))
  return uniq.join(",")
}

const parseCsvInts = (csv) => {
  const raw = String(csv || "")
  const out = []
  for (const token of raw.split(/[,\s]+/)) {
    const t = token.trim()
    if (!t) continue
    // รับเฉพาะเลขจำนวนเต็ม
    if (!/^\d+$/.test(t)) continue
    out.push(Number(t))
  }
  // unique
  return Array.from(new Set(out))
}

/**
 * แปลง error จาก apiDownload/apiAuth → ข้อความที่บอกสาเหตุจริง
 * ช่วยแยกว่าติดที่ backend (404 ยังไม่เปิด route), สิทธิ์ (403), เซสชัน (401)
 * หรือพารามิเตอร์ (422) แทน alert generic
 */
const reportErrorMessage = (err) => {
  const status = Number(err?.status) || 0

  // ข้อความจาก backend ที่เป็นภาษาไทยอยู่แล้ว แสดงต่อได้ (ภาษาอังกฤษ/โค้ดดิบ ไม่แสดง)
  const raw = String(err?.message || "")
  const thaiDetail = /[฀-๿]/.test(raw) ? raw.slice(0, 200) : ""

  // 404 ที่มี detail จริง (เช่น "ไม่มีรายการซื้อ/ขายในช่วงวันที่นี้", "Business Plan 3 not found")
  // แสดงตามนั้น — ใช้ข้อความกลางเฉพาะ 404 ดิบของ FastAPI ("Not Found") — api-handoff §6
  if (status === 404) {
    const detail = typeof err?.data?.detail === "string" ? err.data.detail.trim() : raw.trim()
    if (detail && detail.toLowerCase() !== "not found") return detail.slice(0, 200)
    return "รายงานนี้ยังไม่พร้อมใช้งาน"
  }
  // 403 รายงาน: backend ส่งเหตุผลมาใน detail (เช่น "ท่านดูรายงานได้เฉพาะสาขาที่ท่านดูแล") — แสดงตามนั้น (PR 41 §4)
  if (status === 403) {
    const detail = typeof err?.data?.detail === "string" ? err.data.detail.trim() : raw.trim()
    if (detail && detail.toLowerCase() !== "forbidden" && !/^HTTP \d+$/.test(detail)) return detail.slice(0, 200)
    return "บัญชีนี้ไม่มีสิทธิ์เปิดรายงานนี้ ติดต่อผู้ดูแลระบบถ้าต้องใช้"
  }
  if (status === 401)
    return "หมดเวลาใช้งาน เข้าสู่ระบบใหม่แล้วลองอีกครั้ง"

  if (status === 400 || status === 422) {
    const detail = typeof err?.data?.detail === "string" ? err.data.detail.trim() : ""
    return thaiDetail || detail.slice(0, 200) || "ข้อมูลที่เลือกไม่ถูกต้อง ตรวจแล้วลองใหม่"
  }

  return thaiDetail || "ดึงรายงานไม่สำเร็จ ลองใหม่อีกครั้ง"
}

/** ---------- Icons ---------- */
const PrinterIcon = ({ className = "", size = 20 }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M6 9V2h12v7H6zm2-5v3h8V4H8z" />
    <path d="M6 19h12v3H6v-3zm2 1v1h8v-1H8z" />
    <path d="M6 14H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3h-1v-3H6v3zm13-5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" />
  </svg>
)

/** ---------- Styles ---------- */

/** ---------- DateInput ---------- */
// ช่องวันที่ไทย (วัน เดือน พ.ศ.) ตัวกลาง — API เหมือน input เดิม (handoff F25)


/** ---------- MemberSearchBox (ค้นหาสมาชิก/ลูกค้า → asso_id) ---------- */
const personLabel = (r) => {
  const name = [r?.first_name, r?.last_name].filter(Boolean).join(" ").trim()
  const company = String(r?.company_name || r?.companyName || "").trim()
  if (name) return name
  if (company) return company
  if (r?.member_id) return `สมาชิก ${r.member_id}`
  return "ไม่ทราบชื่อ"
}

/** Selected record shown in the trigger: not one of the search results. */
const CURRENT_MEMBER = "__current__"

const memberOption = (r, pickKey = "asso_id") => {
  const ok = r && r[pickKey] !== null && r[pickKey] !== undefined && String(r[pickKey]).trim() !== ""
  const sub = (r?.type === "company"
    ? ["บริษัท", r?.tax_id ? `เลขภาษี ${r.tax_id}` : ""]
    : [
        r?.type === "member" ? `สมาชิก${r?.member_id ? ` ${r.member_id}` : ""}` : "ลูกค้า",
        r?.citizen_id ? `บัตร ${r.citizen_id}` : "",
      ])
    .filter(Boolean)
    .join(" · ")
  return {
    value: `${r?.type ?? "person"}:${r?.asso_id ?? r?.member_id ?? r?.citizen_id ?? personLabel(r)}`,
    label: personLabel(r),
    subLabel: ok ? sub : `${sub} · เลือกไม่ได้ ${pickKey === "member_id" ? "ไม่มีเลขสมาชิก" : "ข้อมูลรายนี้ไม่ครบ"}`,
    disabled: !ok,
    rec: r,
  }
}

/**
 * ดรอปดาวค้นหาสมาชิก/ลูกค้า → asso_id ใช้ ComboBox ตัวมาตรฐาน ค้นที่ server
 * (/order/customers/search เหมือนหน้าซื้อ). พิมพ์อย่างน้อย 2 ตัวอักษรจึงเริ่มค้น
 * includeCompanies = ช่อง "คู่ค้า": เปิดมาเห็นรายชื่อบริษัททันที พิมพ์แล้วค้นทั้งบริษัทและสมาชิก
 */
function MemberSearchBox({
  valueLabel = "",
  error = false,
  onPick,
  onClear,
  includeCompanies = false,
  inputId,
  ariaLabel,
  placeholder = "เลือกสมาชิก",
  searchPlaceholder = "พิมพ์ชื่อ / รหัสสมาชิก / เลขบัตร",
  emptyText = "ไม่พบสมาชิกที่ตรงกับคำค้น",
  pickKey = "asso_id", // ค่าที่ต้องมีจึงเลือกได้ (P10 ใช้ member_id)
}) {
  const [q, setQ] = useState("")
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const epochRef = useRef(0)

  // debounce + ค้นหา
  useEffect(() => {
    const term = q.trim()
    const my = ++epochRef.current
    const companiesOnly = includeCompanies && term.length < 2
    if (term.length < 2 && !companiesOnly) {
      setResults([])
      setLoading(false)
      setFailed(false)
      return
    }
    setLoading(true)
    const t = setTimeout(async () => {
      const qs = encodeURIComponent(companiesOnly ? "" : term)
      const settled = await Promise.allSettled([
        ...(companiesOnly ? [] : [apiAuth(`/order/customers/search?q=${qs}`)]),
        ...(includeCompanies ? [apiAuth(`/order/companies/search?q=${qs}`)] : []),
      ])
      if (my !== epochRef.current) return
      const arr = settled.flatMap((s) => (s.status === "fulfilled" && Array.isArray(s.value) ? s.value : []))
      setResults(arr)
      // ค้นไม่สำเร็จแล้วไม่มีผล ห้ามขึ้น "ไม่พบ" — ผู้ใช้จะเข้าใจผิดว่าไม่มีข้อมูล
      setFailed(arr.length === 0 && settled.some((s) => s.status === "rejected"))
      setLoading(false)
    }, term ? 300 : 0)
    return () => clearTimeout(t)
  }, [q, includeCompanies])

  const options = useMemo(() => {
    const list = results.map((r) => memberOption(r, pickKey))
    return valueLabel && !q.trim() ? [{ value: CURRENT_MEMBER, label: valueLabel }, ...list] : list
  }, [results, valueLabel, q, pickKey])

  const needsMoreChars = !includeCompanies && q.trim().length < 2

  return (
    <ComboBox
      id={inputId}
      ariaLabel={ariaLabel}
      options={options}
      value={valueLabel ? CURRENT_MEMBER : ""}
      onChange={(_, opt) => { if (opt?.rec) onPick?.(opt.rec) }}
      onClear={onClear}
      placeholder={placeholder}
      searchable
      remoteSearch
      searching={loading}
      searchFailed={failed}
      onQueryChange={setQ}
      searchPlaceholder={searchPlaceholder}
      emptyText={needsMoreChars ? "พิมพ์อย่างน้อย 2 ตัวอักษรเพื่อค้นหา" : emptyText}
      error={error}
      panelMaxW={1200}
      title={ariaLabel ?? placeholder}
    />
  )
}

/** ---------- รายการรายงาน ---------- */
// รายการ legacy (/docs/reports/*.pdf, /share/reports/*.pdf, /report/*-excel) ไม่มี endpoint ใน backend
// แล้ว — ลบออก และพาลิงก์ ?report=<คีย์เดิม> ไปรายงานที่ใช้แทน (api-handoff §8–10)
const LEGACY_REPORT_KEYS = {
  "buy-by-day": "phase1-p06", "share-buy-by-day": "phase1-p06",
  "by-price": "phase1-p04", "share-by-price": "phase1-p04",
  "sell-by-day": "phase1-p02", "share-sell-by-day": "phase1-p02",
  "rice-summary": "phase1-p19", "share-rice-summary": "phase1-p19",
  "collection-report": "phase1-p08", "share-collection-report": "phase1-p08",
  "daily-report": "phase1-p13", "share-daily-report": "phase1-p13",
  "control-report": "phase1-p07", "share-control-report": "phase1-p07",
  "branch-summary": "phase1-p12", "share-branch-summary": "phase1-p12",
  "share-member-signup": "phase1-p14", "member-signup": "phase1-p14",
  "share-member-history": "phase1-p10", "member-history": "phase1-p10",
  purchaseGrouped: "phase1-p21", salesDaily: "phase1-p24", purchasesDaily: "phase1-p25",
  registerPurchase: "phase1-p22", branchRx: "phase1-p20", riceSummary: "phase1-p23",
}

// -----------------------------
// PDF (Plan) - “รายงานแผนดำเนินงานประจำปี” (01 - 18)
// แมพเข้ากับ Backend (report_router.py) ซึ่งบังคับใช้ `plan_id` และบางเส้นทางใช้ `branch_id`
// -----------------------------
const PLAN_REPORTS = [
  { key: "plan-01", title: "รูปแบบที่ 01 - เป้าหมายการขาย (รวมกลุ่ม)", endpoint: "/repgen/report/sale-goal", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-02", title: "รูปแบบที่ 02 - เป้าหมายการขายรายสาขา", endpoint: "/repgen/report/branch-sale-goal", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-03", title: "รูปแบบที่ 03 - ค่าใช้จ่ายธุรกิจ", endpoint: "/repgen/report/business-costs", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-04", title: "รูปแบบที่ 04 - รายได้ธุรกิจ", endpoint: "/repgen/report/business-earnings", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-05", title: "รูปแบบที่ 05 - ค่าใช้จ่ายเสริมต่อหน่วย", endpoint: "/repgen/report/unit-aux-cost", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-06", title: "รูปแบบที่ 06 - ต้นทุนซื้อต่อหน่วย", endpoint: "/repgen/report/unit-purchase-cost", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-07", title: "รูปแบบที่ 07 - สรุปการเงินรายสาขา", endpoint: "/repgen/report/branch-financial-summary", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-08", title: "รูปแบบที่ 08 - เป้าหมายการขายทั้งองค์กร (รวมสินค้า)", endpoint: "/repgen/report/org-salegoal", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-09", title: "รูปแบบที่ 09 - ต้นทุนซื้อทั้งองค์กร", endpoint: "/repgen/report/org-purchase-cost", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-10", title: "รูปแบบที่ 10 - เป้าหมายการขายทั้งองค์กร แยกสินค้า", endpoint: "/repgen/report/org-salegoal-product", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-11", title: "รูปแบบที่ 11 - ค่าใช้จ่ายธุรกิจทั้งองค์กร", endpoint: "/repgen/report/org-business-costs", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-12", title: "รูปแบบที่ 12 - รายได้ธุรกิจทั้งองค์กร", endpoint: "/repgen/report/org-business-earnings", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-13", title: "รูปแบบที่ 13 - ค่าใช้จ่ายเสริมทั้งองค์กร", endpoint: "/repgen/report/org-aux-costs", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-14", title: "รูปแบบที่ 14 - สรุปการซื้อทั้งองค์กร", endpoint: "/repgen/report/org-purchase-summary", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-15", title: "รูปแบบที่ 15 - กำไรทั้งองค์กร แยกกลุ่ม", endpoint: "/repgen/report/org-profit-by-group", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-16", title: "รูปแบบที่ 16 - สรุปการเงินทั้งองค์กร", endpoint: "/repgen/report/org-financial-summary", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId"] },
  { key: "plan-17", title: "รูปแบบที่ 17 - ค่าใช้จ่ายรายเดือน", endpoint: "/repgen/report/monthly-costs", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
  { key: "plan-18", title: "รูปแบบที่ 18 - รายได้และค่าใช้จ่ายเสริมรายเดือน", endpoint: "/repgen/report/monthly-earnings-aux", type: "pdf", xlsx: true, badge: "PLAN", require: ["planId", "branchId"] },
]

// -----------------------------
// Phase 1 Reports — สหกรณ์ (P01–P19)
// Endpoints: GET /reports/phase1/P{nn}/pdf
// -----------------------------
const PHASE1_REPORTS = [
  {
    key: "phase1-p01",
    title: "P01 — ขออนุมัติและจ่ายค่าหุ้นลาออก",
    endpoint: "/reports/phase1/P01/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: [],
  },
  {
    key: "phase1-p02",
    title: "P02 — ขายแยกตามวัน",
    endpoint: "/reports/phase1/P02/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["startDate", "endDate"],
    optional: ["branchId", "assoId", "specId", "showClosedSpecs"],
    allBranchesOption: true, // ไม่เลือกสาขา = ทุกสาขา
    partnerSearch: true, // asso_id: สมาชิก / ลูกค้าทั่วไป / บริษัท
    specCodeLabel: true, // spec_id: แสดงเป็น "รหัสสินค้า"
  },
  {
    key: "phase1-p03",
    title: "P03 — จ่ายคืนค่าหุ้นสมาชิกลาออก",
    endpoint: "/reports/phase1/P03/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: [],
  },
  {
    key: "phase1-p04",
    title: "P04 — ซื้อขายแยกราคา",
    endpoint: "/reports/phase1/P04/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["startDate", "endDate"],
    optional: ["branchId"],
    allBranchesOption: true, // ไม่เลือกสาขา = ทุกสาขา
  },
  {
    key: "phase1-p05",
    title: "P05 — ซื้อข้าวเปลือกรายคน",
    endpoint: "/reports/phase1/P05/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    // BE: asso_id (บังคับ) + start_date + end_date + branch_id (ไม่บังคับ)
    // รายงานรายคน — ต้องเลือกสมาชิกก่อน (ค้นหาชื่อ → asso_id)
    require: ["assoId", "startDate", "endDate"],
    optional: ["branchId"],
    memberSearch: true,
  },
  {
    key: "phase1-p06",
    title: "P06 — ซื้อแยกตามวัน",
    endpoint: "/reports/phase1/P06/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["startDate", "endDate"],
    optional: ["branchId"],
    allBranchesOption: true, // ไม่เลือกสาขา = ทุกสาขา
  },
  {
    key: "phase1-p07",
    title: "P07 — ทะเบียนคุม (ทุกสาขา)",
    endpoint: "/reports/phase1/P07/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["startDate", "endDate"],
    optional: ["specId", "showClosedSpecs"],
    scopeNote: "ทุกสาขา — รายงานนี้รวมทุกสาขาเสมอ ไม่ต้องเลือกสาขา",
    specNote: "ไม่เลือก = ทุกสินค้า (แยกตอนละสินค้า เฉพาะที่มีการซื้อ/ขายในช่วงวันที่) · ไม่มีรายการในช่วงนี้จะไม่ออกรายงาน",
  },
  {
    key: "phase1-p08",
    title: "P08 — รายงานการรวบรวม",
    endpoint: "/reports/phase1/P08/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["startDate", "endDate"],
    optional: ["includeInactive"],
    scopeNote: "ทั้งองค์กร — รายงานนี้รวมทุกสาขาเสมอ",
  },
  {
    key: "phase1-p09",
    title: "P09 — เคลื่อนไหวทุนเรือนหุ้นรายกลุ่ม",
    endpoint: "/reports/phase1/P09/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: [],
  },
  {
    key: "phase1-p10",
    title: "P10 — ทะเบียนทุนเรือนหุ้น (รายคน)",
    endpoint: "/reports/phase1/P10/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["memberId"],
    optional: ["branchId"],
    memberLabel: "เลขสมาชิก",
    memberPlaceholder: "เช่น 12345",
    memberHelp: "รายงานนี้ออกทีละคน — ค้นจากชื่อด้านบน หรือพิมพ์เลขสมาชิกเอง",
    memberNameSearch: true, // C12: ค้นชื่อ → เติมเลขสมาชิก (แบบ P05)
  },
  {
    key: "phase1-p11",
    title: "P11 — ทุนเรือนหุ้นคงเหลือรายคน",
    endpoint: "/reports/phase1/P11/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId"],
    optional: [],
  },
  {
    key: "phase1-p12",
    title: "P12 — รายงานรวมสาขา",
    endpoint: "/reports/phase1/P12/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: ["includeInactive"],
  },
  {
    key: "phase1-p13",
    title: "P13 — รายงานรายวัน",
    endpoint: "/reports/phase1/P13/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: ["specId", "showClosedSpecs"],
    specNote: "ไม่เลือก = ทุกสินค้า (แยกตอนละสินค้า เฉพาะที่มีการซื้อ/ขายในสาขานี้) · ไม่มีรายการในช่วงนี้จะไม่ออกรายงาน",
  },
  {
    key: "phase1-p14",
    title: "P14 — รายงานสมาชิก",
    endpoint: "/reports/phase1/P14/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: ["klangIds"],
  },
  {
    key: "phase1-p15",
    title: "P15 — สมาชิกขอลาออกรายคน",
    endpoint: "/reports/phase1/P15/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: [],
  },
  {
    key: "phase1-p16",
    title: "P16 — รายงานสมาชิกใหม่",
    endpoint: "/reports/phase1/P16/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["startDate", "endDate"],
    optional: [],
    scopeNote: "ทั้งองค์กร — จัดกลุ่มตามอำเภอ ไม่แยกสาขา",
  },
  {
    key: "phase1-p17",
    title: "P17 — สรุปการเคลื่อนไหวทุนเรือนหุ้นรายกลุ่ม",
    endpoint: "/reports/phase1/P17/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId", "startDate", "endDate"],
    optional: [],
  },
  {
    key: "phase1-p18",
    title: "P18 — สรุปจำนวนสมาชิกและการถือหุ้น",
    endpoint: "/reports/phase1/P18/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["branchId"],
    optional: [],
  },
  {
    key: "phase1-p19",
    title: "P19 — รายงานสาขา1 (สรุปข้าว)",
    endpoint: "/reports/phase1/P19/pdf",
    type: "phase1_pdf",
    xlsx: true, // Excel twin: /reports/phase1/Pnn/xlsx
    badge: "PHASE1",
    require: ["startDate", "endDate"],
    optional: ["branchId", "includeInactive"],
    allBranchesOption: true, // ไม่เลือกสาขา = ทุกสาขา
  },
]

// -----------------------------
// Phase 1 P20–P27 — Excel ซื้อขาย (มี /xlsx + /pdf คู่กัน, สิทธิ์ order.reports)
// ปุ่มหลักพิมพ์ PDF, ปุ่ม Excel ใช้ /xlsx (excelUrl แปลงจาก /pdf ให้)
// -----------------------------
// พันธุ์ต่อชนิดข้าว (ไม่ส่ง order_type = ได้ครบ รวมกข15/ดอกมะลิ105 ที่ปิดแล้ว) — โหลดครั้งเดียวต่อชนิดต่อแท็บ
// (ใช้ตั้งชื่อสเปคที่ปิดใช้งานในดรอปดาวรายงาน; ล้มเหลวไม่ cache เพื่อให้ลองใหม่ได้)
const variantsBySpecies = new Map()
function loadVariantsOf(speciesId) {
  const key = String(speciesId)
  if (!variantsBySpecies.has(key)) {
    const pr = apiAuth(`/order/variant/search?species_id=${encodeURIComponent(key)}`)
      .then((rows) => (Array.isArray(rows) ? rows : []))
      .catch(() => { variantsBySpecies.delete(key); return [] })
    variantsBySpecies.set(key, pr)
  }
  return variantsBySpecies.get(key)
}

const TRADE_REPORTS = [
  { key: "phase1-p20", title: "P20 — ทะเบียนคุมสาขา (Branch RX)", endpoint: "/reports/phase1/P20/pdf", require: ["startDate", "endDate", "branchId"], optional: ["specIds", "showClosedSpecs"] },
  { key: "phase1-p21", title: "P21 — รายงานซื้อ-ขายแยกตามราคา", endpoint: "/reports/phase1/P21/pdf", require: ["startDate", "endDate"], optional: ["specIds", "branchId", "klangId", "showClosedSpecs"], allBranchesOption: true },
  { key: "phase1-p22", title: "P22 — ทะเบียนรับซื้อ ชะลอฯ (ส่งเบิก ธ.ก.ส.)", endpoint: "/reports/phase1/P22/pdf", require: ["startDate", "endDate"], optional: ["branchId", "klangId", "speciesLike", "programIds", "roundNo"], allBranchesOption: true, purchaseTotal: true, cropYearDates: true },
  { key: "phase1-p23", title: "P23 — รายงานซื้อขาย (รวม)", endpoint: "/reports/phase1/P23/pdf", require: ["startDate", "endDate"], optional: ["specIds", "showClosedSpecs"], scopeNote: "ทั้งองค์กร — ไม่แยกสาขา", specNote: "ไม่เลือก = ทุกสินค้าประเภทธุรกิจ 1" },
  { key: "phase1-p24", title: "P24 — รายงานการขาย (แยกตามวัน)", endpoint: "/reports/phase1/P24/pdf", require: ["startDate", "endDate", "branchId"], optional: ["specIds", "showClosedSpecs"] },
  { key: "phase1-p25", title: "P25 — รายงานการซื้อ (แยกตามวัน)", endpoint: "/reports/phase1/P25/pdf", require: ["startDate", "endDate", "branchId"], optional: ["specIds", "showClosedSpecs"] },
  { key: "phase1-p26", title: "P26 — ทะเบียนคุม (รายวัน)", endpoint: "/reports/phase1/P26/pdf", require: ["startDate", "endDate", "specId"], optional: ["branchId", "klangId", "showClosedSpecs"], allBranchesOption: true, specNote: "ต้องเลือกสินค้า 1 รายการ — รายงานนี้ออกทีละสินค้า" },
  {
    key: "phase1-p27", title: "P27 — สรุปการรับซื้อจากสมาชิก (แยกตามสินค้า)", endpoint: "/reports/phase1/P27/pdf",
    require: ["startDate", "endDate"], optional: ["branchId", "specIds", "showClosedSpecs"], allBranchesOption: true,
    scopeNote: "เฉพาะสมาชิก (ไม่รวมลูกค้าทั่วไป) · ช่วงยาวหรือทุกสาขาใช้เวลาหลายสิบวินาที — แนะนำดาวน์โหลด Excel",
    specNote: "ไม่เลือก = ทุกสินค้า",
  },
].map((r) => ({ type: "phase1_pdf", xlsx: true, badge: "TRADE", perm: "trading.reports.view", ...r }))

// -----------------------------
// HR reports (/hr/...) — ปี/ปีงบประมาณเป็น พ.ศ. (int) · สิทธิ์ report.hr.* (api-handoff §3, #12)
// field: month · yearBE · fiscalYear · startDate/endDate (→ from_date/to_date) · employeeId · loanId
//        · branchId · exitType · showSensitive
// -----------------------------
const EXIT_TYPE_OPTIONS = [
  { id: "", label: "— ทุกประเภท —" },
  // ป้ายเดียวกับ TerminationForm / HRResignedRetiredTab (TerminationReason)
  { id: "retired", label: "เกษียณอายุ" },
  { id: "deceased", label: "เสียชีวิต" },
  { id: "resigned", label: "ลาออก" },
  { id: "dismissed", label: "ไล่ออก" },
  { id: "failed_probation", label: "ไม่ผ่านทดลองงาน" },
  { id: "contract_end", label: "สิ้นสุดสัญญาจ้าง" },
]
// R12 ออกนอกพื้นที่ — status (default approved)
const OOO_STATUS_OPTIONS = [
  { value: "approved", label: "อนุมัติแล้ว (ค่าเริ่มต้น)" },
  { value: "all", label: "ทุกสถานะ" },
  ...[STATUS.PENDING_BRANCH_HEAD, STATUS.PENDING_ASSISTANT_MANAGER, STATUS.PENDING_MANAGER, STATUS.REJECTED, STATUS.CANCELLED]
    .map((s) => ({ value: s, label: STATUS_LABEL[s] })),
]
// code = รหัสรายงาน HR01–HR34 (handoff PR 117 · HR31–34 = ชมรม P7) — ขึ้นหน้าชื่อแบบ "P02 — …" ของ Phase 1 (title ประกอบให้ใน .map ด้านล่าง)
//        ฟอร์มรายคน/หนังสือ/ใบรับรองไม่มีรหัส · ชื่อใน lib/functionCatalogue.js ต้องตรงกับชื่อที่ประกอบแล้ว
// businessFilter = ส่ง business_id / split=business ได้ (PDF + Excel twin) — ซ่อนเองถ้าโหลด /hr/businesses ไม่ได้
const HR_REPORTS = [
  { key: "hr-payroll-monthly", code: "HR02", title: "รายงานสรุปเงินเดือน", endpoint: "/hr/payroll/report/monthly", require: ["month", "yearBE"], perm: "hr.reports.payrollMonthly", xlsx: true, businessFilter: true },
  { key: "hr-payroll-annual", code: "HR03", title: "รายงานเงินเดือนประจำปีงบประมาณ", endpoint: "/hr/payroll/report/annual", require: ["fiscalYear"], perm: "hr.reports.payrollAnnual", xlsx: true, businessFilter: true },
  { key: "hr-social-security", code: "HR04", title: "รายงานเงินสมทบประกันสังคม", endpoint: "/hr/payroll/report/social-security", require: ["month", "yearBE"], perm: "hr.reports.socialSecurity", xlsx: true, businessFilter: true },
  { key: "hr-reserve-fund", code: "HR05", title: "รายงานเงินสะสม / กองทุนสงเคราะห์เจ้าหน้าที่", endpoint: "/hr/payroll/report/reserve-fund", require: ["month", "yearBE"], perm: "hr.reports.reserveFund", xlsx: true, businessFilter: true },
  { key: "hr-leave-balance", code: "HR06", title: "รายงานสรุปวันลาประจำปีงบประมาณ", endpoint: "/hr/leave/report/balance", require: ["fiscalYear"], perm: "hr.reports.leaveBalance", xlsx: true, businessFilter: true },
  { key: "hr-leave-utilization", code: "HR07", title: "รายงานการลาของพนักงาน", endpoint: "/hr/leave/report/utilization", require: ["startDate", "endDate"], optional: ["branchId"], perm: "hr.reports.leaveUtilization", xlsx: true, allBranchesOption: true, businessFilter: true },
  { key: "hr-leave-annual", code: "HR15", title: "ทะเบียนคุมการลาประจำปีบัญชี", endpoint: "/hr/leave/annual-summary-pdf", require: [], optional: ["fiscalYear", "branchId"], perm: "hr.reports.leaveAnnual", xlsx: true, allBranchesOption: true, businessFilter: true },
  // DOC-12: ทุกสาขาใช้เวลาสร้างนาน (backend ≤ 300 วิ) — แจ้งผู้ใช้ + กันกดซ้ำ
  { key: "hr-leave-register", code: "HR16", title: "ทะเบียนการลาประจำปีบัญชี (เม.ย.–มี.ค.)", endpoint: "/hr/leave/register-pdf", require: [], optional: ["fiscalYear", "branchId"], perm: "hr.reports.leaveRegister", xlsx: true, allBranchesOption: true, slowAllBranchesHint: "กำลังสร้างทะเบียนการลาทุกสาขา อาจใช้เวลาถึง 3 นาที" },
  { key: "hr-roster", code: "HR08", title: "ทะเบียนพนักงาน", endpoint: "/hr/reports/roster", require: [], perm: "hr.reports.roster", xlsx: true, businessFilter: true },
  { key: "hr-new-employees", code: "HR09", title: "รายงานพนักงานใหม่", endpoint: "/hr/reports/new-employees", require: ["month", "yearBE"], wholeYearOption: true, perm: "hr.reports.newEmployees", xlsx: true, businessFilter: true },
  { key: "hr-position-changes", code: "HR10", title: "รายงานการเปลี่ยนตำแหน่ง", endpoint: "/hr/reports/position-changes", require: ["startDate", "endDate"], perm: "hr.reports.positionChanges", xlsx: true, businessFilter: true },
  { key: "hr-relocations", code: "HR11", title: "รายงานการโอนย้าย", endpoint: "/hr/reports/relocations", require: ["startDate", "endDate"], perm: "hr.reports.relocations", xlsx: true, businessFilter: true },
  { key: "hr-relocation-history", code: "HR19", title: "ประวัติการโยกย้ายเจ้าหน้าที่ (ทั้งองค์กร)", endpoint: "/hr/reports/relocation-history-pdf", require: [], optional: ["startDate", "endDate"], perm: "hr.reports.relocations", xlsx: true, businessFilter: true },
  { key: "hr-salary-levels", code: "HR13", title: "รายงานระดับเงินเดือนพนักงาน", endpoint: "/hr/reports/salary-levels", require: [], perm: "hr.reports.salaryLevels", xlsx: true, businessFilter: true },
  { key: "hr-salary-adjustments", code: "HR14", title: "รายงานการปรับขั้นเงินเดือน", endpoint: "/hr/reports/salary-adjustments", require: ["fiscalYear"], perm: "hr.reports.salaryAdjustments", xlsx: true, businessFilter: true },
  { key: "hr-loans-active", code: "HR20", title: "รายงานเงินกู้ที่ยังค้างชำระ", endpoint: "/hr/reports/loans/active", require: [], perm: "hr.reports.activeLoans", xlsx: true, businessFilter: true },
  // HR22 / HR23 (PR 117 §4) — สิทธิ์ report.hr.loans_active เดียวกับ HR20 · branch_id = สาขาปัจจุบันของผู้กู้ ไม่ส่ง = ทุกสาขา
  { key: "hr-loans-debtor-register", code: "HR22", title: "ทะเบียนลูกหนี้เงินกู้", endpoint: "/hr/reports/loans/debtor-register", require: [], optional: ["asOf", "branchId"], perm: "hr.reports.activeLoans", xlsx: true, allBranchesOption: true },
  { key: "hr-loans-contract-register", code: "HR23", title: "ทะเบียนคุมหนังสือสัญญาเงินกู้", endpoint: "/hr/reports/loans/contract-register", require: ["fiscalYear"], optional: ["branchId"], perm: "hr.reports.activeLoans", xlsx: true, allBranchesOption: true },
  // HR18 ส่วนขาดติดลบ (ปกติพิมพ์จากการ์ดงวดเงินเดือน) — year = ค.ศ. · ไม่มี Excel
  { key: "hr-payroll-shortfall", code: "HR18", title: "รายชื่อผู้มีเงินเดือนสุทธิติดลบ (ส่งการเงิน)", endpoint: "/hr/payroll/shortfalls/pdf", require: ["month", "yearBE"], yearCE: true, perm: "hr.payroll.list", businessFilter: true },
  // HR21 ทะเบียนคุมเงินกองทุนสงเคราะห์ (ปกติพิมพ์จากแท็บเงินกู้)
  { key: "hr-loan-fund-ledger", code: "HR21", title: "ทะเบียนคุมเงินกองทุนสงเคราะห์", endpoint: "/hr/reports/loans/fund-ledger", require: ["fiscalYear"], perm: "hr.loans.fundLedger", xlsx: true, businessFilter: true },
  // ชมรมเจ้าหน้าที่ (P7) — HR31–HR34 · สิทธิ์ club.view (ผู้ถือที่นั่งชมรมพิมพ์ได้จากหน้า "งานชมรม" เหมือนเดิม)
  { key: "hr-club-members", code: "HR31", title: "ทะเบียนสมาชิกชมรมเจ้าหน้าที่", endpoint: "/club/reports/members/pdf", require: [], perm: "club.view", xlsx: true },
  { key: "hr-club-ledger", code: "HR32", title: "บัญชีเงินกู้ชมรมรายตัว", endpoint: (f) => `/club/reports/ledger/${encodeURIComponent(f.employeeId)}/pdf`, require: ["employeeId"], perm: "club.view", xlsx: true },
  // ปี-เดือนอยู่ใน path (ค.ศ.) — ไม่ต้องส่ง query ซ้ำ
  { key: "hr-club-collection", code: "HR33", title: "การหักเงินกู้ชมรมประจำเดือน (ส่งเหรัญญิก)", endpoint: (f) => `/club/reports/collection/${Number(f.yearBE) - 543}/${Number(f.month)}/pdf`, require: ["month", "yearBE"], perm: "club.view", xlsx: true, mapParams: (p) => { p.delete("year"); p.delete("month") } },
  { key: "hr-club-cashbook", code: "HR39", title: "สมุดเงินสดกองทุนชมรม", endpoint: "/club/reports/cashbook/pdf", require: ["startDate", "endDate"], perm: "club.view", xlsx: true,
    mapParams: (p) => {
      for (const [from, to] of [["from_date", "date_from"], ["to_date", "date_to"]]) { if (p.has(from)) { p.set(to, p.get(from)); p.delete(from) } }
    } },
  { key: "hr-club-advances", code: "HR41", title: "เงินสำรองจ่ายชมรมค้างคืน", endpoint: "/club/reports/advances/pdf", require: [], perm: "club.view", xlsx: true },
  { key: "hr-club-fund-statement", code: "HR34", title: "ฐานะการเงินกองทุนชมรม", endpoint: "/club/reports/fund-statement/pdf", require: ["startDate", "endDate"], perm: "club.view", xlsx: true,
    mapParams: (p) => {
      for (const [from, to] of [["from_date", "date_from"], ["to_date", "date_to"]]) { if (p.has(from)) { p.set(to, p.get(from)); p.delete(from) } }
    } },
  // แบบฟอร์มใบสมัคร F1–F5 (ไม่มีรหัสรายงาน) — 1–2 ใบเปล่าสำหรับผู้สมัครภายนอก · 3–5 ใส่รหัสพนักงานเพื่อเติมข้อมูลให้
  ...[
    [1, "ลูกจ้างชั่วคราว (ใบเปล่า)"],
    [2, "ลูกจ้างชั่วคราวสัญญาจ้างรายปี (ใบเปล่า)"],
    [3, "เลื่อนระดับเจ้าหน้าที่สหกรณ์"],
    [4, "บรรจุแต่งตั้งเป็นเจ้าหน้าที่สหกรณ์"],
    [5, "แต่งตั้งเป็นหัวหน้าสาขา / ผู้ช่วยหัวหน้าสาขา/ฝ่าย / หัวหน้าแผนก"],
  ].map(([n, label]) => ({
    key: `hr-application-form-${n}`, title: `ใบสมัคร ${n} — ${label}`, endpoint: `/hr/application-forms/${n}`, require: [],
    optional: n >= 3 ? ["employeeId", "applyPosition"] : ["applyPosition"], employeeQuery: true,
    employeeHelp: "เว้นว่าง = พิมพ์ใบเปล่า · ใส่รหัสพนักงานเพื่อเติมประวัติให้", perm: "hr.reports.profilePdf",
  })),
  { key: "hr-kpi-branch", code: "HR29", title: "รายงาน KPI สาขา", endpoint: "/hr/kpi/report/branch", require: ["fiscalYear"], optional: ["branchId"], perm: "hr.reports.kpiBranch", xlsx: true, allBranchesOption: true },
  { key: "hr-kpi-org", code: "HR30", title: "รายงาน KPI รวมองค์กร", endpoint: "/hr/kpi/report/organisation", require: ["fiscalYear"], perm: "hr.reports.kpiOrganisation", xlsx: true, businessFilter: true },
  { key: "hr-resigned", code: "HR12", title: "รายชื่อผู้พ้นสภาพ", endpoint: "/hr/reports/resigned-retired-pdf", require: [], optional: ["exitType", "branchId", "startDate", "endDate"], perm: "hr.reports.resignedRetired", xlsx: true, allBranchesOption: true, businessFilter: true },
  // สวัสดิการ (3P) — PDF อย่างเดียว
  { key: "hr-welfare-claims", code: "HR24", title: "สรุปการเบิกสวัสดิการประจำปีงบประมาณ", endpoint: "/hr/reports/welfare/claims", require: ["fiscalYear"], perm: "hr.reports.welfare", businessFilter: true },
  { key: "hr-welfare-dependants", code: "HR25", title: "ทะเบียนผู้มีสิทธิ์รับสวัสดิการ", endpoint: "/hr/reports/welfare/dependants", require: [], perm: "hr.reports.welfare", businessFilter: true },
  // R12 (PR 47) — PDF + Excel twin (-pdf → -xlsx)
  // งดจ่าย: backend รับ year เป็น ค.ศ. — ผู้ใช้กรอก พ.ศ. เหมือนรายงานอื่น แล้วแปลงตอนสร้าง query (yearCE)
  { key: "hr-unpaid-deductions", code: "HR17", title: "สรุปการงดจ่ายเงินเดือน (ลาเกินสิทธิ์ / พักงาน)", endpoint: "/hr/reports/unpaid-deductions-pdf", require: ["month", "yearBE"], optional: ["branchId"], yearCE: true, perm: "hr.reports.payrollMonthly", xlsx: true, allBranchesOption: true, businessFilter: true },
  { key: "hr-out-of-office", code: "HR27", title: "รายงานการออกนอกพื้นที่", endpoint: "/hr/reports/out-of-office-pdf", require: ["startDate", "endDate"], optional: ["branchId", "oooStatus"], perm: "hr.ooo.list", xlsx: true, allBranchesOption: true, businessFilter: true },
  // บันทึกการปฏิบัติงานนอกสถานที่ (รายเดือน) — เฉพาะคำขอที่อนุมัติแล้ว · year = ค.ศ. · สาขา = สาขาตอนยื่น (ต้องเลือก)
  { key: "hr-ooo-monthly-branch", code: "HR28", title: "บันทึกการปฏิบัติงานนอกสถานที่ (รายเดือน · ทั้งสาขา)", endpoint: "/hr/reports/out-of-office-monthly-pdf", require: ["month", "yearBE", "branchId"], yearCE: true, perm: "hr.ooo.list", xlsx: true },
  { key: "hr-ooo-monthly-employee", code: "HR28", title: "บันทึกการปฏิบัติงานนอกสถานที่ (รายเดือน · รายคน)", endpoint: (f) => `/hr/employees/${encodeURIComponent(f.employeeId)}/out-of-office-monthly-pdf`, require: ["employeeId", "month", "yearBE"], yearCE: true, perm: "hr.ooo.list", xlsx: true },
  { key: "hr-discipline-history", code: "HR26", title: "ประวัติการลงโทษทางวินัย", endpoint: "/hr/reports/discipline-history-pdf", require: ["startDate", "endDate"], optional: ["branchId"], perm: "hr.discipline.view", xlsx: true, allBranchesOption: true, businessFilter: true },
  // รายคน/รายสัญญา (PDF อย่างเดียว ไม่มี Excel)
  { key: "hr-profile-pdf", code: "HR01", title: "ข้อมูลประวัติพนักงาน (รายคน)", endpoint: (f) => `/hr/employees/${encodeURIComponent(f.employeeId)}/profile-pdf`, require: ["employeeId"], optional: ["showSensitive"], perm: "hr.reports.profilePdf" },
  { key: "hr-salary-history-pdf", code: "HR14", title: "ประวัติการปรับขั้นเงินเดือน (รายคน)", endpoint: (f) => `/hr/employees/${encodeURIComponent(f.employeeId)}/salary-history-pdf`, require: ["employeeId"], perm: "hr.reports.salaryHistoryPdf" },
  { key: "hr-kpi-individual", title: "ผลการประเมิน KPI รายบุคคล", endpoint: (f) => `/hr/kpi/evaluations/${encodeURIComponent(f.employeeId)}/pdf`, require: ["employeeId", "fiscalYear"], perm: "hr.reports.kpiIndividual" },
  { key: "hr-loan-schedule", title: "ตารางผ่อนชำระเงินกู้ (รายสัญญา)", endpoint: (f) => `/hr/loans/${encodeURIComponent(f.loanId)}/schedule-pdf`, require: ["loanId"], perm: "hr.reports.loanSchedule" },
].map((r) => ({ type: "hr_pdf", badge: "HR", optional: [], ...r, title: r.code ? `${r.code} — ${r.title}` : r.title }))

/** ปีงบประมาณปัจจุบัน (พ.ศ.) — 1 เม.ย. → 31 มี.ค. */
const currentFiscalYearBE = () => {
  const d = new Date()
  return (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1) + 543
}
const THAI_MONTH_OPTIONS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"]
  .map((label, i) => ({ id: String(i + 1), label }))
// RPT-09: รายงานที่เลือก "ทั้งปี" ได้ (TOR: เดือนหรือปี) — "all" = ไม่ส่ง month
const WHOLE_YEAR_MONTH_OPTIONS = [{ id: "all", label: "ทั้งปี (ทุกเดือน)" }, ...THAI_MONTH_OPTIONS]

/** ปีแผนงาน (พ.ศ.) — plan_id จริง = BusinessPlan.id จาก GET /unit-prices/{year}/plan (ไม่ใช่ลำดับปี) */
const YEAR_OPTIONS = Array.from({ length: 15 }, (_, i) => {
  const y = String(2569 + i)
  return { id: y, label: y }
})

/** Phase 1 report ที่ผู้ใช้มีสิทธิ์ (คีย์ "phase1-p01" → permission "reports.phase1.p01") */
const phase1Perm = (key) => key.replace("phase1-", "reports.phase1.")
function allowedPhase1Reports() {
  return PHASE1_REPORTS.filter((r) => can(phase1Perm(r.key)))
}
const allowedTradeReports = () => TRADE_REPORTS.filter((r) => can(r.perm))
// เรียงตามรหัส HR — รหัสซ้ำ (HR14, HR28) คงลำดับเดิมใน HR_REPORTS · ฟอร์มที่ไม่มีรหัสอยู่ท้ายรายการ
const byReportCode = (a, b) => !a.code - !b.code || (a.code ?? "").localeCompare(b.code ?? "")
const allowedHrReports = () => HR_REPORTS.filter((r) => can(r.perm)).sort(byReportCode)

// ช่องค้นหาฟังก์ชันใน Topbar มีสำเนาชื่อ/คีย์รายงาน (lib/functionCatalogue.js → DOCUMENT_REPORTS) — เพิ่มรายงานที่นี่ต้องเพิ่มที่นั่นด้วย
if (import.meta.env.DEV) {
  checkDocumentReports([
    ...PLAN_REPORTS,
    ...PHASE1_REPORTS.map((r) => ({ ...r, perm: phase1Perm(r.key) })),
    ...TRADE_REPORTS,
    ...HR_REPORTS,
  ])
}
const isPdfType = (t) => t === "pdf" || t === "phase1_pdf" || t === "hr_pdf"

// Phase 1 split for the landing cards: member/share registry vs rice buy/sell.
// Anything not listed here falls into the rice group.
const PHASE1_MEMBER_KEYS = new Set([
  "phase1-p01", "phase1-p03", "phase1-p09", "phase1-p10", "phase1-p11",
  "phase1-p14", "phase1-p15", "phase1-p16", "phase1-p17", "phase1-p18",
])
const isPhase1Member = (r) => PHASE1_MEMBER_KEYS.has(r.key)

const REPORT_PARAM_KEYS = ["report", "report_code", "reportCode"]

function Documents() {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { drillParams } = useDrill()
  const reportCode = pickQS(searchParams, REPORT_PARAM_KEYS)

  const [mode, setMode] = useState(() => {
    const qs = safeQS()
    const m = (pickQS(qs, ["mode", "view", "tab"]) || "").toLowerCase()
    
    if (m === "plan") return "plan"
    if (m === "trade" || m === "excel") return "trade"
    if (m === "hr") return "hr"
    return "phase1"
  })

  const REPORTS = useMemo(() => {
    if (mode === "plan") return PLAN_REPORTS
    if (mode === "trade") return allowedTradeReports()
    if (mode === "hr") return allowedHrReports()
    return allowedPhase1Reports()
  }, [mode])

  /** ---------- โหลดตัวเลือกพื้นฐาน ---------- */
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [loadingSpecs, setLoadingSpecs] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [excelBusy, setExcelBusy] = useState(false)
  const downloadingRef = useRef(false) // กันกดซ้ำก่อน re-render (DOC-12)
  const [errors, setErrors] = useState({})
  const [activeReport, setActiveReport] = useState(null)

  const [specOptions, setSpecOptions] = useState([]) 
  const [branchOptions, setBranchOptions] = useState([])
  const [klangOptions, setKlangOptions] = useState([])
  const [loadingKlangs, setLoadingKlangs] = useState(false)
  const [branchLoadFailed, setBranchLoadFailed] = useState(false)
  const [specLoadFailed, setSpecLoadFailed] = useState(false)
  const [speciesOptions, setSpeciesOptions] = useState([])
  const [loadingSpecies, setLoadingSpecies] = useState(false)
  const [speciesLoadFailed, setSpeciesLoadFailed] = useState(false)
  const [programOptions, setProgramOptions] = useState([])
  const [loadingPrograms, setLoadingPrograms] = useState(false)
  const [programsLoadFailed, setProgramsLoadFailed] = useState(false)
  const [programsLoaded, setProgramsLoaded] = useState(false)
  const [klangLoadFailed, setKlangLoadFailed] = useState(false)
  const [klangReload, setKlangReload] = useState(0)

  const [, setPreviewJson] = useState(null)

  const today = todayIso()
  const firstDayThisMonth = useMemo(() => firstOfMonthIso(), [])

  /** สาขา: scope "own_branch" → ล็อกที่สาขาที่ใช้งานอยู่ */
  const branchLock = useBranchLock()

  /** ธุรกิจ (GET /hr/businesses) — โหลดเมื่อเปิดรายงานที่กรองธุรกิจได้เท่านั้น.
   *  403 (ไม่มีสิทธิ์) / 404 (prod ยังไม่มี PR 117) / ไม่มีรายการ → ซ่อนตัวควบคุม + ไม่ส่งพารามิเตอร์ รายงานยังใช้ได้ */
  const wantsBusiness = REPORTS.some((r) => r.key === activeReport && r.businessFilter)
  const hrBusinesses = useHrBusinesses({ enabled: wantsBusiness })
  const businessReady = wantsBusiness && !hrBusinesses.loading && !hrBusinesses.error && hrBusinesses.options.length > 0
  const businessSelectOptions = [{ value: "", label: "ทุกธุรกิจ" }, ...hrBusinesses.options]

  /** ---------- State ฟิลเตอร์ ---------- */
  const [rawFilters, setFilters] = useState({
    startDate: firstDayThisMonth,
    endDate: today,
    allTime: true,
    // P22 (cropYearDates): ช่วงวันที่แยกจากรายงานอื่น — ต้นปีการผลิตถึงวันนี้
    cropStartDate: cropYearStartIso(),
    cropEndDate: today,
    productId: "",
    specId: "",
    branchId: branchLock.activeKey,
    klangId: "",
    // share filters
    memberId: "",
    assoId: "",
    assoName: "", // ป้ายชื่อสมาชิกที่เลือก (สำหรับ P05 member search)
    memberName: "", // ป้ายสมาชิกที่เลือกจากชื่อ (P10 → member_id)
    applyPosition: "", // ใบสมัคร — ตำแหน่งที่สมัคร
    klangIds: "",
    customReportCode: "", 
    // P22: โครงการ (csv → program_id ซ้ำ key) · null = ยังไม่เลือก → ติ๊กโครงการชะลอฯ ให้เมื่อโหลดรายการเสร็จ
    programIds: null,
    roundNo: "", // ครั้งที่ส่งเบิก (round_no)
    // search fields
    speciesLike: "",
    addrLine4: "",
    addrLine5: "",
    // Plan filters — planYear = ปี พ.ศ. ที่เลือก, planId = BusinessPlan.id จริง (resolve จาก backend)
    planYear: "",
    planId: "",
    // P20–P26: หลายสเปค (csv) → spec_id ซ้ำ key
    specIds: "",
    // HR
    month: String(new Date().getMonth() + 1),
    yearBE: String(new Date().getFullYear() + 543),
    fiscalYear: String(currentFiscalYearBE()),
    employeeId: "",
    loanId: "",
    exitType: "",
    oooStatus: "approved",
    showSensitive: false,
    asOf: today, // HR22 หนี้คงเหลือ ณ วันที่
    // ธุรกิจ (PR 117): "" = ทุกธุรกิจ (ไม่ส่ง business_id) · splitBusiness → split=business
    businessId: "",
    splitBusiness: false,

    includeInactive: false, // แสดงสเปคที่ปิดใช้งาน (PR 127)
  })
  // P22 ใช้ช่วงวันที่ของตัวเองและไม่มี "ทุกช่วงเวลา" — start_date เป็นตัวกำหนดปีการผลิตบนหัวรายงาน
  const cropYearDates = REPORTS.some((r) => r.key === activeReport && r.cropYearDates)
  const filters = cropYearDates
    ? { ...rawFilters, startDate: rawFilters.cropStartDate, endDate: rawFilters.cropEndDate, allTime: false }
    : rawFilters
  const CROP_DATE_KEYS = { startDate: "cropStartDate", endDate: "cropEndDate" }
  const setFilter = (k, v) => setFilters((p) => ({ ...p, [(cropYearDates && CROP_DATE_KEYS[k]) || k]: v }))
  const includeInactive = !!filters.includeInactive

  /** ---------- Prefill จาก querystring (รองรับลิงก์แชร์) ---------- */
  useEffect(() => {
    const qs = safeQS()

    const patch = {}

    // dates
    const s = pickQS(qs, ["start_date", "startDate"])
    const e = pickQS(qs, ["end_date", "endDate"])
    if (s) patch.startDate = patch.cropStartDate = s
    if (e) patch.endDate = patch.cropEndDate = e
    if (s || e) patch.allTime = false

    // share identity
    const memberId = pickQS(qs, ["member_id", "memberId"]) 
    const tgsId = pickQS(qs, ["tgs_id", "tgsId"])        
    const assoId = pickQS(qs, ["asso_id", "assoId"])      

    if (memberId) patch.memberId = memberId
    else if (tgsId) patch.memberId = tgsId

    if (assoId) patch.assoId = assoId

    // optional filters
    const branchId = pickQS(qs, ["branch_id", "branchId"])
    const klangId = pickQS(qs, ["klang_id", "klangId"])
    const klangIds = pickQS(qs, ["klang_ids", "klangIds"]) 
    const planId = pickQS(qs, ["plan_id", "planId"])

    if (branchId) patch.branchId = branchId
    if (klangId) patch.klangId = klangId
    if (klangIds) patch.klangIds = klangIds
    if (planId) patch.planId = planId
    const planYear = pickQS(qs, ["plan_year", "year"])
    if (planYear) patch.planYear = planYear

    if (Object.keys(patch).length) {
      setFilters((p) => ({ ...p, ...patch }))
    }

  }, [])

  /** รายงานที่เปิดอยู่ตาม URL (?report=) — ปุ่มย้อนกลับ/ลิงก์แชร์จึงกลับมาหน้าเดิมได้ */
  useEffect(() => {
    setPreviewJson(null)
    setErrors({})
    if (!reportCode) {
      setActiveReport(null)
      return
    }
    // ลิงก์เก่า (?report=sell-by-day ฯลฯ) → รายงานที่ใช้แทน
    const key = LEGACY_REPORT_KEYS[reportCode] || reportCode
    const groups = [
      ["plan", PLAN_REPORTS],
      ["phase1", allowedPhase1Reports()],
      ["trade", allowedTradeReports()],
      ["hr", allowedHrReports()],
    ]
    const group = groups.find(([, reports]) => reports.some((r) => r.key === key))
    if (group) setMode(group[0])
    setActiveReport(group ? key : null)
  }, [reportCode])

  /** โหลดตัวเลือกพื้นฐาน (product, branch) */
  const loadBranches = useCallback(async () => {
    setLoadingOptions(true)
    setBranchLoadFailed(false)
    try {
      const branches = await apiAuth("/order/branch/search")
      setBranchOptions(
        (branches || [])
          .map((b) => ({ id: String(b.id), label: b.branch_name }))
          .filter((o) => o.id && o.label)
      )
    } catch (err) {
      console.error("load branches error:", err)
      setBranchOptions([])
      setBranchLoadFailed(true)
    } finally {
      setLoadingOptions(false)
    }
  }, [])

  useEffect(() => { loadBranches() }, [loadBranches])

  /** โหลด “รายการสำเร็จรูป (spec)” แบบหน้า buy: /order/form/search */
  const loadSpecs = useCallback(async () => {
    setLoadingSpecs(true)
    setSpecLoadFailed(false)
    try {
      // ติ๊ก "แสดงสเปคที่ปิดใช้งาน" → include_inactive=true (ไม่ส่ง order_type) — แต่ละแถวมี status ACTIVE/INACTIVE
      const rows = (await apiAuth(includeInactive ? "/order/form/search?include_inactive=true" : "/order/form/search")) || []
      const isClosed = (r) => String(r?.status || "").toUpperCase() === "INACTIVE"
      // มะลิที่ปิดใช้งานชื่อ prod_name ซ้ำกับสเปค "รวม" → ต่อชื่อพันธุ์ให้แยกออก
      const speciesIds = [...new Set(rows.filter(isClosed).map((r) => r.species_id).filter((v) => v != null))]
      const variantLists = await Promise.all(
        speciesIds.map((sid) => loadVariantsOf(sid))
      )
      const variantName = {}
      variantLists.flat().forEach((v) => {
        const id = v?.id ?? v?.value
        const name = String(v?.variant ?? v?.name ?? v?.label ?? "").trim()
        if (id != null && name) variantName[String(id)] = name
      })
      setSpecOptions(
        rows
          .map((r) => {
            const base = String(r.prod_name || r.name || r.spec_name || "").trim()
            const closed = isClosed(r)
            const variant = closed && r.variant_id != null ? variantName[String(r.variant_id)] : ""
            return {
              id: String(r.id),
              closed,
              label: closed && base ? `${base}${variant ? ` (${variant})` : ""} (ปิดใช้งาน)` : base,
            }
          })
          .filter((o) => o.id && o.label)
      )
    } catch (err) {
      console.error("loadSpecs error:", err)
      setSpecOptions([])
      setSpecLoadFailed(true)
    } finally {
      setLoadingSpecs(false)
    }
  }, [includeInactive])

  useEffect(() => { loadSpecs() }, [loadSpecs])

  /** ชื่อพันธุ์ข้าว (P22): รวมทุกประเภทสินค้า ตัดชื่อซ้ำ — id = ชื่อ เพราะ backend กรองด้วย species_like */
  const loadSpecies = useCallback(async () => {
    setLoadingSpecies(true)
    setSpeciesLoadFailed(false)
    try {
      const products = mapIdLabel(await apiAuth(SPEC_API.products), ["product_type", "product_name", "name"])
      const lists = await Promise.all(products.map((p) => apiAuth(speciesUrl(p.id))))
      const names = new Set(lists.flatMap((rows) => mapIdLabel(rows, SPECIES_LABEL_KEY).map((s) => s.label)))
      setSpeciesOptions(
        [...names]
          .sort((a, b) => a.localeCompare(b, "th"))
          .map((name) => ({ id: name, label: name }))
      )
    } catch (err) {
      console.error("loadSpecies error:", err)
      setSpeciesOptions([])
      setSpeciesLoadFailed(true)
    } finally {
      setLoadingSpecies(false)
    }
  }, [])

  useEffect(() => { loadSpecies() }, [loadSpecies])

  /** โครงการ (P22) จาก /order/program/search — label = program */
  const loadPrograms = useCallback(async () => {
    setLoadingPrograms(true)
    setProgramsLoadFailed(false)
    try {
      setProgramOptions(mapIdLabel(await apiAuth(SPEC_API.programs), ["program", "name", "label"]))
      setProgramsLoaded(true)
    } catch (err) {
      console.error("loadPrograms error:", err)
      setProgramOptions([])
      setProgramsLoadFailed(true)
    } finally {
      setLoadingPrograms(false)
    }
  }, [])

  useEffect(() => { loadPrograms() }, [loadPrograms])

  // ค่าเริ่มต้น (และหลังกดล้างตัวกรอง) = ติ๊กโครงการที่ชื่อมี "ชะลอ" ไว้ให้
  useEffect(() => {
    if (filters.programIds !== null || !programsLoaded) return
    const slowdown = programOptions.filter((o) => o.label.includes("ชะลอ")).map((o) => o.id).join(",")
    setFilters((p) => (p.programIds === null ? { ...p, programIds: slowdown } : p))
  }, [filters.programIds, programOptions, programsLoaded])

  /** ล็อกสาขา (รวมถึงลิงก์แชร์ที่ระบุ branch_id อื่น) → บังคับเป็นสาขาที่ใช้งานอยู่ */
  useEffect(() => {
    if (!branchLock.locked) return
    setFilters((p) => (p.branchId === branchLock.activeKey ? p : { ...p, branchId: branchLock.activeKey, klangId: "" }))
  }, [branchLock.locked, branchLock.activeKey])

  /** branch → klang */
  useEffect(() => {
    const bId = filters.branchId
    setKlangLoadFailed(false)
    if (!bId) {
      setKlangOptions([])
      setLoadingKlangs(false)
      setFilters((p) => ({ ...p, klangId: "" }))
      return
    }
    let alive = true
    setLoadingKlangs(true)
    apiAuth(`/order/klang/search?branch_id=${encodeURIComponent(bId)}`)
      .then((arr) => {
        if (!alive) return
        setKlangOptions(
          (arr || [])
            .map((x) => ({ id: String(x.id), label: x.klang_name }))
            .filter((o) => o.id && o.label)
        )
      })
      .catch((err) => {
        if (!alive) return
        console.error("load klang error:", err)
        setKlangOptions([])
        setKlangLoadFailed(true)
      })
      .finally(() => { if (alive) setLoadingKlangs(false) })
    return () => { alive = false }
  }, [filters.branchId, klangReload])

  /** ปีแผน → BusinessPlan.id จริง: GET /unit-prices/{year}/plan → {exists, plan:{id, fiscal_year}} */
  const [planInfo, setPlanInfo] = useState({ status: "idle", id: "", year: "" })
  useEffect(() => {
    const y = filters.planYear
    if (!y) { setPlanInfo({ status: "idle", id: "", year: "" }); return }
    let alive = true
    setPlanInfo({ status: "loading", id: "", year: y })
    apiAuth(`/unit-prices/${encodeURIComponent(y)}/plan`)
      .then((r) => {
        if (!alive) return
        const id = r?.exists && r?.plan?.id != null ? String(r.plan.id) : ""
        setPlanInfo({ status: id ? "ready" : "missing", id, year: y })
      })
      .catch((err) => alive && setPlanInfo({ status: err?.status === 404 ? "missing" : "error", id: "", year: y }))
    return () => { alive = false }
  }, [filters.planYear])
  // plan_id ที่ส่งจริง: จากปีที่เลือก (ถ้ามี) ไม่งั้นจากลิงก์ ?plan_id=
  const effectivePlanId = filters.planYear ? planInfo.id : filters.planId

  /** ---------- Validation ---------- */
  const validate = (report) => {
    const e = {}
    if (!report) return e

    const needDate = report.require.includes("startDate") || report.require.includes("endDate")
    if (needDate && !filters.allTime) {
      if (!filters.startDate) e.startDate = "กรุณาเลือกวันที่เริ่มต้น"
      if (!filters.endDate) e.endDate = "กรุณาเลือกวันที่สิ้นสุด"
      if (filters.startDate && filters.endDate) {
        const s = new Date(filters.startDate)
        const ed = new Date(filters.endDate)
        if (ed < s) e.endDate = "วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น"
      }
    }

    for (const field of report.require) {
      if (["startDate", "endDate"].includes(field)) continue
      if (field === "planId") {
        if (!filters.planYear && !filters.planId) e.planId = "กรุณาเลือกปีแผนงาน"
        else if (filters.planYear && planInfo.status === "loading") e.planId = "กำลังตรวจแผนงาน รอสักครู่"
        else if (filters.planYear && planInfo.status === "missing") e.planId = `ยังไม่มีแผนงานปี ${filters.planYear}`
        else if (filters.planYear && planInfo.status === "error") e.planId = "ตรวจแผนงานไม่สำเร็จ ลองเลือกปีใหม่"
        continue
      }
      const v = filters[field]
      const ok = typeof v === "string" ? v.trim() !== "" : Boolean(v)
      if (!ok) e[field] = field === "specId" ? "กรุณาเลือกสินค้า" : "จำเป็นต้องระบุ"
    }
    const niceField = (f) => {
      if (f === "memberId") return "เลขสมาชิก"
      if (f === "assoId") return "รหัสลูกค้าทั่วไป"
      if (f === "customReportCode") return "รหัสรายงาน"
      if (f === "planId") return "แผน"
      return f
    }

    if (Array.isArray(report.requireAny)) {
      for (const group of report.requireAny) {
        if (!Array.isArray(group) || group.length === 0) continue
        const ok = group.some((f) => Boolean(String(filters[f] || "").trim()))
        if (!ok) {
          const msg = `กรุณาระบุอย่างน้อย 1 อย่าง: ${group.map(niceField).join(" หรือ ")}`
          for (const f of group) {
            if (!e[f]) e[f] = msg
          }
        }
      }
    }

    // ปี พ.ศ. / เดือน (HR)
    if (report.require.includes("month") && !(Number(filters.month) >= 1 && Number(filters.month) <= 12) && !(report.wholeYearOption && filters.month === "all")) e.month = report.wholeYearOption ? "เลือกเดือน หรือ ทั้งปี" : "เลือกเดือน"
    for (const f of ["yearBE", "fiscalYear"]) {
      const wanted = report.require.includes(f) || (report.optional || []).includes(f)
      if (wanted && String(filters[f] || "").trim() && !/^25\d{2}$/.test(String(filters[f]).trim())) e[f] = "ปี พ.ศ. 4 หลัก เช่น 2569"
    }
    for (const f of ["employeeId", "loanId"]) {
      const wanted = report.require.includes(f) || (report.optional || []).includes(f)
      if (wanted && String(filters[f] || "").trim() && !/^\d+$/.test(String(filters[f]).trim())) e[f] = "ตัวเลขเท่านั้น"
    }

    setErrors(e)
    return e
  }

  /** ---------- Map ฟิลด์ → QueryString ---------- */
  const buildParams = (report) => {
    const p = new URLSearchParams()

    const wants = (field) =>
      (report?.require || []).includes(field) || (report?.optional || []).includes(field)

    // HR ใช้ from_date/to_date (P-reports ใช้ start_date/end_date)
    const isHr = report?.type === "hr_pdf"
    // All time: fill only the bounds the report requires. An optional bound stays
    // empty so the backend does not filter on it at all.
    const startValue = filters.allTime
      ? (report?.require || []).includes("startDate") ? ALL_TIME_START : ""
      : filters.startDate
    const endValue = filters.allTime
      ? (report?.require || []).includes("endDate") ? allTimeEnd() : ""
      : filters.endDate
    if (wants("startDate") && startValue) p.set(isHr ? "from_date" : "start_date", startValue)
    if (wants("endDate") && endValue) p.set(isHr ? "to_date" : "end_date", endValue)

    if (wants("planId") && effectivePlanId) p.set("plan_id", effectivePlanId)

    if (wants("month") && Number(filters.month) >= 1 && Number(filters.month) <= 12) p.set("month", String(Number(filters.month)))
    if (wants("yearBE") && String(filters.yearBE).trim()) {
      const be = String(filters.yearBE).trim()
      // report.yearCE = backend ต้องการ ค.ศ. (R12 งดจ่าย) — แปลงจาก พ.ศ. ที่ผู้ใช้กรอก
      p.set("year", report?.yearCE ? String(Number(be) - 543) : be)
    }
    if (wants("oooStatus") && filters.oooStatus) p.set("status", filters.oooStatus)
    if (wants("fiscalYear") && String(filters.fiscalYear).trim()) p.set("fiscal_year", String(filters.fiscalYear).trim())
    if (wants("exitType") && filters.exitType) p.set("exit_type", filters.exitType)
    if (wants("showSensitive") && filters.showSensitive) p.set("show_sensitive", "true")
    if (wants("speciesLike") && String(filters.speciesLike || "").trim()) p.set("species_like", String(filters.speciesLike).trim())
    // หลายค่า = ซ้ำ key (spec_id=6&spec_id=5) — comma list ได้ 422
    if (wants("specIds")) for (const n of parseCsvInts(filters.specIds)) p.append("spec_id", String(n))
    // P08/P12/P19: เอาสเปคที่ปิดใช้งานมาเป็นแถวด้วย (ชื่อ "… [ปิดใช้งาน]") — ค่าเริ่มต้นไม่ส่ง = เฉพาะ ACTIVE
    if (wants("includeInactive") && filters.includeInactive) p.set("include_inactive", "true")

    if (wants("memberId") && String(filters.memberId || "").trim()) {
      const v = String(filters.memberId).trim()
      const key = String(report?.memberQueryKey || "member_id")
      p.set(key, v)

      if (report?.sendTgsIdAlias === true) {
        p.set("tgs_id", v)
      }
    }

    if (wants("assoId") && String(filters.assoId || "").trim()) {
      p.set("asso_id", String(filters.assoId).trim())
    }

    const branchId = scopedBranchId(filters.branchId)
    if (wants("branchId") && branchId) p.set("branch_id", branchId)
    if (wants("klangId") && filters.klangId) p.set("klang_id", filters.klangId)
    // P22: โครงการหลายรายการ = program_id ซ้ำ key · ไม่เลือก = ทุกโครงการ
    if (wants("programIds")) for (const n of parseCsvInts(filters.programIds)) p.append("program_id", String(n))
    if (wants("roundNo") && String(filters.roundNo || "").trim()) p.set("round_no", String(filters.roundNo).trim())

    if (wants("klangIds") && String(filters.klangIds || "").trim()) {
      for (const n of parseCsvInts(filters.klangIds)) {
        p.append("klang_ids", String(n))
      }
    }

    if (wants("specId") && filters.specId) {
      p.append("spec_id", filters.specId)
    }

    if (wants("asOf") && filters.asOf) p.set("as_of", filters.asOf)
    // ใบสมัคร 3–5: employee_id เป็น query (ไม่ใช่ path) · ตำแหน่งที่สมัคร
    if (report?.employeeQuery && wants("employeeId") && String(filters.employeeId || "").trim()) p.set("employee_id", String(filters.employeeId).trim())
    if (wants("applyPosition") && String(filters.applyPosition || "").trim()) p.set("position", String(filters.applyPosition).trim())

    // ธุรกิจ (PR 117) — ส่งเฉพาะเมื่อตัวควบคุมแสดงอยู่; id ต้องยังอยู่ในรายการ (ปิดใช้งานแล้ว = ไม่ส่ง กัน 422)
    if (report?.businessFilter && businessReady) {
      if (hrBusinesses.options.some((o) => o.value === filters.businessId)) p.set("business_id", filters.businessId)
      if (filters.splitBusiness) p.set("split", "business")
    }

    // รายงานที่ชื่อ query ต่างจากแบบ HR ทั่วไป (เช่น ชมรม: date_from/date_to, ปี-เดือนอยู่ใน path)
    report?.mapParams?.(p)
    return p
  }

  /** ---------- ยอดรับซื้อสด (PurchaseTotalPanel) ---------- */
  // buy-report ไม่มี param สินค้า — species_like กรองฝั่งหน้าเว็บใน panel
  const purchaseTotalQuery = (report) => {
    const p = buildParams(report)
    p.delete("species_like")
    p.delete("program_id")
    p.delete("round_no")
    return p.toString()
  }
  // เรียกระหว่าง render ได้ — ห้ามใช้ validate() ตรงนี้ เพราะมันเรียก setErrors
  const isDateRangeInvalid = () => {
    if (filters.allTime) return false
    if (!filters.startDate || !filters.endDate) return true
    return new Date(filters.endDate) < new Date(filters.startDate)
  }

  /** ---------- Download / Preview / Print ---------- */
  const doDownload = async (report) => {
    if (downloadingRef.current || excelBusy) return
    const errs = validate(report)
    if (Object.keys(errs).length) return
    downloadingRef.current = true

    const isPdf = isPdfType(report.type)
    // เปิดแท็บไว้ก่อนภายในคลิก (Safari บน iPhone/iPad/Mac บล็อก window.open หลัง await)
    // คืน null บน Android / แอปที่ติดตั้งบนมือถือ-ไอแพด → showBlob จะบันทึก/เปิด share sheet แทน
    const preOpenWin = isPdf ? prepareDocWindow(report.title || "รายงาน") : null

    try {
      setDownloading(true)
      const params = buildParams(report)
      const endpoint = typeof report.endpoint === "function" ? report.endpoint(filters) : report.endpoint

      if (report.type === "excel") {
        const { blob, filename } = await apiDownload(`${endpoint}?${params.toString()}`)
        await saveBlob(blob, filename && filename !== "download" ? filename : `${report.key}_${filters.allTime ? "all-time" : `${filters.startDate || ""}_${filters.endDate || ""}`}.xlsx`)
        return
      }

      if (isPdf) {
        if (report.type !== "hr_pdf") params.set("preview", "false")

        const { blob, filename } = await apiDownload(`${endpoint}?${params.toString()}`)
        await showBlob(blob, filename && filename !== "download" ? filename : `${report.key}.pdf`, preOpenWin)
        if (preOpenWin && !preOpenWin.closed) {
          setTimeout(() => {
            try {
              preOpenWin.focus()
              preOpenWin.print()
            } catch { /* ignore */ }
          }, 1200)
        }
        return
      }

      // json
      const json = await apiAuth(`${endpoint}?${params.toString()}`)
      setPreviewJson(json)
      await saveBlob(new Blob([JSON.stringify(json, null, 2)], { type: "application/json" }), `${report.key}.json`)
    } catch (err) {
      console.error(err)
      closeDocWindow(preOpenWin)
      toast.error("เปิดรายงานไม่สำเร็จ", { description: reportErrorMessage(err) })
    } finally {
      downloadingRef.current = false
      setDownloading(false)
    }
  }

  /** PDF path (endpoint + same query) for the Excel twin — null when the form is invalid.
   *  No `preview` param: that one is PDF-only. ExcelDownloadButton maps it via excelUrl(). */
  const excelPdfPath = (report) => {
    if (Object.keys(validate(report)).length) return null
    const endpoint = typeof report.endpoint === "function" ? report.endpoint(filters) : report.endpoint
    const qs = buildParams(report).toString()
    return qs ? `${endpoint}?${qs}` : endpoint
  }

  const resetForm = () =>
    setFilters({
      startDate: firstDayThisMonth,
      endDate: todayIso(),
      allTime: true,
      cropStartDate: cropYearStartIso(),
      cropEndDate: todayIso(),
      productId: "",
      specId: "",
      branchId: branchLock.activeKey,
      klangId: "",
      memberId: "",
      assoId: "",
      assoName: "",
      memberName: "",
      applyPosition: "",
      klangIds: "",
      customReportCode: "",
      programIds: null,
      roundNo: "",
      speciesLike: "",
      addrLine4: "",
      addrLine5: "",
      planYear: "",
      planId: "",
      specIds: "",
      month: String(new Date().getMonth() + 1),
      yearBE: String(new Date().getFullYear() + 543),
      fiscalYear: String(currentFiscalYearBE()),
      employeeId: "",
      loanId: "",
      exitType: "",
      oooStatus: "approved",
      showSensitive: false,
      asOf: todayIso(),
      businessId: "",
      splitBusiness: false,

      includeInactive: false, // แสดงสเปคที่ปิดใช้งาน (PR 127)
    })

  /** ---------- UI helpers ---------- */
  const LoadRetry = ({ message, onRetry }) => (
    <p role="alert" className={errorTextCls}>
      {message}{" "}
      <button type="button" onClick={onRetry} className="cursor-pointer font-semibold underline">ลองใหม่</button>
    </p>
  )

  const FieldError = ({ name }) => (errors[name] ? <div className={errorTextCls}>{errors[name]}</div> : null)

  const withEmpty = (opts, emptyLabel = "— เลือก —") => [{ id: "", label: emptyLabel }, ...opts]

  const FormDates = ({ report }) => {
    if (!(report.require.includes("startDate") || report.require.includes("endDate"))) return null
    return (
      <>
        <div>
          <label className={labelCls}>วันที่เริ่มต้น</label>
          <DateInput value={filters.startDate} onChange={(e) => setFilter("startDate", e.target.value)} error={!filters.allTime && !!errors.startDate} disabled={filters.allTime} />
          {!filters.allTime && <FieldError name="startDate" />}
        </div>
        <div>
          <label className={labelCls}>วันที่สิ้นสุด</label>
          <DateInput value={filters.endDate} onChange={(e) => setFilter("endDate", e.target.value)} error={!filters.allTime && !!errors.endDate} disabled={filters.allTime} />
          {!filters.allTime && <FieldError name="endDate" />}
        </div>
        {!report.cropYearDates && (
          <div className="flex items-end">
            <AllTimeToggle size="sm" active={filters.allTime} onChange={(v) => setFilter("allTime", v)} className="w-full md:pointer-fine:min-h-[46px]" />
          </div>
        )}
      </>
    )
  }

  const FormPlanId = () => (
    <div>
      <label className={labelCls}>
        ปีแผนงาน (พ.ศ.) <span className="text-red-500">*</span>
      </label>
      <ComboBox
        options={withEmpty(YEAR_OPTIONS, "— เลือกปี —")}
        value={filters.planYear}
        onChange={(v) => { setFilter("planYear", v); setErrors((e) => ({ ...e, planId: undefined })) }}
        placeholder="— เลือกปี —"
        error={!!errors.planId}
        title="ปีแผนงาน"
      />
      <FieldError name="planId" />
      {!errors.planId && planInfo.status === "loading" && <p className={helpTextCls}>กำลังตรวจแผนงานปี {planInfo.year}…</p>}
      {!errors.planId && planInfo.status === "missing" && <p className={errorTextCls}>ยังไม่มีแผนงานปี {planInfo.year}</p>}
      {!errors.planId && planInfo.status === "error" && <p className={errorTextCls}>ตรวจแผนงานไม่สำเร็จ ลองเลือกปีใหม่</p>}
    </div>
  )

  /** หลายสเปค (P20–P26): เลือกจากรายการแล้วแสดงเป็นชิป — ส่ง spec_id ซ้ำ key */
  const FormSpecMulti = ({ note }) => {
    const picked = parseCsvInts(filters.specIds)
    const labelOf = (id) => specOptions.find((o) => String(o.id) === String(id))?.label || `สเปค #${id}`
    return (
      <div className="md:col-span-3">
        <label className={labelCls}>รายการสินค้า (เลือกได้หลายรายการ · ไม่บังคับ)</label>
        <ComboBox
          options={specOptions.filter((o) => !picked.includes(Number(o.id)))}
          value=""
          onChange={(v) => v && setFilter("specIds", toggleCsvId(filters.specIds, v))}
          placeholder={loadingSpecs ? "— กำลังโหลด… —" : "— เพิ่มรายการสินค้า —"}
          loading={loadingSpecs}
          searchable
          title="รายการสินค้า"
        />
        {picked.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {picked.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter("specIds", toggleCsvId(filters.specIds, id))}
                className="rounded-full border border-emerald-500 bg-emerald-50 px-3 py-1 text-sm text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-200"
                aria-label={`เอา ${labelOf(id)} ออก`}
              >
                {labelOf(id)} ✕
              </button>
            ))}
            <button type="button" onClick={() => setFilter("specIds", "")} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-700/50 dark:text-slate-100">
              ล้าง
            </button>
          </div>
        )}
        <p className={helpTextCls}>{note || "ไม่เลือก = ทุกสินค้า"}</p>
      </div>
    )
  }

  /** สินค้ารายการเดียว (P07, P13 ไม่บังคับ · P26 บังคับ) — ส่ง spec_id ตัวเดียว */
  const FormSpecOnly = ({ requiredSpec = false, note, codeLabel = false }) => {
    const title = codeLabel ? "รหัสสินค้า" : "รายการสินค้า"
    // codeLabel: ขึ้นรหัสหน้าชื่อ ให้ค้นด้วยรหัสได้
    const options = codeLabel ? specOptions.map((o) => ({ ...o, label: `${o.id} · ${o.label}` })) : specOptions
    return (
    <div>
      <label className={labelCls}>
        {title}{requiredSpec ? <span className="text-red-500"> *</span> : " (ไม่บังคับ)"}
      </label>

      <ComboBox
        options={requiredSpec ? options : withEmpty(options, "— ทุกสินค้า —")}
        searchable
        value={filters.specId}
        onChange={(v) => setFilter("specId", v)}
        placeholder={requiredSpec ? "— เลือกสินค้า —" : "— ทุกสินค้า —"}
        loading={loadingSpecs}
        disabled={specLoadFailed}
        error={!!(requiredSpec && errors.specId)}
        title={title}
        ariaLabel={title}
      />

      {requiredSpec && <FieldError name="specId" />}
      {specLoadFailed
        ? <LoadRetry message="โหลดรายการสินค้าไม่สำเร็จ" onRetry={loadSpecs} />
        : <p className={helpTextCls}>{note || (requiredSpec ? "ต้องเลือก 1 รายการ" : "ไม่เลือก = ทุกสินค้า")}</p>}
    </div>
    )
  }

  const FormBranchKlang = ({ requireBranch = false, showKlang = true, allBranches = false }) => (
    <>
      <div>
        <label className={labelCls}>
          สาขา{requireBranch && <span className="text-red-500"> *</span>}
        </label>

        <ComboBox
          options={withEmpty(branchOptions, allBranches && !branchLock.locked ? "— ทุกสาขา —" : "— เลือก —")}
          value={filters.branchId}
          onChange={(v) => setFilters((p) => ({ ...p, branchId: v, klangId: "" }))}
          placeholder={allBranches && !branchLock.locked ? "— ทุกสาขา —" : "— เลือก —"}
          loading={loadingOptions}
          error={!!(requireBranch && errors.branchId)}
          disabled={branchLock.locked || branchLoadFailed}
          title="สาขา"
          ariaLabel="สาขา"
        />

        {requireBranch && <FieldError name="branchId" />}
        {branchLoadFailed && <LoadRetry message="โหลดรายชื่อสาขาไม่สำเร็จ" onRetry={loadBranches} />}
        {branchLock.locked ? <BranchLockNote /> : allBranches && !filters.branchId && !branchLoadFailed && <p className={helpTextCls}>ไม่เลือก = ทุกสาขา</p>}
      </div>

      {showKlang ? (
        <div>
          <label className={labelCls}>คลัง (ไม่บังคับ)</label>

          <ComboBox
            options={withEmpty(klangOptions, "— ทั้งหมด —")}
            value={filters.klangId}
            onChange={(v) => setFilter("klangId", v)}
            placeholder="— ทั้งหมด —"
            loading={loadingKlangs}
            disabled={!filters.branchId || klangLoadFailed}
            title="คลัง"
            ariaLabel="คลัง"
          />

          {klangLoadFailed
            ? <LoadRetry message="โหลดรายชื่อคลังไม่สำเร็จ" onRetry={() => setKlangReload((n) => n + 1)} />
            : !filters.branchId && <p className={helpTextCls}>เลือกสาขาก่อนจึงเลือกคลังได้</p>}
        </div>
      ) : null}
    </>
  )

  const FormShareIdentity = ({ report }) => {
    const req = report?.require || []
    const opt = report?.optional || []
    const any = report?.requireAny || []

    const inAny = (field) =>
      any.some((g) => Array.isArray(g) && g.includes(field))

    const showMember = req.includes("memberId") || opt.includes("memberId") || inAny("memberId")
    const showAsso = req.includes("assoId") || opt.includes("assoId") || inAny("assoId")

    if (!showMember && !showAsso) return null

    const needMember = req.includes("memberId") || inAny("memberId")
    const needAsso = req.includes("assoId") || inAny("assoId")

    const memberLabel = report?.memberLabel || "เลขสมาชิก"
    const memberPlaceholder = report?.memberPlaceholder || "เช่น 11263"
    const memberHelp =
      report?.memberHelp ||
      "ใส่เพื่อดูเฉพาะสมาชิกคนนี้ หรือเว้นว่างเพื่อดูทั้งหมด"

    const assoLabel = report?.assoLabel || "รหัสลูกค้าทั่วไป"
    const assoPlaceholder = report?.assoPlaceholder || "รหัสลูกค้าทั่วไป"
    const assoHelp =
      report?.assoHelp || "ใช้แทนเลขสมาชิกได้"

    return (
      <>
        {showMember && report?.memberNameSearch ? (
          <div className="md:col-span-2">
            <label htmlFor="report-member-name" className={labelCls}>ค้นหาสมาชิกจากชื่อ</label>
            <MemberSearchBox
              inputId="report-member-name"
              ariaLabel="ค้นหาสมาชิกจากชื่อ"
              pickKey="member_id"
              valueLabel={filters.memberName || ""}
              onPick={(r) => {
                setFilters((p) => ({ ...p, memberId: String(r.member_id), memberName: `${personLabel(r)} · สมาชิก ${r.member_id}` }))
                setErrors((e) => ({ ...e, memberId: undefined }))
              }}
              onClear={() => setFilters((p) => ({ ...p, memberId: "", memberName: "" }))}
            />
          </div>
        ) : null}
        {showMember ? (
          <div>
            <label className={labelCls}>
              {memberLabel} {needMember && <span className="text-red-500">*</span>}
            </label>
            <input
              className={cx(baseField, errors.memberId && "border-red-400 ring-2 ring-red-300/70")}
              placeholder={memberPlaceholder}
              value={filters.memberId}
              onChange={(e) => setFilters((p) => ({ ...p, memberId: e.target.value, memberName: "" }))}
            />
            <FieldError name="memberId" />
            <p className={helpTextCls}>{memberHelp}</p>
          </div>
        ) : null}

        {showAsso ? (
          <div>
            <label className={labelCls}>
              {assoLabel} {needAsso && <span className="text-red-500">*</span>}
            </label>
            <input
              className={cx(baseField, errors.assoId && "border-red-400 ring-2 ring-red-300/70")}
              placeholder={assoPlaceholder}
              value={filters.assoId}
              onChange={(e) => setFilter("assoId", e.target.value)}
            />
            <FieldError name="assoId" />
            <p className={helpTextCls}>{assoHelp}</p>
          </div>
        ) : null}
      </>
    )
  }

  const FormCustomReportCode = () => (
    <div>
      <label className={labelCls}>
        รหัสรายงาน <span className="text-red-500">*</span>
      </label>
      <input
        className={cx(baseField, errors.customReportCode && "border-red-400 ring-2 ring-red-300/70")}
        placeholder="เช่น member-signup"
        value={filters.customReportCode}
        onChange={(e) => setFilter("customReportCode", e.target.value)}
      />
      <FieldError name="customReportCode" />
    </div>
  )

  const FormShareKlangIds = () => (
    <div className="md:col-span-3">
      <label className={labelCls}>คลังหลายรายการ (ไม่บังคับ)</label>
      <input
        className={baseField}
        placeholder="รหัสคลัง (ตัวเลข) เช่น 1,2,3"
        value={filters.klangIds}
        onChange={(e) => setFilter("klangIds", e.target.value)}
      />

      {klangOptions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {klangOptions.map((k) => {
            const selected = parseCsvInts(filters.klangIds).includes(Number(k.id))
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => setFilter("klangIds", toggleCsvId(filters.klangIds, k.id))}
                className={cx(
                  "rounded-full border px-3 py-1 text-sm transition",
                  selected
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-200 dark:border-emerald-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:bg-slate-700/50 dark:text-slate-100 dark:border-slate-600"
                )}
              >
                {k.label}
                {selected ? " ✓" : ""}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setFilter("klangIds", "")}
            className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700 hover:bg-slate-50 dark:bg-slate-700/50 dark:text-slate-100 dark:border-slate-600"
            title="ล้างคลังที่เลือก"
          >
            ล้าง
          </button>
        </div>
      )}

      <p className={helpTextCls}>
        {klangOptions.length > 0 ? "กดเลือกได้หลายคลัง หรือเว้นว่างเพื่อรวมทุกคลัง" : "เว้นว่างเพื่อรวมทุกคลัง"}
      </p>
    </div>
  )

  const FormPrograms = () => {
    const picked = parseCsvInts(filters.programIds)
    const chipCls = (on) => cx(
      "min-h-touch rounded-full border px-3 py-1 text-sm transition duration-200 md:min-h-0",
      on
        ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-200 dark:border-emerald-700"
        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:bg-slate-700/50 dark:text-slate-100 dark:border-slate-600"
    )
    return (
      <div className="min-w-0 md:col-span-3">
        <span id="report-programs-label" className={labelCls}>โครงการ (ไม่บังคับ)</span>
        {programsLoadFailed ? (
          <LoadRetry message="โหลดรายชื่อโครงการไม่สำเร็จ" onRetry={loadPrograms} />
        ) : loadingPrograms ? (
          <p className={helpTextCls}>กำลังโหลดรายชื่อโครงการ…</p>
        ) : (
          <>
            <div role="group" aria-labelledby="report-programs-label" className="mt-1 flex flex-wrap gap-2">
              {programOptions.map((o) => {
                const on = picked.includes(Number(o.id))
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFilter("programIds", toggleCsvId(filters.programIds, o.id))}
                    className={chipCls(on)}
                  >
                    {o.label}{on ? " ✓" : ""}
                  </button>
                )
              })}
              {picked.length > 0 && (
                <button type="button" onClick={() => setFilter("programIds", "")} className={chipCls(false)} title="ล้างโครงการที่เลือก">
                  ล้าง
                </button>
              )}
            </div>
            <p className={helpTextCls}>
              ไม่เลือก = ทุกโครงการ · เลือกเฉพาะโครงการชะลอฯ = หัวรายงานเป็น "โครงการชะลอการขายข้าวจากเกษตรกร" พร้อมหมายเหตุโครงการ
            </p>
          </>
        )}
      </div>
    )
  }

  const renderReportForm = (report) => {
    if (!report) return null

    // จัดการฟอร์มสำหรับ Plan Reports
    if (report.badge === "PLAN") {
      const requireBranch = report.require.includes("branchId")
      return (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <FormPlanId />
            {requireBranch && <FormBranchKlang requireBranch={true} showKlang={false} />}
          </div>
          <p className={helpTextCls}>
            กดปุ่ม <span className="font-semibold">🖨️</span> เพื่อเปิด PDF แล้วพิมพ์ ข้อมูลตามปีแผนงานที่เลือก
          </p>
        </>
      )
    }

    if (report.type === "phase1_pdf") {
      const req = report.require || []
      const opt = report.optional || []

      const hasDates = req.includes("startDate") || req.includes("endDate")
      const hasBranch = req.includes("branchId") || opt.includes("branchId")
      const requireBranch = req.includes("branchId")
      const hasMember = req.includes("memberId") || opt.includes("memberId") || req.includes("assoId") || opt.includes("assoId")
      const hasKlangIds = req.includes("klangIds") || opt.includes("klangIds")
      const hasSpec = req.includes("specId") || opt.includes("specId")
      const hasSpecs = opt.includes("specIds")
      const hasKlang = req.includes("klangId") || opt.includes("klangId")
      const hasSpeciesLike = opt.includes("speciesLike")
      const hasPrograms = opt.includes("programIds")
      const hasRoundNo = opt.includes("roundNo")

      return (
        <>
          {report.scopeNote && (
            <p className="mb-3 inline-flex rounded-xl bg-sky-50 px-3 py-1.5 text-sm text-sky-800 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-200 dark:ring-sky-500/30">
              {report.scopeNote}
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-3">
            {hasDates && <FormDates report={report} />}
            {hasBranch && <FormBranchKlang requireBranch={requireBranch} showKlang={hasKlang} allBranches={!!report.allBranchesOption} />}
            {report.partnerSearch && (
              <div className="md:col-span-2">
                <label htmlFor="report-partner" className={labelCls}>คู่ค้า (ไม่บังคับ)</label>
                <MemberSearchBox
                  inputId="report-partner"
                  includeCompanies
                  ariaLabel="คู่ค้า"
                  placeholder="ทุกคู่ค้า"
                  searchPlaceholder="พิมพ์ชื่อ / รหัสสมาชิก / เลขบัตร / เลขภาษี"
                  emptyText="ไม่พบคู่ค้าที่ตรงกับคำค้น"
                  valueLabel={filters.assoName || (filters.assoId ? "เลือกคู่ค้าแล้ว" : "")}
                  onPick={(r) => setFilters((p) => ({ ...p, assoId: String(r.asso_id), assoName: personLabel(r) }))}
                  onClear={() => setFilters((p) => ({ ...p, assoId: "", assoName: "" }))}
                />
                <p className={helpTextCls}>ไม่เลือก = ทุกคู่ค้า</p>
              </div>
            )}
            {hasSpec && <FormSpecOnly requiredSpec={req.includes("specId")} note={report.specNote} codeLabel={!!report.specCodeLabel} />}
            {hasSpeciesLike && (
              <div>
                <label className={labelCls}>ชื่อพันธุ์ข้าว (ไม่บังคับ)</label>
                <ComboBox
                  options={withEmpty(speciesOptions, "— ทุกพันธุ์ —")}
                  searchable
                  value={filters.speciesLike}
                  onChange={(v) => setFilter("speciesLike", v)}
                  placeholder="— ทุกพันธุ์ —"
                  loading={loadingSpecies}
                  disabled={speciesLoadFailed}
                  title="ชื่อพันธุ์ข้าว"
                  ariaLabel="ชื่อพันธุ์ข้าว"
                />
                {speciesLoadFailed
                  ? <LoadRetry message="โหลดรายชื่อพันธุ์ข้าวไม่สำเร็จ" onRetry={loadSpecies} />
                  : <p className={helpTextCls}>ไม่เลือก = ทุกพันธุ์</p>}
              </div>
            )}
            {hasSpecs && <FormSpecMulti note={report.specNote} />}
            {hasRoundNo && (
              <div className="min-w-0">
                <label htmlFor="report-round-no" className={labelCls}>ครั้งที่ส่งเบิก (ไม่บังคับ)</label>
                <input
                  id="report-round-no"
                  className={baseField}
                  inputMode="numeric"
                  placeholder="เช่น 1"
                  value={filters.roundNo}
                  onChange={(e) => setFilter("roundNo", e.target.value)}
                />
                <p className={helpTextCls}>เว้นว่าง = พิมพ์ (ครั้งที่ ......) ไว้ให้เขียนเอง</p>
              </div>
            )}
            {hasPrograms && <FormPrograms />}
            {(opt.includes("includeInactive") || opt.includes("showClosedSpecs")) && (
              <label className="flex min-h-touch cursor-pointer items-center gap-3 self-end text-sm text-slate-700 md:min-h-[46px] md:col-span-3 dark:text-slate-200">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 cursor-pointer accent-indigo-600"
                  checked={includeInactive}
                  onChange={(e) => {
                    const on = e.target.checked
                    setFilters((p) => {
                      if (on) return { ...p, includeInactive: true }
                      // ปิดตัวเลือก → เอาสเปคที่ปิดใช้งานออกจากรายการที่เลือกไว้ (ไม่อยู่ในรายการแล้ว)
                      const closedIds = new Set(specOptions.filter((o) => o.closed).map((o) => String(o.id)))
                      return {
                        ...p,
                        includeInactive: false,
                        specId: closedIds.has(String(p.specId)) ? "" : p.specId,
                        specIds: parseCsvInts(p.specIds).filter((id) => !closedIds.has(String(id))).join(","),
                      }
                    })
                  }}
                />
                <span className="min-w-0">แสดงสเปคที่ปิดใช้งาน{opt.includes("includeInactive") ? <span className="text-gray-500 dark:text-gray-400"> (รายงานจะมีแถวของสเปคที่ปิดแล้วด้วย)</span> : null}</span>
              </label>
            )}
            {report.memberSearch ? (
              <div className="md:col-span-3">
                <label htmlFor="report-member" className={labelCls}>
                  ค้นหาสมาชิก <span className="text-red-500">*</span>
                </label>
                <MemberSearchBox
                  inputId="report-member"
                  ariaLabel="ค้นหาสมาชิก"
                  valueLabel={filters.assoName || (filters.assoId ? "เลือกสมาชิกแล้ว" : "")}
                  error={!!errors.assoId}
                  onPick={(r) => {
                    setFilters((p) => ({ ...p, assoId: String(r.asso_id), assoName: personLabel(r) }))
                    setErrors((e) => ({ ...e, assoId: undefined }))
                  }}
                  onClear={() => setFilters((p) => ({ ...p, assoId: "", assoName: "" }))}
                />
                <FieldError name="assoId" />
                <p className={helpTextCls}>
                  เลือกสมาชิก/ลูกค้าที่ต้องการดูประวัติซื้อข้าวเปลือก แล้วกดพิมพ์ PDF
                </p>
              </div>
            ) : hasMember && !report.partnerSearch ? (
              <FormShareIdentity report={report} />
            ) : null}
            {hasKlangIds && <FormShareKlangIds />}
          </div>
          <p className={helpTextCls}>
            กดปุ่ม <span className="font-semibold">🖨️</span> เพื่อเปิดและพิมพ์รายงาน PDF
          </p>
        </>
      )
    }

    if (report.type === "hr_pdf") {
      const req = report.require || []
      const opt = report.optional || []
      const has = (f) => req.includes(f) || opt.includes(f)
      const star = (f) => (req.includes(f) ? <span className="text-red-500"> *</span> : null)
      return (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {has("month") && (
              <div>
                <label className={labelCls}>เดือน{star("month")}</label>
                <ComboBox options={report.wholeYearOption ? WHOLE_YEAR_MONTH_OPTIONS : THAI_MONTH_OPTIONS} value={filters.month} onChange={(v) => setFilter("month", v)} title="เดือน" error={!!errors.month} />
                <FieldError name="month" />
              </div>
            )}
            {has("yearBE") && (
              <div>
                <label className={labelCls}>ปี (พ.ศ.){star("yearBE")}</label>
                <input inputMode="numeric" maxLength={4} className={cx(baseField, "tabular-nums", errors.yearBE && "border-red-400 ring-2 ring-red-300/70")} value={filters.yearBE} onChange={(e) => setFilter("yearBE", e.target.value.replace(/\D/g, ""))} placeholder="เช่น 2569" />
                <FieldError name="yearBE" />
                {report.yearCE && <p className={helpTextCls}>ต้องมีการคำนวณเงินเดือนของเดือนนั้นแล้ว</p>}
              </div>
            )}
            {has("fiscalYear") && (
              <div>
                <label className={labelCls}>ปีงบประมาณ (พ.ศ.){star("fiscalYear")}</label>
                <input inputMode="numeric" maxLength={4} className={cx(baseField, "tabular-nums", errors.fiscalYear && "border-red-400 ring-2 ring-red-300/70")} value={filters.fiscalYear} onChange={(e) => setFilter("fiscalYear", e.target.value.replace(/\D/g, ""))} placeholder="เช่น 2569" />
                <FieldError name="fiscalYear" />
                <p className={helpTextCls}>1 เม.ย. – 31 มี.ค.{req.includes("fiscalYear") ? "" : " · เว้นว่าง = ปีปัจจุบัน"}</p>
              </div>
            )}
            {(has("startDate") || has("endDate")) && (
              <>
                <div>
                  <label className={labelCls}>ตั้งแต่วันที่{star("startDate")}</label>
                  <DateInput value={filters.startDate} onChange={(e) => setFilter("startDate", e.target.value)} error={!filters.allTime && !!errors.startDate} disabled={filters.allTime} />
                  {!filters.allTime && <FieldError name="startDate" />}
                </div>
                <div>
                  <label className={labelCls}>ถึงวันที่{star("endDate")}</label>
                  <DateInput value={filters.endDate} onChange={(e) => setFilter("endDate", e.target.value)} error={!filters.allTime && !!errors.endDate} disabled={filters.allTime} />
                  {!filters.allTime && <FieldError name="endDate" />}
                </div>
                <div className="flex items-end">
                  <AllTimeToggle size="sm" active={filters.allTime} onChange={(v) => setFilter("allTime", v)} className="w-full md:pointer-fine:min-h-[46px]" />
                </div>
              </>
            )}
            {has("asOf") && (
              <div className="min-w-0">
                <label htmlFor="doc-as-of" className={labelCls}>หนี้คงเหลือ ณ วันที่</label>
                <DateInput id="doc-as-of" value={filters.asOf} onChange={(e) => setFilter("asOf", e.target.value)} />
              </div>
            )}
            {has("branchId") && <FormBranchKlang requireBranch={req.includes("branchId")} showKlang={false} allBranches={!!report.allBranchesOption} />}
            {report.businessFilter && businessReady && (
              <>
                <div className="min-w-0">
                  <label htmlFor="doc-business" className={labelCls}>ธุรกิจ</label>
                  <SelectDropdown id="doc-business" options={businessSelectOptions} value={filters.businessId} onChange={(v) => setFilter("businessId", v)} />
                </div>
                <label className="flex min-h-touch cursor-pointer items-center gap-3 self-end text-sm text-slate-700 md:min-h-[46px] dark:text-slate-200">
                  <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-indigo-600" checked={!!filters.splitBusiness} onChange={(e) => setFilter("splitBusiness", e.target.checked)} />
                  <span className="min-w-0">แยกตามธุรกิจ <span className="text-gray-500 dark:text-gray-400">(แต่ละสาขาแบ่งกลุ่มตามธุรกิจ)</span></span>
                </label>
              </>
            )}
            {has("exitType") && (
              <div>
                <label className={labelCls}>ประเภทการพ้นสภาพ</label>
                <ComboBox options={EXIT_TYPE_OPTIONS} value={filters.exitType} onChange={(v) => setFilter("exitType", v)} title="ประเภทการพ้นสภาพ" />
              </div>
            )}
            {has("oooStatus") && (
              <div>
                <label htmlFor="doc-ooo-status" className={labelCls}>สถานะคำขอ</label>
                <SelectDropdown id="doc-ooo-status" options={OOO_STATUS_OPTIONS} value={filters.oooStatus} onChange={(v) => setFilter("oooStatus", v)} />
              </div>
            )}
            {has("employeeId") && (
              <div>
                <label className={labelCls}>รหัสพนักงาน{star("employeeId")}</label>
                <input inputMode="numeric" className={cx(baseField, "tabular-nums", errors.employeeId && "border-red-400 ring-2 ring-red-300/70")} value={filters.employeeId} onChange={(e) => setFilter("employeeId", e.target.value.trim())} placeholder="เช่น 610400001" />
                <FieldError name="employeeId" />
                {!req.includes("employeeId") && report.employeeHelp && <p className={helpTextCls}>{report.employeeHelp}</p>}
              </div>
            )}
            {has("applyPosition") && (
              <div>
                <label htmlFor="doc-apply-position" className={labelCls}>ตำแหน่งที่สมัคร</label>
                <input id="doc-apply-position" className={baseField} value={filters.applyPosition || ""} onChange={(e) => setFilter("applyPosition", e.target.value)} placeholder="เว้นว่างได้ — เขียนเองบนกระดาษ" />
              </div>
            )}
            {has("loanId") && (
              <div>
                <label className={labelCls}>เลขที่สัญญาเงินกู้{star("loanId")}</label>
                <input inputMode="numeric" className={cx(baseField, "tabular-nums", errors.loanId && "border-red-400 ring-2 ring-red-300/70")} value={filters.loanId} onChange={(e) => setFilter("loanId", e.target.value.trim())} placeholder="รหัสสัญญา (ตัวเลข)" />
                <FieldError name="loanId" />
              </div>
            )}
            {has("showSensitive") && (
              <label className="flex items-center gap-2 self-end pb-3 text-sm text-slate-700 dark:text-slate-200">
                <input type="checkbox" className="size-4 accent-indigo-600" checked={!!filters.showSensitive} onChange={(e) => setFilter("showSensitive", e.target.checked)} />
                แสดงเลขบัตร/บัญชีธนาคารเต็ม
              </label>
            )}
          </div>
          <p className={helpTextCls}>
            กดปุ่ม <span className="font-semibold">🖨️</span> เพื่อเปิด PDF{report.xlsx ? " หรือดาวน์โหลด Excel" : ""}
          </p>
        </>
      )
    }

    return null
  }

  const reportObj = REPORTS.find((r) => r.key === activeReport)
  // รายชื่อโครงการยังไม่พร้อม → ห้ามดาวน์โหลด ไม่งั้นจะกลายเป็น "ทุกโครงการ" โดยผู้ใช้ไม่รู้
  const programsPending = !!reportObj?.optional?.includes("programIds") && filters.programIds === null
  const roundNo = reportObj?.optional?.includes("roundNo") ? String(filters.roundNo || "").trim() : ""
  const roundSuffix = roundNo ? ` (ครั้งที่ ${roundNo})` : ""

  const openReport = (key) => {
    drillParams((p) => {
      REPORT_PARAM_KEYS.forEach((k) => p.delete(k))
      p.set("report", key)
      return p
    }, "คลังเอกสาร & รายงาน")
  }

  const backToPicker = () => {
    if (location.state?.backLabel && canGoBack()) {
      navigate(-1)
      return
    }
    // เปิดจากลิงก์ตรง ไม่มีหน้าเลือกรายงานใน history
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev)
      REPORT_PARAM_KEYS.forEach((k) => p.delete(k))
      return p
    }, { replace: true })
  }

  return (
    <div className="min-h-dvh bg-white text-black dark:bg-slate-900 dark:text-white rounded-2xl text-[15px] md:text-base documents-page">
      <style>{`
        .documents-page button:not(:disabled):not(.cursor-not-allowed):not(.cursor-wait):hover { cursor: pointer; }
        .documents-page [role="button"]:hover, .documents-page [role="option"]:hover { cursor: pointer; }
        
        /* สไตล์ตารางเพื่อให้มองแต่ละเซลล์ง่ายขึ้น */
        .documents-page table { border-collapse: collapse; width: 100%; margin-top: 1rem; }
        .documents-page th, .documents-page td { border: 1px solid #cbd5e1; padding: 0.75rem; text-align: left; }
        .documents-page th { background-color: #f8fafc; font-weight: 600; }
        .dark .documents-page th, .dark .documents-page td { border-color: #475569; }
        .dark .documents-page th { background-color: #1e293b; }
      `}</style>

      <div className="w-full p-5 md:p-6 lg:p-8">
        
        <PageTitle title="คลังเอกสาร & รายงาน" />

        {/* --- หน้าแรก: กล่องหมวดหมู่ 3 กล่อง พร้อม Dropdown ประจำกล่อง --- */}
        {!reportObj && (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">

            {/* กล่อง 1: รายงานซื้อขายข้าว (Phase 1) — แสดงเฉพาะผู้มีสิทธิ์ reports.phase1.* */}
            {allowedPhase1Reports().some((r) => !isPhase1Member(r)) && (
            <div className={cx(cardCls, "flex flex-col p-5 md:p-6")}>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-white/[.06] dark:text-gray-300">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20 6h-2.18c.07-.44.18-.88.18-1.36C18 2.54 15.86.5 13.31.5c-1.38 0-2.61.56-3.51 1.46L9 2.77l-.8-.81C7.3 1.06 6.07.5 4.69.5 2.14.5 0 2.54 0 4.64c0 .48.11.92.18 1.36H0v2h20V6zm-5.47 0H9.47C9.17 5.56 9 4.98 9 4.64c0-1.03.9-2.14 1.94-2.14.54 0 1.05.24 1.42.62L14 4.88l1.64-1.76C16.01 2.74 16.52 2.5 17.06 2.5 18.1 2.5 19 3.61 19 4.64c0 .34-.17.92-.47 1.36zM1 20c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V9H1v11zm8-8h6v2H9v-2z"/>
                  </svg>
                </div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">รายงานซื้อขายข้าว</h2>
              </div>
              <p className="mb-5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                ซื้อ/ขายข้าวเปลือกรายวัน รายคน แยกราคา ทะเบียนคุม และสรุปสาขา (PDF)
              </p>
              <div className="mt-auto">
                <ComboBox
                  options={allowedPhase1Reports().filter((r) => !isPhase1Member(r)).map((r) => ({ ...r, id: r.key, label: r.title }))}
                  placeholder="คลิกเพื่อเลือกรายงาน..."
                  title="รายงานซื้อขายข้าว"
                  value={null}
                  onChange={openReport}
                />
              </div>
            </div>
            )}

            {/* กล่อง 2: รายงานสมาชิกและทุนเรือนหุ้น (Phase 1) */}
            {allowedPhase1Reports().some(isPhase1Member) && (
            <div className={cx(cardCls, "flex flex-col p-5 md:p-6")}>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-white/[.06] dark:text-gray-300">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>
                  </svg>
                </div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">รายงานสมาชิก</h2>
              </div>
              <p className="mb-5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                ทะเบียนสมาชิก สมาชิกใหม่/ลาออก ทุนเรือนหุ้น และการจ่ายคืนค่าหุ้น (PDF)
              </p>
              <div className="mt-auto">
                <ComboBox
                  options={allowedPhase1Reports().filter(isPhase1Member).map((r) => ({ ...r, id: r.key, label: r.title }))}
                  placeholder="คลิกเพื่อเลือกรายงาน..."
                  title="รายงานสมาชิก"
                  value={null}
                  onChange={openReport}
                />
              </div>
            </div>
            )}

            {/* กล่อง: รายงาน Excel ซื้อขาย P20–P26 (สิทธิ์ order.reports) */}
            {allowedTradeReports().length > 0 && (
            <div className={cx(cardCls, "flex flex-col p-5 md:p-6")}>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-white/[.06] dark:text-gray-300">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm-1 7V3.5L18.5 9H13zM8 13h2l1 2 1-2h2l-2 3 2 3h-2l-1-2-1 2H8l2-3-2-3z"/>
                  </svg>
                </div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">รายงานซื้อขาย (Excel)</h2>
              </div>
              <p className="mb-5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                ทะเบียนคุมสาขา ซื้อ-ขายแยกราคา ทะเบียนรับซื้อ รายงานซื้อ/ขายรายวัน สรุปรับซื้อจากสมาชิก (P20–P27) ได้ทั้ง Excel และ PDF
              </p>
              <div className="mt-auto">
                <ComboBox
                  options={allowedTradeReports().map((r) => ({ ...r, id: r.key, label: r.title }))}
                  placeholder="คลิกเพื่อเลือกรายงาน..."
                  title="รายงานซื้อขาย (Excel)"
                  value={null}
                  onChange={openReport}
                />
              </div>
            </div>
            )}

            {/* กล่อง: รายงานฝ่ายบุคคล (สิทธิ์ report.hr.*) */}
            {allowedHrReports().length > 0 && (
            <div className={cx(cardCls, "flex flex-col p-5 md:p-6")}>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-white/[.06] dark:text-gray-300">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
                  </svg>
                </div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">รายงานฝ่ายบุคคล</h2>
              </div>
              <p className="mb-5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                เงินเดือน ประกันสังคม วันลา ทะเบียนพนักงาน การโยกย้าย เงินกู้ และ KPI (PDF / Excel)
              </p>
              <div className="mt-auto">
                <ComboBox
                  options={allowedHrReports().map((r) => ({ ...r, id: r.key, label: r.title }))}
                  placeholder="คลิกเพื่อเลือกรายงาน..."
                  title="รายงานฝ่ายบุคคล"
                  searchable
                  value={null}
                  onChange={openReport}
                />
              </div>
            </div>
            )}

            {/* กล่อง 3: รายงานแผนดำเนินงานประจำปี */}
            <div className={cx(cardCls, "flex flex-col p-5 md:p-6")}>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-white/[.06] dark:text-gray-300">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11z"/>
                  </svg>
                </div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">รายงานแผนดำเนินงาน</h2>
              </div>
              <p className="mb-5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                เอกสารแผนดำเนินงานประจำปี เลือกรูปแบบรายงานที่ต้องการ (รูปแบบที่ 01 ถึง 18)
              </p>
              <div className="mt-auto relative z-10">
                <ComboBox
                  options={PLAN_REPORTS.map((r) => ({ ...r, id: r.key, label: r.title }))}
                  placeholder="คลิกเพื่อเลือกรูปแบบ..."
                  value={null}
                  onChange={openReport}
                />
              </div>
            </div>


          </div>
        )}

        {/* --- Form Section for selected report --- */}
        {reportObj && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              doDownload(reportObj)
            }}
            className="rounded-2xl border border-slate-200 bg-white p-5 text-black shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white mt-2"
          >
            <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="text-xl font-semibold">{reportObj.title}</div>
              </div>

              <button
                type="button"
                onClick={backToPicker}
                className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 md:px-5 py-3 text-base font-semibold text-slate-700 shadow-sm transition-colors duration-200 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700/60 dark:text-white dark:hover:bg-slate-700/50 cursor-pointer"
                title="กลับไปหน้าเลือกรายงาน"
              >
                ← กลับไปเลือกรายงาน
              </button>
            </div>

            {renderReportForm(reportObj)}

            {reportObj.purchaseTotal && parseCsvInts(filters.programIds).length > 0 && (
              <p className={cx(helpTextCls, "mt-4")}>
                ยอดรับซื้อรวมด่วนแยกตามโครงการไม่ได้ — ดูยอดรวมในรายงาน PDF / Excel
              </p>
            )}
            {reportObj.purchaseTotal && parseCsvInts(filters.programIds).length === 0 && (
              <PurchaseTotalPanel
                key={reportObj.key}
                query={purchaseTotalQuery(reportObj)}
                speciesLike={filters.speciesLike}
                speciesNames={loadingSpecies ? null : speciesOptions.map((o) => o.label)}
                speciesFailed={speciesLoadFailed}
                onRetrySpecies={loadSpecies}
                datesInvalid={isDateRangeInvalid()}
              />
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={downloading || excelBusy || programsPending}
                aria-busy={downloading || undefined}
                className={cx(
                  "inline-flex items-center justify-center rounded-2xl bg-emerald-700 px-6 py-3 text-base font-semibold text-white " +
                    "shadow-sm transition-colors duration-200 hover:bg-emerald-800 active:bg-emerald-900 cursor-pointer",
                  (downloading || excelBusy) && "opacity-70 cursor-wait",
                  programsPending && "opacity-60 cursor-not-allowed"
                )}
              >
                {reportObj.type === "excel" ? (
                  downloading ? "กำลังเตรียมไฟล์..." : "⬇️ ดาวน์โหลด Excel"
                ) : isPdfType(reportObj.type) ? (
                  downloading ? (
                    "กำลังเตรียม PDF..."
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      <PrinterIcon className="-ml-0.5" />
                      พิมพ์ PDF{roundSuffix}
                    </span>
                  )
                ) : (
                  downloading ? "กำลังดึงข้อมูล..." : "ดาวน์โหลด"
                )}
              </button>

              {reportObj.xlsx && (
                <ExcelDownloadButton
                  key={reportObj.key}
                  label={`ดาวน์โหลด Excel${roundSuffix}`}
                  getPdfPath={() => excelPdfPath(reportObj)}
                  disabled={downloading || programsPending}
                  onBusyChange={setExcelBusy}
                  fallbackName={`${reportObj.key}${reportObj.require.includes("startDate") ? (filters.allTime ? "_all-time" : `_${filters.startDate}_${filters.endDate}`) : ""}.xlsx`}
                  className={cx(secondaryBtnCls, "disabled:opacity-60 disabled:cursor-not-allowed disabled:")}
                />
              )}

              <button
                type="button"
                onClick={resetForm}
                className={
                  "inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-6 py-3 text-base " +
                  "font-medium text-slate-700 shadow-sm transition-all duration-300 ease-out hover:bg-slate-100 hover:shadow-md " +
                  " active:scale-[.97] dark:border-slate-600 dark:bg-slate-700/60 dark:text-white " +
                  "dark:hover:bg-slate-700/50 dark:hover:shadow-lg cursor-pointer"
                }
              >
                รีเซ็ต
              </button>
            </div>

            {reportObj.slowAllBranchesHint && (downloading || excelBusy) && !scopedBranchId(filters.branchId) && (
              <p role="status" className="mt-3 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                <span
                  aria-hidden="true"
                  className="size-4 shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-emerald-700 dark:border-white/20 dark:border-t-emerald-400"
                />
                {reportObj.slowAllBranchesHint}
              </p>
            )}
          </form>
        )}

      </div>
    </div>
  )
}

export default Documents