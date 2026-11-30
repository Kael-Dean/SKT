// เนื้อหาคู่มือการใช้งาน งวดที่ 5 — แยกไฟล์ตามหมวดใน capture/content/
// page = { title, uat, role, path:[เมนู…], figs:[{ img, caption?, legend:[…] }], tip? } · เลขใน legend ตรงกับวงกลมแดงในภาพ
import self from "./capture/content/self.mjs"
import dash from "./capture/content/dash.mjs"
import rpt from "./capture/content/rpt.mjs"
import doc from "./capture/content/doc.mjs"

export const SECTIONS = [self, dash, rpt, doc]
