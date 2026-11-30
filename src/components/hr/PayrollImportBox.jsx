// src/components/hr/PayrollImportBox.jsx
// ─────────────────────────────────────────────────────────────────────────────
// กล่องนำเข้าไฟล์ของงวดร่าง (แท็บงวดประจำเดือน): สกอ. (PR #119) · กยศ. (PR #120)
//   เลือกไฟล์ → ดูตัวอย่าง (apply=false) → "ยืนยันนำเข้า" ส่งไฟล์เดิม apply=true
//   แสดงเฉพาะชนิดที่ backend รองรับ (hooks/useImportSupport) · สิทธิ์ payroll.generate ตรวจโดยผู้เรียก
//   การนำเข้าไม่นับว่า "บันทึกแล้ว" — ต้องไปยืนยันรายคนที่แท็บรายการหักภายนอก
//   ผู้เรียกต้อง mount ด้วย key={เดือน}: เปลี่ยนเดือน = ทิ้งตัวอย่างเดิม และคำตอบที่ค้างอยู่ไม่ถูกนำมาใช้
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, Upload } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { useIsPhone } from "../../hooks/useMediaQuery"
import { coopPartLines, fmtPayMonth, money, toNum } from "../../lib/payroll"
import {
  IMPORT_STATUS, importErrorFrom, importFileError, importHasEffect, importPath, isSkippedRow, sortImportRows,
} from "../../lib/payrollImport"
import { thaiDate } from "../../lib/loans"
import { cardCls, cx, neutralBtnCls, primaryBtnCls, submitBtnCls } from "../../lib/styles"
import { Badge, DataList, ErrorState, Sheet, SkeletonText, toast } from "../ui"

const KINDS = [
  {
    kind: "coop",
    title: "เงินส่งสหกรณ์ออมทรัพย์ (สกอ.)",
    hint: "ไฟล์ \"หักเงินส่ง สกอ.(รายเดือน)\" หรือทั้งเวิร์กบุ๊ก — จับคู่ด้วยรหัสเจ้าหน้าที่",
    amountLabel: "รวมส่ง",
    previousLabel: "ยอดเดิม",
    amountOf: (r) => r.coop ?? r.total,
    previousOf: (r) => r.previous_coop,
  },
  {
    kind: "slf",
    title: "กยศ.",
    hint: "ไฟล์ Download-EMPLOYEE_REPORT…_Excel.xlsx จากเว็บ กยศ. — จับคู่ด้วยเลขประจำตัวประชาชน",
    amountLabel: "ยอดหัก",
    previousLabel: "ยอดเดิม",
    amountOf: (r) => r.deduct,
    previousOf: (r) => r.previous,
  },
]

const moneyOrDash = (v) => (v == null ? "—" : money(v))

function PartsText({ row, labels }) {
  const lines = coopPartLines(row.parts, labels)
  if (!lines.length) return <span className="text-gray-500 dark:text-gray-400">—</span>
  return (
    <ul className="space-y-0.5 text-xs text-gray-600 dark:text-gray-400">
      {lines.map((l) => (
        <li key={l.key} className="flex justify-between gap-3">
          <span className="min-w-0 break-words">{l.label}</span>
          <span className="shrink-0 tabular-nums">{money(l.amount)}</span>
        </li>
      ))}
    </ul>
  )
}

const StatusBadge = ({ status }) => {
  const s = IMPORT_STATUS[status] ?? { label: status, tone: "neutral" }
  return <Badge tone={s.tone}>{s.label}</Badge>
}

/** เลขประชาชนเต็มเฉพาะแถวที่ต้องใช้ไปแก้โปรไฟล์ (no_person) — แถวอื่นเห็นแค่ 4 ตัวท้าย */
const shownCid = (r) => (r.status === "no_person" ? r.cid : `•••••••••${String(r.cid).slice(-4)}`)

/** รหัส / เลขประชาชน / สมาชิก — ใช้ตามหาคนในระบบ */
const idText = (kind, r) =>
  kind === "coop"
    ? [r.employee_id != null && `รหัส ${r.employee_id}`, r.member_no && `สมาชิก ${r.member_no}`, `แถว ${r.line}`].filter(Boolean).join(" · ")
    : [r.cid && `เลขประชาชน ${shownCid(r)}`, `แถว ${r.line}`].filter(Boolean).join(" · ")

