// src/components/club/ClubSettingsPanel.jsx
// ตั้งค่าชมรม (club.manage = ฝ่ายบุคคล) — ที่นั่งคณะกรรมการ/เจ้าหน้าที่ชมรม + เกณฑ์กู้
//   GET/PUT /club/seats  { seats: [{ user_id, seat }] }  PUT แทนที่ทั้งรายการ · ประธาน/เลขานุการ/เหรัญญิก อย่างละ 1 · กรรมการไม่เกิน 5 · เจ้าหน้าที่ชมรมกี่คนก็ได้
//   GET/PATCH /club/settings
import { useCallback, useEffect, useMemo, useState } from "react"
import { Trash2 } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { cardCls, baseField, cx, iconBtnCls, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { ErrorState, SkeletonText, toast } from "../ui"
import SelectDropdown from "../SelectDropdown"
import EmployeePicker from "../hr/EmployeePicker"
import { employeeName } from "../hr/positionUtils"
import { SEAT_LABEL, clubError, requestClubRefresh } from "../../lib/club"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const SEAT_OPTIONS = Object.entries(SEAT_LABEL).map(([value, label]) => ({ value, label }))
const SEAT_ORDER = ["chair", "secretary", "treasurer", "committee", "officer"]

const SETTING_FIELDS = [
  { key: "emergency_max", label: "วงเงินฉุกเฉินสูงสุด (บาท)", step: "100" },
  { key: "emergency_max_terms", label: "ฉุกเฉิน: จำนวนงวดสูงสุด", step: "1" },
  { key: "farm_max", label: "วงเงินปุ๋ยสูงสุด (บาท)", step: "100" },
  { key: "farm_max_terms", label: "ปุ๋ย: จำนวนงวดสูงสุด", step: "1" },
  { key: "monthly_rate", label: "ดอกเบี้ยต่อเดือน (0.01 = 1%)", step: "0.0001" },
  { key: "membership_fee", label: "ค่าสมัครสมาชิก (บาท)", step: "1" },
  { key: "net_floor_one", label: "เงินเดือนสุทธิขั้นต่ำ (สัญญาแรก)", step: "100" },
  { key: "net_floor_two", label: "เงินเดือนสุทธิขั้นต่ำ (สัญญาที่ 2)", step: "100" },
  { key: "temp_staff_min_months", label: "ลูกจ้างชั่วคราวทำงานครบ (เดือน) ก่อนสมัคร", step: "1" },
  { key: "fund_bank", label: "ธนาคารกองทุน", text: true },
  { key: "fund_account_no", label: "เลขที่บัญชีกองทุน", text: true },
  { key: "fund_account_name", label: "ชื่อบัญชีกองทุน", text: true },
]

const seatList = (d) => (Array.isArray(d) ? d : Array.isArray(d?.seats) ? d.seats : Array.isArray(d?.items) ? d.items : [])

function SeatsEditor() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState("")
  const [pick, setPick] = useState({ user: "", name: "", seat: "committee" })
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setError("")
    apiAuth("/club/seats")
      .then((d) => setRows(seatList(d).map((s) => ({ user_id: s.user_id, name: s.name ?? s.user_name ?? `รหัส ${s.user_id}`, seat: s.seat }))))
      .catch((e) => setError(clubError(e, "โหลดที่นั่งชมรมไม่สำเร็จ")))
  }, [])
  useEffect(() => { load() }, [load])

  const problems = useMemo(() => {
    if (!rows) return []
    const out = []
    for (const k of ["chair", "secretary", "treasurer"]) if (rows.filter((r) => r.seat === k).length > 1) out.push(`${SEAT_LABEL[k]}มีได้คนเดียว`)
    if (rows.filter((r) => r.seat === "committee").length > 5) out.push("กรรมการมีได้ไม่เกิน 5 ที่นั่ง")
    return out
  }, [rows])

  const add = () => {
    if (!pick.user) return
    setRows((rs) => [...rs.filter((r) => !(String(r.user_id) === pick.user && r.seat === pick.seat)), { user_id: Number(pick.user), name: pick.name, seat: pick.seat }])
    setPick((p) => ({ ...p, user: "", name: "" }))
  }
  const save = async () => {
    setBusy(true)
    try {
      await apiAuth("/club/seats", { method: "PUT", body: { seats: rows.map((r) => ({ user_id: r.user_id, seat: r.seat })) } })
      toast.success("บันทึกที่นั่งชมรมแล้ว")
      requestClubRefresh()
      load()
    } catch (e) { toast.error("บันทึกไม่สำเร็จ", { description: clubError(e) }) } finally { setBusy(false) }
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!rows) return <SkeletonText lines={5} />
  const sorted = [...rows].sort((a, b) => SEAT_ORDER.indexOf(a.seat) - SEAT_ORDER.indexOf(b.seat))
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-gray-100 rounded-xl ring-1 ring-gray-200/70 dark:divide-line dark:ring-line">
        {sorted.length === 0 && <li className="px-4 py-3 text-sm text-gray-500">ยังไม่ได้กำหนดที่นั่ง</li>}
        {sorted.map((r) => (
          <li key={`${r.user_id}-${r.seat}`} className="flex items-center gap-3 px-4 py-2.5">
            <span className="w-32 shrink-0 text-sm font-medium text-indigo-700 dark:text-indigo-300">{SEAT_LABEL[r.seat] ?? r.seat}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-gray-900 dark:text-gray-100">{r.name}</span>
            <button type="button" aria-label={`ถอด ${r.name} ออกจาก${SEAT_LABEL[r.seat] ?? r.seat}`} onClick={() => setRows((rs) => rs.filter((x) => x !== r))} className={iconBtnCls}>
              <Trash2 aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]">
        <EmployeePicker id="seat-user" label="เพิ่มผู้ดำรงที่นั่ง" value={pick.user} onChange={(v, p) => setPick((s) => ({ ...s, user: v, name: p ? employeeName(p) || `รหัส ${v}` : `รหัส ${v}` }))} className="!max-w-none" />
        <div>
          <label htmlFor="seat-kind" className={labelCls}>ที่นั่ง</label>
          <SelectDropdown id="seat-kind" size="sm" value={pick.seat} onChange={(v) => setPick((s) => ({ ...s, seat: v }))} options={SEAT_OPTIONS} />
        </div>
        <button type="button" onClick={add} disabled={!pick.user} className={cx(neutralBtnCls, "h-12 md:pointer-fine:h-10")}>เพิ่ม</button>
      </div>
      {problems.length > 0 && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{problems.join(" · ")}</p>}
      <div className="flex justify-end">
        <button type="button" onClick={save} disabled={busy || problems.length > 0} className={cx(primaryBtnCls, "h-12 md:pointer-fine:h-10")}>{busy ? "กำลังบันทึก…" : "บันทึกที่นั่ง"}</button>
      </div>
    </div>
  )
}

