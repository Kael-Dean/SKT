// src/components/hr/SavingsInterestSheet.jsx
// ─────────────────────────────────────────────────────────────────────────────
// ลงดอกเบี้ยเงินสะสมประจำปีบัญชี (HR · savings.record) — ลงบัญชีวันที่ 31 มี.ค.
//   1) เปิด → POST /hr/savings/interest/{fy}?dry_run=true   ดูตัวอย่าง ไม่บันทึกอะไร
//   2) ยืนยัน (ConfirmDialog) → dry_run=false → toast + onDone()
// InterestRow: { account_id, account_no, holder_name, interest, posted, already }
//   already = ลงดอกเบี้ยของปีนี้ไปแล้ว (backend ไม่ลงซ้ำ — ปลอดภัยถ้ากดซ้ำ)
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useId, useMemo, useState } from "react"
import { fiscalYearOptions, fiscalYearRangeText, postSavingsInterest, savingsFiscalYear, toNum } from "../../lib/savings"
import SelectDropdown from "../SelectDropdown"
import { money, thaiDate, todayIso } from "../../lib/loans"
import { apiErrorText } from "../../lib/apiErrors"
import { cx, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { Badge, ConfirmDialog, ErrorState, Sheet, SkeletonText, toast } from "../ui"
import { useIsPhone } from "../../hooks/useMediaQuery"

const btnCls = "h-12 md:pointer-fine:h-10 md:!px-5 md:!py-0 md:!text-sm"
const TH = "px-3 py-2 text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap"
const TD = "px-3 py-2 tabular-nums whitespace-nowrap"

function RowFlag({ r }) {
  if (r.already) return <Badge tone="neutral">ลงแล้ว</Badge>
  if (!(toNum(r.interest) > 0)) return <Badge tone="neutral">ไม่มีดอกเบี้ย</Badge>
  return <Badge tone="info">จะลงดอกเบี้ย</Badge>
}

export default function SavingsInterestSheet({ open, fiscalYear: defaultFy, onClose, onDone }) {
  const uid = useId()
  const [fiscalYear, setFiscalYear] = useState(defaultFy)
  useEffect(() => { if (open) setFiscalYear(defaultFy) }, [open, defaultFy])
  const fyOptions = useMemo(() => fiscalYearOptions(savingsFiscalYear(), { back: 4, ahead: 0 }), [])
  const isPhone = useIsPhone()
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")

  const load = useCallback(() => {
    if (!open || !fiscalYear) return undefined
    let alive = true
    setLoading(true)
    setError("")
    postSavingsInterest(fiscalYear, { dryRun: true })
      .then((d) => { if (alive) setPreview(d) })
      .catch((e) => { if (alive) setError(apiErrorText(e, { action: "คำนวณดอกเบี้ยตัวอย่าง" })) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [open, fiscalYear])
  useEffect(() => load(), [load])

  useEffect(() => {
    if (open) return
    setPreview(null)
    setConfirmOpen(false)
    setSaveError("")
  }, [open])

  const rows = useMemo(() => (Array.isArray(preview?.rows) ? preview.rows : []), [preview])
  const stats = useMemo(() => ({
    pending: rows.filter((r) => !r.already && toNum(r.interest) > 0).length,
    already: rows.filter((r) => r.already).length,
  }), [rows])

  const save = async () => {
    setSaving(true)
    setSaveError("")
    try {
      const res = await postSavingsInterest(fiscalYear, { dryRun: false })
      const posted = Array.isArray(res?.rows) ? res.rows.filter((r) => r.posted) : []
      const sum = posted.reduce((s, r) => s + (toNum(r.interest) ?? 0), 0)
      toast.success(`ลงดอกเบี้ยเงินสะสมปีบัญชี ${fiscalYear} แล้ว`, { description: `${posted.length} บัญชี · รวม ${money(sum)} บาท` })
      setConfirmOpen(false)
      onDone?.()
      onClose()
    } catch (e) {
      setSaveError(apiErrorText(e))
    } finally {
      setSaving(false)
    }
  }

  const ready = !loading && !error && preview
  // ปีบัญชียังไม่สิ้นสุด — ถ้าลงก่อน 31 มี.ค. backend จะห้ามลงรายการ (ฝาก/หักเงินเดือน) ก่อนวันนั้นทั้งหมด
  const tooEarly = !!preview?.posting_date && String(preview.posting_date).slice(0, 10) > todayIso()

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={`ลงดอกเบี้ยเงินสะสม ปีบัญชี ${fiscalYear}`}
        subtitle={`ตัวอย่าง ยังไม่บันทึก · ${fiscalYearRangeText(fiscalYear)} · ลงบัญชีวันที่ ${preview?.posting_date ? thaiDate(preview.posting_date) : "31 มี.ค."}`}
        size="full"
        busy={saving}
        initialFocus={null}
        toolbar={
          <div className="flex items-center gap-3">
            <span id={`${uid}-fy-l`} className="shrink-0 text-sm text-gray-600 dark:text-gray-300">ปีบัญชี</span>
            <div className="w-full min-w-0 sm:w-64">
              <SelectDropdown id={`${uid}-fy`} size="sm" showSwatch={false} ariaLabelledby={`${uid}-fy-l`} disabled={saving}
                options={fyOptions} value={String(fiscalYear)} onChange={(v) => setFiscalYear(Number(v))} />
            </div>
          </div>
        }
        footer={
          <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
            <button type="button" onClick={onClose} disabled={saving} className={cx(neutralBtnCls, btnCls)}>ยกเลิก</button>
            <button type="button" onClick={() => { setSaveError(""); setConfirmOpen(true) }}
              disabled={!ready || tooEarly || stats.pending === 0 || saving} className={cx(primaryBtnCls, btnCls)}>
              ลงดอกเบี้ย
            </button>
          </div>
        }
      >
        <div aria-live="polite" aria-busy={loading || undefined}>
          {loading && !preview ? (
            <SkeletonText lines={6} />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">ไม่มีบัญชีที่เปิดอยู่ในปีบัญชีนี้</p>
          ) : (
            <div className="space-y-3">
              <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <div><dt className="text-xs text-gray-500 dark:text-gray-400">บัญชีที่จะลง</dt><dd className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{stats.pending} บัญชี</dd></div>
                <div><dt className="text-xs text-gray-500 dark:text-gray-400">ดอกเบี้ยรวม (บาท)</dt><dd className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{money(preview.total_interest)}</dd></div>
                {stats.already > 0 && <div><dt className="text-xs text-gray-500 dark:text-gray-400">ลงไปแล้ว</dt><dd className="font-semibold tabular-nums text-gray-700 dark:text-gray-300">{stats.already} บัญชี</dd></div>}
              </dl>
              {tooEarly && stats.pending > 0 && (
                <p role="note" className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/30">
                  ปีบัญชีนี้ยังไม่สิ้นสุด ลงดอกเบี้ยได้ตั้งแต่วันที่ {thaiDate(preview.posting_date)} — ตัวเลขด้านบนเป็นประมาณการ
                  (ถ้าลงก่อน ระบบจะรับรายการฝากหรือยอดหักเงินเดือนก่อนวันนั้นไม่ได้)
                </p>
              )}
              {stats.pending === 0 && (
                <p className="rounded-xl bg-gray-50 px-4 py-2.5 text-sm text-gray-700 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:text-gray-300 dark:ring-line">
                  ไม่มีบัญชีที่ต้องลงดอกเบี้ยเพิ่มในปีบัญชีนี้
                </p>
              )}
              {isPhone ? (
                <ul className="divide-y divide-gray-100 border-t border-gray-100 dark:divide-line dark:border-line">
                  {rows.map((r) => (
                    <li key={r.account_id} className="py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="min-w-0 break-words font-medium text-gray-900 dark:text-gray-100">{r.holder_name}</p>
                        <p className="shrink-0 font-semibold tabular-nums text-gray-900 dark:text-gray-100">{money(r.interest)}</p>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
                        <span className="tabular-nums">{r.account_no || "ยังไม่มีเลขที่บัญชี"}</span>
                        <RowFlag r={r} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200/70 dark:ring-line">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50 text-left dark:border-line dark:bg-white/[.03]">
                        <th scope="col" className={TH}>เลขที่บัญชี</th>
                        <th scope="col" className={TH}>เจ้าของบัญชี</th>
                        <th scope="col" className={cx(TH, "text-right")}>ดอกเบี้ย (บาท)</th>
                        <th scope="col" className={TH}><span className="sr-only">สถานะ</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-line">
                      {rows.map((r) => (
                        <tr key={r.account_id} className={cx("text-gray-800 dark:text-gray-200", r.already && "text-gray-500 dark:text-gray-400")}>
                          <td className={TD}>{r.account_no || <span className="text-gray-400 dark:text-gray-500">—</span>}</td>
                          <td className="px-3 py-2 font-medium">{r.holder_name}</td>
                          <td className={cx(TD, "text-right font-semibold")}>{money(r.interest)}</td>
                          <td className="px-3 py-2"><RowFlag r={r} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        title={`ลงดอกเบี้ยปีบัญชี ${fiscalYear}`}
        description="ดอกเบี้ยจะเข้าบัญชีวันที่ 31 มี.ค. ของปีบัญชีนี้ หลังลงแล้วจะบันทึกรายการย้อนหลังก่อนวันนั้นไม่ได้"
        confirmLabel="ลงดอกเบี้ย"
        tone="primary"
        loading={saving}
        error={saveError}
        onConfirm={save}
        onCancel={() => { if (!saving) setConfirmOpen(false) }}
      >
        <p className="text-sm tabular-nums text-gray-700 dark:text-gray-300">{stats.pending} บัญชี · รวม {money(preview?.total_interest)} บาท</p>
      </ConfirmDialog>
    </>
  )
}
