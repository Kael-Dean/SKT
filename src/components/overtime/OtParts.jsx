// src/components/overtime/OtParts.jsx
// ชิ้นส่วนที่หน้าปฏิบัติการพิเศษทั้งสองฝั่ง (พนักงาน / ผู้อนุมัติ) ใช้ร่วมกัน — ป้ายสถานะ, ช่องฟอร์ม, ผลรายงาน, ไทม์ไลน์
import { useEffect, useState } from "react"
import { STATUS_LABEL, statusTone } from "../../lib/approval"
import { OT_STEP_LABEL, OT_TYPE_LABEL, OT_PLAN_LABEL, fmtHours, otApi } from "../../lib/overtime"
import { Badge, Skeleton } from "../ui"
import { cx } from "../../lib/styles"

export const otInputCls = "!rounded-lg !px-3 !py-2 md:!text-sm"
export const otInputErrCls = "!border-red-400 dark:!border-red-500 focus:!ring-red-400"

export function OtStatusBadge({ status }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", statusTone(status))}>
      {STATUS_LABEL[status] || status || "—"}
    </span>
  )
}

/** อนุมัติหลังเวลาเริ่มงานแล้ว (approved_late) */
export function OtLateBadge({ r }) {
  if (!r?.approved_late) return null
  return <Badge tone="pending">อนุมัติหลังเริ่มงาน</Badge>
}

export function OtTargetBadge({ value }) {
  if (value == null) return null
  return <Badge tone={value ? "success" : "danger"}>{value ? "ตามเป้า" : "ไม่ตามเป้า"}</Badge>
}

/** ป้ายประเภท + ตามแผน/ปรับแผน — ตัวหนังสือล้วน ไม่ใช้สีแยกประเภท */
export function OtTypeLine({ r }) {
  return (
    <p className="text-xs text-gray-500 dark:text-gray-400">
      {OT_TYPE_LABEL[r.ot_type] || r.ot_type}
      <span aria-hidden="true"> · </span>
      {OT_PLAN_LABEL[r.plan_status] || r.plan_status}
      <span aria-hidden="true"> · </span>
      {fmtHours(r.planned_hours)}
    </p>
  )
}

/** ผลรายงานหลังทำงานจริง — ไม่แสดงถ้ายังไม่รายงาน */
export function OtResultBlock({ r }) {
  if (!r?.reported_at) return null
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm dark:bg-gray-700/40">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">รายงานผลแล้ว</span>
        <span className="tabular-nums text-gray-800 dark:text-gray-200">
          {String(r.actual_start || "").slice(0, 5)}–{String(r.actual_end || "").slice(0, 5)} น. · {fmtHours(r.actual_hours)}
        </span>
        <OtTargetBadge value={r.target_met} />
      </div>
      {r.result && <p className="mt-1 break-words text-gray-700 dark:text-gray-300">{r.result}</p>}
    </div>
  )
}

export function OtField({ id, label, required, error, hint, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-gray-600 dark:text-gray-400">
        {label}
        {required && <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-gray-500 dark:text-gray-400">{hint}</p>
      ) : null}
    </div>
  )
}

/** ตัวเลือกแบบ pill (radio) — `cols` = จำนวนคอลัมน์ */
export function OtChoice({ id, legend, name, value, options, onChange, error, cols = 2 }) {
  return (
    <fieldset aria-describedby={error ? `${id}-err` : undefined} className="min-w-0">
      <legend className="mb-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
        {legend}<span className="ml-0.5 text-red-500" aria-hidden="true">*</span>
      </legend>
      <div className={cx("grid gap-2", cols === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {options.map((o, i) => {
          const active = String(value) === String(o.value)
          return (
            <label
              key={String(o.value)}
              className={cx(
                "flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-2 py-2.5 text-sm transition-colors duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500 sm:justify-start sm:px-3",
                active
                  ? "border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-500/10 dark:text-indigo-200"
                  : error
                    ? "border-red-400 text-gray-700 hover:bg-gray-50 dark:border-red-500 dark:text-gray-300 dark:hover:bg-gray-700/50"
                    : "border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700/50",
              )}
            >
              <input
                id={i === 0 ? id : undefined}
                type="radio"
                name={name}
                value={String(o.value)}
                checked={active}
                onChange={() => onChange(o.value)}
                className="accent-indigo-600"
                aria-invalid={error ? true : undefined}
              />
              <span className="min-w-0 truncate leading-snug">{o.label}</span>
            </label>
          )
        })}
      </div>
      {error && <p id={`${id}-err`} className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </fieldset>
  )
}

const fmtStamp = (iso) => {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return ""
  return d.toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" })
}

/** ประวัติการพิจารณา — GET /hr/overtime/{id}/history */
export function OtHistory({ id }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState("")

  useEffect(() => {
    let alive = true
    otApi.history(id)
      .then((d) => { if (alive) setData(d) })
      .catch((e) => { if (alive) setErr(e?.message || "โหลดประวัติไม่สำเร็จ") })
    return () => { alive = false }
  }, [id])

  if (err) return <p role="alert" className="text-sm text-red-600 dark:text-red-400">{err}</p>
  if (!data) return <Skeleton className="h-16 w-full" />
  const steps = Array.isArray(data.steps) ? data.steps : []
  if (!steps.length) return <p className="text-sm text-gray-500 dark:text-gray-400">ยังไม่มีประวัติ</p>
  return (
    <ol className="space-y-2.5 border-l-2 border-gray-200 pl-4 dark:border-gray-600">
      {steps.map((s, i) => (
        <li key={`${s.action}-${i}`} className="relative text-sm">
          <span className="absolute -left-[1.4rem] top-1.5 size-2 rounded-full bg-indigo-500" aria-hidden="true" />
          <p className="font-medium text-gray-900 dark:text-gray-100">
            {OT_STEP_LABEL[s.action] || s.label || s.action}
            {s.action === "OT_APPROVE" && String(s.comment || "").endsWith("late") && (
              <span className="ml-2 text-xs font-normal text-amber-700 dark:text-amber-300">(หลังเริ่มงาน)</span>
            )}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {s.actor_name || "—"}{s.at ? ` · ${fmtStamp(s.at)}` : ""}
          </p>
          {s.action === "OT_REJECT" && s.comment && (
            <p className="mt-0.5 break-words text-xs text-rose-700 dark:text-rose-300">เหตุผล: {s.comment}</p>
          )}
        </li>
      ))}
    </ol>
  )
}
