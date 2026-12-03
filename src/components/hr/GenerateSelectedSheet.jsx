// src/components/hr/GenerateSelectedSheet.jsx
// "สร้างทั้งหมด" ของงวดเงินเดือน — เลือกว่าจะสร้างให้ใครบ้าง (ติ๊กรายคน / เลือกทั้งหมดที่กรองอยู่)
//   ตัวกรอง: ชื่อ · สาขา · ประเภทพนักงาน · รายการ = คนที่ยังไม่มีรายการเงินเดือนในงวดนี้
//   เลือกครบทุกคน → POST /hr/payroll/generate-bulk (ครั้งเดียว) · เลือกบางคน → POST /hr/payroll/generate ทีละคน
//   คนที่สร้างไม่สำเร็จส่งกลับให้หน้าแสดงใต้การ์ดงวด (รูปแบบเดียวกับ errors ของ generate-bulk)
import { useEffect, useId, useMemo, useState } from "react"
import { Search } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { cx, baseField, neutralBtnCls, primaryBtnCls, focusRingCls } from "../../lib/styles"
import { thaiCollator } from "../../lib/tableSort"
import SelectDropdown from "../SelectDropdown"
import { EmptyState, Sheet, toast } from "../ui"
import StatusMsg from "./StatusMsg"

const inputCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const sheetBtn = "h-12 md:pointer-fine:h-10"
const ALL = ""
const TYPE_DAILY = "ลูกจ้างรายวัน"
const TYPE_REGULAR = "พนักงานประจำ"
const typeOf = (r) => (r._regular === true ? TYPE_REGULAR : TYPE_DAILY)

function Check({ checked, indeterminate = false }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid size-6 shrink-0 place-items-center rounded-md ring-1 ring-inset transition-colors duration-200 md:size-5",
        checked || indeterminate
          ? "bg-indigo-600 text-white ring-indigo-600 dark:bg-indigo-500 dark:ring-indigo-500"
          : "bg-white ring-gray-300 dark:bg-field dark:ring-line-field",
      )}
    >
      {checked && (
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      )}
      {!checked && indeterminate && <span className="h-0.5 w-3 rounded bg-white" />}
    </span>
  )
}

/**
 * @param rows        คนที่ยังไม่มีเงินเดือนงวดนี้ — { user_id, employee_name, branch_name, _regular }
 * @param bulkAll     true = ไม่มีรายชื่อให้เลือก (ไม่มีสิทธิ์ดูรายชื่อ) → สร้างทั้งหมดผ่าน generate-bulk เลย
 * @param onDone      (skipped[], createdCount) หลังสร้างเสร็จ
 */
