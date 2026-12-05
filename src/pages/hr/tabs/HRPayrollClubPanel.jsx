// src/pages/hr/tabs/HRPayrollClubPanel.jsx
// ─────────────────────────────────────────────────────────────────────────────
// เงินกู้ชมรม (หักก่อนโอน) + รายงานโอนธนาคาร — api-handoff P0 / P4 (2026-12-05)
//   GET  /hr/payroll/club-deductions/{y}/{m}                 รายการคนที่จ่ายเดือนนั้น + บรรทัดหักชมรม + ยอดโอน + missing
//   PUT  /hr/payroll/club-deductions/{y}/{m}/{employee_id}   แทนที่บรรทัดของคนเดียว (payroll.generate · เฉพาะ editable)
//   POST /hr/payroll/club-deductions/{y}/{m}/fill            เติมซ้ำจากตารางงวด (payroll.generate · เฉพาะ approved)
//   GET  /hr/payroll/bank-report/{y}/{m}/pdf | /xlsx         รายงานโอนธนาคาร (printable = อนุมัติ/ปิดงวดแล้ว)
// ยอดเงินเป็น string ทศนิยม 2 ตำแหน่ง · ไม่แสดงบนสลิป · แก้ได้เฉพาะ HR (hr.payroll.generate) เมื่อ editable
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, Search } from "lucide-react"
import { apiAuth } from "../../../lib/api"
import { useCan } from "../../../lib/permissions"
import { useIsPhone } from "../../../hooks/useMediaQuery"
import { fmtPayMonth, money, toNum } from "../../../lib/payroll"
import { apiDetail } from "../../../lib/apiErrors"
import { baseField, cardCls, cx, neutralBtnCls, primaryBtnCls } from "../../../lib/styles"
import SelectDropdown from "../../../components/SelectDropdown"
import ReportPdfButton from "../../../components/ReportPdfButton"
import ExcelDownloadButton from "../../../components/ExcelDownloadButton"
import { Badge, DataList, EmptyState, ErrorState, Sheet, SkeletonTableRows, toast } from "../../../components/ui"

const cell = cx(baseField, "cell-input !rounded-lg !px-2 !py-1.5 text-right tabular-nums md:!text-sm w-28")
const TYPES = [
  { type: "emergency", label: "ฉุกเฉิน" },
  { type: "farm", label: "ปุ๋ย" },
]
const MISSING_REASON = {
  short_pay: "เงินเดือนสุทธิไม่พอหัก",
  not_taken: "HR นำรายการออก",
  no_payout: "เดือนนี้ไม่ได้รับเงินเดือน",
  overdue: "งวดก่อนหน้าที่ยังหักไม่ครบ",
}
const SOURCE_TEXT = { schedule: "ตามตารางงวด", override: "แก้ไขโดย HR", manual: "คีย์เอง" }

const lineOf = (row, type) => (row?.lines ?? []).find((l) => l.loan_type === type) ?? null
const fmtAmt = (v) => (v == null || v === "" ? "" : String(v))

/** ช่องกรอกตัวเลข 2 ตำแหน่ง — เก็บเป็น string เพื่อไม่ให้ cursor กระโดด */
function AmountInput({ value, onChange, disabled, label }) {
  return (
    <input
      type="text"
      inputMode="decimal"
      value={value}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => { const v = e.target.value.replace(/[^0-9.]/g, ""); if (/^\d*\.?\d{0,2}$/.test(v)) onChange(v) }}
      placeholder="0.00"
      className={cell}
    />
  )
}

