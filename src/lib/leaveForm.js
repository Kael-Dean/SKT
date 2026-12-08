// src/lib/leaveForm.js
// ─────────────────────────────────────────────────────────────────────────────
// ข้อมูลของ "ใบลา" แบบกระดาษ — ประกอบจาก API JSON แล้วให้หน้าเว็บวาดเอง (LeaveFormDocument)
// แทน PDF จาก backend ทั้งฝั่ง HR และฝั่งพนักงาน
//
// ฝั่งพนักงาน (self: true) ใช้เฉพาะ endpoint ของตัวเอง:
//   GET /personnel/me/leaves · /me/leaves/{id}/signatures (ชื่อ/ตำแหน่ง/ลายเซ็นของคนที่ทำ action)
//   GET /personnel/me · /me/branches · /me/leave-balance?year   (quota รวมยอดยกมาแล้ว)
//   ไม่มีให้: บันทึกของผู้ตรวจ (justification_note) และความเห็นรายขั้น
//
// ฝั่ง HR:
//   GET /hr/leave-requests                         ใบลา (ไม่มี GET รายตัว — หาแถวจากรายการ)
//   GET /hr/leave-requests/{id}/history            steps: { action, label, actor_id, actor_name, at, comment }
//   GET /hr/personnel/{user_id}                    ชื่อไทย · ตำแหน่ง · เบอร์ · leave_quota (ยกมา)
//   GET /hr/employees/{user_id}/leave-balance?year {quota, used, remaining} ต่อประเภท ในปีงบ (เม.ย.–มี.ค.)
//   GET /hr/personnel/{actor_id}                   ตำแหน่งของผู้อนุมัติ/ผู้ตรวจ (โหลดไม่ได้ = ไม่แสดง)
//
//   GET /hr/leave-requests/{id}/signatures         ลายเซ็นของคนที่ทำ action แล้ว (handoff/api-handoff-e-signature.md)
//
// "ลามาแล้ว" = ยอด used ของปีงบ − ใบลาที่อนุมัติแล้วซึ่งเริ่มตั้งแต่ใบนี้เป็นต้นไป (รวมใบนี้ถ้าอนุมัติแล้ว)
// ─────────────────────────────────────────────────────────────────────────────
import { apiAuth } from "./api"
import { currentFiscalYearBE, parseDays } from "./leaveDays"
import { isAnnualLeave, parseLeaveBalance } from "./leaveTypes"
import { ORG_LETTERHEAD } from "./salaryCert"
import { leaveSignaturesPath, loadDocSignatures, myLeaveSignaturesPath, pickSignature, withCurrentSignatures } from "./signatures"

/** ช่องติ๊กประเภทการลาบนแบบฟอร์ม — ประเภทอื่นติ๊ก "อื่น ๆ" พร้อมชื่อ */
export const FORM_LEAVE_KINDS = [
  { key: "annual", label: "พักผ่อน", match: (n) => isAnnualLeave(n) },
  { key: "sick", label: "ป่วย", match: (n) => /^ลาป่วย/.test(n) },
  { key: "business", label: "กิจส่วนตัว", match: (n) => /^ลากิจ/.test(n) },
  { key: "maternity", label: "คลอดบุตร", match: (n) => /^ลาคลอด/.test(n) },
]

/** บรรทัด "เรียน" — ใบลาของผู้จัดการเองเสนอคณะกรรมการ (กฎเดียวกับ backend) */
const BOARD_ADDRESSEE = "ประธานกรรมการ/รองประธานกรรมการ/เลขานุการ/เหรัญญิก"
export const leaveAddressee = (position) =>
  String(position ?? "").trim() === "ผู้จัดการ" ? BOARD_ADDRESSEE : `ผู้จัดการ ${ORG_LETTERHEAD.short}`

/** แถวของตารางสถิติการลาบนแบบฟอร์ม (ประเภทของใบนี้ถ้าไม่อยู่ในนี้จะถูกเพิ่มต่อท้าย) */
const STAT_KINDS = ["annual", "sick", "business"]