export default function GenerateSelectedSheet({ open, monthLabel, ym, rows, bulkAll = false, onClose, onDone }) {
  const id = useId()
  const [picked, setPicked] = useState(() => new Set())
  const [q, setQ] = useState("")
  const [branch, setBranch] = useState(ALL)
  const [type, setType] = useState(ALL)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [err, setErr] = useState("")

  const candidates = useMemo(
    () => [...(rows ?? [])].sort((a, b) => thaiCollator.compare(a.employee_name ?? "", b.employee_name ?? "") || Number(a.user_id) - Number(b.user_id)),
    [rows],
  )

  // เปิดครั้งใหม่ → เลือกทุกคนไว้ก่อน (เหมือน "สร้างทั้งหมด" เดิม) ให้ผู้ใช้เอาออกเอง
  useEffect(() => {
    if (!open) return
    setPicked(new Set(candidates.map((r) => String(r.user_id))))
    setQ(""); setBranch(ALL); setType(ALL); setErr(""); setProgress(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const branchOptions = useMemo(() => {
    const names = [...new Set(candidates.map((r) => r.branch_name).filter(Boolean))].sort((a, b) => thaiCollator.compare(a, b))
    return [{ value: ALL, label: "ทุกสาขา" }, ...names.map((n) => ({ value: n, label: n }))]
  }, [candidates])
  const typeOptions = [
    { value: ALL, label: "ทุกประเภท" },
    { value: TYPE_REGULAR, label: TYPE_REGULAR },
    { value: TYPE_DAILY, label: TYPE_DAILY },
  ]

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return candidates.filter((r) => {
      if (branch !== ALL && r.branch_name !== branch) return false
      if (type !== ALL && typeOf(r) !== type) return false
      if (!words.length) return true
      const hay = `${r.employee_name ?? ""} ${r.user_id} ${r.branch_name ?? ""}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [candidates, q, branch, type])

  const shownKeys = shown.map((r) => String(r.user_id))
  const shownPicked = shownKeys.filter((k) => picked.has(k)).length
  const allShown = shown.length > 0 && shownPicked === shown.length
  const filtering = q.trim() !== "" || branch !== ALL || type !== ALL

  const toggle = (key) => setPicked((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })
  const toggleShown = () => setPicked((s) => {
    const n = new Set(s)
    if (allShown) shownKeys.forEach((k) => n.delete(k))
    else shownKeys.forEach((k) => n.add(k))
    return n
  })

  const total = bulkAll ? 0 : picked.size
  const everyone = bulkAll || (candidates.length > 0 && picked.size === candidates.length)

  const submit = async () => {
    if (!bulkAll && picked.size === 0) { setErr("ติ๊กเลือกพนักงานอย่างน้อย 1 คน"); return }
    setErr("")
    setBusy(true)
    setProgress(0)
    try {
      if (everyone) {
        // ทุกคน → ครั้งเดียว (backend คืน errors = คนที่ถูกข้าม)
        const res = await apiAuth("/hr/payroll/generate-bulk", { method: "POST", body: { month: ym.month, year: ym.year } })
        const n = res && typeof res === "object" ? (res.created ?? res.generated ?? res.count ?? null) : null
        onDone({ response: res, skipped: null, created: n })
        onClose()
        return
      }
      const skipped = []
      let created = 0
      const byId = new Map(candidates.map((r) => [String(r.user_id), r]))
      for (const key of picked) {
        try {
          await apiAuth("/hr/payroll/generate", { method: "POST", body: { employee_id: Number(key), month: ym.month, year: ym.year } })
          created += 1
        } catch (e) {
          // 409 = มีรายการแล้ว (มีคนสร้างไปก่อน) → ไม่นับว่าผิด
          if (e?.status !== 409) skipped.push({ employee_id: Number(key), employee_name: byId.get(key)?.employee_name, reason: e?.message || "สร้างไม่สำเร็จ" })
        }
        setProgress((p) => p + 1)
      }
      onDone({ response: null, skipped, created })
      onClose()
    } catch (e) {
      setErr(e?.message || "สร้างไม่สำเร็จ")
      if (everyone) toast.error("สร้างเงินเดือนไม่สำเร็จ", { description: e?.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="สร้างเงินเดือนทั้งหมด"
      subtitle={`งวด ${monthLabel}`}
      size="md"
      busy={busy}
      footer={
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, sheetBtn)}>ยกเลิก</button>
          <button type="button" onClick={submit} disabled={busy || (!bulkAll && picked.size === 0)} className={cx(primaryBtnCls, sheetBtn)}>
            {busy
              ? (everyone ? "กำลังสร้าง…" : `กำลังสร้าง ${progress}/${total}`)
              : bulkAll ? "สร้างทั้งหมด" : `สร้างเงินเดือน ${picked.size.toLocaleString("th-TH")} คน`}
          </button>
        </div>
      }
    >
      {bulkAll ? (
        <p className="text-sm text-gray-600 dark:text-gray-300">
          คำนวณเงินเดือนของเจ้าหน้าที่ที่ยังปฏิบัติงานทุกคนในเดือนนี้จากข้อมูลและการตั้งค่าปัจจุบัน
        </p>
      ) : candidates.length === 0 ? (
        <EmptyState title="ไม่มีพนักงานที่ต้องสร้าง" description="ทุกคนมีรายการเงินเดือนของงวดนี้แล้ว" />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem_11rem]">
            <div className="relative min-w-0">
              <label htmlFor={`${id}-q`} className="sr-only">ค้นหาชื่อ</label>
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" strokeWidth={1.75} />
              <input id={`${id}-q`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ" autoComplete="off" disabled={busy} className={cx(inputCls, "!pl-9")} />
            </div>
            <SelectDropdown value={branch} onChange={setBranch} options={branchOptions} size="sm" placeholder="ทุกสาขา" disabled={busy} />
            <SelectDropdown value={type} onChange={setType} options={typeOptions} size="sm" placeholder="ทุกประเภท" disabled={busy} />
          </div>

          <div className="overflow-hidden rounded-xl ring-1 ring-gray-200/70 dark:ring-line">
            <button
              type="button"
              onClick={toggleShown}
              disabled={busy || shown.length === 0}
              aria-pressed={allShown}
              className={cx("flex w-full min-h-11 items-center gap-3 bg-gray-50 px-3 py-2 text-left text-sm font-semibold text-gray-800 enabled:cursor-pointer dark:bg-raised dark:text-gray-100", focusRingCls)}
            >
              <Check checked={allShown} indeterminate={shownPicked > 0 && !allShown} />
              <span className="min-w-0 flex-1 truncate">{filtering ? "เลือกทั้งหมดที่กรองอยู่" : "เลือกพนักงานทั้งหมด"}</span>
              <span className="text-xs font-normal tabular-nums text-gray-500 dark:text-gray-400">
                เลือก {picked.size.toLocaleString("th-TH")} / {candidates.length.toLocaleString("th-TH")} คน
              </span>
            </button>
            <ul className="max-h-[50dvh] divide-y divide-gray-100 overflow-y-auto dark:divide-line md:max-h-96" aria-label="รายชื่อพนักงานที่ยังไม่มีเงินเดือน">
              {shown.length === 0 ? (
                <li className="px-3 py-6 text-center text-sm text-gray-500 dark:text-gray-400">ไม่พบพนักงานตามเงื่อนไข</li>
              ) : shown.map((r) => {
                const key = String(r.user_id)
                const on = picked.has(key)
                return (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      disabled={busy}
                      role="checkbox"
                      aria-checked={on}
                      className={cx("flex w-full min-h-11 items-center gap-3 px-3 py-2 text-left enabled:cursor-pointer enabled:hover:bg-gray-50 dark:enabled:hover:bg-raised", focusRingCls)}
                    >
                      <Check checked={on} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">{r.employee_name || `รหัส ${key}`}</span>
                        <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{[r.branch_name, typeOf(r)].filter(Boolean).join(" · ")}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      )}
      {err && <div className="mt-3"><StatusMsg msg={{ tone: "error", text: err }} /></div>}
    </Sheet>
  )
}
