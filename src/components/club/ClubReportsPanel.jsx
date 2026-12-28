// src/components/club/ClubReportsPanel.jsx
// รายงานชมรม (P7 + P8: HR39 สมุดเงินสด · HR40 ทะเบียนจ่ายสวัสดิการ · HR41 เงินสำรองจ่ายค้างคืน) — แต่ละรายงานมีคู่ PDF + Excel (เปลี่ยน /pdf ท้าย path เป็น /xlsx)
//   HR31 ทะเบียนสมาชิกชมรม · HR32 บัญชีเงินกู้รายตัว · HR33 รายงานการหักเงินกู้ประจำเดือน · HR34 รายงานฐานะการเงินกองทุน (ข้อ 12)
//   ผู้จัดทำพิมพ์ชื่อ + ลายเซ็นของผู้กดพิมพ์ (ต้องมีลายเซ็นในระบบ)
import { useMemo, useState } from "react"
import { cardCls, baseField, cx, labelCls } from "../../lib/styles"
import SelectDropdown from "../SelectDropdown"
import ThaiDateField from "../ThaiDateField"
import EmployeePicker from "../hr/EmployeePicker"
import { REPORT_STATUS_OPTIONS, WELFARE_ITEM_OPTIONS, todayIso } from "../../lib/club"
import { ReportButtons } from "./ClubBits"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")

function ReportCard({ code, title, desc, children, actions }) {
  return (
    <section className={cx(cardCls, "flex flex-col gap-3 p-5")}>
      <div>
        <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">{code}</p>
        <h3 className="mt-0.5 text-base font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{desc}</p>
      </div>
      {children && <div className="space-y-3">{children}</div>}
      <div className="mt-auto pt-1">{actions}</div>
    </section>
  )
}

function DateRange({ idBase, from, to, setFrom, setTo }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor={idBase + "-from"} className={labelCls}>ตั้งแต่วันที่</label>
        <ThaiDateField id={idBase + "-from"} value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={fieldCls} />
      </div>
      <div>
        <label htmlFor={idBase + "-to"} className={labelCls}>ถึงวันที่</label>
        <ThaiDateField id={idBase + "-to"} value={to} min={from} onChange={(e) => setTo(e.target.value)} className={fieldCls} />
      </div>
    </div>
  )
}

const WELFARE_REPORT_ITEMS = WELFARE_ITEM_OPTIONS.filter((o) => Number(o.value) >= 2)

const now = new Date()
const MONTHS = Array.from({ length: 18 }, (_, i) => {
  const d = new Date(now.getFullYear(), now.getMonth() - i + 1, 1)
  return { value: `${d.getFullYear()}-${d.getMonth() + 1}`, label: d.toLocaleDateString("th-TH", { month: "long", year: "numeric" }) }
})