const fullName = (first, last) => [first, last].map((s) => String(s ?? "").trim()).filter(Boolean).join(" ")
const iso = (d) => (d ? String(d).slice(0, 10) : "")
const fyOf = (dateIso) => (dateIso ? currentFiscalYearBE(new Date(`${iso(dateIso)}T00:00:00`)) : null)
const kindOf = (name) => FORM_LEAVE_KINDS.find((k) => k.match(String(name ?? "").trim()))?.key ?? "other"
/** ตัดส่วนที่ระบบเขียนเอง ("final; extra_days=1.0; check=assistant_manager") ออก เหลือแต่ข้อความของคน */
const humanComment = (c) =>
  String(c ?? "")
    .split(";")
    .map((t) => t.trim())
    .filter((t) => t && t !== "final" && !/^[a-z_]+=\S*$/i.test(t))
    .join("; ")

/** step.at เป็น null ได้ — ใช้เวลาของขั้นนั้นจากตัวใบลา/ประวัติแทน */
function stepTimeFallback(action, r) {
  const a = String(action ?? "")
  if (/BRANCH_HEAD/.test(a)) return r?.branch_head_at ?? null
  if (/ASSIST/.test(a)) return r?.assistant_manager_at ?? null
  return r?.action_at ?? null
}

async function personnel(id) {
  if (id == null) return null
  try {
    return await apiAuth(`/hr/personnel/${id}`)
  } catch {
    return null
  }
}

/**
 * โหลดทุกอย่างที่ใบลาต้องใช้
 * @param {{ employeeId?: number|string, leaveId: number|string, leave?: object, self?: boolean }} p
 *   leave = แถวจากรายการใบลาถ้ามีอยู่แล้ว (ยังโหลดรายการเพื่อคำนวณ "ลามาแล้ว")
 *   self = ใบลาของผู้ใช้เอง (ไม่ต้องส่ง employeeId)
 */
export async function loadLeaveForm(params) {
  return buildLeaveForm(await (params.self ? loadOwnSources(params) : loadHrSources(params)))
}

const findLeave = (rows, leaveId, given) => {
  const leave = given ?? rows.find((r) => String(r.id) === String(leaveId))
  if (!leave) throw new Error("ไม่พบใบลานี้ในระบบ")
  return leave
}

async function loadHrSources({ employeeId, leaveId, leave: given }) {
  const [list, history, person, sigRows] = await Promise.all([
    apiAuth("/hr/leave-requests").catch(() => []),
    apiAuth(`/hr/leave-requests/${leaveId}/history`).catch(() => null),
    personnel(employeeId),
    loadDocSignatures(leaveSignaturesPath(leaveId)),
  ])
  const rows = Array.isArray(list) ? list : []
  const leave = findLeave(rows, leaveId, given)

  const fy = fyOf(leave.from_date)
  const balanceRaw = fy ? await apiAuth(`/hr/employees/${employeeId}/leave-balance?year=${fy}`).catch(() => null) : null

  // ผู้อนุมัติ / ผู้ตรวจ — ตำแหน่งจากประวัติเจ้าหน้าที่
  const steps = (Array.isArray(history?.steps) ? history.steps : []).filter((s) => s?.action !== "SUBMIT")
  const justifiedBy = history?.justified_by ?? leave.justified_by ?? null
  const actorIds = [...new Set([...steps.map((s) => s.actor_id), justifiedBy].filter((v) => v != null))]
  const actors = new Map(
    (await Promise.all(actorIds.map(async (id) => [id, await personnel(id)]))).filter(([, p]) => p),
  )
  const positionOf = (id) => actors.get(id)?.position_display ?? actors.get(id)?.position ?? ""
  const nameOf = (id) => {
    const p = actors.get(id)
    return p ? fullName(p.personnel_info?.th_first_name ?? p.first_name, p.personnel_info?.th_last_name ?? p.last_name) : ""
  }

  return {
    employeeId,
    leave,
    ownRows: rows.filter((r) => String(r.user_id) === String(employeeId)),
    person,
    balanceRaw,
    quota: person?.leave_quota ?? null,
    sigRows,
    steps,
    justifiedBy,
    actorName: nameOf,
    actorPosition: positionOf,
    branch: leave.branch_name ?? "",
    stepTimes: history ?? leave,
    review: {
      note: [history?.justification_note ?? leave.justification_note, leave.hr_comment].filter(Boolean).join(" · "),
      at: history?.justified_at ?? leave.justified_at ?? null,
    },
  }
}

