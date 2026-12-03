// src/components/hr/BranchFilter.jsx
// ตัวกรองสาขาของตารางงานเงินเดือน — ใช้ร่วมกันทุกแท็บ (รายการหัก / รายได้เพิ่ม / ภาษี-เงินสะสม)
// state มาจาก useBranchFilter · ซ่อนเองเมื่อมีสาขาเดียว
import SelectDropdown from "../SelectDropdown"

export default function BranchFilter({ bf, className = "w-full sm:w-52" }) {
  if (!bf.show) return null
  return (
    <div className={className}>
      <SelectDropdown value={bf.branch} onChange={bf.setBranch} options={bf.options} placeholder="ทุกสาขา" />
    </div>
  )
}
