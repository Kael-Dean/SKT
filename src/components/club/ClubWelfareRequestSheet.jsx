// src/components/club/ClubWelfareRequestSheet.jsx
// ยื่นคำขอเบิกสวัสดิการชมรม (ข้อ 7.2–7.7) — POST /club/welfare
//   ข้อ 2–5: หัวหน้าสาขาของผู้รับ (ผู้รับที่สำนักงานใหญ่ = เหรัญญิกเท่านั้น) · ข้อ 6–7: เลขานุการ/เหรัญญิก
//   ข้อ 4 ส่ง host + wreath แทน amount_requested · ข้อ 6 ส่ง return_by · ข้อ 6–7 ไม่มีผู้รับสวัสดิการ
//   ผู้ขอต้องมีลายเซ็นอิเล็กทรอนิกส์ (ไม่มี → 422) · key ใน details ตรงกับที่แบบฟอร์มพิมพ์อ่าน (ขาด = จุดไข่ปลาว่าง)
import { useEffect, useMemo, useState } from "react"
import { apiAuth } from "../../lib/api"
import { baseField, cx, helpTextCls, labelCls, neutralBtnCls, primaryBtnCls } from "../../lib/styles"
import { Sheet, toast } from "../ui"
import SelectDropdown from "../SelectDropdown"
import ThaiDateField from "../ThaiDateField"
import EmployeePicker from "../hr/EmployeePicker"
import { WELFARE_DETAIL_FIELDS, WELFARE_ITEMS, clubError, money, moneyBody, requestClubRefresh, todayIso, useMySignature } from "../../lib/club"
import { SignStamp } from "./ClubBits"

const fieldCls = cx(baseField, "!rounded-lg !px-3 !py-2 md:!text-sm")
const btn = "h-12 md:pointer-fine:h-10"
const blank = { item: "", beneficiary: "", beneficiaryName: "", details: {}, amount: "", host: "", wreath: "", returnBy: "", payee: "requester" }

function MoneyField({ id, label, value, onChange, cap, capLabel = "สูงสุด" }) {
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}</label>
      <input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className={cx(fieldCls, "text-right tabular-nums")} placeholder="0.00" aria-describedby={cap != null ? `${id}-cap` : undefined} />
      {cap != null && <p id={`${id}-cap`} className={helpTextCls}>{capLabel} {money(cap)} บาท</p>}
    </div>
  )
}

