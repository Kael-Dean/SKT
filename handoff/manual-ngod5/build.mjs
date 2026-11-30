// สร้าง index.html จาก content.mjs  →  node build.mjs
// โครงหน้าเหมือนคู่มืองวดที่ 4 (ปก · สารบัญ · หน้าฟีเจอร์ · หมายเหตุ) ต่างกันที่หน้าฟีเจอร์:
//   - ภาพหน้าจอ: ถ้าหน้านั้นมี img (ไฟล์ใน img/) จะแสดงภาพพร้อม legend · ถ้ายังไม่มีจะแสดงกรอบ "รอถ่ายภาพ"
//   - ขั้นตอนเป็นรายการเลขลำดับ (steps) แทน legend เพราะยังไม่มีภาพที่ตรงกับเลขวงกลม
import { writeFileSync, existsSync } from "node:fs"
import { SECTIONS } from "./content.mjs"

const FOOT = "คู่มือการใช้งาน ระบบบริหารทรัพยากรบุคคล (HR) งวดที่ 5 · สัญญาเลขที่ 001/2569"
const PAGES = [] // { html }

// ---------- เนื้อหาหน้าต่าง ๆ ----------
const cover = `
<div class="cover">
  <div class="cover-bar"></div>
  <div class="cover-body">
    <div class="eyebrow">คู่มือการใช้งาน · งวดที่ 5 จาก 6</div>
    <h1>ระบบบริหารทรัพยากรบุคคล (HR)</h1>
    <div class="grp">บริการตนเอง · แดชบอร์ด · รายงาน · เอกสารองค์กร</div>
    <ul class="cover-list">
      <li><b>ระบบบริการตนเองสำหรับพนักงาน</b><span>TOR ข้อ 3.7</span></li>
      <li><b>ระบบแดชบอร์ดผู้ดูแลและฝ่ายบุคคล</b><span>TOR ข้อ 3.8</span></li>
      <li><b>ระบบรายงานและเอกสาร PDF</b><span>TOR ข้อ 3.9</span></li>
      <li><b>ระบบจัดทำเอกสารสำหรับองค์กรและราชการ</b><span>TOR ข้อ 3.13</span></li>
    </ul>
    <dl class="meta">
      <dt>สัญญาเลขที่</dt><dd>001/2569 (งวดที่ 5)</dd>
      <dt>ผู้ว่าจ้าง</dt><dd>สหกรณ์การเกษตรเพื่อการตลาดลูกค้า ธ.ก.ส.สุรินทร์ จำกัด</dd>
      <dt>ชื่อแอป</dt><dd>AMC สกต.สุรินทร์</dd>
      <dt>อ้างอิง</dt><dd>ผลทดสอบ UAT งวดที่ 5 ณ วันที่ 27 พฤศจิกายน 2569</dd>
    </dl>
  </div>
</div>`

function toc(startPage) {
  let p = startPage
  const rows = []
  for (const s of SECTIONS) {
    rows.push(`<tr class="sec"><td colspan="2">${s.title}<small>${s.ref}</small></td></tr>`)
    for (const pg of s.pages) { rows.push(`<tr><td>${pg.title}</td><td class="r">${p++}</td></tr>`) }
  }
  return `<h2 class="h2">สารบัญ</h2><table class="toc">${rows.join("")}</table>
  <div class="note"><b>วิธีอ่าน</b> แต่ละหัวข้อบอกเมนูที่ใช้ บทบาทที่เข้าถึงได้ ภาพหน้าจอ และขั้นตอนเป็นข้อ ๆ จากบนลงล่าง เมนูที่ไม่เห็นบนหน้าจอหมายความว่าบัญชีนั้นไม่มีสิทธิ์</div>`
}

// ภาพ: ถ้ามีไฟล์ img/<name>.jpg ให้แสดงภาพ ถ้าไม่มีให้แสดงกรอบรอถ่ายภาพ
function shotHtml(pg) {
  if (pg.img) {
    const ext = existsSync(new URL(`./img/${pg.img}.png`, import.meta.url)) ? "png" : "jpg"
    return `<figure class="fig"><img src="img/${pg.img}.${ext}" alt="${pg.title}"></figure>`
  }
  return `<div class="shot"><b>ภาพหน้าจอ</b><span>${pg.shot}</span><small>อยู่ระหว่างถ่ายจากระบบทดสอบ (staging)</small></div>`
}

