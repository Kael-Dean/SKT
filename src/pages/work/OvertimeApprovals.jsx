// src/pages/work/OvertimeApprovals.jsx
// อนุมัติ OT — ผู้อนุมัติ / ผู้ดู / HR (GET /hr/overtime) + สรุปรายเดือนรายสาขา (GET /hr/overtime/summary)
// อนุมัติขั้นเดียว (ผู้อนุมัติคือคนเดียวกับขั้นแรกของใบลา) · HR ดูอย่างเดียว
// ปุ่มอนุมัติ/ไม่อนุมัติแสดงเมื่อ `can_act === true` เท่านั้น — แถวที่ดูอย่างเดียวขึ้น "ดูอย่างเดียว"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import PageTitle from "../../components/PageTitle"
import SelectDropdown from "../../components/SelectDropdown"
import ThaiDateField from "../../components/ThaiDateField"
import {
  OtField, OtHistory, OtLateBadge, OtResultBlock, OtStatusBadge, OtTypeLine, otInputCls,
} from "../../components/overtime/OtParts"
import {
  ConfirmDialog, DataList, EmptyState, ErrorState, SaveButton, Sheet, Skeleton, Tabs, SHEET_SAVED_MS,
  panelId, tabId, toast, useSaveStatus, revealFirstInvalid,
} from "../../components/ui"
import { useIsPhone } from "../../hooks/useMediaQuery"
import { can } from "../../lib/permissions"
import { hhmm } from "../../lib/approval"
import { baseField, cardPaddedCls, cx, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import {
  OT_TYPE_LABEL, OT_TYPE_OPTIONS, crossesMidnight, fmtHours, hasStarted, otApi, requesterNameOt,
} from "../../lib/overtime"

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
]
const inputCls = cx(baseField, otInputCls)
const fmtThaiDate = (iso) => {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number)
  if (!y || !m || !d) return "—"
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
}

const STATUS_OPTIONS = [
  { value: "", label: "ทุกสถานะ" },
  { value: "pending_branch_head", label: "รอหัวหน้าอนุมัติ" },
  { value: "pending_assistant_manager", label: "รอผู้ช่วยผู้จัดการอนุมัติ" },
  { value: "pending_manager", label: "รอผู้จัดการอนุมัติ" },
  { value: "approved", label: "อนุมัติแล้ว" },
  { value: "rejected", label: "ไม่อนุมัติ" },
  { value: "cancelled", label: "ยกเลิกแล้ว" },
]
const TYPE_FILTER_OPTIONS = [{ value: "", label: "ทุกประเภท" }, ...OT_TYPE_OPTIONS]
const SCOPE_OPTIONS = [
  { value: "mine", label: "รอฉันพิจารณา" },
  { value: "all", label: "ทั้งหมดที่ฉันเห็น" },
]

// ─── Sheet ไม่อนุมัติ ───────────────────────────────────────────────────────
function RejectSheet({ target, onClose, onDone }) {
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const [serverError, setServerError] = useState("")
  const save = useSaveStatus()
  const bodyRef = useRef(null)

  useEffect(() => {
    if (target) { setReason(""); setError(""); setServerError("") }
  }, [target])

  const submit = async () => {
    if (!reason.trim()) { setError("ระบุเหตุผลที่ไม่อนุมัติ"); revealFirstInvalid(bodyRef); return }
    setError("")
    save.start()
    try {
      await otApi.reject(target.id, reason.trim())
      toast.success("บันทึกการไม่อนุมัติแล้ว")
      save.succeed(() => { onDone(); onClose() }, SHEET_SAVED_MS)
    } catch (e) {
      save.fail()
      setServerError(e?.message || "ไม่อนุมัติไม่สำเร็จ")
    }
  }

  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      busy={save.saving}
      size="md"
      title="ไม่อนุมัติคำขอ OT"
      subtitle={target ? `${requesterNameOt(target)} · ${fmtThaiDate(target.work_date)} ${hhmm(target.start_time)}–${hhmm(target.end_time)} น.` : undefined}
      footer={
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={save.saving} className={cx(neutralBtnCls, "h-12 md:h-10")}>ยกเลิก</button>
          <SaveButton status={save.status} onClick={submit} className="h-12 md:h-10" savedLabel="บันทึกแล้ว">ไม่อนุมัติ</SaveButton>
        </div>
      }
    >
      <div ref={bodyRef} className="space-y-3">
        <OtField id="rj-reason" label="เหตุผล" required error={error}>
          <textarea
            id="rj-reason" rows={4} value={reason} maxLength={500}
            onChange={(e) => { setReason(e.target.value); setError(""); setServerError("") }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "rj-reason-err" : undefined}
            className={cx(inputCls, "resize-y", error && "!border-red-400 dark:!border-red-500")}
          />
        </OtField>
        {serverError && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{serverError}</p>
        )}
      </div>
    </Sheet>
  )
}

