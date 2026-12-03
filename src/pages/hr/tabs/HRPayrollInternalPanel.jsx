// src/pages/hr/tabs/HRPayrollInternalPanel.jsx
// ─────────────────────────────────────────────────────────────────────────────
// รายการหักภายใน (ระบบรู้ยอดเอง) + ภาพรวมรายการหักทั้งหมด — อยู่ใต้แท็บ "รายการหัก" (?sub=external)
//   GET   /hr/payroll?month=&year=     แถวเงินเดือนทั้งงวด (income_tax, deduct_reserve, deduct_ss, deduct_prov, deduct_loan,
//                                      deduct_slf … + overrides[] { field, amount, system_amount })
//   GET   /hr/payroll/periods/{y}/{m}  สถานะงวด — แก้ได้เฉพาะ "ร่าง"
//   PATCH /hr/payroll/{id}             { reason*, <field>: amount }  ปรับด้วยมือ (hr.payroll.adjust) — ค่าคงอยู่ผ่านคำนวณใหม่
//   kind "all" = ตารางอ่านอย่างเดียวรวมทุกรายการหัก · kind "in" = เลือกชนิดแล้วแก้ยอดทีละชนิด (เหตุผลหนึ่งข้อใช้กับทุกคนที่แก้)
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Info } from "lucide-react"
import { apiAuth } from "../../../lib/api"
import { useCan } from "../../../lib/permissions"
import { DEDUCTION_LINES, INTERNAL_DEDUCTION_LINES, fmtPayMonth, money, overrideMap, periodLabel, toNum, totalDeductions } from "../../../lib/payroll"
import { amountCents, externalCaps, externalChangedKeys, externalEntry, externalErrors, externalFormFrom } from "../../../lib/payrollExternal"
import { cardCls, cellInput, cx, baseField, labelCls, neutralBtnCls, segmentedCls, segmentedItemActiveCls, segmentedItemCls } from "../../../lib/styles"
import { Badge, ConfirmDialog, EmptyState, ErrorState, SkeletonCard, StickyActionBar, toast } from "../../../components/ui"
import StatusMsg from "../../../components/hr/StatusMsg"
import BranchFilter from "../../../components/hr/BranchFilter"
import { useBranchFilter } from "../../../components/hr/useBranchFilter"

const rowsOf = (d) => (Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [])
const nameOf = (r) => r.employee_name || `รหัส ${r.user_id ?? r.employee_id ?? ""}`
const AMOUNT = /^(\d+(\.\d{0,2})?|\.\d{1,2})$/
const mutedCls = "text-xs text-gray-500 dark:text-gray-400"
const inputCls = cx(cellInput, "!py-1.5 tabular-nums")
const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm min-h-11 md:pointer-fine:min-h-0")

// คอลัมน์ในภาพรวม → ช่องของ /hr/payroll/external (เงินกู้ชมรมไม่อยู่ในภาพรวม)
const EXT_OF = { deduct_slf: "slf", deduct_coop: "coop", deduct_work_guarantee: "work_guarantee", deduct_other: "other" }

const str = (v) => (v == null ? "" : String(Number(v)))

/** แท็บรายชนิดของรายการหักภายใน — ลำดับเดียวกับสลิป */
const INTERNAL_TYPES = INTERNAL_DEDUCTION_LINES

const drafts = new Map()