function featurePage(sec, pg, idx) {
  const steps = pg.steps.map((t) => `<li>${t}</li>`).join("")
  return `
  <div class="secbar"><span>${sec.title}</span><span>${sec.ref}</span></div>
  <div class="head"><div class="num">${idx}</div><h2>${pg.title}</h2><div class="pill">ผู้ใช้: ${pg.role}</div></div>
  <div class="crumb">เมนู: ${pg.path.map((x, i) => (i === pg.path.length - 1 ? `<b>${x}</b>` : x)).join(" → ")}</div>
  ${pg.uat ? `<div class="uat">รหัสทดสอบ UAT งวดที่ 5: ${pg.uat}</div>` : ""}
  ${shotHtml(pg)}
  <div class="steps-h">ขั้นตอน</div>
  <ol class="steps">${steps}</ol>
  ${pg.tip ? `<div class="note">${pg.tip}</div>` : ""}`
}

function closing() {
  return `<h2 class="h2">หมายเหตุการใช้งาน</h2>
  <ul class="notes">
    <li>สิทธิ์ของแต่ละบทบาทเป็นไปตามตาราง “สิทธิ์ตามบทบาท” ในระบบ (ผู้ดูแลระบบเปิดดูได้) ผู้ใช้ที่ไม่มีสิทธิ์จะไม่เห็นเมนูหรือปุ่มนั้น</li>
    <li>หากพบข้อมูลไม่ถูกต้องในระบบ ให้ใช้ปุ่ม “แจ้งแก้ไขข้อมูล” ในหน้า ข้อมูลส่วนตัว</li>
    <li>ภาพหน้าจอถ่ายจากระบบทดสอบ (skt-dev) ด้วยบัญชีผู้ดูแลระบบและข้อมูลทดสอบ ไม่ใช่ข้อมูลจริงของสหกรณ์ · กรอบว่างที่ยังไม่มีภาพคือหน้าที่ยังไม่ได้ถ่าย</li>
    <li>ฟังก์ชันที่ยังอยู่ระหว่างปรับปรุงในงวดนี้: รายงานพนักงานใหม่ (เลือกทั้งปียังไม่ได้) · หน้ารายงานการลาที่ยังเลือกรายคนไม่ได้ · แท็บประวัติการใช้งาน (การแสดงผล)</li>
    <li>ตัวเลขบำเหน็จในแบบบันทึกออกจากงานเป็นยอดประมาณการ ใช้ประกอบการพิจารณาเท่านั้น</li>
  </ul>`
}

// ---------- ประกอบหน้า ----------
PAGES.push({ cls: "p-cover", html: cover, nofoot: true })
PAGES.push({ cls: "", html: "__TOC__" })
for (const s of SECTIONS) {
  s.pages.forEach((pg, i) => PAGES.push({ cls: "p-feat", html: featurePage(s, pg, i + 1) }))
}
PAGES.push({ cls: "", html: closing() })
PAGES[1].html = toc(3)

const N = PAGES.length
const body = PAGES.map((p, i) => `<section class="page ${p.cls}">${p.html}${p.nofoot ? "" : `<div class="foot"><span>${FOOT}</span><span>หน้า ${i + 1} / ${N}</span></div>`}</section>`).join("\n")