// ─── แท็บคำขอ ───────────────────────────────────────────────────────────────
function RequestsPanel() {
  const [params] = useSearchParams()
  const focusId = params.get("id")
  const [scope, setScope] = useState(focusId ? "all" : "mine")
  const [status, setStatus] = useState("")
  const [otType, setOtType] = useState("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [historyId, setHistoryId] = useState(null)
  const [approveTarget, setApproveTarget] = useState(null)
  const [approving, setApproving] = useState(false)
  const [approveError, setApproveError] = useState("")
  const [rejectTarget, setRejectTarget] = useState(null)
  const focusRef = useRef(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const data = await otApi.list({
        status, ot_type: otType, from_date: from, to_date: to, mine: scope === "mine",
      })
      setRows(Array.isArray(data) ? data : [])
    } catch (e) {
      setError(e?.message || "โหลดรายการไม่สำเร็จ")
    } finally {
      setLoading(false)
    }
  }, [status, otType, from, to, scope])
  useEffect(() => { load() }, [load])

  // มาจากการแจ้งเตือน (?id=) — เลื่อนไปที่แถวนั้นครั้งเดียวหลังโหลด
  useEffect(() => {
    if (!loading && focusId) focusRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })
  }, [loading, focusId])

  const doApprove = async () => {
    if (!approveTarget) return
    setApproving(true)
    setApproveError("")
    try {
      await otApi.approve(approveTarget.id)
      toast.success("อนุมัติ OT แล้ว")
      setApproveTarget(null)
      load()
    } catch (e) {
      // 409 = มีคนตัดสินไปแล้ว/ยกเลิกแล้ว — โหลดใหม่ให้เห็นสถานะจริง
      setApproveError(e?.message || "อนุมัติไม่สำเร็จ")
      if (e?.status === 409) load()
    } finally {
      setApproving(false)
    }
  }

  const lateNote = approveTarget && hasStarted(approveTarget)
    ? "เลยเวลาเริ่มงานตามแผนแล้ว — ระบบจะบันทึกว่า \"อนุมัติหลังเริ่มงาน\""
    : ""

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <OtField id="f-scope" label="มุมมอง">
          <SelectDropdown id="f-scope" size="sm" options={SCOPE_OPTIONS} value={scope} onChange={setScope} showSwatch={false} />
        </OtField>
        <OtField id="f-status" label="สถานะ">
          <SelectDropdown id="f-status" size="sm" options={STATUS_OPTIONS} value={status} onChange={setStatus} showSwatch={false} />
        </OtField>
        <OtField id="f-type" label="ประเภท">
          <SelectDropdown id="f-type" size="sm" options={TYPE_FILTER_OPTIONS} value={otType} onChange={setOtType} showSwatch={false} />
        </OtField>
        <OtField id="f-from" label="ตั้งแต่วันที่">
          <ThaiDateField id="f-from" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
        </OtField>
        <OtField id="f-to" label="ถึงวันที่">
          <ThaiDateField id="f-to" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={inputCls} />
        </OtField>
      </div>

      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? (
        <div className="space-y-3"><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div>
      ) : !error && rows.length === 0 ? (
        <EmptyState
          title={scope === "mine" ? "ไม่มีคำขอ OT รอคุณพิจารณา" : "ไม่พบคำขอ OT"}
          description={scope === "mine" ? "เลือกมุมมอง \"ทั้งหมดที่ฉันเห็น\" เพื่อดูคำขอที่ตัดสินแล้ว" : "ลองปรับตัวกรอง"}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {rows.map((r) => {
            const isFocus = focusId != null && String(r.id) === focusId
            return (
              <li
                key={r.id}
                ref={isFocus ? focusRef : undefined}
                className={cx(cardPaddedCls, "space-y-2.5 !p-4", isFocus && "ring-2 !ring-indigo-400 dark:!ring-indigo-400")}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-gray-900 dark:text-gray-100">{requesterNameOt(r)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{r.branch_name || "ไม่ระบุสาขา"}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <OtStatusBadge status={r.status} />
                    <OtLateBadge r={r} />
                  </div>
                </div>
                <div>
                  <p className="tabular-nums text-sm text-gray-800 dark:text-gray-200">
                    {fmtThaiDate(r.work_date)} · {hhmm(r.start_time)}–{hhmm(r.end_time)} น.
                    {crossesMidnight(r.start_time, r.end_time) && <span className="text-gray-500 dark:text-gray-400"> (ถึงวันถัดไป)</span>}
                  </p>
                  <OtTypeLine r={r} />
                </div>
                <p className="break-words text-sm text-gray-800 dark:text-gray-200">{r.task}</p>
                {r.status === "rejected" && r.reject_reason && (
                  <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">
                    เหตุผลที่ไม่อนุมัติ: {r.reject_reason}
                  </p>
                )}
                <OtResultBlock r={r} />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setHistoryId(historyId === r.id ? null : r.id)}
                    aria-expanded={historyId === r.id}
                    className="min-h-touch rounded-lg px-1 text-sm font-medium text-indigo-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 md:min-h-0 dark:text-indigo-300"
                  >
                    {historyId === r.id ? "ซ่อนประวัติ" : "ดูประวัติ"}
                  </button>
                  {r.can_act ? (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setRejectTarget(r)} className={cx(neutralBtnCls, "h-11 md:h-9")}>ไม่อนุมัติ</button>
                      <button type="button" onClick={() => { setApproveError(""); setApproveTarget(r) }} className={cx(primaryBtnCls, "h-11 md:h-9")}>อนุมัติ</button>
                    </div>
                  ) : String(r.status).startsWith("pending") ? (
                    <span className="text-xs text-gray-500 dark:text-gray-400">ดูอย่างเดียว</span>
                  ) : null}
                </div>
                {historyId === r.id && (
                  <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-700/40"><OtHistory id={r.id} /></div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmDialog
        open={!!approveTarget}
        title="อนุมัติคำขอ OT นี้?"
        description={approveTarget
          ? `${requesterNameOt(approveTarget)} · ${fmtThaiDate(approveTarget.work_date)} ${hhmm(approveTarget.start_time)}–${hhmm(approveTarget.end_time)} น. (${fmtHours(approveTarget.planned_hours)})${lateNote ? ` — ${lateNote}` : ""}`
          : ""}
        confirmLabel="อนุมัติ"
        initialFocus="cancel"
        loading={approving}
        error={approveError}
        onConfirm={doApprove}
        onCancel={() => setApproveTarget(null)}
      />
      <RejectSheet target={rejectTarget} onClose={() => setRejectTarget(null)} onDone={load} />
    </div>
  )
}

// ─── แท็บสรุป ───────────────────────────────────────────────────────────────
function SummaryPanel() {
  const isPhone = useIsPhone()
  const now = new Date()
  const [year, setYear] = useState(String(now.getFullYear()))
  const [month, setMonth] = useState(String(now.getMonth() + 1))
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const data = await otApi.summary(year, month)
      setRows(Array.isArray(data) ? data : [])
    } catch (e) {
      setError(e?.message || "โหลดสรุปไม่สำเร็จ")
    } finally {
      setLoading(false)
    }
  }, [year, month])
  useEffect(() => { load() }, [load])

  const yearOptions = useMemo(() => {
    const y = new Date().getFullYear()
    return [y + 1, y, y - 1, y - 2].map((v) => ({ value: String(v), label: `พ.ศ. ${v + 543}` }))
  }, [])
  const monthOptions = THAI_MONTHS.map((label, i) => ({ value: String(i + 1), label }))

  const totals = rows.reduce(
    (a, r) => ({
      count: a.count + (Number(r.count) || 0),
      planned: a.planned + (Number(r.planned_hours) || 0),
      actual: a.actual + (Number(r.actual_hours) || 0),
    }),
    { count: 0, planned: 0, actual: 0 },
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-gray-600 dark:text-gray-400">
          เฉพาะ OT ที่อนุมัติแล้ว · {rows.length > 0 ? `รวม ${totals.count} รายการ · แผน ${fmtHours(totals.planned)} · จริง ${fmtHours(totals.actual)}` : "—"}
        </p>
        <div className="flex gap-2">
          <div className="w-36"><SelectDropdown size="sm" ariaLabel="เดือน" options={monthOptions} value={month} onChange={setMonth} showSwatch={false} /></div>
          <div className="w-32"><SelectDropdown size="sm" ariaLabel="ปี" options={yearOptions} value={year} onChange={setYear} showSwatch={false} /></div>
        </div>
      </div>
      {error && <ErrorState message={error} onRetry={load} />}
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : !error && rows.length === 0 ? (
        <EmptyState title="ไม่มี OT ที่อนุมัติในเดือนนี้" />
      ) : isPhone ? (
        <DataList
          items={rows}
          keyOf={(r) => `${r.branch_id}-${r.ot_type}`}
          title={(r) => r.branch_name || "ไม่ระบุสาขา"}
          subtitle={(r) => OT_TYPE_LABEL[r.ot_type] || r.ot_type}
          fields={[
            { label: "จำนวน", value: (r) => r.count, align: "right" },
            { label: "ชั่วโมงตามแผน", value: (r) => fmtHours(r.planned_hours), align: "right" },
            { label: "ชั่วโมงจริง", value: (r) => fmtHours(r.actual_hours), align: "right" },
            { label: "รายงานผลแล้ว", value: (r) => `${r.reported}/${r.count}`, align: "right" },
            { label: "ตามเป้า", value: (r) => r.target_met, align: "right" },
            { label: "อนุมัติหลังเริ่มงาน", value: (r) => r.approved_late, align: "right" },
          ]}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl ring-1 ring-gray-200/70 dark:ring-line">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-600 dark:bg-gray-700/40 dark:text-gray-300">
              <tr>
                <th scope="col" className="px-3 py-2.5">สาขา</th>
                <th scope="col" className="px-3 py-2.5">ประเภท</th>
                <th scope="col" className="px-3 py-2.5 text-right">จำนวน</th>
                <th scope="col" className="px-3 py-2.5 text-right">ชม.ตามแผน</th>
                <th scope="col" className="px-3 py-2.5 text-right">ชม.จริง</th>
                <th scope="col" className="px-3 py-2.5 text-right">รายงานผลแล้ว</th>
                <th scope="col" className="px-3 py-2.5 text-right">ตามเป้า</th>
                <th scope="col" className="px-3 py-2.5 text-right">อนุมัติหลังเริ่มงาน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-line">
              {rows.map((r) => (
                <tr key={`${r.branch_id}-${r.ot_type}`} className="even:bg-gray-50 dark:even:bg-gray-700/30">
                  <th scope="row" className="px-3 py-2.5 text-left font-medium text-gray-900 dark:text-gray-100">{r.branch_name || "ไม่ระบุสาขา"}</th>
                  <td className="px-3 py-2.5 text-gray-700 dark:text-gray-300">{OT_TYPE_LABEL[r.ot_type] || r.ot_type}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.count}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmtHours(r.planned_hours)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmtHours(r.actual_hours)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.reported}/{r.count}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.target_met}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.approved_late}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── page ───────────────────────────────────────────────────────────────────
export default function OvertimeApprovals() {
  const showSummary = can("hr.ot.summary")
  const [tab, setTab] = useState("requests")
  const items = [{ value: "requests", label: "คำขอ OT" }, ...(showSummary ? [{ value: "summary", label: "สรุปรายเดือน" }] : [])]
  const active = showSummary ? tab : "requests"

  return (
    <div className="w-full space-y-5 pb-12">
      <PageTitle title="อนุมัติทำงานล่วงเวลา" />
      {showSummary && <Tabs items={items} value={active} onChange={setTab} ariaLabel="อนุมัติทำงานล่วงเวลา" idBase="ot" />}
      <div role="tabpanel" id={panelId("ot", active)} aria-labelledby={tabId("ot", active)} tabIndex={0} className="focus:outline-none">
        {active === "requests" ? <RequestsPanel /> : <SummaryPanel />}
      </div>
    </div>
  )
}
