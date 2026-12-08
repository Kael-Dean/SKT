// กล่อง "ข้อมูลประกอบการพิจารณา" ของใบลาหนึ่งใบ — ใช้ในหน้าต่างอนุมัติ, กล่องงาน และแท็บใบลาของ HR
//   ยอดคงเหลือ / ประวัติ : GET /hr/employees/{id}/leave-balance · /leaves  (hr.leave.quota.view)
//   ลาช่วงเดียวกัน        : GET /hr/leave-requests?branch_id=              (เฉพาะแถวที่ backend ให้ผู้เรียกเห็น)
//   จำนวนคนในสาขา         : GET /hr/leave-calendar/days                    (hr.leave.calendar)
// แหล่งไหนโหลดไม่ได้จะบอกตรง ๆ ว่าไม่มีข้อมูล — ห้ามสรุปว่า "ไม่พบข้อควรสังเกต" จากข้อมูลที่ไม่ครบ
import { useEffect, useState } from "react"
import AttachmentList from "../AttachmentList"
import { apiAuth } from "../../lib/api"
import { useCan } from "../../lib/permissions"
import { stageOf, STAGE } from "../../lib/approval"
import { requesterName } from "../../lib/approvalActions"
import { currentFiscalYearBE, fmtDaysUnit, fmtLeaveRowDuration, parseDays } from "../../lib/leaveDays"
import { fetchLeaveCalendar, fmtDayShortTH, parseISO } from "../../lib/leaveCalendar"
import { cx } from "../../lib/styles"
import { bangkokDay } from "../../lib/serverTime"

const asList = (d) => (Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [])
const isPending = (r) => String(r.status || "").startsWith("pending")
const rangeText = (r) =>
  r.from_date === r.to_date ? fmtDayShortTH(r.from_date) : `${fmtDayShortTH(r.from_date)} – ${fmtDayShortTH(r.to_date)}`
const sumDays = (rows) => rows.reduce((s, r) => s + (parseDays(r.total_days) || 0), 0)

/** จำนวนวันปฏิทินจากวันที่ยื่นถึงวันเริ่มลา (ติดลบ = ยื่นย้อนหลัง)
 *  created_at มาเป็น UTC ไม่มี offset → ตัดเป็น "วันในไทย" ด้วย bangkokDay (new Date ตรง ๆ คลาดหนึ่งวันช่วง 00:00–07:00) */
function noticeDays(req) {
  if (!req.created_at || !req.from_date) return null
  const day = parseISO(bangkokDay(req.created_at))
  const from = parseISO(req.from_date)
  if (!from || !day) return null
  return Math.round((from - day) / 86400000)
}

function useAssessment(req, { history, calendar }) {
  const [data, setData] = useState(null)
  const { id, user_id: userId, branch_id: branchId, from_date: from } = req

  useEffect(() => {
    let alive = true
    setData(null)
    const fy = currentFiscalYearBE(parseISO(from) || new Date())
    // ค่า null = ไม่มีข้อมูล (ไม่มีสิทธิ์ หรือโหลดไม่สำเร็จ)
    const load = (ok, fn) => (ok ? fn().catch(() => null) : Promise.resolve(null))
    Promise.all([
      load(history && userId, () => apiAuth(`/hr/employees/${userId}/leave-balance?year=${fy}`)),
      load(history && userId, async () => asList(await apiAuth(`/hr/employees/${userId}/leaves?year=${fy}`))),
      load(branchId, async () => asList(await apiAuth(`/hr/leave-requests?branch_id=${branchId}`))),
      load(calendar && branchId, () => fetchLeaveCalendar({ from, to: from, branchId })),
    ]).then(([balance, past, branch, cal]) => {
      if (!alive) return
      const headcount = cal?.branches?.find((b) => String(b.id) === String(branchId))?.headcount ?? null
      setData({ fy, balance, past, branch, headcount })
    })
    return () => {
      alive = false
    }
  }, [id, userId, branchId, from, history, calendar])

  return data
}