/** ใบลาของตัวเอง — แถวลายเซ็นบอกว่าใครอนุมัติ/ตรวจ (ไม่มี endpoint ประวัติฝั่งพนักงาน) */
async function loadOwnSources({ leaveId, leave: given }) {
  const [list, person, branches, sigRows] = await Promise.all([
    apiAuth("/personnel/me/leaves"),
    apiAuth("/personnel/me"),
    apiAuth("/personnel/me/branches").catch(() => null),
    loadDocSignatures(myLeaveSignaturesPath(leaveId), { keepUnsigned: true, strict: true }),
  ])
  const rows = Array.isArray(list) ? list : []
  const leave = findLeave(rows, leaveId, given)
  const fy = fyOf(leave.from_date)
  const balanceRaw = fy ? await apiAuth(`/personnel/me/leave-balance?year=${fy}`).catch(() => null) : null

  const signer = (id) => sigRows.find((r) => String(r.user_id) === String(id))
  const requester = sigRows.find((r) => r.role === "requester")
  const reviewer = sigRows.find((r) => r.role === "reviewer")
  const steps = sigRows
    .filter((r) => r.role === "approver")
    .map((r) => ({ action: r.action, label: r.action === "REJECT" ? "ไม่อนุมัติ" : "อนุมัติ", actor_id: r.user_id, at: r.at }))

  return {
    self: true,
    employeeId: person.id,
    leave,
    ownRows: rows,
    person: { ...person, position_display: requester?.position ?? "", signedName: requester?.name },
    balanceRaw,
    quota: null,
    sigRows,
    steps,
    justifiedBy: reviewer?.user_id ?? null,
    actorName: (id) => signer(id)?.name ?? "",
    actorPosition: (id) => signer(id)?.position ?? "",
    branch: branches?.home_branch?.branch_name ?? "",
    stepTimes: leave,
    review: { note: leave.hr_comment ?? "", at: reviewer?.at ?? null },
  }
}