/** แถวเดียว — จัดการ draft ของตัวเอง แล้วบันทึกด้วย PUT เมื่อกด "บันทึก" */
function ClubRow({ row, editable, onAsk, saving }) {
  const initial = useMemo(() => {
    const o = {}
    for (const t of TYPES) {
      const l = lineOf(row, t.type)
      o[`${t.type}_p`] = fmtAmt(l?.principal)
      o[`${t.type}_i`] = fmtAmt(l?.interest)
    }
    return o
  }, [row])
  const [draft, setDraft] = useState(initial)
  useEffect(() => { setDraft(initial) }, [initial])
  const dirty = Object.keys(initial).some((k) => toNum(draft[k]) !== toNum(initial[k]))
  const set = (k) => (v) => setDraft((d) => ({ ...d, [k]: v }))
  const total = TYPES.reduce((s, t) => s + toNum(draft[`${t.type}_p`]) + toNum(draft[`${t.type}_i`]), 0)
  const bank = toNum(row.net_pay) - total

  return (
    <tr className="align-top">
      <td className="px-3 py-2.5">
        <span className="block font-medium text-gray-900 dark:text-gray-100">{row.employee_name}</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400">{row.branch_name || `รหัส ${row.employee_id}`}</span>
        {!row.bank_no && <span className="block text-xs text-amber-700 dark:text-amber-300">ยังไม่มีเลขบัญชี</span>}
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums text-gray-700 dark:text-gray-300">{money(row.net_pay)}</td>
      {TYPES.map((t) => {
        const l = lineOf(row, t.type)
        return (
          <td key={t.type} className="px-3 py-2.5">
            <div className="flex items-start justify-end gap-1.5">
              <AmountInput value={draft[`${t.type}_p`]} onChange={set(`${t.type}_p`)} disabled={!editable} label={`${row.employee_name} ${t.label} ต้น`} />
              <AmountInput value={draft[`${t.type}_i`]} onChange={set(`${t.type}_i`)} disabled={!editable} label={`${row.employee_name} ${t.label} ดอก`} />
            </div>
            {l?.source && l.source !== "manual" && (
              <div className="mt-1 text-right text-xs">
                <Badge tone={l.source === "override" ? "warning" : "info"}>{SOURCE_TEXT[l.source]}</Badge>
                {l.source === "override" && l.scheduled_principal != null && (
                  <span className="ml-1.5 text-gray-500 dark:text-gray-400">ตาราง {money(l.scheduled_principal)} / {money(l.scheduled_interest)}</span>
                )}
              </div>
            )}
            {l?.note && <div className="mt-1 text-right text-xs text-gray-500 dark:text-gray-400">{l.note}</div>}
          </td>
        )
      })}
      <td className="px-3 py-2.5 text-right tabular-nums text-gray-900 dark:text-gray-100">{money(total)}</td>
      <td className={cx("px-3 py-2.5 text-right font-semibold tabular-nums", bank < 0 ? "text-red-700 dark:text-red-300" : "text-gray-900 dark:text-gray-100")}>{money(bank)}</td>
      <td className="px-3 py-2.5 text-right">
        {editable && (
          <button type="button" disabled={!dirty || saving || bank < 0} onClick={() => onAsk(row, draft)} className={cx(primaryBtnCls, "!h-9 !px-3 text-xs")}>
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </button>
        )}
      </td>
    </tr>
  )
}

