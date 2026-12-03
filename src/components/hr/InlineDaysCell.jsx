// src/components/hr/InlineDaysCell.jsx
// ช่องจำนวนวันทำงานของลูกจ้างรายวัน แก้ได้ในตารางเลย — กดตัวเลข → ช่องกรอก → Enter/ออกจากช่อง = บันทึก · Esc = ยกเลิก
//   onSave(days: number) → Promise (โยน error ถ้าไม่สำเร็จ) · ใช้ PUT /hr/payroll/days-worked/{y}/{m} เหมือน DaysWorkedSheet
import { useEffect, useRef, useState } from "react"
import { Pencil } from "lucide-react"
import { fmtWorkDays, validWorkDays } from "../../lib/payroll"
import { baseField, cx, focusRingCls } from "../../lib/styles"

const inputCls = cx(baseField, "!w-20 !rounded-lg !px-2.5 !py-1 md:!text-sm text-right tabular-nums")

/**
 * @param {{ value: number|null, name: string, editable: boolean, onSave: (days: number) => Promise<void>, className?: string }} props
 */
export default function InlineDaysCell({ value, name, editable, onSave, className }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const ref = useRef(null)
  const cancelled = useRef(false)

  useEffect(() => {
    if (editing) { ref.current?.focus(); ref.current?.select() }
  }, [editing])

  const shown = value == null
    ? <span className="text-xs text-amber-700 dark:text-amber-300">ยังไม่บันทึก</span>
    : <>{fmtWorkDays(value)} <span className="text-xs text-gray-500 dark:text-gray-400">วัน</span></>

  if (!editable) return <span className={className}>{shown}</span>

  const start = (e) => {
    e?.stopPropagation()
    cancelled.current = false
    setText(value == null ? "" : fmtWorkDays(value))
    setError("")
    setEditing(true)
  }

  const commit = async () => {
    if (saving || cancelled.current) return
    const t = text.trim()
    const same = t === (value == null ? "" : fmtWorkDays(value))
    if (t === "" || same) { setEditing(false); return }
    if (!validWorkDays(t)) { setError("0–31 ทีละครึ่งวัน"); return }
    setSaving(true)
    try {
      await onSave(Number(t))
      setEditing(false)
    } catch (err) {
      setError(err?.message || "บันทึกไม่สำเร็จ")
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <span className={cx("inline-flex flex-col items-end gap-0.5", className)} onClick={(e) => e.stopPropagation()}>
        <input
          ref={ref}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          disabled={saving}
          value={text}
          onChange={(e) => { setText(e.target.value); setError("") }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === "Enter") { e.preventDefault(); commit() }
            else if (e.key === "Escape") { e.preventDefault(); cancelled.current = true; setEditing(false) }
          }}
          onBlur={commit}
          aria-label={`จำนวนวันทำงานของ ${name}`}
          aria-invalid={error ? true : undefined}
          className={cx(inputCls, error && "!border-red-500 dark:!border-red-400")}
        />
        {error && <span role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</span>}
      </span>
    )
  }

  return (
    <button
      type="button"
      onClick={start}
      aria-label={`แก้จำนวนวันทำงานของ ${name}`}
      className={cx(
        "group inline-flex min-h-touch items-center justify-end gap-1.5 rounded-lg px-2 py-0.5 tabular-nums cursor-pointer transition-colors duration-150 md:pointer-fine:min-h-0",
        "hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-300",
        focusRingCls, className,
      )}
    >
      {shown}
      <Pencil aria-hidden="true" className="size-3.5 text-gray-400 transition-colors duration-150 group-hover:text-indigo-600 dark:group-hover:text-indigo-300" strokeWidth={1.75} />
    </button>
  )
}
