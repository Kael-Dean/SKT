// src/components/club/ClubWelfarePanel.jsx
// สวัสดิการชมรม (P8) — รายการคำขอ + ยื่นคำขอใหม่ + เปิดดู/ลงมือ
//   GET /club/welfare?status&item&date_from&date_to (ช่วงวันที่ = วันที่ยื่น) · ผู้ไม่มีที่นั่งเห็นเฉพาะเรื่องของตัวเอง
//   ปุ่มยื่น: ข้อ 2–5 = หัวหน้า (backend ตรวจว่าเป็นหัวหน้าสาขาของผู้รับ) / เหรัญญิก · ข้อ 6–7 = เลขานุการ/เหรัญญิก
import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronRight, Plus } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { useCan } from "../../lib/permissions"
import { baseField, cardCls, cx, focusRingCls, labelCls, primaryBtnCls } from "../../lib/styles"
import { Badge, EmptyState, ErrorState, SkeletonText, Tabs, panelId, tabId } from "../ui"
import SelectDropdown from "../SelectDropdown"
import ThaiDateField from "../ThaiDateField"
import { fmtDate } from "../hr/positionUtils"
import { WELFARE_ITEM_OPTIONS, WELFARE_STATUS, clubError } from "../../lib/club"
import { Amt, StatusBadge } from "./ClubBits"
import ClubWelfareRequestSheet from "./ClubWelfareRequestSheet"
import ClubWelfareSheet from "./ClubWelfareSheet"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const ID_BASE = "club-welfare"
const rowsOf = (d) => (Array.isArray(d) ? d : d?.items ?? [])

const STATUS_OPTS = [{ value: "", label: "ทุกสถานะ" }, ...Object.entries(WELFARE_STATUS).map(([value, v]) => ({ value, label: v.label }))]
const ITEM_OPTS = [{ value: "", label: "ทุกชนิด" }, ...WELFARE_ITEM_OPTIONS]

export default function ClubWelfarePanel({ me, openId, onOpenChange }) {
  const { can } = useCan()
  const [status, setStatus] = useState("")
  const [item, setItem] = useState("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [tab, setTab] = useState("all")
  const [rows, setRows] = useState(null)
  const [error, setError] = useState("")
  const [newOpen, setNewOpen] = useState(false)

  const isSecOrTre = me?.seat === "secretary" || me?.seat === "treasurer"
  const isHead = can("club.welfare.file")
  const allowed = useMemo(() => [
    ...(isHead || me?.seat === "treasurer" ? [2, 3, 4, 5] : []),
    ...(isSecOrTre ? [6, 7] : []),
  ], [isHead, isSecOrTre, me?.seat])

  const qs = new URLSearchParams()
  if (status) qs.set("status", status)
  if (item) qs.set("item", item)
  if (from) qs.set("date_from", from)
  if (to) qs.set("date_to", to)
  const path = `/club/welfare${qs.toString() ? `?${qs}` : ""}`

  const load = useCallback(() => {
    setError("")
    apiAuth(path).then((d) => setRows(rowsOf(d))).catch((e) => setError(clubError(e, "โหลดรายการสวัสดิการไม่สำเร็จ")))
  }, [path])
  useEffect(() => { setRows(null); load() }, [load])

  const waitingCount = (rows ?? []).filter((r) => r.can_act).length
  const shown = tab === "mine" ? (rows ?? []).filter((r) => r.can_act) : rows ?? []
  const tabs = [
    { value: "all", label: "ทั้งหมด" },
    { value: "mine", label: "รอฉันดำเนินการ", count: waitingCount || undefined },
  ]

  return (
    <div className="space-y-4">
      <div className={cx(cardCls, "flex flex-wrap items-end gap-3 p-4")}>
        <div className="w-full sm:w-52">
          <label htmlFor="wl-status" className={labelCls}>สถานะ</label>
          <SelectDropdown id="wl-status" size="sm" value={status} onChange={setStatus} options={STATUS_OPTS} />
        </div>
        <div className="w-full sm:w-64">
          <label htmlFor="wl-item" className={labelCls}>ชนิด</label>
          <SelectDropdown id="wl-item" size="sm" value={item} onChange={setItem} options={ITEM_OPTS} />
        </div>
        <div className="min-w-0 flex-1 basis-36">
          <label htmlFor="wl-from" className={labelCls}>ยื่นตั้งแต่</label>
          <ThaiDateField id="wl-from" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={fieldCls} />
        </div>
        <div className="min-w-0 flex-1 basis-36">
          <label htmlFor="wl-to" className={labelCls}>ถึงวันที่</label>
          <ThaiDateField id="wl-to" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={fieldCls} />
        </div>
        {allowed.length > 0 && (
          <button type="button" onClick={() => setNewOpen(true)} className={cx(primaryBtnCls, "h-12 w-full md:pointer-fine:h-10 sm:w-auto")}>
            <Plus aria-hidden="true" className="mr-1 size-4" />ยื่นคำขอสวัสดิการ
          </button>
        )}
      </div>

      <Tabs items={tabs} value={tab} onChange={setTab} ariaLabel="มุมมองรายการสวัสดิการ" idBase={ID_BASE} />
      <div role="tabpanel" id={panelId(ID_BASE, tab)} aria-labelledby={tabId(ID_BASE, tab)} tabIndex={0} className="rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40">
        {error ? <ErrorState message={error} onRetry={load} /> : rows == null ? <SkeletonText lines={5} /> : shown.length === 0 ? (
          <EmptyState title={tab === "mine" ? "ไม่มีงานรอคุณ" : "ไม่มีคำขอสวัสดิการ"} description={tab === "mine" ? "เมื่อมีคำขอที่ต้องลงมติ ลงนามรับ หรือจ่าย จะแสดงที่นี่" : "ปรับตัวกรอง หรือยื่นคำขอใหม่"} />
        ) : (
          <ul className={cx(cardCls, "divide-y divide-gray-100 overflow-hidden dark:divide-line")}>
            {shown.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpenChange(r.id)} className={cx("group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-gray-50 dark:hover:bg-white/[.03]", focusRingCls)}>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-gray-900 dark:text-gray-100">{r.beneficiary_name || r.requested_by_name}</span>
                      <span className="text-sm text-gray-600 dark:text-gray-400">{r.item_label}</span>
                      <StatusBadge map={WELFARE_STATUS} status={r.status} />
                      {r.overdue && <Badge tone="danger">เกินกำหนดคืน</Badge>}
                      {r.can_act && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">รอคุณ</span>}
                    </span>
                    <span className="mt-0.5 block text-sm text-gray-500 dark:text-gray-400">
                      {r.branch_name && <>{r.branch_name} · </>}ขอ <Amt v={r.amount_requested} />
                      {r.created_at && <> · ยื่น {fmtDate(r.created_at)}</>}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ClubWelfareRequestSheet
        open={newOpen} allowed={allowed} onClose={() => setNewOpen(false)}
        onCreated={(res) => { setNewOpen(false); setRows(null); load(); if (res?.id) onOpenChange(res.id) }}
      />
      <ClubWelfareSheet welfareId={openId} me={me} onClose={() => onOpenChange(null)} onChanged={load} />
    </div>
  )
}
