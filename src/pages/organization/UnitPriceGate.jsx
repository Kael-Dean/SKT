// src/pages/organization/UnitPriceGate.jsx
// ปิดตารางยอดขายไว้จนกว่าจะตั้งราคาซื้อ/ขายของปีนั้นครบทุกสินค้า
// เหตุผล: PUT /revenue/sale-goals/bulk ตอบ 422 "Missing unit prices" ถ้ามีสินค้าที่ยังไม่มีแถวราคา
// และคนที่ตั้งราคาได้มีเฉพาะผู้มีสิทธิ์ plan.unit_prices (หัวหน้าฝ่ายบัญชี — um_backend PR 151)
import { useCallback, useEffect, useState } from "react"
import { Lock } from "lucide-react"
import { apiAuth } from "../../lib/api"
import { useCan } from "../../lib/permissions"
import { primaryBtnCls } from "../../lib/styles"
import { EmptyState, ErrorState, PageLoader } from "../../components/ui"

/** ชื่อสินค้าที่แสดงในข้อความล็อก — เกินนี้สรุปเป็น "และอีก N รายการ" */
const MAX_NAMES = 6

/** สินค้าที่ยังใช้งานอยู่ แต่ยังไม่มีแถวราคาในปีนั้น (ราคา 0 ถือว่าตั้งแล้ว) */
function findUnpricedProducts(products, priceItems) {
  const priced = new Set(priceItems.map((r) => Number(r.product_id)))
  return products.filter((p) => p.is_active !== false && !priced.has(Number(p.id)))
}

function missingSummary(yearBE, missing) {
  const names = missing.slice(0, MAX_NAMES).map((p) => p.product_type).join(", ")
  const rest = missing.length - MAX_NAMES
  return `ปี ${yearBE} ยังไม่ได้ตั้งราคา ${missing.length} รายการ: ${names}${rest > 0 ? ` และอีก ${rest} รายการ` : ""}`
}

export default function UnitPriceGate({ yearBE, onGoToPrices, children }) {
  const canSetPrices = useCan().can("plan.unitPrices")
  const [state, setState] = useState({ status: "loading" })

  const check = useCallback(async () => {
    setState({ status: "loading" })
    try {
      const [products, prices] = await Promise.all([
        apiAuth("/products"),
        apiAuth(`/unit-prices/${Number(yearBE)}`),
      ])
      if (!Array.isArray(products) || !Array.isArray(prices?.items)) throw new Error("ข้อมูลราคาไม่ถูกต้อง")
      const missing = findUnpricedProducts(products, prices.items)
      setState({ status: missing.length ? "locked" : "open", missing })
    } catch (e) {
      setState({ status: "error", message: e?.message })
    }
  }, [yearBE])

  useEffect(() => { check() }, [check])

  if (state.status === "loading") return <PageLoader />
  if (state.status === "error") return <ErrorState message={state.message} onRetry={check} />
  if (state.status === "locked") {
    return (
      <EmptyState
        icon={<Lock aria-hidden="true" strokeWidth={1.5} className="size-12" />}
        title="ยังตั้งราคาต้นทุนซื้อเเละขายไม่สมบูรณ์"
        description={missingSummary(yearBE, state.missing)}
        action={
          canSetPrices ? (
            <button type="button" onClick={onGoToPrices} className={primaryBtnCls}>
              ไปหน้าต้นทุนสินค้า
            </button>
          ) : (
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              กรุณาติดต่อหัวหน้าฝ่ายบัญชีเพื่อตั้งราคา
            </p>
          )
        }
      />
    )
  }
  return children
}
