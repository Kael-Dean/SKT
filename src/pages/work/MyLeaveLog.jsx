// src/pages/work/MyLeaveLog.jsx
// ประวัติการลาของฉัน (รายครั้ง) — GET /personnel/me/leaves?year=  · รวมใบที่ยกเลิก
// ?fy=<ปีงบ พ.ศ.> เปิดที่ปีนั้น (ลิงก์จากการ์ด "ประวัติ › การลา" ในหน้าข้อมูลของฉัน)
import { useState } from "react"
import { useSearchParams } from "react-router-dom"
import PageTitle from "../../components/PageTitle"
import LeaveLog from "../../components/leave/LeaveLog"
import { currentFiscalYearBE } from "../../lib/leaveDays"

export default function MyLeaveLog() {
  const [params] = useSearchParams()
  const [year, setYear] = useState(() => {
    const fy = params.get("fy")
    if (fy === "all") return null
    return Number(fy) || currentFiscalYearBE()
  })
  return (
    <div className="p-4 md:p-6">
      <PageTitle title="ประวัติการลาของฉัน" />
      <LeaveLog endpoint="/personnel/me/leaves" year={year} onYearChange={setYear} />
    </div>
  )
}