function RowNotes({ kind, row }) {
  const confirmedDiffers = kind === "slf" && toNum(row.amount) !== toNum(row.deduct)
  return (
    <>
      {row.not_sent && <span className="block break-words text-xs text-amber-800 dark:text-amber-200">ไม่ได้นำส่ง: {row.not_sent}</span>}
      {confirmedDiffers && <span className="block text-xs tabular-nums text-gray-500 dark:text-gray-400">จำนวนเงินในไฟล์ {money(row.amount)}</span>}
    </>
  )
}

function PreviewRows({ def, res, isPhone }) {
  const rows = sortImportRows(res.rows)
  if (!rows.length) return <p className="text-sm text-gray-600 dark:text-gray-400">ไม่พบรายการในไฟล์</p>

  if (isPhone) {
    return (
      <DataList
        items={rows}
        keyOf={(r) => r.line}
        title={(r) => <span className="break-words">{r.employee_name || r.name_in_file}</span>}
        subtitle={(r) => (
          <span className="block break-words text-xs">
            {r.employee_name && <span className="block">ในไฟล์: {r.name_in_file}</span>}
            {idText(def.kind, r)}
            <RowNotes kind={def.kind} row={r} />
          </span>
        )}
        badge={(r) => <StatusBadge status={r.status} />}
        fields={(r) => [
          { label: def.amountLabel, value: () => moneyOrDash(def.amountOf(r)), align: "right", emphasis: true },
          { label: def.previousLabel, value: () => moneyOrDash(def.previousOf(r)), align: "right" },
        ]}
        actions={def.kind === "coop" ? (r) => <div className="w-full border-t border-gray-100 pt-2 dark:border-line"><PartsText row={r} labels={res.part_labels} /></div> : undefined}
      />
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200/70 dark:ring-line">
      <table className={cx("w-full text-sm", def.kind === "coop" ? "min-w-[46rem]" : "min-w-[36rem]")}>
        <caption className="sr-only">ตัวอย่างรายการนำเข้า {def.title}</caption>
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-600 dark:border-line dark:bg-white/[.03] dark:text-gray-400">
            <th scope="col" className="px-3 py-2 text-left font-semibold">สถานะ</th>
            <th scope="col" className="px-3 py-2 text-left font-semibold">ชื่อในระบบ / ในไฟล์</th>
            {def.kind === "coop" && <th scope="col" className="w-56 px-3 py-2 text-left font-semibold">รายการแยก</th>}
            <th scope="col" className="px-3 py-2 text-right font-semibold">{def.amountLabel}</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">{def.previousLabel}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-line">
          {rows.map((r) => (
            <tr key={r.line} className={cx("align-top", isSkippedRow(r) && "bg-red-50 dark:bg-red-500/10")}>
              <td className="whitespace-nowrap px-3 py-2"><StatusBadge status={r.status} /></td>
              <td className="px-3 py-2">
                <span className="block break-words font-medium text-gray-900 dark:text-gray-100">{r.employee_name || "ไม่พบในระบบ"}</span>
                <span className="block break-words text-xs text-gray-600 dark:text-gray-400">ในไฟล์: {r.name_in_file || "—"}</span>
                <span className="block text-xs tabular-nums text-gray-500 dark:text-gray-400">{idText(def.kind, r)}</span>
                <RowNotes kind={def.kind} row={r} />
              </td>
              {def.kind === "coop" && <td className="px-3 py-2"><PartsText row={r} labels={res.part_labels} /></td>}
              <td className="px-3 py-2 text-right font-semibold tabular-nums text-gray-900 dark:text-gray-100">{moneyOrDash(def.amountOf(r))}</td>
              <td className="px-3 py-2 text-right tabular-nums text-gray-600 dark:text-gray-400">{moneyOrDash(def.previousOf(r))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** คนที่ยอดจะกลับเป็น 0 เพราะไม่อยู่ในไฟล์ */
function ZeroedList({ def, res }) {
  const list = (def.kind === "coop" ? res.removed : res.cleared) ?? []
  if (!list.length) return null
  const title = res.applied ? `ตั้งยอดกลับเป็น 0 แล้ว ${list.length} คน` : `จะถูกตั้งยอดกลับเป็น 0 — ${list.length} คน`
  return (
    <section aria-label={title} className="rounded-xl bg-amber-50 px-4 py-3 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-400/25">
      <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-100">{title}</h3>
      <p className="text-xs text-amber-900 dark:text-amber-100">
        {def.kind === "coop" ? "เคยนำเข้าในงวดนี้ แต่ไม่อยู่ในไฟล์นี้" : "มียอด กยศ. ในงวดนี้ แต่ไม่อยู่ในไฟล์นี้"}
      </p>
      <ul className="mt-2 divide-y divide-amber-200/70 text-sm text-amber-950 dark:divide-amber-400/20 dark:text-amber-50">
        {list.map((p) => (
          <li key={p.employee_id} className="flex items-baseline justify-between gap-4 py-1">
            <span className="min-w-0 break-words">{p.employee_name || `รหัส ${p.employee_id}`}</span>
            <span className="shrink-0 tabular-nums">{moneyOrDash(p.previous_coop ?? p.previous)} → 0.00</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function PreviewBody({ def, res, isPhone }) {
  const rows = res.rows ?? []
  const noPerson = rows.filter((r) => r.status === "no_person").length
  const noPayout = rows.filter((r) => r.status === "no_payout").length
  const warnings = res.warnings ?? []
  const totalsDiffer = res.file_total != null && toNum(res.file_total) !== toNum(res.rows_total)
  const source = [
    res.sheet_name && `ชีต ${res.sheet_name}`,
    res.as_of && `ข้อมูล ณ ${thaiDate(res.as_of)}`,
    res.file_month && res.file_year_be && `งวดในไฟล์ ${fmtPayMonth(res.file_year_be - 543, res.file_month)}`,
  ].filter(Boolean).join(" · ")

  return (
    <div className="space-y-4">
      {res.applied && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-100 dark:ring-emerald-400/25">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>นำเข้าแล้ว {res.written} คน — ตรวจยอดที่แท็บรายการหักภายนอกก่อนส่งตรวจสอบ คนที่ยังไม่ได้บันทึกต้องยืนยันรายคน ส่วนคนที่บันทึกไว้แล้วจะยังขึ้นว่าบันทึกแล้ว แม้ยอดเปลี่ยน</span>
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:flex sm:flex-wrap">
        <div>
          <dt className="text-xs text-gray-500 dark:text-gray-400">{res.applied ? "นำเข้าแล้ว" : "จะนำเข้า"}</dt>
          <dd className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{res.written} จาก {rows.length} แถว</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500 dark:text-gray-400">ยอดรวมทุกแถว</dt>
          <dd className="tabular-nums text-gray-900 dark:text-gray-100">{moneyOrDash(res.rows_total)}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500 dark:text-gray-400">บรรทัดรวมในไฟล์</dt>
          <dd className={cx("tabular-nums", totalsDiffer ? "font-semibold text-red-700 dark:text-red-300" : "text-gray-900 dark:text-gray-100")}>
            {res.file_total == null ? "ไม่มี" : money(res.file_total)}
          </dd>
        </div>
      </dl>
      {source && <p className="break-words text-xs text-gray-500 dark:text-gray-400">{source}</p>}

      {(noPerson > 0 || noPayout > 0) && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-inset ring-red-200 dark:bg-red-500/10 dark:text-red-100 dark:ring-red-400/30">
          <p className="flex items-start gap-1.5 font-semibold">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{noPerson + noPayout} แถว{res.applied ? "ไม่ถูกนำเข้า" : "จะไม่ถูกนำเข้า"}</span>
          </p>
          <ul className="mt-1 space-y-0.5 pl-5.5">
            {noPerson > 0 && (
              <li>ไม่พบเจ้าหน้าที่ {noPerson} แถว — {def.kind === "slf" ? "แก้เลขประจำตัวประชาชนในข้อมูลเจ้าหน้าที่ แล้วนำเข้าใหม่" : "ตรวจรหัสเจ้าหน้าที่ในไฟล์"}</li>
            )}
            {noPayout > 0 && <li>ยังไม่มีเงินเดือนงวดนี้ {noPayout} แถว — สร้างเงินเดือนก่อน แล้วนำเข้าใหม่</li>}
            {noPerson > 0 && def.kind === "slf" && (
              <li>ยังไม่ตั้งยอด กยศ. ของคนที่ไม่อยู่ในไฟล์เป็น 0 — จะทำได้เมื่อเลขประชาชนทุกแถวจับคู่ได้</li>
            )}
          </ul>
        </div>
      )}

      {warnings.length > 0 && (
        <section aria-label="ข้อควรตรวจ" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-500/10 dark:text-amber-100 dark:ring-amber-400/25">
          <h3 className="font-semibold">ข้อควรตรวจ</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {warnings.map((w, i) => <li key={i} className="break-words">{w}</li>)}
          </ul>
        </section>
      )}

      <ZeroedList def={def} res={res} />
      <PreviewRows def={def} res={res} isPhone={isPhone} />
    </div>
  )
}

/**
 * ym         { year, month } (ค.ศ.)
 * support    จาก useImportSupport
 * noPayouts  งวดยังไม่มีรายการเงินเดือน
 * onApplied  นำเข้าสำเร็จ → โหลดงวดใหม่
 * onLocked   409 — งวดไม่ใช่ร่างแล้ว → โหลดสถานะงวดใหม่
 * onReview   ไปแท็บรายการหักภายนอก
 */
export default function PayrollImportBox({ ym, support, noPayouts, onApplied, onLocked, onReview }) {
  const isPhone = useIsPhone()
  const [job, setJob] = useState(null) // { kind, file, phase: "preview"|"ready"|"applying"|"done"|"failed", res, error }
  const inputs = useRef({})
  const seq = useRef(0)
  const abort = useRef(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; abort.current?.abort() }
  }, [])

  const kinds = KINDS.filter((k) => support[k.kind])
  if (!kinds.length) return null

  const def = job ? KINDS.find((k) => k.kind === job.kind) : null
  const monthLabel = fmtPayMonth(ym.year, ym.month, { long: true })

  const send = (file, kind, apply, signal) => {
    const body = new FormData()
    body.append("file", file)
    return apiAuth(importPath(kind, ym, apply), { method: "POST", body, signal })
  }

  const lockedOut = (err) => {
    setJob(null)
    toast.error("นำเข้าไม่ได้", { description: importErrorFrom(err).message })
    onLocked?.()
  }

  const preview = async (file, kind) => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    const req = ++seq.current
    const current = () => alive.current && req === seq.current
    const invalid = importFileError(file)
    if (invalid) { setJob({ kind, file, phase: "failed", error: { message: invalid, errors: [] } }); return }
    setJob({ kind, file, phase: "preview" })
    try {
      const res = await send(file, kind, false, controller.signal)
      if (current()) setJob({ kind, file, phase: "ready", res })
    } catch (err) {
      if (!current() || err?.name === "AbortError") return
      if (err.status === 409) lockedOut(err)
      else setJob({ kind, file, phase: "failed", error: importErrorFrom(err) })
    }
  }

  // ยืนยัน = ส่งไฟล์เดิมอีกครั้งด้วย apply=true · ไม่ยกเลิกคำขอเขียนกลางทาง
  const apply = async () => {
    if (job?.phase !== "ready") return
    const { kind, file, res: shown } = job
    const req = ++seq.current
    const current = () => alive.current && req === seq.current
    setJob({ kind, file, phase: "applying", res: shown })
    try {
      const res = await send(file, kind, true)
      if (!current()) return
      setJob({ kind, file, phase: "done", res })
      // ไม่ใช้ toast: ผลแสดงใน Sheet แล้ว และ toast บนมือถือบังปุ่มท้าย Sheet
      onApplied?.()
    } catch (err) {
      if (!current()) return
      if (err.status === 409) { lockedOut(err); return }
      // ไม่มีคำตอบ / 5xx หลังสั่งเขียน = ไม่รู้ว่าบันทึกไปแล้วหรือยัง
      const unknown = !err.status || err.status >= 500
      setJob({ kind, file, phase: "failed", error: { ...importErrorFrom(err), unknown } })
      if (unknown) onApplied?.()
    }
  }

  const close = () => {
    seq.current += 1
    abort.current?.abort()
    setJob(null)
  }

  const pick = (kind) => inputs.current[kind]?.click()

  const btn = "h-12 md:pointer-fine:h-10"
  const footer = !job ? null : (
    <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
      {job.phase === "done" ? (
        <>
          <button type="button" onClick={close} className={cx(neutralBtnCls, btn)}>ปิด</button>
          <button type="button" onClick={() => { close(); onReview?.() }} className={cx(primaryBtnCls, btn)}>ไปตรวจรายคน</button>
        </>
      ) : job.phase === "failed" ? (
        <>
          <button type="button" onClick={close} className={cx(neutralBtnCls, btn)}>ปิด</button>
          <button type="button" onClick={() => pick(job.kind)} className={cx(primaryBtnCls, btn)}>เลือกไฟล์ใหม่</button>
        </>
      ) : (
        <>
          <button type="button" onClick={close} disabled={job.phase === "applying"} className={cx(neutralBtnCls, btn)}>ยกเลิก</button>
          <button
            type="button"
            onClick={apply}
            disabled={job.phase !== "ready" || !importHasEffect(job.res)}
            className={cx(submitBtnCls, btn, "!rounded-xl !px-4 !py-0 md:!text-sm")}
          >
            {job.phase === "applying" ? "กำลังนำเข้า…" : "ยืนยันนำเข้า"}
          </button>
        </>
      )}
    </div>
  )

  return (
    <section aria-labelledby="payroll-import-h" className={cx(cardCls, "p-4 md:px-5")}>
      <h3 id="payroll-import-h" className="text-sm font-semibold text-gray-900 dark:text-gray-100">นำเข้าจากไฟล์</h3>
      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
        ดูตัวอย่างก่อนยืนยันทุกครั้ง · ไฟล์ .xlsx ไม่เกิน 5 MB
        {noPayouts && " · งวดนี้ยังไม่มีรายการเงินเดือน สร้างก่อนจึงจะนำเข้าได้"}
      </p>
      <ul className="mt-2 divide-y divide-gray-100 dark:divide-line">
        {kinds.map((k) => (
          <li key={k.kind} className="flex flex-col gap-2 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{k.title}</p>
              <p className="break-words text-xs text-gray-500 dark:text-gray-400">{k.hint}</p>
            </div>
            <button type="button" onClick={() => pick(k.kind)} aria-label={`เลือกไฟล์ ${k.title}`} className={cx(neutralBtnCls, "shrink-0")}>
              <Upload aria-hidden="true" className="size-4" strokeWidth={1.75} /> เลือกไฟล์
            </button>
            <input
              ref={(el) => { inputs.current[k.kind] = el }}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              hidden
              data-import={k.kind}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = "" // เลือกไฟล์เดิมซ้ำได้หลังแก้ข้อมูล
                if (file) preview(file, k.kind)
              }}
            />
          </li>
        ))}
      </ul>

      <Sheet
        open={!!job}
        onClose={close}
        title={def ? `นำเข้า ${def.title}` : "นำเข้าจากไฟล์"}
        subtitle={job ? `งวด ${monthLabel} · ${job.file.name}` : undefined}
        size="full"
        busy={job?.phase === "applying"}
        footer={footer}
        initialFocus={null}
      >
        {job?.phase === "preview" ? (
          <div role="status" aria-label="กำลังอ่านไฟล์">
            <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">กำลังอ่านไฟล์…</p>
            <SkeletonText lines={8} />
          </div>
        ) : job?.phase === "failed" ? (
          <div className="space-y-3">
            <ErrorState message={job.error.message} />
            {job.error.errors.length > 0 && (
              <ul aria-label="จุดที่ต้องแก้ในไฟล์" className="list-disc space-y-1 pl-5 text-sm text-gray-800 dark:text-gray-200">
                {job.error.errors.map((e, i) => <li key={i} className="break-words">{e}</li>)}
              </ul>
            )}
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {job.error.unknown
                ? "ไม่ทราบว่านำเข้าไปแล้วหรือยัง — ดูยอดในแท็บรายการหักภายนอกก่อนนำเข้าซ้ำ"
                : "ยังไม่ได้บันทึกอะไร"}
            </p>
          </div>
        ) : job?.res ? (
          <PreviewBody def={def} res={job.res} isPhone={isPhone} />
        ) : null}
      </Sheet>
    </section>
  )
}
