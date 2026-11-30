// src/components/hr/PayrollEmployeeField.jsx
// ช่องเลือกเจ้าหน้าที่ของ "สร้างเงินเดือนรายคน" — ค้นด้วยชื่อหรือรหัส ค่าที่ได้ = id ของเจ้าหน้าที่ (employee_id)
//   GET /hr/personnel?is_active=true (แคชร่วมกับ EmployeePicker) · GET /order/branch/search (ชื่อสาขา — โหลดไม่ได้ก็ไม่แสดง)
// รายชื่อ = เฉพาะคนที่ยังปฏิบัติงาน ตรงกับที่ POST /hr/payroll/generate รับ
// พิมพ์ตัวเลข → แถวแรกเป็นรหัสนั้นตรงตัวเสมอ (กด Enter แล้วไม่ได้คนอื่นที่รหัสแค่คล้ายกัน)
//   ถ้าไม่อยู่ในรายชื่อ (เช่นแคชเก่า) ยังเลือก "ใช้รหัส …" ได้ ให้ backend เป็นผู้ตรวจ
// ไม่มีสิทธิ์ดูรายชื่อ / โหลดไม่สำเร็จ → กลับเป็นช่องกรอกรหัส
import { useCallback, useEffect, useMemo, useState } from "react"
import { apiAuth } from "../../lib/api"
import { useCan } from "../../lib/permissions"
import { baseField, cx, errorTextCls, labelCls } from "../../lib/styles"
import { thaiCollator } from "../../lib/tableSort"
import ComboBox from "../ComboBox"
import { getCachedPersonnel, loadPersonnel, subscribePersonnel } from "./personnelCache"
import { currentPositionLabel, employeeName, linkBtn } from "./positionUtils"

const inputCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const DONE_MARK = "มีเงินเดือนงวดนี้แล้ว"

/** เรียงผลค้นหา: ตัวเลข = รหัสตรงตัว → ขึ้นต้น → มีอยู่ในรหัส · ข้อความ = ทุกคำต้องเจอในชื่อ/ตำแหน่ง/สาขา */
function searchOptions(options, query, makeTyped) {
  const q = query.trim().toLowerCase()
  if (!q) return options
  if (/^\d+$/.test(q)) {
    const id = String(Number(q))
    const exact = options.find((o) => o.value === id)
    const rest = options.filter((o) => o !== exact && o.value.includes(q))
    rest.sort((a, b) => Number(b.value.startsWith(q)) - Number(a.value.startsWith(q)))
    return [exact ?? makeTyped(id), ...rest]
  }
  const words = q.split(/\s+/)
  return options.filter((o) => words.every((w) => o.haystack.includes(w)))
}

function usePersonnel(enabled) {
  const [people, setPeople] = useState(() => getCachedPersonnel())
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let alive = true
    const apply = (list) => { if (alive && list) { setPeople(list); setFailed(false) } }
    const unsubscribe = subscribePersonnel(apply)
    loadPersonnel().then(apply).catch(() => { if (alive) setFailed(true) })
    return () => { alive = false; unsubscribe() }
  }, [enabled, attempt])

  const retry = useCallback(() => { setFailed(false); setAttempt((n) => n + 1) }, [])
  return { people, loading: enabled && !people && !failed, failed: !people && failed, retry }
}

export default function PayrollEmployeeField({ id, value, onChange, existingIds, error = "", disabled = false }) {
  const { can } = useCan()
  const canList = can("hr.employees.list")
  const { people, loading, failed, retry } = usePersonnel(canList)
  const [branches, setBranches] = useState([])
  const [query, setQuery] = useState("")
  const manual = !canList || failed

  useEffect(() => {
    if (!canList) return
    let alive = true
    apiAuth("/order/branch/search")
      .then((d) => { if (alive && Array.isArray(d)) setBranches(d) })
      .catch(() => {})
    return () => { alive = false }
  }, [canList])

  const options = useMemo(() => {
    const branchById = new Map(branches.map((b) => [String(b.id), b.branch_name]))
    return (people ?? [])
      .map((p) => {
        const key = String(p.id)
        const name = employeeName(p)
        const position = currentPositionLabel(p)
        const branch = branchById.get(String(p.branch_location))
        // ตำแหน่งหัวหน้าสาขามีชื่อสาขาอยู่แล้ว — ไม่ต่อซ้ำ
        const place = [position, branch && !position?.includes(branch) ? branch : null].filter(Boolean)
        const done = existingIds.has(key)
        return {
          value: key,
          label: name,
          subLabel: [done ? DONE_MARK : null, `รหัส ${key}`, ...place].filter(Boolean).join(" · "),
          haystack: [name, key, position, branch].filter(Boolean).join(" ").toLowerCase(),
          disabled: done,
        }
      })
      .sort((a, b) => thaiCollator.compare(a.label, b.label) || Number(a.value) - Number(b.value))
  }, [people, branches, existingIds])

  const shown = useMemo(() => {
    const typed = (key) => ({
      value: key,
      label: `ใช้รหัส ${key}`,
      subLabel: existingIds.has(key) ? DONE_MARK : "ไม่พบในรายชื่อผู้ที่ยังปฏิบัติงาน",
      disabled: existingIds.has(key),
    })
    const list = searchOptions(options, query, typed)
    // รหัสที่เลือกแบบพิมพ์เองต้องยังแสดงบนปุ่มหลังปิดรายการ
    return !query && value && !options.some((o) => o.value === value) ? [typed(value), ...list] : list
  }, [options, query, value, existingIds])

  const labelId = `${id}-label`
  const errId = `${id}-err`
  const noteId = `${id}-note`
  const describedBy = [error && errId, failed && noteId].filter(Boolean).join(" ") || undefined

  return (
    <div className="min-w-0">
      {manual ? (
        <label htmlFor={id} className={cx(labelCls, "md:!text-sm")}>รหัสเจ้าหน้าที่</label>
      ) : (
        <span id={labelId} className={cx(labelCls, "md:!text-sm")}>เจ้าหน้าที่</span>
      )}
      {manual ? (
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value, null)}
          placeholder="เช่น 123"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cx(inputCls, "tabular-nums", error && "!border-red-500 dark:!border-red-400")}
        />
      ) : (
        <ComboBox
          id={id}
          size="sm"
          options={shown}
          value={value}
          onChange={(v) => onChange(v, options.find((o) => o.value === v)?.label ?? null)}
          searchable
          remoteSearch
          onQueryChange={setQuery}
          loading={loading}
          disabled={disabled}
          error={!!error}
          placeholder="เลือกเจ้าหน้าที่"
          searchPlaceholder="ค้นหาชื่อหรือรหัส"
          emptyText="ไม่พบเจ้าหน้าที่ที่ตรงกับคำค้น"
          title="เลือกเจ้าหน้าที่"
          ariaLabelledby={labelId}
          ariaDescribedBy={describedBy}
          panelMinW={288}
        />
      )}
      {error && <p id={errId} className={errorTextCls}>{error}</p>}
      {failed && (
        <p id={noteId} role="status" className="mt-1.5 text-sm text-gray-600 dark:text-gray-400">
          โหลดรายชื่อไม่สำเร็จ กรอกรหัสเจ้าหน้าที่แทนได้{" "}
          <button type="button" onClick={retry} className={linkBtn}>ลองใหม่</button>
        </p>
      )}
    </div>
  )
}
