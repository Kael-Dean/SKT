// ข้อมูลจำลองที่ทุกหมวดใช้ร่วมกัน (โครง shell ของแอป) — ชื่อบุคคลทั้งหมดเป็นชื่อสมมติ
import { demoFixture } from "../../../src/dev/demoFixtures.js"

export const BRANCHES = [
  { id: 1, branch_name: "สำนักงานใหญ่" },
  { id: 3, branch_name: "สาขาเมืองสุรินทร์" },
  { id: 5, branch_name: "สาขาปราสาท" },
  { id: 7, branch_name: "สาขาศีขรภูมิ" },
  { id: 8, branch_name: "สาขาสังขะ" },
  { id: 9, branch_name: "สาขาชุมพลบุรี" },
]

// รายชื่อสมมติกลาง — ใช้ชุดเดียวกันทุกหมวดเพื่อให้คู่มือสอดคล้องกัน
export const PEOPLE = [
  { id: 42, title: "นาย", first: "สมชาย", last: "ใจดี", position: "เจ้าหน้าที่การตลาด", branch_id: 3 },
  { id: 43, title: "นางสาว", first: "วิภา", last: "แสงทอง", position: "เจ้าหน้าที่บัญชี", branch_id: 3 },
  { id: 44, title: "นาย", first: "ประเสริฐ", last: "ดีงาม", position: "พนักงานขับรถ", branch_id: 5 },
  { id: 45, title: "นาง", first: "อำไพ", last: "ศรีสุข", position: "เจ้าหน้าที่ธุรการ", branch_id: 5 },
  { id: 46, title: "นาย", first: "ธนา", last: "มั่นคง", position: "เจ้าหน้าที่สินเชื่อ", branch_id: 7 },
  { id: 31, title: "นาง", first: "สุดารัตน์", last: "พูนผล", position: "หัวหน้าสาขา", branch_id: 3 },
  { id: 7, title: "นางสาว", first: "กนกวรรณ", last: "ทองมา", position: "หัวหน้าแผนกบุคคล", branch_id: 1 },
  { id: 2, title: "นาย", first: "วีระพงษ์", last: "สุขเจริญ", position: "ผู้จัดการ", branch_id: 1 },
]
export const fullName = (p) => `${p.title}${p.first} ${p.last}`

const values = {
  account: { first_name: "Somchai", last_name: "Jaidee", email: null, th_first_name: "นายสมชาย", th_last_name: "ใจดี" },
  personal: { birthday: "1990-05-01", gender: "ชาย", m_status: "สมรส", p_number: "0800000000", line_id: null, e_contact: "0800000001", children_number: 1, bank_no: "0000000000", underlying_disease: null, cid: "0000000000000", hired: "2020-04-01" },
  address: { h_address: "99", mhoo: "4", soi: null, road: null, district: "เมืองสุรินทร์", sub_district: "ตาอ็อง", province: "สุรินทร์", postal_code: "32000" },
  family: [], education: [{ id: 5, ed_level: "ปริญญาตรี", inst_name: "มหาวิทยาลัยราชภัฏสุรินทร์", from_date: "2008-06-01", to_date: "2012-03-31" }],
  work: [], criminal: [], license: [],
}

const NOW = "2026-10-01T08:00:00+00:00"
const SECTIONS = ["account", "personal", "address", "family", "education", "work", "criminal", "license"]

export default {
  routes: [
    { path: "/auth/me/permissions", status: 404, body: { detail: "Not Found" } },
    { path: "/personnel/me/onboarding", body: { onboarded: true, unlocked: true, exempt: false, completed_at: NOW, tour_completed_at: NOW, sections: Object.fromEntries(SECTIONS.map((k) => [k, { confirmed_at: NOW, missing: [] }])), values, none_flags: { work: true, criminal: true, license: true }, m_status_choices: ["โสด", "สมรส"] } },
    { path: "/order/branch/search", body: BRANCHES },
    { path: "/auth/me/ui-flags", body: { flags: { search_intro: NOW, install_intro: NOW } } },
    { method: "POST", path: /^\/auth\/me\/ui-flags\//,body: { flags: { search_intro: NOW, install_intro: NOW } } },
  ],
  // ข้อมูลหน้าบริการตนเองที่แอปมี fixture อยู่แล้ว (src/dev/demoFixtures.js) — ใช้เมื่อหมวดไม่ได้กำหนดเอง
  fallback({ path, method, query }) {
    if (method !== "GET") return null
    return demoFixture(path, method, { pathname: path, searchParams: query }, {}, values) || null
  },
}
