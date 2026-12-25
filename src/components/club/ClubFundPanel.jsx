// src/components/club/ClubFundPanel.jsx
// สมุดบัญชีกองทุนชมรม (P8) — บันทึกเงินเข้า-ออกบัญชีธนาคารของชมรม (ระบบไม่เคลื่อนย้ายเงินจริง)
//   POST /club/fund/start · GET /club/fund/entries?date_from&date_to · POST /club/fund/entries · POST /club/fund/entries/{id}/reverse · GET /club/fund/balance
//   ปิดอยู่จนกว่าเหรัญญิกจะเริ่ม (start_date = null) · แก้ไขด้วยการ "กลับรายการ" เท่านั้น ไม่มี PUT/DELETE
import { useCallback, useEffect, useMemo, useState } from "react"
import { Plus, Undo2, Landmark } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { useCan } from "../../lib/permissions"
import { useIsPhone } from "../../hooks/useMediaQuery"
import { baseField, cardCls, cx, focusRingCls, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { Badge, ConfirmDialog, EmptyState, ErrorState, Sheet, SkeletonText, toast } from "../ui"
import SelectDropdown from "../SelectDropdown"
import ThaiDateField from "../ThaiDateField"
import { fmtDate } from "../hr/positionUtils"
import { FUND_MANUAL_CATEGORIES, FUND_MANUAL_VALUES, clubError, moneyBody, todayIso } from "../../lib/club"
import { Amt } from "./ClubBits"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const btn = "h-12 md:pointer-fine:h-10"
const rowsOf = (d) => (Array.isArray(d) ? d : d?.items ?? d?.entries ?? d?.rows ?? [])

const now = new Date()
const firstOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`

const CAT_OPTIONS = FUND_MANUAL_CATEGORIES.map((c) => ({ value: c.value, label: `${c.dir === "in" ? "รับ" : "จ่าย"} · ${c.label}` }))

/** ต้นทางของแถวที่ระบบลงให้ — เปิดดูได้เฉพาะชนิดที่รู้จัก */
const SOURCE_KIND = { club_welfare: "welfare", welfare: "welfare", welfare_request: "welfare", club_loan: "loan", loan: "loan" }

function StartDialog({ open, onClose, onDone }) {
  const [date, setDate] = useState(todayIso())
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("ยอดยกมา")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  useEffect(() => { if (open) { setDate(todayIso()); setAmount(""); setNote("ยอดยกมา"); setErr("") } }, [open])

  const run = async () => {
    const n = Number(String(amount).replace(/,/g, ""))
    if (!date) { setErr("กรุณาเลือกวันที่เริ่มใช้"); return }
    if (!Number.isFinite(n) || n < 0) { setErr("ยอดยกมาต้องเป็นตัวเลขไม่ติดลบ (ใส่ 0 ได้)"); return }
    setBusy(true); setErr("")
    try {
      await apiAuth("/club/fund/start", { method: "POST", body: { start_date: date, opening_amount: n.toFixed(2), ...(note.trim() ? { note: note.trim() } : {}) } })
      toast.success("เริ่มใช้สมุดบัญชีกองทุนแล้ว")
      onDone()
    } catch (e) { setErr(clubError(e)) } finally { setBusy(false) }
  }

  return (
    <ConfirmDialog open={open} title="เริ่มใช้สมุดบัญชีกองทุน" confirmLabel="เริ่มใช้" loading={busy} error={err} onConfirm={run} onCancel={onClose}>
      <div className="space-y-3">
        <p className="rounded-xl bg-indigo-50 px-3 py-2.5 text-sm text-indigo-900 ring-1 ring-inset ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-200 dark:ring-indigo-400/20">
          ให้เริ่มด้วยยอดคงเหลือในสมุดบัญชีธนาคารของวันนั้น — วันที่เริ่ม = วันที่มียอดในมือ, ยอดยกมา = ยอดคงเหลือวันนั้น · เริ่มได้ครั้งเดียว และรายการก่อนวันที่เริ่มจะไม่ถูกบันทึก
        </p>
        <div>
          <label htmlFor="fund-start-date" className={labelCls}>วันที่เริ่มใช้</label>
          <ThaiDateField id="fund-start-date" value={date} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
        </div>
        <div>
          <label htmlFor="fund-start-amt" className={labelCls}>ยอดยกมา (บาท)</label>
          <input id="fund-start-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={cx(fieldCls, "text-right tabular-nums")} placeholder="0.00" />
        </div>
        <div>
          <label htmlFor="fund-start-note" className={labelCls}>หมายเหตุ (ไม่บังคับ)</label>
          <input id="fund-start-note" value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} />
        </div>
      </div>
    </ConfirmDialog>
  )
}

function AddEntrySheet({ open, startDate, onClose, onDone }) {
  const [form, setForm] = useState({ date: todayIso(), category: "other_in", amount: "", note: "" })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  useEffect(() => { if (open) { setForm({ date: todayIso(), category: "other_in", amount: "", note: "" }); setErr("") } }, [open])
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))

  const save = async () => {
    const amt = moneyBody(form.amount)
    if (!form.date) { setErr("กรุณาเลือกวันที่"); return }
    if (!amt) { setErr("จำนวนเงินต้องมากกว่า 0"); return }
    if (startDate && form.date < startDate) { setErr(`วันที่ต้องไม่ก่อนวันที่เริ่มใช้สมุด (${fmtDate(startDate)})`); return }
    setBusy(true); setErr("")
    try {
      await apiAuth("/club/fund/entries", { method: "POST", body: { entry_date: form.date, category: form.category, amount: amt, ...(form.note.trim() ? { note: form.note.trim() } : {}) } })
      toast.success("บันทึกรายการแล้ว")
      onDone()
    } catch (e) { setErr(clubError(e)) } finally { setBusy(false) }
  }

  return (
    <Sheet
      open={open} onClose={onClose} busy={busy} size="md" title="เพิ่มรายการในสมุดบัญชี"
      subtitle="เฉพาะรายการที่ระบบไม่ได้ลงให้เอง (ค่าสมัคร จ่ายเงินกู้ สวัสดิการ ระบบลงให้อัตโนมัติ)"
      footer={
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, btn)}>ยกเลิก</button>
          <button type="button" onClick={save} disabled={busy} className={cx(primaryBtnCls, btn)}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="fe-date" className={labelCls}>วันที่</label>
          <ThaiDateField id="fe-date" value={form.date} min={startDate || undefined} onChange={(e) => set("date")(e.target.value)} className={fieldCls} />
        </div>
        <div>
          <label htmlFor="fe-cat" className={labelCls}>หมวด</label>
          <SelectDropdown id="fe-cat" size="sm" value={form.category} onChange={set("category")} options={CAT_OPTIONS} />
        </div>
        <div>
          <label htmlFor="fe-amt" className={labelCls}>จำนวนเงิน (บาท)</label>
          <input id="fe-amt" inputMode="decimal" value={form.amount} onChange={(e) => set("amount")(e.target.value)} className={cx(fieldCls, "text-right tabular-nums")} placeholder="0.00" />
        </div>
        <div>
          <label htmlFor="fe-note" className={labelCls}>หมายเหตุ (ไม่บังคับ)</label>
          <textarea id="fe-note" rows={2} value={form.note} onChange={(e) => set("note")(e.target.value)} className={fieldCls} />
        </div>
        {err && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{err}</p>}
      </div>
    </Sheet>
  )
}

function EntryAmount({ e }) {
  return (
    <span className={cx("tabular-nums font-medium", e.direction === "in" ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300", e.reversed && "line-through opacity-60")}>
      {e.direction === "in" ? "+" : "−"}<Amt v={e.amount} />
    </span>
  )
}

export default function ClubFundPanel({ me, onOpenSource }) {
  const { can } = useCan()
  const phone = useIsPhone()
  const canWrite = !!(me?.seat === "treasurer" || can("club.manage"))
  const [from, setFrom] = useState(firstOfMonth)
  const [to, setTo] = useState(todayIso())
  const [data, setData] = useState(null)
  const [balance, setBalance] = useState(null)
  const [error, setError] = useState("")
  const [startOpen, setStartOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [revRow, setRevRow] = useState(null)
  const [reason, setReason] = useState("")
  const [revBusy, setRevBusy] = useState(false)
  const [revErr, setRevErr] = useState("")

  const load = useCallback(() => {
    setError("")
    Promise.all([
      apiAuth(`/club/fund/entries?date_from=${from}&date_to=${to}`),
      apiAuth("/club/fund/balance").catch(() => null),
    ])
      .then(([d, b]) => { setData(d || {}); setBalance(b) })
      .catch((e) => setError(clubError(e, "โหลดสมุดบัญชีกองทุนไม่สำเร็จ")))
  }, [from, to])
  useEffect(() => { setData(null); load() }, [load])

  const rows = useMemo(() => rowsOf(data), [data])
  const startDate = data?.start_date ?? null
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows])
  const refresh = () => { setStartOpen(false); setAddOpen(false); setData(null); load() }

  const doReverse = async () => {
    if (!reason.trim()) { setRevErr("กรุณาระบุเหตุผล"); return }
    setRevBusy(true); setRevErr("")
    try {
      await apiAuth(`/club/fund/entries/${revRow.id}/reverse`, { method: "POST", body: { reason: reason.trim() } })
      toast.success("กลับรายการแล้ว")
      setRevRow(null)
      setData(null); load()
    } catch (e) { setRevErr(clubError(e)); if (e?.status === 409) load() } finally { setRevBusy(false) }
  }

  if (error) return <ErrorState message={error} onRetry={load} />
  if (data == null) return <SkeletonText lines={6} />

  // ยังไม่เริ่มใช้
  if (!startDate) {
    return (
      <>
        <section className={cx(cardCls, "flex flex-col items-start gap-3 p-5")}>
          <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Landmark aria-hidden="true" className="size-5" /></span>
          <div>
            <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">ยังไม่เริ่มใช้สมุดบัญชีกองทุน</h3>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              จนกว่าจะเริ่ม ระบบจะไม่บันทึกเงินเข้า-ออกของชมรม (ค่าสมัคร จ่ายเงินกู้ รับชำระปิดงวด สวัสดิการ) ลงสมุด
              {canWrite ? " — เริ่มด้วยยอดคงเหลือในสมุดบัญชีธนาคารของวันที่เริ่ม" : " · เหรัญญิกหรือฝ่ายบุคคลเป็นผู้เริ่มใช้"}
            </p>
          </div>
          {canWrite && <button type="button" onClick={() => setStartOpen(true)} className={cx(primaryBtnCls, btn)}>เริ่มใช้สมุดบัญชีกองทุน</button>}
        </section>
        <StartDialog open={startOpen} onClose={() => setStartOpen(false)} onDone={refresh} />
      </>
    )
  }

  const bal = balance?.balance ?? data.closing_balance
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <section className={cx(cardCls, "p-4 sm:col-span-1")}>
          <p className="text-xs text-gray-500 dark:text-gray-400">ยอดคงเหลือ{balance?.on ? ` ณ ${fmtDate(balance.on)}` : "ปัจจุบัน"}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-100"><Amt v={bal} /> <span className="text-sm font-normal text-gray-500">บาท</span></p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">เริ่มใช้สมุดเมื่อ {fmtDate(startDate)}</p>
        </section>
        <section className={cx(cardCls, "flex flex-wrap items-end gap-3 p-4 sm:col-span-2")}>
          <div className="min-w-0 flex-1 basis-40">
            <label htmlFor="fund-from" className={labelCls}>ตั้งแต่วันที่</label>
            <ThaiDateField id="fund-from" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={fieldCls} />
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <label htmlFor="fund-to" className={labelCls}>ถึงวันที่</label>
            <ThaiDateField id="fund-to" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={fieldCls} />
          </div>
          {canWrite && (
            <button type="button" onClick={() => setAddOpen(true)} className={cx(primaryBtnCls, btn, "w-full sm:w-auto")}>
              <Plus aria-hidden="true" className="mr-1 size-4" />เพิ่มรายการ
            </button>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600 dark:text-gray-400">
        <span>ยอดต้นช่วง <Amt v={data.opening_balance} bold /></span>
        <span>ยอดปลายช่วง <Amt v={data.closing_balance} bold /></span>
      </div>

      {rows.length === 0 ? <EmptyState title="ไม่มีรายการในช่วงนี้" description="เลือกช่วงวันที่อื่น หรือเพิ่มรายการที่ระบบไม่ได้ลงให้" /> : phone ? (
        <ul className={cx(cardCls, "divide-y divide-gray-100 overflow-hidden dark:divide-line")}>
          {rows.map((e) => (
            <li key={e.id} className="space-y-1 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={cx("text-sm font-medium text-gray-900 dark:text-gray-100", e.reversed && "line-through opacity-60")}>{e.label}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{fmtDate(e.entry_date)}</p>
                </div>
                <EntryAmount e={e} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span>คงเหลือ <Amt v={e.balance} /></span>
                {e.reversed && <Badge tone="neutral">กลับรายการแล้ว</Badge>}
                {e.reverses_id && <Badge tone="info">กลับรายการ #{e.reverses_id}</Badge>}
              </div>
              {e.note && <p className="text-xs text-gray-500 dark:text-gray-400">{e.note}</p>}
              <RowActions e={e} canWrite={canWrite} onReverse={(r) => { setRevRow(r); setReason(""); setRevErr("") }} onOpenSource={onOpenSource} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-2xl ring-1 ring-gray-200/70 dark:ring-line">
          <table className="w-full min-w-[44rem] text-sm">
            <caption className="sr-only">สมุดบัญชีกองทุนชมรม</caption>
            <thead>
              <tr className="bg-gray-50 text-xs text-gray-500 dark:bg-white/[.03] dark:text-gray-400">
                <th scope="col" className="px-3 py-2 text-left font-medium">วันที่</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">รายการ</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">รับ</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">จ่าย</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">คงเหลือ</th>
                <th scope="col" className="px-3 py-2 text-right font-medium"><span className="sr-only">การทำรายการ</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-line">
              {rows.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="whitespace-nowrap px-3 py-2">{fmtDate(e.entry_date)}</td>
                  <td className="px-3 py-2">
                    <p className={cx("font-medium text-gray-900 dark:text-gray-100", e.reversed && "line-through opacity-60")}>{e.label}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                      {e.reversed && <Badge tone="neutral">กลับรายการแล้ว</Badge>}
                      {e.reverses_id && <Badge tone="info">กลับรายการของ #{e.reverses_id}{byId.get(e.reverses_id) ? ` · ${byId.get(e.reverses_id).label}` : ""}</Badge>}
                      {e.note && <span>{e.note}</span>}
                    </p>
                  </td>
                  <td className={cx("px-3 py-2 text-right tabular-nums", e.reversed && "line-through opacity-60")}>{e.direction === "in" ? <Amt v={e.amount} /> : ""}</td>
                  <td className={cx("px-3 py-2 text-right tabular-nums", e.reversed && "line-through opacity-60")}>{e.direction === "out" ? <Amt v={e.amount} /> : ""}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium"><Amt v={e.balance} /></td>
                  <td className="px-3 py-2 text-right"><RowActions e={e} canWrite={canWrite} onReverse={(r) => { setRevRow(r); setReason(""); setRevErr("") }} onOpenSource={onOpenSource} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AddEntrySheet open={addOpen} startDate={startDate} onClose={() => setAddOpen(false)} onDone={refresh} />
      <ConfirmDialog
        open={!!revRow} title="กลับรายการ" confirmLabel="กลับรายการ" tone="danger" loading={revBusy} error={revErr}
        onConfirm={doReverse} onCancel={() => setRevRow(null)}
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-700 dark:text-gray-300">
            ระบบจะลงรายการตรงข้ามของ “{revRow?.label}” {revRow && <Amt v={revRow.amount} bold />} บาท (ลงวันนี้ หรือวันเดิมถ้าเป็นอนาคต) และทำเครื่องหมายรายการเดิมว่ากลับแล้ว · กลับซ้ำไม่ได้
          </p>
          <div>
            <label htmlFor="fund-rev-reason" className={labelCls}>เหตุผล (จำเป็น)</label>
            <textarea id="fund-rev-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={fieldCls} />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  )
}

function RowActions({ e, canWrite, onReverse, onOpenSource }) {
  const kind = SOURCE_KIND[e.source_type]
  const canReverse = canWrite && !e.reversed && !e.reverses_id
  const manual = FUND_MANUAL_VALUES.has(e.category)
  if (!canReverse && !(kind && onOpenSource)) return null
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      {kind && onOpenSource && !manual && (
        <button type="button" onClick={() => onOpenSource(kind, e.source_id)} className={cx("text-xs font-medium text-indigo-700 underline underline-offset-2 dark:text-indigo-300", focusRingCls)}>ดูต้นทาง</button>
      )}
      {canReverse && (
        <button type="button" onClick={() => onReverse(e)} className={cx("inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/[.06]", focusRingCls)}>
          <Undo2 aria-hidden="true" className="size-3.5" />กลับรายการ
        </button>
      )}
    </span>
  )
}