async function buildLeaveForm(src) {
  const { employeeId, leave, ownRows, person, balanceRaw, quota, steps, justifiedBy, review } = src
  const { actorName: nameOf, actorPosition: positionOf } = src
  const types = await apiAuth("/hr/leave-types").catch(() => [])
  const typeById = new Map((Array.isArray(types) ? types : []).filter((t) => t?.id != null).map((t) => [t.id, t.type ?? t.display_name]))
  const balance = parseLeaveBalance(balanceRaw, typeById)
  const fy = fyOf(leave.from_date)
  let sigRows = src.sigRows

  // ─── สถิติการลาในปีงบ ───
  const thisKey = leave.leave_type_id
  const thisDays = parseDays(leave.total_days) ?? 0
  const thisStart = iso(leave.from_date)
  const isLaterOrThis = (r) => iso(r.from_date) > thisStart || (iso(r.from_date) === thisStart && Number(r.id) >= Number(leave.id))
  const laterApproved = (typeId) =>
    ownRows
      .filter((r) => r.leave_type_id === typeId && r.status === "approved"
        && fyOf(r.from_date) === fy && isLaterOrThis(r))
      .reduce((s, r) => s + (parseDays(r.total_days) ?? 0), 0)

  const statRow = (b, kind) => {
    const isThis = b.id != null ? b.id === thisKey : false
    const used = parseDays(b.used) ?? 0
    const before = Math.max(0, used - laterApproved(b.id))
    const now = isThis ? thisDays : 0
    const annual = kind === "annual"
    const fromQuota = annual && quota && Number(quota.year) === fy
    const entitled = fromQuota ? parseDays(quota.annual_leave) : parseDays(b.quota)
    const carried = fromQuota ? parseDays(quota.annual_leave_carried_over) : null
    const cap = (entitled ?? 0) + (carried ?? 0)
    return {
      key: b.id ?? b.name,
      label: b.name,
      entitled,
      carried,
      before,
      now,
      total: before + now,
      remaining: cap > 0 ? cap - before - now : null,
      isThis,
    }
  }
  const byKind = new Map()
  for (const b of balance) {
    const k = kindOf(b.type || b.name)
    if (STAT_KINDS.includes(k) && !byKind.has(k)) byKind.set(k, b)
  }
  const stats = STAT_KINDS.map((k) => byKind.get(k)).filter(Boolean).map((b) => statRow(b, kindOf(b.type || b.name)))
  if (!stats.some((s) => s.isThis)) {
    const own = balance.find((b) => b.id === thisKey)
    if (own) stats.push(statRow(own, kindOf(own.type || own.name)))
  }

  const info = person?.personnel_info ?? {}
  const typeName = leave.leave_type_name ?? ""
  // ช่อง "ผู้บันทึก" = step สุดท้ายที่อนุมัติ/ไม่อนุมัติ (กฎเดียวกับ LeaveFormSheet)
  const finalStep = [...steps].reverse().find((s) => /APPROVE|REJECT/.test(s.action ?? "")) ?? steps[steps.length - 1]
  // ใบลาที่ทำก่อนมีระบบลายเซ็น → server ไม่มีแถวลายเซ็นของเอกสาร: ใช้ลายเซ็นปัจจุบันของคนที่ทำ action จริง
  // (แบบเดียวกับ PDF จากระบบ) ไม่งั้นพรีวิว/พิมพ์จะไม่มีลายเซ็นทั้งที่ PDF มี
  // เฉพาะฝั่ง HR (ฝั่งพนักงานดูรูปลายเซ็นคนอื่นไม่ได้ — server แนบมากับแถวลายเซ็นแล้ว)
  if (!src.self) {
    sigRows = await withCurrentSignatures(sigRows, [
      { role: "requester", userId: leave.user_id ?? employeeId },
      { role: "approver", userId: finalStep?.actor_id },
      { role: "reviewer", userId: justifiedBy },
    ])
  }
  const sig = (row) => (row?.image ? { image: row.image, name: row.name || nameOf(row.user_id) } : null)
  const signatures = {
    requester: sig(pickSignature(sigRows, { role: "requester", userId: leave.user_id ?? employeeId })),
    approver: finalStep?.actor_id != null ? sig(pickSignature(sigRows, { role: "approver", userId: finalStep.actor_id })) : null,
    reviewer: justifiedBy != null ? sig(pickSignature(sigRows, { role: "reviewer", userId: justifiedBy })) : null,
  }
  const position = person?.position_display || person?.position_title
    || pickSignature(sigRows, { role: "requester" })?.position || ""
  return {
    signatures,
    addressee: leaveAddressee(position),
    docNo: leave.id,
    createdAt: leave.created_at,
    status: leave.status,
    // ใบลาที่ยกเลิก — ใคร / เมื่อไร / เพราะอะไร (MyLeaveOut + /hr/leave-requests ส่ง cancelled_* มาให้แล้ว)
    cancel: leave.status === "cancelled"
      ? {
          by: leave.cancelled_by_name || (leave.cancelled_by != null ? nameOf(leave.cancelled_by) : "") || "",
          at: leave.cancelled_at ?? null,
          reason: leave.cancel_reason ?? "",
        }
      : null,
    name: person?.signedName
      || fullName(info.th_first_name ?? leave.user_th_first_name ?? leave.user_first_name ?? person?.first_name,
        info.th_last_name ?? leave.user_th_last_name ?? leave.user_last_name ?? person?.last_name)
      || leave.user_display_name || "",
    position,
    branch: src.branch,
    typeName,
    kind: kindOf(typeById.get(leave.leave_type_id) ?? typeName),
    reason: leave.comment ?? "",
    fromDate: leave.from_date,
    toDate: leave.to_date,
    fromTime: leave.from_time,
    toTime: leave.to_time,
    totalDays: leave.total_days,
    extraDays: parseDays(leave.extra_leave_days) || 0,
    address: leave.address_during_leave ?? "",
    phone: leave.contact_during_leave ?? info.p_number ?? "",
    fiscalYear: fy,
    stats,
    approvals: steps.map((s) => ({
      action: s.action ?? "",
      label: s.label || s.action,
      name: s.actor_name || nameOf(s.actor_id),
      position: positionOf(s.actor_id),
      at: s.at ?? stepTimeFallback(s.action, src.stepTimes),
      comment: humanComment(s.comment),
    })),
    review: {
      ...review,
      name: justifiedBy != null ? nameOf(justifiedBy) : "",
      position: justifiedBy != null ? positionOf(justifiedBy) : "",
    },
  }
}
