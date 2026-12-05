// src/components/club/ClubSettleSheet.jsx
// ปิดบัญชีเงินกู้ชมรม (ลาออก / ชำระก่อนกำหนด) — P5: POST /club/loans/{id}/settle (เจ้าหน้าที่/เหรัญญิก เซ็นด้วยลายเซ็น)
//   ยอดชำระ = ต้นคงเหลือ + ดอก (ต้น × 1% × วัน / 30 นับจากวันจ่ายงวดล่าสุด) ณ วันที่ปิดบัญชี
//   เติมค่าจาก GET /club/loans/{id}/payoff?as_of= และ GET /club/exit-quote/{user_id}?exit_date= (ยอดที่หักจากเงินเดือน/เงินสะสม/บำเหน็จได้)
//   ส่วนที่ระบุต้องรวมเท่ากับยอดชำระพอดี ไม่งั้น 422 บอกยอดที่ถูก — ระบบไม่ได้โอนเงินเอง
import { useEffect, useMemo, useState } from "react"
import { apiAuth } from "../../lib/api"
import { Sheet, toast } from "../ui"
import ThaiDateField from "../ThaiDateField"
import SelectDropdown from "../SelectDropdown"
import { baseField, cx, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { clubError, money, suggestSplit, todayIso, toNum, useMySignature } from "../../lib/club"
import { SignStamp } from "./ClubBits"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const REASONS = [
  { value: "exit", label: "ลาออก / พ้นสภาพ" },
  { value: "early", label: "ชำระก่อนกำหนด" },
]
const r2 = (n) => Math.round(n * 100) / 100

export default function ClubSettleSheet({ loan, onClose, onDone }) {
  const open = !!loan
  const sig = useMySignature()
  const [date, setDate] = useState(todayIso())
  const [reason, setReason] = useState("exit")
  const [parts, setParts] = useState({ from_pay: "0", from_savings: "0", from_gratuity: "0", from_other: "0" })
  const [note, setNote] = useState("")
  const [payoff, setPayoff] = useState(null)
  const [avail, setAvail] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  useEffect(() => {
    if (!open) return
    setDate(todayIso()); setReason("exit"); setNote(""); setErr(""); setPayoff(null); setAvail(null)
    setParts({ from_pay: "0", from_savings: "0", from_gratuity: "0", from_other: "0" })
  }, [open, loan?.id])

  // ยอดชำระ + ยอดที่หักได้ ณ วันที่เลือก
  useEffect(() => {
    if (!open || !date) return
    let alive = true
    setLoading(true)
    Promise.all([
      apiAuth(`/club/loans/${loan.id}/payoff?as_of=${date}`).catch((e) => { throw e }),
      apiAuth(`/club/exit-quote/${loan.user_id}?exit_date=${date}`).catch(() => null),
    ])
      .then(([p, q]) => {
        if (!alive) return
        setPayoff(p)
        setAvail(q?.available ?? null)
        const sp = suggestSplit(p.total, q?.available)
        setParts({ from_pay: String(sp.from_pay), from_savings: String(sp.from_savings), from_gratuity: String(sp.from_gratuity), from_other: String(sp.from_other) })
        setErr("")
      })
      .catch((e) => { if (alive) { setPayoff(null); setErr(clubError(e, "คำนวณยอดปิดบัญชีไม่สำเร็จ")) } })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [open, loan?.id, loan?.user_id, date])

  const sum = useMemo(() => r2(Object.values(parts).reduce((s, v) => s + toNum(v), 0)), [parts])
  const total = payoff ? toNum(payoff.total) : null
  const diff = total == null ? null : r2(total - sum)
  const setPart = (k) => (e) => setParts((p) => ({ ...p, [k]: e.target.value }))
  const blocked = busy || loading || !payoff || diff !== 0 || (sig.ready && !sig.has)

  const submit = async () => {
    setBusy(true)
    setErr("")
    try {
      await apiAuth(`/club/loans/${loan.id}/settle`, {
        method: "POST",
        body: {
          settled_on: date, reason,
          from_pay: String(toNum(parts.from_pay)), from_savings: String(toNum(parts.from_savings)),
          from_gratuity: String(toNum(parts.from_gratuity)), from_other: String(toNum(parts.from_other)),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      })
      toast.success("ปิดบัญชีเงินกู้แล้ว", { description: `สัญญา ${loan.id} · ชำระ ${money(total)} บาท` })
      onDone?.()
    } catch (e) {
      setErr(clubError(e))
    } finally {
      setBusy(false)
    }
  }

  const amountInput = (k, label, hint) => (
    <div>
      <label htmlFor={`settle-${k}`} className={labelCls}>{label}</label>
      <input id={`settle-${k}`} type="number" inputMode="decimal" min="0" step="0.01" value={parts[k]} onChange={setPart(k)} className={cx(fieldCls, "text-right tabular-nums")} />
      {hint && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
    </div>
  )

  return (
    <Sheet
      open={open}
      onClose={onClose}
      busy={busy}
      title="ปิดบัญชีเงินกู้ชมรม"
      subtitle={loan ? `สัญญา ${loan.id} · ${loan.name ?? ""}` : undefined}
      size="md"
      footer={(
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, "h-12 md:pointer-fine:h-10")}>ยกเลิก</button>
          <button type="button" onClick={submit} disabled={blocked} className={cx(primaryBtnCls, "h-12 md:pointer-fine:h-10")}>{busy ? "กำลังบันทึก…" : "ยืนยันปิดบัญชี"}</button>
        </div>
      )}
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-gray-400">
          ผู้กู้ลาออกหรือชำระก่อนกำหนด หนี้ชมรมทั้งก้อนพร้อมดอกถึงกำหนดทันที — ชำระจากเงินเดือนงวดสุดท้าย → เงินสะสม → บำเหน็จ ตามลำดับ
          ระบบเพียงบันทึกการชำระ ไม่ได้โอนเงินจริง (ฝ่ายบุคคลจ่ายเงินสะสม/บำเหน็จในหน้าของตน)
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="settle-date" className={labelCls}>วันที่ปิดบัญชี</label>
            <ThaiDateField id="settle-date" value={date} max={todayIso()} min={loan?.transferred_on || undefined} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
          </div>
          <div>
            <label htmlFor="settle-reason" className={labelCls}>เหตุผล</label>
            <SelectDropdown id="settle-reason" size="sm" value={reason} onChange={setReason} options={REASONS} />
          </div>
        </div>

        <div className="rounded-xl bg-gray-50 p-3 ring-1 ring-inset ring-gray-200/70 dark:bg-white/[.03] dark:ring-line">
          {loading ? <p className="text-sm text-gray-500">กำลังคำนวณ…</p> : payoff ? (
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs text-gray-500 dark:text-gray-400">ต้นคงเหลือ</dt><dd className="font-medium tabular-nums">{money(payoff.principal)}</dd></div>
              <div><dt className="text-xs text-gray-500 dark:text-gray-400">ดอก ({payoff.days} วัน)</dt><dd className="font-medium tabular-nums">{money(payoff.interest)}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-gray-500 dark:text-gray-400">ยอดชำระรวม</dt><dd className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">{money(payoff.total)} บาท</dd></div>
            </dl>
          ) : <p className="text-sm text-red-700 dark:text-red-300">{err || "ไม่มียอดปิดบัญชี"}</p>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {amountInput("from_pay", "จากเงินเดือนงวดสุดท้าย", avail ? `หักได้ ${money(avail.pay)}` : undefined)}
          {amountInput("from_savings", "จากเงินสะสม", avail ? `มี ${money(avail.savings)}` : undefined)}
          {amountInput("from_gratuity", "จากบำเหน็จ", avail ? `ประมาณ ${money(avail.gratuity)}` : undefined)}
          {amountInput("from_other", "ชำระด้วยวิธีอื่น (เงินสด/โอน)")}
        </div>

        <p className={cx("text-sm tabular-nums", diff === 0 ? "text-emerald-700 dark:text-emerald-300" : "font-medium text-red-700 dark:text-red-300")} role="status">
          {diff == null ? "" : diff === 0 ? `ครบยอด ${money(sum)} บาท` : diff > 0 ? `ยังขาดอีก ${money(diff)} บาท` : `เกินยอด ${money(-diff)} บาท`}
        </p>

        <div>
          <label htmlFor="settle-note" className={labelCls}>หมายเหตุ</label>
          <input id="settle-note" value={note} onChange={(e) => setNote(e.target.value)} className={fieldCls} placeholder="เช่น ลาออก" />
        </div>
        <SignStamp sig={sig} />
        {err && payoff && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      </div>
    </Sheet>
  )
}