function Section({ title, aside, children }) {
  return (
    <section className="py-3 first:pt-0 last:pb-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400">{title}</h4>
        {aside && <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

const mutedCls = "text-xs text-gray-500 dark:text-gray-400"

export default function LeaveAssessment({ req, className }) {
  const { can } = useCan()
  const history = can("hr.leave.quota.view")
  const data = useAssessment(req, { history, calendar: can("hr.leave.calendar") })

  const days = parseDays(req.total_days) || 0
  const counted = req.status === "approved" // อนุมัติแล้ว = รวมอยู่ใน "ใช้แล้ว" แล้ว
  const bal = data?.balance?.balance?.find((b) => String(b.leave_type_id) === String(req.leave_type_id))
  const remaining = bal ? parseDays(bal.remaining) : null
  const after = remaining == null ? null : counted ? remaining : remaining - days

  const others = (data?.past || []).filter((r) => String(r.id) !== String(req.id))
  const approved = others.filter((r) => r.status === "approved")
  const waiting = others.filter(isPending)
  const waitingSameType = sumDays(waiting.filter((r) => String(r.leave_type_id) === String(req.leave_type_id)))
  // ผลตรวจสอบมีเฉพาะในรายการสาขา (/leaves ไม่ส่ง justification)
  const unjustCount = (data?.branch || []).filter(
    (r) =>
      String(r.user_id) === String(req.user_id) &&
      String(r.id) !== String(req.id) &&
      r.justification === "unjust" &&
      currentFiscalYearBE(parseISO(r.from_date) || new Date()) === data.fy,
  ).length

  const byType = [...approved.reduce((m, r) => {
    const k = r.leave_type_name || "ลา"
    const v = m.get(k) || { times: 0, days: 0 }
    return m.set(k, { times: v.times + 1, days: v.days + (parseDays(r.total_days) || 0) })
  }, new Map())]

  const overlap = (data?.branch || []).filter(
    (r) =>
      String(r.user_id) !== String(req.user_id) &&
      (r.status === "approved" || isPending(r)) &&
      r.from_date <= req.to_date &&
      r.to_date >= req.from_date,
  )
  const overlapPeople = new Set(overlap.map((r) => r.user_id)).size

  const notice = noticeDays(req)
  const noticeText =
    notice == null ? null : notice < 0 ? `ยื่นย้อนหลัง ${-notice} วัน` : notice === 0 ? "ยื่นในวันที่เริ่มลา" : `ยื่นล่วงหน้า ${notice} วัน`

  const flags = []
  if (after != null && after < 0) flags.push(`เกินสิทธิ์คงเหลือ ${fmtDaysUnit(-after)}`)
  if (notice != null && notice < 0) flags.push(noticeText)
  if (overlapPeople > 0) flags.push(`มีคนในสาขาลาช่วงเดียวกัน ${overlapPeople} คน`)
  if (unjustCount > 0) flags.push(`ปีนี้มีใบลาที่ตรวจแล้วไม่อนุมัติ ${unjustCount} ใบ`)

  const complete = data && bal && data.past && data.branch

  return (
    <div
      className={cx("rounded-xl border border-gray-200 px-4 py-3 text-sm dark:border-line", className)}
      aria-busy={!data}
    >
      <h3 className="mb-2 text-sm font-bold text-gray-900 dark:text-gray-100">ข้อมูลประกอบการพิจารณา</h3>

      {!data ? (
        <div className="space-y-2">
          <p className={mutedCls}>กำลังรวบรวมข้อมูล…</p>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-6 animate-pulse rounded-lg bg-gray-100 motion-reduce:animate-none dark:bg-white/5" />
          ))}
        </div>
      ) : (
        <div className="divide-y divide-gray-100 dark:divide-line">
          {(flags.length > 0 || complete) && (
            <div className="pb-3">
              {flags.length > 0 ? (
                <ul className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                  {flags.map((f) => (
                    <li key={f} className="font-medium">{f}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-gray-700 dark:text-gray-300">ไม่พบข้อควรสังเกตจากข้อมูลด้านล่าง</p>
              )}
            </div>
          )}

          {history && (
            <Section title={`สิทธิ์${req.leave_type_name || "การลา"} ปีบัญชี ${data.fy}`}>
              {bal ? (
                <>
                  <dl className={cx("grid gap-2", counted ? "grid-cols-3" : "grid-cols-4")}>
                    {[
                      ["สิทธิ์", bal.quota],
                      [counted ? "ใช้แล้ว (รวมใบนี้)" : "ใช้แล้ว", bal.used],
                      ["คงเหลือ", remaining],
                      // อนุมัติแล้ว = ยอดคงเหลือหักใบนี้ไปแล้ว ไม่ต้องมีคอลัมน์ซ้ำ
                      ...(counted ? [] : [["ถ้าอนุมัติ", after]]),
                    ].map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <dt className={mutedCls}>{k}</dt>
                        <dd className={cx("text-base font-bold tabular-nums", parseDays(v) < 0 ? "text-red-700 dark:text-red-300" : "text-gray-900 dark:text-gray-100")}>
                          {parseDays(v) ?? "—"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {waitingSameType > 0 && (
                    <p className={cx(mutedCls, "mt-1")}>มีใบอื่นประเภทนี้รออนุมัติอีก {fmtDaysUnit(waitingSameType)} (ยังไม่หักในยอดนี้)</p>
                  )}
                </>
              ) : (
                <p className={mutedCls}>{data.balance ? "ประเภทการลานี้ไม่ได้กำหนดโควตา" : "โหลดยอดวันลาไม่สำเร็จ"}</p>
              )}
            </Section>
          )}

          <Section title="คนในสาขาที่ลาช่วงเดียวกัน" aside={data.headcount ? `สาขามี ${data.headcount} คน` : null}>
            {!data.branch ? (
              <p className={mutedCls}>ไม่มีข้อมูลการลาของสาขา</p>
            ) : overlap.length === 0 ? (
              <p className="text-gray-700 dark:text-gray-300">ไม่มี{history ? "" : " (นับเฉพาะใบลาที่คุณมีสิทธิ์เห็น)"}</p>
            ) : (
              <ul className="max-h-36 space-y-1 overflow-y-auto">
                {overlap.map((r) => (
                  <li key={r.id} className="flex flex-wrap justify-between gap-x-3">
                    <span className="min-w-0 truncate font-medium text-gray-800 dark:text-gray-200">{requesterName(r)}</span>
                    <span className={mutedCls}>
                      {rangeText(r)} · {stageOf(r) && stageOf(r) !== STAGE.AWAITING_CHECK ? "รออนุมัติ" : "อนุมัติแล้ว"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {history && (
            <Section
              title={`ประวัติการลาปีบัญชี ${data.fy}`}
              aside={data.past && approved.length > 0 ? `อนุมัติแล้ว ${approved.length} ครั้ง · ${fmtDaysUnit(sumDays(approved))}` : null}
            >
              {!data.past ? (
                <p className={mutedCls}>โหลดประวัติการลาไม่สำเร็จ</p>
              ) : approved.length === 0 && waiting.length === 0 ? (
                <p className="text-gray-700 dark:text-gray-300">ยังไม่เคยลาในปีบัญชีนี้</p>
              ) : (
                <>
                  {byType.length > 0 && (
                    <p className="text-gray-700 dark:text-gray-300">
                      {byType.map(([k, v]) => `${k} ${v.times} ครั้ง (${fmtDaysUnit(v.days)})`).join(" · ")}
                    </p>
                  )}
                  <ul className="mt-1.5 space-y-1">
                    {[...waiting, ...approved].slice(0, 4).map((r) => (
                      <li key={r.id} className={cx(mutedCls, "flex flex-wrap justify-between gap-x-3")}>
                        <span>{r.leave_type_name} · {rangeText(r)}</span>
                        <span>{fmtLeaveRowDuration(r)}{isPending(r) ? " · รออนุมัติ" : ""}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Section>
          )}

          <Section title="ใบลานี้">
            {noticeText && <p className="text-gray-700 dark:text-gray-300">{noticeText}</p>}
            {req.attachments?.length > 0 ? (
              <div className="mt-1.5">
                <AttachmentList attachments={req.attachments} variant="compact" />
              </div>
            ) : (
              <p className={mutedCls}>ไม่มีเอกสารแนบ</p>
            )}
          </Section>

          {!history && (
            <p className={cx(mutedCls, "pt-3")}>บทบาทของคุณดูยอดวันลาคงเหลือและประวัติย้อนหลังของพนักงานไม่ได้</p>
          )}
        </div>
      )}
    </div>
  )
}