function SettingsEditor() {
  const [orig, setOrig] = useState(null)
  const [vals, setVals] = useState({})
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setError("")
    apiAuth("/club/settings")
      .then((d) => { setOrig(d); setVals(Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, d?.[f.key] ?? ""]))) })
      .catch((e) => setError(clubError(e, "โหลดการตั้งค่าไม่สำเร็จ")))
  }, [])
  useEffect(() => { load() }, [load])

  const changed = orig ? SETTING_FIELDS.filter((f) => String(vals[f.key] ?? "") !== String(orig[f.key] ?? "")) : []
  const save = async () => {
    setBusy(true)
    try {
      const body = Object.fromEntries(changed.map((f) => [f.key, f.text ? vals[f.key] : Number(vals[f.key])]))
      await apiAuth("/club/settings", { method: "PATCH", body })
      toast.success("บันทึกการตั้งค่าแล้ว")
      load()
    } catch (e) { toast.error("บันทึกไม่สำเร็จ", { description: clubError(e) }) } finally { setBusy(false) }
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (!orig) return <SkeletonText lines={6} />
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {SETTING_FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={`cs-${f.key}`} className={labelCls}>{f.label}</label>
            <input id={`cs-${f.key}`} type={f.text ? "text" : "number"} inputMode={f.text ? undefined : "decimal"} step={f.step} value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} className={cx(fieldCls, !f.text && "text-right tabular-nums")} />
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={save} disabled={busy || changed.length === 0} className={cx(primaryBtnCls, "h-12 md:pointer-fine:h-10")}>{busy ? "กำลังบันทึก…" : "บันทึกการตั้งค่า"}</button>
      </div>
    </div>
  )
}

export default function ClubSettingsPanel() {
  return (
    <div className="space-y-5">
      <section className={cx(cardCls, "p-5")}>
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">ที่นั่งชมรม</h3>
        <p className="mt-1 mb-4 text-sm text-gray-600 dark:text-gray-400">สิทธิ์ในชมรมมาจากที่นั่งนี้ ไม่ใช่ตำแหน่งงาน — คณะกรรมการ 5 คน (ประธาน เลขานุการ เหรัญญิก กรรมการ 2 คน) และเจ้าหน้าที่ชมรม · บันทึกแล้วแทนที่รายการเดิมทั้งหมด</p>
        <SeatsEditor />
      </section>
      <section className={cx(cardCls, "p-5")}>
        <h3 className="mb-4 text-base font-semibold text-gray-900 dark:text-gray-100">เกณฑ์และบัญชีกองทุน</h3>
        <SettingsEditor />
      </section>
    </div>
  )
}