export default function ClubReportsPanel() {
  const [status, setStatus] = useState("current")
  const [userId, setUserId] = useState("")
  const [month, setMonth] = useState(`${now.getFullYear()}-${now.getMonth() + 1}`)
  const [from, setFrom] = useState(`${now.getFullYear()}-01-01`)
  const [to, setTo] = useState(todayIso())
  const [wItem, setWItem] = useState("2")
  const monthKey = useMemo(() => month.split("-"), [month])

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ReportCard code="HR31" title="ทะเบียนสมาชิกชมรม" desc="เลขสมาชิก ชื่อ ตำแหน่ง สาขา วันที่เป็นสมาชิก ใบเสร็จค่าสมัคร สถานะ เงินกู้ที่เปิดอยู่และยอดค้าง — ลงชื่อ ผู้จัดทำ / เลขานุการชมรม"
        actions={<ReportButtons getPath={() => `/club/reports/members/pdf?status=${status}`} fallbackName="HR31-club-members.pdf" />}>
        <div>
          <label htmlFor="rp-status" className={labelCls}>สถานะสมาชิก</label>
          <SelectDropdown id="rp-status" size="sm" value={status} onChange={setStatus} options={REPORT_STATUS_OPTIONS} />
        </div>
      </ReportCard>

      <ReportCard code="HR32" title="บัญชีเงินกู้รายตัว" desc="เงินกู้ทุกสัญญาที่โอนแล้วของคนนั้น พร้อมตารางงวด: ยอดที่ถึงกำหนด ยอดที่ปิดงวดหักจริง วันที่ชำระ และการปิดบัญชี"
        actions={<ReportButtons getPath={() => (userId ? `/club/reports/ledger/${userId}/pdf` : null)} fallbackName="HR32-club-ledger.pdf" />}>
        <EmployeePicker id="rp-user" label="เจ้าหน้าที่ (ผู้กู้)" value={userId} onChange={(v) => setUserId(v)} />
        {!userId && <p className="text-xs text-gray-500 dark:text-gray-400">เลือกเจ้าหน้าที่ก่อนพิมพ์</p>}
      </ReportCard>

      <ReportCard code="HR33" title="รายงานการหักเงินกู้ชมรมประจำเดือน" desc="สำหรับเหรัญญิก: ทุกบรรทัดที่หักในเงินเดือนเดือนนั้น (งวดที่ x/y ยอดตามตาราง ยอดที่หักจริง คงเหลือ) ทำเครื่องหมายที่ HR แก้ไข รวมตามประเภทเงินกู้ และตารางงวดที่ยังไม่ได้หัก"
        actions={<ReportButtons getPath={() => `/club/reports/collection/${monthKey[0]}/${monthKey[1]}/pdf`} fallbackName="HR33-club-collection.pdf" />}>
        <div>
          <label htmlFor="rp-month" className={labelCls}>เดือนเงินเดือน</label>
          <SelectDropdown id="rp-month" size="sm" value={month} onChange={setMonth} options={MONTHS} />
        </div>
      </ReportCard>

      <ReportCard code="HR34" title="รายงานฐานะการเงินกองทุน (ข้อ 12)" desc="แยกตามประเภทเงินกู้: ยอดยกมา เงินกู้ใหม่ เงินที่จ่ายจริง ต้นที่รับคืน ดอกที่ได้ ยอดคงเหลือ จำนวนผู้กู้ · รายได้ = ดอกเบี้ย + ค่าสมัคร · เมื่อเปิดสมุดบัญชีกองทุนแล้วมีส่วนที่ 3 เงินสด: ยอดยกมา รายรับ-รายจ่ายตามหมวด (สุทธิหลังกลับรายการ) ยอดปลายงวด และบรรทัดเทียบสมุดธนาคาร"
        actions={<ReportButtons getPath={() => `/club/reports/fund-statement/pdf?date_from=${from}&date_to=${to}`} fallbackName="HR34-club-fund-statement.pdf" />}>
        <DateRange idBase="rp" from={from} to={to} setFrom={setFrom} setTo={setTo} />
      </ReportCard>

      <ReportCard code="HR39" title="สมุดเงินสดกองทุนชมรม" desc="ทุกรายการเข้า-ออกบัญชีกองทุน พร้อมยอดคงเหลือสะสม · ช่วงที่คลุมวันเริ่มใช้สมุดจะมีแถว “ยอดยกมา” — ต้องเริ่มใช้สมุดบัญชีก่อน"
        actions={<ReportButtons getPath={() => `/club/reports/cashbook/pdf?date_from=${from}&date_to=${to}`} fallbackName="HR39-club-cashbook.pdf" />}>
        <DateRange idBase="rp39" from={from} to={to} setFrom={setFrom} setTo={setTo} />
      </ReportCard>

      <ReportCard code="HR40" title="ทะเบียนการจ่ายสวัสดิการ" desc="แยกตามชนิดสวัสดิการ (ข้อ 7.2–7.7) · ช่วงวันที่นับตามวันที่ยื่นคำขอ — คำขอที่ยื่นก่อนช่วงแต่จ่ายในช่วงจะไม่แสดง"
        actions={<ReportButtons getPath={() => `/club/reports/welfare/pdf?date_from=${from}&date_to=${to}&item=${wItem}`} fallbackName="HR40-club-welfare.pdf" />}>
        <div>
          <label htmlFor="rp40-item" className={labelCls}>ชนิดสวัสดิการ</label>
          <SelectDropdown id="rp40-item" size="sm" value={wItem} onChange={setWItem} options={WELFARE_REPORT_ITEMS} />
        </div>
        <DateRange idBase="rp40" from={from} to={to} setFrom={setFrom} setTo={setTo} />
      </ReportCard>

      <ReportCard code="HR41" title="เงินสำรองจ่ายค้างคืน" desc="คำขอสำรองจ่าย (ข้อ 7.6) ที่จ่ายแล้วแต่ยังไม่คืน ทำเครื่องหมายรายการที่เกินกำหนดคืน"
        actions={<ReportButtons getPath={() => "/club/reports/advances/pdf"} fallbackName="HR41-club-advances.pdf" />} />
    </div>
  )
}
