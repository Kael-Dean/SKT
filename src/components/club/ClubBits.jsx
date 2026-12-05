// src/components/club/ClubBits.jsx
// ชิ้นส่วนที่หน้าชมรมใช้ร่วมกัน: ป้ายสถานะ · ลายเซ็นของฉัน (แสดงก่อนกดทุกปุ่มที่เซ็น) · ลำดับขั้น · กรรมการ · ตารางงวด · เกณฑ์ตรวจ
import { Link } from "react-router-dom"
import { AlertTriangle, Check, CircleDashed, X } from "lucide-react"
import { Badge } from "../ui"
import ReportPdfButton from "../ReportPdfButton"
import ExcelDownloadButton from "../ExcelDownloadButton"
import { fmtDate } from "../hr/positionUtils"
import { cx, focusRingCls, neutralBtnCls } from "../../lib/styles"
import { DECISION_LABEL, STEP_LABEL, SEAT_LABEL, money, statusOf, ymLabel } from "../../lib/club"

export function StatusBadge({ map, status }) {
  const s = statusOf(map, status)
  return <Badge tone={s.tone}>{s.label}</Badge>
}

/** แถว "ชื่อ — ค่า" */
export function KV({ label, children, className }) {
  return (
    <div className={cx("min-w-0", className)}>
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-gray-900 dark:text-gray-100">{children ?? "—"}</dd>
    </div>
  )
}

export const Amt = ({ v, bold = false }) => <span className={cx("tabular-nums", bold && "font-semibold")}>{money(v)}</span>

export function SignStamp({ sig, className }) {
  if (!sig.ready) return null
  if (!sig.has) {
    return (
      <div className={cx("flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/20", className)}>
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>
          ยังไม่มีลายเซ็นอิเล็กทรอนิกส์ในระบบ — ลงนามไม่ได้{" "}
          <Link to="/my-signature" className={cx("font-semibold underline underline-offset-2", focusRingCls)}>ไปขอเพิ่มลายเซ็น</Link>
        </p>
      </div>
    )
  }
  return (
    <div className={cx("flex items-center gap-3 rounded-xl bg-gray-50 px-3 py-2 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line", className)}>
      <p className="text-xs text-gray-600 dark:text-gray-400">ลงนามด้วยลายเซ็นของคุณ</p>
      {sig.img && <img src={sig.img} alt="ลายเซ็นของคุณ" className="ml-auto h-9 max-w-40 object-contain dark:rounded dark:bg-white/90 dark:px-1" />}
    </div>
  )
}

/** ลำดับขั้นของคำขอ (สมาชิก/เงินกู้) */
export function StepList({ steps }) {
  if (!steps?.length) return null
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => {
        const bad = s.decision === "reject"
        return (
          <li key={`${s.step}-${s.user_id}-${i}`} className="flex gap-3">
            <span aria-hidden="true" className={cx("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full", bad ? "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300")}>
              {bad ? <X className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}
            </span>
            <div className="min-w-0 text-sm">
              <p className="text-gray-900 dark:text-gray-100">
                <span className="font-medium">{STEP_LABEL[s.step] ?? s.step}</span>
                {s.decision && <span className="text-gray-500 dark:text-gray-400"> · {DECISION_LABEL[s.decision] ?? s.decision}</span>}
                {s.name && <span> · {s.name}</span>}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {s.at ? fmtDate(s.at) : ""}{s.note ? `${s.at ? " · " : ""}${s.note}` : ""}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** คณะกรรมการ ✓ / ✗ / รอ */
export function CommitteeBox({ committee, title = "คณะกรรมการ" }) {
  const members = committee?.members
  if (!members?.length) return null
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
        {title} <span className="font-normal text-gray-500 dark:text-gray-400 tabular-nums">อนุมัติแล้ว {committee.approved ?? 0}/{committee.size ?? members.length}</span>
      </p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {members.map((m) => (
          <li key={m.user_id} className="flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line">
            {m.decision === "approve" ? <Check aria-label="อนุมัติ" className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={2.5} />
              : m.decision === "reject" ? <X aria-label="ไม่อนุมัติ" className="size-4 shrink-0 text-red-600 dark:text-red-400" strokeWidth={2.5} />
                : <CircleDashed aria-label="รอ" className="size-4 shrink-0 text-gray-400" />}
            <span className="min-w-0 flex-1 truncate text-gray-900 dark:text-gray-100">{m.name}</span>
            <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{m.seat_label ?? SEAT_LABEL[m.seat] ?? ""}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** ผลตรวจเกณฑ์ (gate checks) */
export function ChecksList({ checks }) {
  if (!checks?.length) return null
  return (
    <ul className="space-y-1.5">
      {checks.map((c) => (
        <li key={c.code} className="flex items-start gap-2 text-sm">
          {c.ok
            ? <Check aria-label="ผ่าน" className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={2.5} />
            : <X aria-label="ไม่ผ่าน" className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" strokeWidth={2.5} />}
          <span className={c.ok ? "text-gray-700 dark:text-gray-300" : "font-medium text-red-700 dark:text-red-300"}>{c.message}</span>
        </li>
      ))}
    </ul>
  )
}

/** ตารางงวดผ่อนชำระ */
export function ScheduleTable({ rows, caption = "ตารางผ่อนชำระ" }) {
  if (!rows?.length) return null
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200/70 dark:ring-line">
      <table className="w-full min-w-[34rem] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-gray-50 text-xs text-gray-500 dark:bg-white/[.03] dark:text-gray-400">
            <th scope="col" className="px-3 py-2 text-left font-medium">งวด</th>
            <th scope="col" className="px-3 py-2 text-left font-medium">ครบกำหนด</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">ต้น</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">ดอก</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">รวม</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">คงเหลือ</th>
            <th scope="col" className="px-3 py-2 text-left font-medium">สถานะ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-line">
          {rows.map((r) => (
            <tr key={r.no}>
              <td className="px-3 py-2 tabular-nums">{r.no}</td>
              <td className="px-3 py-2 whitespace-nowrap">{r.due_date ? fmtDate(r.due_date) : ymLabel(r.year, r.month)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{money(r.principal)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{money(r.interest)}</td>
              <td className="px-3 py-2 text-right font-medium tabular-nums">{money(r.installment)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-gray-500 dark:text-gray-400">{r.balance_after != null ? money(r.balance_after) : "—"}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                {r.paid ? <Badge tone="success">ชำระแล้ว{r.paid_on ? ` ${fmtDate(r.paid_on)}` : ""}</Badge> : <span className="text-gray-400">ค้างชำระ</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** ปุ่มพิมพ์ PDF — ใช้ ReportPdfButton ตัวกลาง (เปิดแท็บใหม่ / ดาวน์โหลด) */
export function PdfButton({ path, label, fallbackName, className = neutralBtnCls }) {
  return <ReportPdfButton getPath={() => path} fallbackName={fallbackName} label={label} className={className} />
}

/** คู่ PDF + Excel ของรายงาน */
export function ReportButtons({ getPath, fallbackName }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ReportPdfButton getPath={getPath} fallbackName={fallbackName} label="PDF" />
      <ExcelDownloadButton getPdfPath={getPath} fallbackName={fallbackName} />
    </div>
  )
}

export function Section({ title, children, className }) {
  return (
    <section className={cx("space-y-2", className)}>
      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
      {children}
    </section>
  )
}