/** allowed = รายการ item ที่ฉันยื่นได้ (เลขใน WELFARE_ITEMS) */
export default function ClubWelfareRequestSheet({ open, allowed, onClose, onCreated }) {
  const [f, setF] = useState(blank)
  const [settings, setSettings] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const sig = useMySignature()

  useEffect(() => {
    if (!open) return
    setF({ ...blank, item: allowed[0] != null ? String(allowed[0]) : "" })
    setErr("")
    apiAuth("/club/settings").then(setSettings).catch(() => setSettings(null))
  }, [open, allowed])

  const spec = f.item ? WELFARE_ITEMS[f.item] : null
  const fields = f.item ? WELFARE_DETAIL_FIELDS[f.item] ?? [] : []
  const itemOptions = useMemo(() => allowed.map((i) => ({ value: String(i), label: WELFARE_ITEMS[i].label })), [allowed])
  const cap = (key) => (settings?.[key] != null && settings[key] !== "" ? settings[key] : null)
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }))
  const setDetail = (k, v) => setF((s) => ({ ...s, details: { ...s.details, [k]: v } }))
  const sigBlocked = sig.ready && !sig.has

  const submit = async () => {
    if (!spec) { setErr("กรุณาเลือกชนิดสวัสดิการ"); return }
    if (spec.beneficiary && !f.beneficiary) { setErr("กรุณาเลือกผู้รับสวัสดิการ"); return }
    const missing = fields.find((x) => x.required && !String(f.details[x.key] ?? "").trim())
    if (missing) { setErr(`กรุณากรอก “${missing.label}”`); return }
    const details = Object.fromEntries(Object.entries(f.details).map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v))
    const body = { item: Number(f.item), details }
    if (spec.beneficiary) body.beneficiary_user_id = Number(f.beneficiary)

    if (f.item === "4") {
      const host = f.host.trim() ? moneyBody(f.host) : null
      const wreath = f.wreath.trim() ? moneyBody(f.wreath) : null
      if ((f.host.trim() && !host) || (f.wreath.trim() && !wreath)) { setErr("จำนวนเงินต้องเป็นตัวเลขมากกว่า 0"); return }
      if (!host && !wreath) { setErr("กรุณากรอกอย่างน้อยหนึ่งรายการ (เจ้าภาพ หรือ พวงหรีด)"); return }
      if (host) body.host = host
      if (wreath) body.wreath = wreath
    } else {
      const amt = moneyBody(f.amount)
      if (!amt) { setErr("จำนวนเงินต้องมากกว่า 0"); return }
      const c = spec.caps[0] ? cap(spec.caps[0].key) : null
      if (c != null && Number(amt) > Number(c)) { setErr(`เกินวงเงินสูงสุด ${money(c)} บาท`); return }
      body.amount_requested = amt
    }
    if (f.item === "4") {
      const [h, w] = [cap("welfare_funeral_host_max"), cap("welfare_wreath_max")]
      if (body.host && h != null && Number(body.host) > Number(h)) { setErr(`ค่าเจ้าภาพเกินวงเงิน ${money(h)} บาท`); return }
      if (body.wreath && w != null && Number(body.wreath) > Number(w)) { setErr(`ค่าพวงหรีดเกินวงเงิน ${money(w)} บาท`); return }
    }
    if (f.item === "6") {
      if (!f.returnBy) { setErr("กรุณาระบุวันที่กำหนดคืน"); return }
      if (f.returnBy < todayIso()) { setErr("วันที่กำหนดคืนต้องไม่ก่อนวันนี้"); return }
      body.return_by = f.returnBy
    }
    if (spec.beneficiary && f.payee === "beneficiary") body.payee_user_id = Number(f.beneficiary)

    setBusy(true); setErr("")
    try {
      const res = await apiAuth("/club/welfare", { method: "POST", body })
      toast.success("ยื่นคำขอเบิกสวัสดิการแล้ว")
      requestClubRefresh()
      onCreated?.(res)
    } catch (e) { setErr(clubError(e)) } finally { setBusy(false) }
  }

  return (
    <Sheet
      open={open} onClose={onClose} busy={busy} size="lg" title="ยื่นคำขอเบิกสวัสดิการ"
      subtitle="คณะกรรมการอนุมัติ 3 ใน 5 → ผู้รับลงนาม → เจ้าหน้าที่ลงนามจ่าย"
      footer={
        <div className="grid grid-cols-2 gap-3 md:flex md:justify-end md:gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={cx(neutralBtnCls, btn)}>ยกเลิก</button>
          <button type="button" onClick={submit} disabled={busy || sigBlocked} className={cx(primaryBtnCls, btn)}>{busy ? "กำลังส่ง…" : "ยื่นคำขอ"}</button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="wf-item" className={labelCls}>ชนิดสวัสดิการ</label>
          <SelectDropdown id="wf-item" size="sm" value={f.item} onChange={(v) => setF({ ...blank, item: v })} options={itemOptions} />
        </div>

        {spec?.beneficiary && (
          <EmployeePicker id="wf-bene" label="ผู้รับสวัสดิการ" value={f.beneficiary} onChange={(v, p) => setF((s) => ({ ...s, beneficiary: v, beneficiaryName: p ? [p.first_name, p.last_name].filter(Boolean).join(" ") : "" }))} className="!max-w-none" />
        )}

        {fields.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((x) => (
              <div key={x.key} className={cx("min-w-0", x.area && "sm:col-span-2")}>
                <label htmlFor={`wf-d-${x.key}`} className={labelCls}>{x.label}{x.required ? " *" : ""}</label>
                {x.options ? (
                  <SelectDropdown id={`wf-d-${x.key}`} size="sm" value={f.details[x.key] ?? ""} onChange={(v) => setDetail(x.key, v)} options={x.options.map((o) => ({ value: o, label: o }))} placeholder="เลือก" />
                ) : x.date ? (
                  <ThaiDateField id={`wf-d-${x.key}`} value={f.details[x.key] ?? ""} max={todayIso()} onChange={(e) => setDetail(x.key, e.target.value)} className={fieldCls} />
                ) : x.area ? (
                  <textarea id={`wf-d-${x.key}`} rows={2} value={f.details[x.key] ?? ""} onChange={(e) => setDetail(x.key, e.target.value)} className={fieldCls} />
                ) : (
                  <input id={`wf-d-${x.key}`} value={f.details[x.key] ?? ""} onChange={(e) => setDetail(x.key, e.target.value)} className={fieldCls} />
                )}
              </div>
            ))}
          </div>
        )}

        {f.item === "4" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <MoneyField id="wf-host" label="ค่าเจ้าภาพ (บาท)" value={f.host} onChange={(v) => set("host", v)} cap={cap("welfare_funeral_host_max")} capLabel="เจ้าภาพสูงสุด" />
            <MoneyField id="wf-wreath" label="ค่าพวงหรีด (บาท)" value={f.wreath} onChange={(v) => set("wreath", v)} cap={cap("welfare_wreath_max")} capLabel="พวงหรีดสูงสุด" />
            <p className={cx(helpTextCls, "sm:col-span-2")}>กรอกอย่างน้อยหนึ่งรายการ — ยอดขอเบิกรวมระบบคำนวณให้</p>
          </div>
        ) : spec ? (
          <MoneyField id="wf-amount" label="จำนวนเงินที่ขอเบิก (บาท)" value={f.amount} onChange={(v) => set("amount", v)} cap={spec.caps[0] ? cap(spec.caps[0].key) : null} />
        ) : null}

        {f.item === "6" && (
          <div>
            <label htmlFor="wf-return" className={labelCls}>กำหนดคืนเงินสำรองจ่าย *</label>
            <ThaiDateField id="wf-return" value={f.returnBy} min={todayIso()} onChange={(e) => set("returnBy", e.target.value)} className={fieldCls} />
          </div>
        )}

        {spec?.beneficiary ? (
          <div>
            <label htmlFor="wf-payee" className={labelCls}>ผู้รับเงิน (ลงนามรับ)</label>
            <SelectDropdown
              id="wf-payee" size="sm" value={f.payee} onChange={(v) => set("payee", v)}
              options={[{ value: "requester", label: "ผู้ขอเบิก (ตัวฉัน)" }, { value: "beneficiary", label: f.beneficiaryName ? `ผู้รับสวัสดิการ (${f.beneficiaryName})` : "ผู้รับสวัสดิการ" }]}
            />
          </div>
        ) : spec ? (
          <p className={helpTextCls}>ผู้รับเงินคือผู้ขอเบิก (ตัวฉัน)</p>
        ) : null}

        <SignStamp sig={sig} />
        {err && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{err}</p>}
      </div>
    </Sheet>
  )
}