const css = `
@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700&display=swap');
@page{size:A4;margin:0}
:root{--ink:#1f2937;--mut:#6b7280;--indigo:#3730a3;--indigo2:#4f46e5;--line:#e5e7eb;--amber-bg:#fffbeb;--amber:#b45309;--red:#dc2626}
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:var(--ink);font-family:'Sarabun','Leelawadee UI','Tahoma',sans-serif;font-size:10.5pt;line-height:1.45}
.page{width:210mm;height:297mm;position:relative;overflow:hidden;padding:12mm 14mm 16mm;page-break-after:always;break-after:page}
.foot{position:absolute;left:14mm;right:14mm;bottom:7mm;display:flex;justify-content:space-between;font-size:8pt;color:var(--mut);border-top:1px solid var(--line);padding-top:2mm}
.secbar{display:flex;justify-content:space-between;background:var(--indigo);color:#fff;padding:2.2mm 4mm;border-radius:2mm;font-weight:600;font-size:10pt}
.secbar span+span{font-weight:400;opacity:.85}
.head{display:flex;align-items:center;gap:3mm;margin:4mm 0 1.5mm}
.num{flex:none;width:8mm;height:8mm;border-radius:2mm;background:#1e1b4b;color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center}
.head h2{margin:0;font-size:15pt;line-height:1.25;flex:1}
.pill{flex:none;max-width:70mm;text-align:right;font-size:8pt;color:var(--indigo);background:#eef2ff;border-radius:99px;padding:1mm 3mm;line-height:1.3}
.crumb{font-size:9pt;color:var(--mut);padding-bottom:2mm;border-bottom:1.2px solid #1e1b4b;margin-bottom:3mm}
.crumb b{color:var(--ink)}
.fig{margin:0 0 3mm}
.fig img{display:block;width:100%;max-height:92mm;object-fit:contain;object-position:top;border:1px solid var(--line);border-radius:2mm;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.uat{font-size:8.5pt;font-weight:600;color:var(--indigo);background:#eef2ff;display:inline-block;border-radius:1.5mm;padding:.6mm 2.5mm;margin:0 0 2.5mm}
.shot{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;height:58mm;margin:0 0 3mm;border:1.5px dashed #a5b4fc;border-radius:2mm;background:#f5f7ff;padding:4mm}
.shot b{color:var(--indigo);font-size:10pt}
.shot span{margin-top:1.5mm;color:var(--ink);font-size:9.5pt;max-width:140mm}
.shot small{margin-top:2mm;color:var(--mut);font-size:8pt}
.steps-h{font-weight:700;font-size:10.5pt;color:var(--indigo);margin:2mm 0 1mm}
.steps{margin:0;padding-left:6mm;line-height:1.6}
.steps li{margin-bottom:1.2mm;padding-left:.5mm}
.steps b{color:var(--ink)}
.note{background:var(--amber-bg);border-left:1.2mm solid #f59e0b;color:#78350f;padding:2.2mm 3.5mm;border-radius:1.5mm;font-size:9pt;margin-top:2mm}
.note b{color:var(--amber)}
.h2{font-size:17pt;margin:6mm 0 4mm;color:#1e1b4b}
.toc{width:100%;border-collapse:collapse;font-size:8.5pt}
.toc td{padding:.25mm 2mm;border-bottom:1px dotted #cbd5e1}
.toc td.r{text-align:right;width:14mm;color:var(--mut)}
.toc tr.sec td{background:#eef2ff;color:var(--indigo);font-weight:700;border:0;padding:.8mm 2mm}
.toc tr.sec small{float:right;font-weight:400;color:var(--mut)}
.notes{padding-left:5mm;line-height:1.7}
.p-cover{padding:0;background:#fff}
.cover-bar{height:60mm;background:linear-gradient(135deg,#312e81,#4f46e5);}
.cover-body{padding:14mm 18mm}
.eyebrow{color:var(--indigo2);font-weight:600;letter-spacing:.3px;margin-bottom:3mm}
.cover h1{font-size:26pt;line-height:1.2;margin:0 0 2mm;color:#1e1b4b}
.grp{font-size:15pt;color:var(--indigo);font-weight:600;margin-bottom:8mm}
.cover-list{list-style:none;padding:0;margin:0 0 10mm}
.cover-list li{display:flex;justify-content:space-between;padding:3mm 4mm;border:1px solid var(--line);border-radius:2mm;margin-bottom:2.5mm;font-size:12pt}
.cover-list span{color:var(--mut);font-size:10pt}
.meta{display:grid;grid-template-columns:30mm 1fr;gap:2mm 4mm;font-size:10.5pt}
.meta dt{color:var(--mut)}.meta dd{margin:0}
`

writeFileSync(new URL("./index.html", import.meta.url), `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>SKT-HR คู่มือการใช้งาน งวด 5</title><style>${css}</style></head><body>${body}</body></html>`)
console.log("pages", N)