export default function HRPayrollClubPanel({ filterMonth, ym, monthOptions, onMonthChange }) {
  const { can } = useCan()
  const isPhone = useIsPhone()
  const canEdit = can("hr.payroll.generate")
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [q, setQ] = useState("")
  const [borrowersOnly, setBorrowersOnly] = useState(true)
  const [saving, setSaving] = useState(null)
  const [filling, setFilling] = useState(false)
  const [ask, setAsk] = useState(null) // { row, draft } — ขอเหตุผลก่อนบันทึก
  const [note, setNote] = useState("")
  const [askErr, setAskErr] = useState("")
  const latest = useRef(0)
  const monthLabel = fmtPayMonth(ym.year, ym.month, { long: true })

  const load = useCallback(() => {
    const req = ++latest.current
    setLoading(true)
    setError("")
    apiAuth(`/hr/payroll/club-deductions/${ym.year}/${ym.month}`)
      .then((d) => { if (req === latest.current) setData(d) })
      .catch((e) => { if (req === latest.current) { setData(null); setError(apiDetail(e) || e.message || "โหลดข้อมูลไม่สำเร็จ") } })
      .finally(() => { if (req === latest.current) setLoading(false) })
  }, [ym.year, ym.month])
  useEffect(() => { load() }, [load])

  const editable = !!data?.editable && canEdit
  const printable = !!data?.printable
  const rows = useMemo(() => {
    const all = data?.rows ?? []
    const t = q.trim().toLowerCase()
    return all.filter((r) => (!borrowersOnly || (r.lines ?? []).length > 0 || toNum(r.club_total) > 0) && (!t || String(r.employee_name ?? "").toLowerCase().includes(t)))
  }, [data, q, borrowersOnly])

  const bodyOf = (draft) => ({
    lines: TYPES
      .map((t) => ({ loan_type: t.type, principal: toNum(draft[`${t.type}_p`]), interest: toNum(draft[`${t.type}_i`]) }))
      .filter((l) => l.principal > 0 || l.interest > 0),
  })

  // มีบรรทัดที่ผูกกับงวดเงินกู้อยู่แล้ว (schedule/override) → ขอเหตุผลใน note · คนอื่นบันทึกเลย
  const askSave = (row, draft) => {
    const linked = (row.lines ?? []).some((l) => l.source === "schedule" || l.source === "override")
    if (linked) { setNote(""); setAskErr(""); setAsk({ row, draft }) } else save(row, draft, "")
  }

  const save = async (row, draft, why) => {
    const body = bodyOf(draft)
    if (why) body.lines = body.lines.map((l) => ({ ...l, note: why }))
    setSaving(row.employee_id)
    try {
      await apiAuth(`/hr/payroll/club-deductions/${ym.year}/${ym.month}/${row.employee_id}`, { method: "PUT", body })
      toast.success("บันทึกแล้ว", { description: row.employee_name })
      setAsk(null)
      load()
    } catch (e) {
      const msg = apiDetail(e) || e.message || "บันทึกไม่สำเร็จ"
      if (ask) setAskErr(msg); else toast.error("บันทึกไม่สำเร็จ", { description: msg })
    } finally {
      setSaving(null)
    }
  }

  const fill = async () => {
    setFilling(true)
    try {
      const r = await apiAuth(`/hr/payroll/club-deductions/${ym.year}/${ym.month}/fill`, { method: "POST" })
      const sp = Array.isArray(r?.short_pay) ? r.short_pay.length : 0
      toast.success("เติมงวดเงินกู้ชมรมแล้ว", { description: `เติม ${r?.filled ?? 0} · ผูก ${r?.linked ?? 0}${sp ? ` · เงินเดือนไม่พอ ${sp} คน` : ""}` })
      load()
    } catch (e) {
      toast.error("เติมไม่สำเร็จ", { description: apiDetail(e) || e.message })
    } finally {
      setFilling(false)
    }
  }

  const bankPath = (kind) => () => `/hr/payroll/bank-report/${ym.year}/${ym.month}/${kind}`
  const bankMissing = data?.bank_missing ?? []
  const missing = data?.missing ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-44">
          <SelectDropdown value={filterMonth} onChange={onMonthChange} options={monthOptions} placeholder="เลือกเดือน" />
        </div>
        <div className="relative order-last w-full min-w-0 sm:order-none sm:w-64">
          <label htmlFor="club-q" className="sr-only">ค้นหาชื่อเจ้าหน้าที่</label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" strokeWidth={1.75} />
          <input id="club-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อเจ้าหน้าที่" autoComplete="off" className={cx(baseField, "!pl-9 !rounded-lg !px-3 !py-2 md:!text-sm")} />
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={borrowersOnly} onChange={(e) => setBorrowersOnly(e.target.checked)} className="size-4 accent-indigo-600" />
          เฉพาะคนที่มีรายการหัก
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canEdit && data?.status === "approved" && (
            <button type="button" onClick={fill} disabled={filling} className={neutralBtnCls}>{filling ? "กำลังเติม…" : "เติมจากตารางงวด"}</button>
          )}
          <ReportPdfButton getPath={bankPath("pdf")} fallbackName={`bank-report-${ym.year}-${ym.month}.pdf`} label="รายงานโอนธนาคาร" disabled={!printable} />
          <ExcelDownloadButton getPdfPath={bankPath("pdf")} fallbackName={`bank-report-${ym.year}-${ym.month}.xlsx`} disabled={!printable} />
        </div>
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : (
        <>
          {data && !printable && (
            <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:text-gray-400 dark:ring-line">
              งวด {monthLabel} ยังไม่ได้รับการอนุมัติจากผู้จัดการ — กรอกเงินกู้ชมรมและพิมพ์รายงานโอนธนาคารได้หลังอนุมัติ
            </p>
          )}
          {data && printable && !data.editable && (
            <p className="text-sm text-gray-600 dark:text-gray-400">งวดนี้ปิดแล้ว — ดูและพิมพ์รายงานได้ แก้ไขรายการหักไม่ได้</p>
          )}

          {missing.length > 0 && (
            <section role="alert" className="rounded-xl bg-amber-50 p-4 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-400/30">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <AlertTriangle aria-hidden="true" className="size-4" /> งวดเงินกู้ชมรมที่ยังไม่ได้หัก ({missing.length})
              </h3>
              <ul className="mt-2 space-y-1 text-sm text-amber-900 dark:text-amber-200">
                {missing.map((m, i) => (
                  <li key={`${m.loan_id}-${m.no}-${i}`}>
                    <strong>{m.employee_name}</strong> · {m.loan_type === "farm" ? "ปุ๋ย" : "ฉุกเฉิน"} งวดที่ {m.no} ({m.year && m.month ? fmtPayMonth(m.year, m.month) : ""}) · ค้าง ต้น {money(m.principal)} ดอก {money(m.interest)}
                    {m.net_pay != null && <> · สุทธิ {money(m.net_pay)}</>} — {MISSING_REASON[m.reason] ?? m.reason}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">ถ้าฝ่ายบุคคลตัดสินใจให้หักเท่าไร กรอกในตารางด้านล่างได้ (ไม่เกินเงินเดือนสุทธิ)</p>
            </section>
          )}

          {bankMissing.length > 0 && (
            <section role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/30">
              <strong>ยังไม่มีเลขบัญชีธนาคาร {bankMissing.length} คน</strong> — รายงานโอนธนาคารจะไม่มีเลขบัญชีของคนเหล่านี้ ตรวจสอบก่อนพิมพ์
              {(data?.rows ?? []).length > 0 && (
                <span className="block mt-1">
                  {(data.rows ?? []).filter((r) => bankMissing.includes(r.employee_id)).map((r) => r.employee_name).join(" · ")}
                </span>
              )}
            </section>
          )}

          {isPhone ? (
            <DataList
              items={rows}
              keyOf={(r) => r.employee_id}
              title={(r) => r.employee_name}
              subtitle={(r) => r.branch_name || `รหัส ${r.employee_id}`}
              fields={[
                { label: "สุทธิ", value: (r) => money(r.net_pay), align: "right" },
                { label: "หักชมรม", value: (r) => money(r.club_total), align: "right" },
                { label: "ยอดโอน", value: (r) => money(r.bank_amount), align: "right", emphasis: true, span: 2 },
              ]}
              loading={loading}
              skeletonRows={4}
              emptyState={<EmptyState title="ไม่มีรายการ" description="ไม่พบเจ้าหน้าที่ตามเงื่อนไข" />}
              onClick={editable ? (r) => setAsk({ row: r, draft: null, edit: true }) : undefined}
            />
          ) : (
            <div className={cx(cardCls, "overflow-hidden")}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">เงินกู้ชมรมหักก่อนโอน งวด {monthLabel}</caption>
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600 dark:border-line-strong dark:bg-gray-900 dark:text-gray-400">
                      <th scope="col" className="px-3 py-3 text-left font-medium">เจ้าหน้าที่</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">สุทธิ</th>
                      {TYPES.map((t) => <th key={t.type} scope="col" className="px-3 py-3 text-right font-medium">{t.label} ต้น / ดอก</th>)}
                      <th scope="col" className="px-3 py-3 text-right font-medium">รวมหัก</th>
                      <th scope="col" className="px-3 py-3 text-right font-medium">ยอดโอน</th>
                      <th scope="col" className="px-3 py-3"><span className="sr-only">บันทึก</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-line">
                    {loading ? <SkeletonTableRows rows={6} cols={7} /> : rows.length === 0 ? (
                      <tr><td colSpan={7} className="p-0"><EmptyState title="ไม่มีรายการ" description={borrowersOnly ? "ยังไม่มีเจ้าหน้าที่ที่มีรายการหักเงินกู้ชมรม — ปิดตัวกรอง “เฉพาะคนที่มีรายการหัก” เพื่อดูทุกคน" : "ไม่พบเจ้าหน้าที่ตามเงื่อนไข"} /></td></tr>
                    ) : rows.map((r) => (
                      <ClubRow key={r.employee_id} row={r} editable={editable} saving={saving === r.employee_id} onAsk={askSave} />
                    ))}
                  </tbody>
                  {!loading && data && rows.length > 0 && (
                    <tfoot>
                      <tr className="border-t border-gray-200 bg-gray-50 font-semibold dark:border-line-strong dark:bg-white/[.03]">
                        <th scope="row" className="px-3 py-3 text-left text-gray-700 dark:text-gray-300">รวมทั้งงวด ({data.borrowers ?? 0} คนมีรายการหัก)</th>
                        <td className="px-3 py-3 text-right tabular-nums">{money(data.total_net)}</td>
                        <td className="px-3 py-3 text-right text-xs font-normal text-gray-600 dark:text-gray-400" colSpan={2}>ต้น {money(data.total_principal)} · ดอก {money(data.total_interest)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{money(data.total_club)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{money(data.total_bank)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* เหตุผลการแก้บรรทัดที่ผูกกับงวดเงินกู้ (P4) + แก้ไขบนมือถือ */}
      <ClubEditSheet ask={ask} onClose={() => setAsk(null)} note={note} setNote={setNote} err={askErr} busy={saving != null} onSave={(row, draft, why) => save(row, draft, why)} />
    </div>
  )
}

/** Sheet ถามเหตุผล (desktop) / แก้ไขบรรทัดทั้งหมด (มือถือ — ตารางกว้างเกิน) */
function ClubEditSheet({ ask, onClose, note, setNote, err, busy, onSave }) {
  const open = !!ask
  const row = ask?.row
  const phone = !!ask?.edit
  const [draft, setDraft] = useState({})
  useEffect(() => {
    if (!ask) return
    if (ask.draft) { setDraft(ask.draft); return }
    const o = {}
    for (const t of TYPES) { const l = lineOf(ask.row, t.type); o[`${t.type}_p`] = fmtAmt(l?.principal); o[`${t.type}_i`] = fmtAmt(l?.interest) }
    setDraft(o)
  }, [ask])
  const total = TYPES.reduce((s, t) => s + toNum(draft[`${t.type}_p`]) + toNum(draft[`${t.type}_i`]), 0)
  const bank = row ? toNum(row.net_pay) - total : 0
  const needNote = !phone || (row?.lines ?? []).some((l) => l.source === "schedule" || l.source === "override")
  const canSave = !busy && bank >= 0 && (!needNote || note.trim().length > 0)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      busy={busy}
      title={phone ? "แก้ไขเงินกู้ชมรม" : "แก้ไขรายการที่ตามตารางงวด"}
      subtitle={row ? `${row.employee_name} · สุทธิ ${money(row.net_pay)}` : undefined}
      size="md"
      footer={(
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, "h-12 md:pointer-fine:h-10")}>ยกเลิก</button>
          <button type="button" onClick={() => onSave(row, draft, note.trim())} disabled={!canSave} className={cx(primaryBtnCls, "h-12 md:pointer-fine:h-10")}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
        </div>
      )}
    >
      {row && (
        <div className="space-y-4">
          {phone && TYPES.map((t) => (
            <fieldset key={t.type} className="grid grid-cols-2 gap-3">
              <legend className="mb-1 text-sm font-medium text-gray-900 dark:text-gray-100">{t.label}</legend>
              <label className="text-xs text-gray-600 dark:text-gray-400">ต้น<AmountInput value={draft[`${t.type}_p`] ?? ""} onChange={(v) => setDraft((d) => ({ ...d, [`${t.type}_p`]: v }))} label={`${t.label} ต้น`} /></label>
              <label className="text-xs text-gray-600 dark:text-gray-400">ดอก<AmountInput value={draft[`${t.type}_i`] ?? ""} onChange={(v) => setDraft((d) => ({ ...d, [`${t.type}_i`]: v }))} label={`${t.label} ดอก`} /></label>
            </fieldset>
          ))}
          <p className="text-sm tabular-nums text-gray-700 dark:text-gray-300">
            รวมหัก {money(total)} · ยอดโอน <span className={bank < 0 ? "font-semibold text-red-700 dark:text-red-300" : "font-semibold"}>{money(bank)}</span>
          </p>
          {needNote && (
            <div>
              <label htmlFor="club-note" className="text-sm font-medium text-gray-900 dark:text-gray-100">เหตุผลที่แก้ไข (จำเป็น)</label>
              <input id="club-note" value={note} onChange={(e) => setNote(e.target.value)} className={cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")} placeholder="เช่น ตามมติฝ่ายบุคคล เงินเดือนไม่พอหักเต็มงวด" autoComplete="off" />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">บรรทัดที่แก้จะยังผูกกับงวดเงินกู้เดิม และมีป้าย “แก้ไขโดย HR”</p>
            </div>
          )}
          {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
        </div>
      )}
    </Sheet>
  )
}