export default function HRPayrollInternalPanel({ ym, kind, guardRef, onOpenMonth }) {
  const { can } = useCan()
  const canAdjust = can("hr.payroll.adjust")
  const label = fmtPayMonth(ym.year, ym.month, { long: true })
  const draftKey = `${ym.year}-${ym.month}`

  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [forbidden, setForbidden] = useState("")
  const [period, setPeriod] = useState(null)
  const [periodReady, setPeriodReady] = useState(false)
  const [field, setField] = useState(INTERNAL_TYPES[0].key)
  const [form, setForm] = useState(() => drafts.get(draftKey) ?? {}) // `${id}:${field}` → ข้อความที่พิมพ์
  const [reason, setReason] = useState("")
  const [errors, setErrors] = useState({})
  const [msg, setMsg] = useState(null)
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState("")
  const [confirmReset, setConfirmReset] = useState(false)
  const root = useRef(null)
  const overview = kind === "all"
  // ภาพรวม: รายการหักภายนอก (กยศ./สหกรณ์/ค้ำประกัน/อื่นๆ) แก้ได้ผ่าน /hr/payroll/external — โหลดแยกจากแถวเงินเดือน
  const [extRows, setExtRows] = useState([])
  const [extForm, setExtForm] = useState({})
  const [extErrors, setExtErrors] = useState({})
  const caps = useMemo(() => externalCaps(extRows), [extRows])
  const loadExt = useCallback(() => {
    if (!overview) return
    apiAuth(`/hr/payroll/external/${ym.year}/${ym.month}`)
      .then((d) => {
        const list = rowsOf(d)
        const c = externalCaps(list)
        setExtRows(list)
        setExtForm(Object.fromEntries(list.map((r) => [r.employee_id, externalFormFrom(r, c)])))
        setExtErrors({})
      })
      .catch(() => { setExtRows([]); setExtForm({}) }) // ไม่มีสิทธิ์/backend ยังไม่รองรับ = แสดงอ่านอย่างเดียว
  }, [overview, ym.year, ym.month])
  useEffect(() => { loadExt() }, [loadExt])
  const extById = useMemo(() => new Map(extRows.map((r) => [String(r.employee_id), r])), [extRows])

  const load = useCallback(() => {
    setLoading(true)
    setError("")
    apiAuth(`/hr/payroll?month=${ym.month}&year=${ym.year}`)
      .then((d) => setRows(rowsOf(d)))
      .catch((e) => {
        if (e.status === 403) setForbidden(e.message || "ยังดูงวดนี้ไม่ได้")
        else setError(e.message || "โหลดรายการหักไม่สำเร็จ")
      })
      .finally(() => setLoading(false))
    apiAuth(`/hr/payroll/periods/${ym.year}/${ym.month}`)
      .then((d) => setPeriod(d && typeof d === "object" ? d : null))
      .catch(() => setPeriod(null)) // 404 = ยังไม่มีงวด = ร่าง
      .finally(() => setPeriodReady(true))
  }, [ym.year, ym.month])
  useEffect(() => { load() }, [load])

  const status = period?.status ?? "draft"
  const editable = canAdjust && periodReady && status === "draft" && !forbidden
  const extEditable = overview && can("hr.payroll.generate") && periodReady && status === "draft" && !forbidden && extRows.length > 0
  const anyEditable = editable || extEditable

  // แถวที่ยอดที่พิมพ์ต่างจากยอดในระบบ (ทุกชนิด — ข้ามแท็บชนิดแล้วไม่หาย)
  const edits = useMemo(() => {
    const byRow = new Map()
    for (const r of rows) {
      for (const t of INTERNAL_TYPES) {
        const v = form[`${r.id}:${t.key}`]
        if (v == null) continue
        const text = String(v).trim().replace(/,/g, "")
        const same = (text === "" ? 0 : Number(text)) === toNum(r[t.key])
        if (same && AMOUNT.test(text || "0")) continue
        if (!byRow.has(r.id)) byRow.set(r.id, { row: r, fields: {} })
        byRow.get(r.id).fields[t.key] = text
      }
    }
    return byRow
  }, [rows, form])
  const extDirtyRows = useMemo(
    () => (extEditable ? extRows.filter((r) => externalChangedKeys(r, extForm[r.employee_id], caps).length > 0) : []),
    [extEditable, extRows, extForm, caps],
  )
  // นับเป็น "คน" — คนเดียวแก้ทั้งภายในและภายนอกนับครั้งเดียว
  const dirtyIds = useMemo(() => {
    const ids = new Set(extDirtyRows.map((r) => String(r.employee_id)))
    for (const { row } of edits.values()) ids.add(String(row.user_id ?? row.employee_id))
    return ids
  }, [edits, extDirtyRows])
  const dirtyCount = dirtyIds.size

  useEffect(() => {
    if (loading) return
    if (dirtyCount === 0) drafts.delete(draftKey)
    else drafts.set(draftKey, form)
  }, [loading, dirtyCount, draftKey, form])

  const discard = useCallback(() => {
    drafts.delete(draftKey)
    setForm({})
    setErrors({})
    setExtErrors({})
    setExtForm(Object.fromEntries(extRows.map((r) => [r.employee_id, externalFormFrom(r, caps)])))
    setReason("")
    setMsg(null)
  }, [draftKey, extRows, caps])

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

  const dirtyByType = useMemo(() => {
    const c = {}
    for (const { fields } of edits.values()) for (const k of Object.keys(fields)) c[k] = (c[k] ?? 0) + 1
    return c
  }, [edits])

  const q = query.trim().toLowerCase()
  const bf = useBranchFilter(rows)
  const visible = useMemo(
    () => rows.filter((r) => bf.matches(r) && (!q || nameOf(r).toLowerCase().includes(q) || String(r.user_id ?? r.employee_id ?? "").includes(q))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, q, bf.branch],
  )
  const groups = useMemo(() => {
    const m = new Map()
    for (const r of visible) {
      const k = r.branch_name || "ไม่ระบุสาขา"
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(r)
    }
    return [...m]
  }, [visible])

  const onCell = (id, f, v) => {
    setForm((p) => ({ ...p, [`${id}:${f}`]: v }))
    setMsg(null)
    setErrors((e) => (e[`${id}:${f}`] ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== `${id}:${f}`)) : e))
  }

  const onNav = (e, col) => {
    if (e.nativeEvent.isComposing) return
    const step = e.key === "Enter" || e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
    if (!step) return
    e.preventDefault()
    const els = [...(root.current?.querySelectorAll(`input[data-col="${col}"]`) ?? [])]
    const at = els.indexOf(e.currentTarget)
    const next = els[at + step]
    if (next) { next.focus(); next.select() }
  }

  const onExtCell = (id, key, v) => {
    setExtForm((p) => ({ ...p, [id]: { ...p[id], [key]: v } }))
    setMsg(null)
    setExtErrors((e) => {
      if (!e[id]) return e
      const rest = { ...e[id] }
      delete rest[key]
      if (key === "other") delete rest.other_note
      const next = { ...e }
      if (Object.keys(rest).length) next[id] = rest
      else delete next[id]
      return next
    })
  }

  const save = async () => {
    const errs = {}
    for (const { row, fields } of edits.values()) {
      for (const [k, text] of Object.entries(fields)) {
        if (text !== "" && !AMOUNT.test(text)) errs[`${row.id}:${k}`] = "กรอกตัวเลขตั้งแต่ 0 ขึ้นไป (ทศนิยมไม่เกิน 2 ตำแหน่ง)"
      }
    }
    if (edits.size > 0 && !reason.trim()) errs.reason = "ระบุเหตุผลของการปรับรายการ"
    const extErrs = {}
    const entries = []
    for (const r of extDirtyRows) {
      const f = extForm[r.employee_id]
      const e = externalErrors(f, caps)
      if (Object.keys(e).length) extErrs[r.employee_id] = e
      else entries.push(externalEntry(r, f, caps))
    }
    setErrors(errs)
    setExtErrors(extErrs)
    if (Object.keys(errs).length || Object.keys(extErrs).length) {
      setMsg({ tone: "warning", text: "ตรวจช่องที่มีข้อความสีแดงก่อนบันทึก" })
      return
    }
    setSaving(true)
    setMsg(null)
    let ok = 0
    const done = new Set()
    const failed = []
    let blocked = false
    if (entries.length) {
      try {
        await apiAuth(`/hr/payroll/external/${ym.year}/${ym.month}`, { method: "PUT", body: { entries } })
        ok += entries.length
        loadExt()
      } catch (err) {
        failed.push(`รายการหักภายนอก: ${err.message || "บันทึกไม่สำเร็จ"}`)
        if (err.status === 409) blocked = true
      }
    }
    for (const { row, fields } of blocked ? [] : edits.values()) {
      const body = { reason: reason.trim() }
      for (const [k, text] of Object.entries(fields)) body[k] = text === "" ? 0 : Number(text)
      try {
        await apiAuth(`/hr/payroll/${row.id}`, { method: "PATCH", body })
        ok += 1
        done.add(String(row.id))
      } catch (err) {
        failed.push(`${nameOf(row)}: ${err.message || "บันทึกไม่สำเร็จ"}`)
        if (err.status === 409) break // งวดไม่ใช่ร่างแล้ว — ที่เหลือก็ไม่ผ่านเหมือนกัน
      }
    }
    setSaving(false)
    if (ok) toast.success(`บันทึกรายการ ${ok} คนแล้ว`, { description: `งวด ${label} · ยอดสุทธิปรับตามแล้ว` })
    // เก็บเฉพาะช่องของคนที่บันทึกไม่สำเร็จ (ล้างของคนที่สำเร็จแล้ว)
    setForm((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !done.has(k.split(":")[0]))))
    if (failed.length) setMsg({ tone: "error", text: failed.slice(0, 3).join(" · ") + (failed.length > 3 ? ` และอีก ${failed.length - 3} คน` : "") })
    else setReason("")
    load()
  }

  if (forbidden) return <EmptyState title="ยังดูงวดนี้ไม่ได้" description={forbidden} />
  if (error) return <ErrorState message={error} onRetry={load} />
  if (loading && rows.length === 0) return <div className="space-y-3"><SkeletonCard /><SkeletonCard /></div>
  if (rows.length === 0) {
    return (
      <EmptyState
        title="สร้างเงินเดือนก่อน"
        description={`งวด ${label} ยังไม่มีรายการเงินเดือน — รายการหักภายในคำนวณเมื่อสร้างเงินเดือนของเดือนนี้แล้ว`}
        action={onOpenMonth ? <button type="button" onClick={onOpenMonth} className={neutralBtnCls}>ไปงวดประจำเดือน</button> : undefined}
      />
    )
  }

  const type = INTERNAL_TYPES.find((t) => t.key === field) ?? INTERNAL_TYPES[0]
  // ภาพรวม: ภายใน 5 + ภายนอก (ไม่รวมเงินกู้ชมรมที่เรียกเก็บหลังจ่าย) + รวมหัก
  const overviewCols = DEDUCTION_LINES.filter((l) => l.key !== "deduct_club_loan" && l.key !== "deduct_extra_leave" && l.key !== "deduct_suspension")
  const notice = !anyEditable
    ? (!canAdjust ? "ดูได้อย่างเดียว — ฝ่ายบุคคลเป็นผู้ปรับรายการ" : `งวด ${label} อยู่ในขั้น "${periodLabel(period ?? { status })}" — ดูได้อย่างเดียว`)
    : null

  const sum = (list, key) => list.reduce((s, r) => s + toNum(r[key]), 0)

  // ช่องของภาพรวม: ภายในแก้ผ่าน PATCH (form) · ภายนอกแก้ผ่าน PUT external (extForm) · ไม่มีสิทธิ์/ไม่รองรับ = อ่านอย่างเดียว
  const renderOverviewCell = (r, c) => {
    const errCls = "!border-red-500 dark:!border-red-400"
    const errMsg = (m) => <span className="mt-1 block text-left text-xs font-medium text-red-600 dark:text-red-400">{m}</span>
    if (editable && INTERNAL_TYPES.some((t) => t.key === c.key)) {
      const k = `${r.id}:${c.key}`
      return (
        <>
          <input
            type="text" inputMode="decimal" autoComplete="off" enterKeyHint="next"
            data-col={c.key} disabled={saving}
            value={form[k] ?? str(r[c.key])}
            onChange={(e) => onCell(r.id, c.key, e.target.value)}
            onKeyDown={(e) => onNav(e, c.key)}
            aria-label={`${c.label} ของ ${nameOf(r)}`}
            aria-invalid={errors[k] ? true : undefined}
            className={cx(inputCls, "text-right", errors[k] && errCls)}
          />
          {errors[k] && errMsg("กรอกตัวเลข ≥ 0")}
        </>
      )
    }
    const ek = EXT_OF[c.key]
    const er = ek ? extById.get(String(r.user_id ?? r.employee_id)) : null
    if (extEditable && er && (ek !== "work_guarantee" || caps.monthly)) {
      const f = extForm[er.employee_id] ?? {}
      const e = extErrors[er.employee_id] ?? {}
      return (
        <>
          <input
            type="text" inputMode="decimal" autoComplete="off" enterKeyHint="next"
            data-col={c.key} disabled={saving} placeholder="—"
            value={f[ek] ?? ""}
            onChange={(ev) => onExtCell(er.employee_id, ek, ev.target.value)}
            onKeyDown={(ev) => onNav(ev, c.key)}
            aria-label={`${c.label} ของ ${nameOf(r)}`}
            aria-invalid={e[ek] ? true : undefined}
            className={cx(inputCls, "text-right", e[ek] && errCls)}
          />
          {e[ek] && errMsg(e[ek])}
          {ek === "other" && amountCents(f.other) > 0 && (
            <>
              <input
                type="text" autoComplete="off" maxLength={200} disabled={saving}
                value={f.other_note ?? ""} placeholder="รายละเอียด"
                onChange={(ev) => onExtCell(er.employee_id, "other_note", ev.target.value)}
                aria-label={`รายละเอียดรายการหักอื่นๆ ของ ${nameOf(r)}`}
                aria-invalid={e.other_note ? true : undefined}
                className={cx(inputCls, "mt-1 !text-left", e.other_note && errCls)}
              />
              {e.other_note && errMsg(e.other_note)}
            </>
          )}
        </>
      )
    }
    return <span className="inline-block py-1.5">{toNum(r[c.key]) ? money(r[c.key]) : "—"}</span>
  }

  return (
    <div ref={root} className="space-y-4">
      {notice && (
        <p className="flex items-start gap-1.5 text-sm text-gray-600 dark:text-gray-400">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <span>{notice}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="ค้นหาชื่อหรือรหัสเจ้าหน้าที่"
          placeholder="ค้นหาชื่อหรือรหัส"
          className={cx(fieldCls, "!w-full sm:!w-56")}
        />
        <BranchFilter bf={bf} />
      </div>

      {!overview && (
        <div className="space-y-1.5">
          <div role="group" aria-label="เลือกรายการหักภายใน" className={cx(segmentedCls, "max-w-full flex-wrap sm:!w-auto")}>
            {INTERNAL_TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={field === t.key}
                onClick={() => setField(t.key)}
                className={cx(segmentedItemCls, "whitespace-nowrap", field === t.key && segmentedItemActiveCls)}
              >
                {t.label}
                {dirtyByType[t.key] > 0 && (
                  <span className="ml-1.5 tabular-nums text-indigo-700 dark:text-indigo-300">
                    <span aria-hidden="true">({dirtyByType[t.key]})</span>
                    <span className="sr-only">แก้ค้าง {dirtyByType[t.key]} คน</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          <p className={mutedCls}>ระบบคำนวณยอดให้เอง — ที่แก้ด้วยมือจะคงอยู่แม้คำนวณงวดใหม่ และต้องระบุเหตุผล</p>
        </div>
      )}
      {overview && (
        <p className={mutedCls}>
          ภาพรวมรายการหักทั้งหมดของงวด{anyEditable ? " — แก้ยอดในตารางนี้ได้เลย (ต้องระบุเหตุผลเมื่อแก้รายการหักภายใน · อื่นๆ ต้องระบุรายละเอียด)" : " (ดูอย่างเดียว)"}
        </p>
      )}

      {groups.length === 0 && <EmptyState title="ไม่พบรายชื่อตามตัวกรอง" description="ล้างตัวกรองเพื่อดูรายชื่อทั้งหมด" action={<button type="button" onClick={() => { setQuery(""); bf.setBranch("") }} className={neutralBtnCls}>ล้างตัวกรอง</button>} />}

      {groups.map(([branch, list]) => (
        <section key={branch} aria-label={branch} className={cardCls}>
          <div className="sticky top-(--topbar-h) z-10 rounded-t-2xl border-b border-gray-100 bg-white px-4 py-2.5 dark:border-line dark:bg-surface">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {branch} <span className="font-normal tabular-nums text-gray-500 dark:text-gray-400">({list.length})</span>
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className={cx("w-full table-fixed text-sm", overview ? (anyEditable ? "min-w-[84rem]" : "min-w-[70rem]") : "min-w-[40rem]")}>
              <caption className="sr-only">{overview ? "รายการหักทั้งหมด" : type.label} {branch} งวด {label}</caption>
              <colgroup>
                <col style={{ width: overview ? "15%" : "28%" }} />
                <col style={{ width: overview ? "9%" : "14%" }} />
                {overview ? <>{overviewCols.map((c) => <col key={c.key} />)}<col /></> : <><col style={{ width: "20%" }} /><col style={{ width: "24%" }} /><col style={{ width: "20%" }} /></>}
              </colgroup>
              <thead>
                <tr className="divide-x divide-gray-200 dark:divide-line border-b border-gray-100 bg-gray-50 dark:border-line dark:bg-white/[.03]">
                  <th scope="col" className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-400">เจ้าหน้าที่</th>
                  <th scope="col" className="px-2 py-2.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-400">สาขา</th>
                  {overview ? (
                    <>
                      {overviewCols.map((c) => <th key={c.key} scope="col" className="px-2 py-2.5 text-right align-bottom text-xs font-semibold text-gray-600 dark:text-gray-400">{c.label}</th>)}
                      <th scope="col" className="px-2 py-2.5 text-right align-bottom text-xs font-semibold text-gray-600 last:pr-3 dark:text-gray-400">รวมหัก</th>
                    </>
                  ) : (
                    <>
                      <th scope="col" className="px-2 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-400">ระบบคิดได้</th>
                      <th scope="col" className="px-2 py-2.5 text-right text-xs font-semibold text-gray-600 dark:text-gray-400">{editable ? `${type.label} (แก้ไขได้)` : `${type.label} ที่ใช้`}</th>
                      <th scope="col" className="px-2 py-2.5 text-left text-xs font-semibold text-gray-600 last:pr-3 dark:text-gray-400">สถานะ</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-line">
                {list.map((r) => {
                  const key = `${r.id}:${field}`
                  const ov = overrideMap(r.overrides)[field]
                  const typed = form[key]
                  const dirty = overview ? dirtyIds.has(String(r.user_id ?? r.employee_id)) : edits.get(r.id)?.fields[field] !== undefined
                  return (
                    <tr key={r.id} className={cx("divide-x divide-gray-200 dark:divide-line", dirty && "bg-indigo-50/50 dark:bg-indigo-500/[.06]")}>
                      <th scope="row" className="px-3 py-2 text-left align-top font-normal">
                        <span className="block break-words font-medium text-gray-900 dark:text-gray-100">{nameOf(r)}</span>
                      </th>
                      <td className="px-2 py-2 align-top text-gray-700 dark:text-gray-300"><span className="inline-block break-words py-1.5">{r.branch_name || "—"}</span></td>
                      {overview ? (
                        <>
                          {overviewCols.map((c) => <td key={c.key} className="px-2 py-2 text-right align-top tabular-nums text-gray-700 dark:text-gray-300">{renderOverviewCell(r, c)}</td>)}
                          <td className="px-2 py-2 text-right align-top font-semibold tabular-nums text-gray-900 last:pr-3 dark:text-gray-100">{money(totalDeductions(r))}</td>
                        </>
                      ) : (
                        <>
                          <td className="px-2 py-2 text-right align-top tabular-nums text-gray-600 dark:text-gray-400"><span className="inline-block py-1.5">{money(ov ? ov.system_amount : r[field])}</span></td>
                          <td className="px-2 py-2 text-right align-top">
                            {editable ? (
                              <>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  enterKeyHint="next"
                                  data-col={field}
                                  disabled={saving}
                                  value={typed ?? str(r[field])}
                                  onChange={(e) => onCell(r.id, field, e.target.value)}
                                  onKeyDown={(e) => onNav(e, field)}
                                  aria-label={`${type.label} ของ ${nameOf(r)}`}
                                  aria-invalid={errors[key] ? true : undefined}
                                  className={cx(inputCls, errors[key] && "!border-red-500 dark:!border-red-400")}
                                />
                                {errors[key] && <span className="mt-1 block text-xs font-medium text-red-600 dark:text-red-400">{errors[key]}</span>}
                              </>
                            ) : (
                              <span className="inline-block py-1.5 tabular-nums text-gray-900 dark:text-gray-100">{money(r[field])}</span>
                            )}
                          </td>
                          <td className="px-2 py-2 align-top last:pr-3">{ov ? <Badge tone="info">ปรับด้วยมือ</Badge> : <span className={cx("inline-block py-1.5", mutedCls)}>ตามระบบ</span>}</td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="divide-x divide-gray-200 dark:divide-line border-t border-gray-200 bg-gray-50 font-semibold dark:border-line-strong dark:bg-white/[.03]">
                  <th scope="row" className="px-3 py-2.5 text-left text-gray-700 dark:text-gray-300">รวม {list.length} คน</th>
                  <td />
                  {overview ? (
                    <>
                      {overviewCols.map((c) => <td key={c.key} className="px-2 py-2.5 text-right tabular-nums text-gray-900 dark:text-gray-100">{money(sum(list, c.key))}</td>)}
                      <td className="px-2 py-2.5 text-right tabular-nums text-gray-900 last:pr-3 dark:text-gray-100">{money(list.reduce((s, r) => s + toNum(totalDeductions(r)), 0))}</td>
                    </>
                  ) : (
                    <>
                      <td />
                      <td className="px-2 py-2.5 text-right tabular-nums text-gray-900 dark:text-gray-100">{money(sum(list, field))}</td>
                      <td />
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ))}

      {anyEditable && (
        <StickyActionBar
          className="md:sticky md:bottom-3 md:z-20 md:rounded-2xl md:bg-white md:px-4 md:py-3 md:shadow-md md:ring-1 md:ring-gray-200/70 md:dark:bg-raised md:dark:shadow-none md:dark:ring-line"
          summary={
            <div className="space-y-2">
              <p className="text-sm text-gray-600 dark:text-gray-400" aria-live="polite">{dirtyCount ? `แก้ไข ${dirtyCount} คน ยังไม่บันทึก` : "ยังไม่มีการแก้ไข"}</p>
              {edits.size > 0 && (
                <div>
                  <label htmlFor="internal-reason" className={cx(labelCls, "!mb-1 !text-xs")}>เหตุผลของการปรับรายการ (ใช้กับทุกคนที่แก้)</label>
                  <input
                    id="internal-reason"
                    type="text"
                    maxLength={200}
                    value={reason}
                    onChange={(e) => { setReason(e.target.value); setErrors((p) => ({ ...p, reason: undefined })) }}
                    aria-invalid={errors.reason ? true : undefined}
                    className={cx(fieldCls, errors.reason && "!border-red-500 dark:!border-red-400")}
                  />
                  {errors.reason && <span className="mt-1 block text-xs font-medium text-red-600 dark:text-red-400">{errors.reason}</span>}
                </div>
              )}
              {msg && <StatusMsg msg={msg} />}
            </div>
          }
          secondary={dirtyCount ? { label: "คืนค่าเดิม", onClick: () => setConfirmReset(true), disabled: saving } : undefined}
          primary={{ label: saving ? "กำลังบันทึก…" : "บันทึกรายการ", onClick: save, disabled: dirtyCount === 0 || saving, loading: saving }}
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
