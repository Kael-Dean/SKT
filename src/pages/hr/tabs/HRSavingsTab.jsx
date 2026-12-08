// src/pages/hr/tabs/HRSavingsTab.jsx
// ─────────────────────────────────────────────────────────────────────────────
// เงินสะสมเจ้าหน้าที่ — /hr/dashboard?tab=savings (hr.savings.view)
//   GET /hr/savings/accounts → { as_of, count, total_balance, total_accrued_interest, accounts[] }
//   แถว → SavingsAccountSheet (รายการเดินบัญชี + ฝาก / ปรับปรุงยอด / ถอนปิดบัญชี / แก้ไข / เชื่อมเจ้าหน้าที่)
//   ?account=<id> เปิดบัญชีนั้นทันที (ลิงก์จากหน้าประวัติเจ้าหน้าที่)
//   hr.savings.record: "เปิดบัญชี" + "ลงดอกเบี้ยประจำปี" (SavingsInterestSheet: dry run → ยืนยัน)
// ปิดงวดเงินเดือนสร้างบัญชีให้อัตโนมัติโดยไม่มีเลขที่บัญชี — ตัวกรอง "ยังไม่มีเลขที่บัญชี" ช่วยไล่กรอก
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useId, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Percent, Plus, RotateCw, Search } from "lucide-react"
import { useCan } from "../../../lib/permissions"
import { keepBackState } from "../../../lib/drill"
import { money, thaiDate } from "../../../lib/loans"
import { apiErrorText } from "../../../lib/apiErrors"
import { fetchSavingsAccounts, savingsFiscalYear, statusLabel, statusTone, toNum } from "../../../lib/savings"
import { cx, baseField, cardCls, editBtnCls, iconBtnCls, neutralBtnCls, primaryBtnCls } from "../../../lib/styles"
import { Badge, DataList, EmptyState, ErrorState, SkeletonTableRows, Skeleton } from "../../../components/ui"
import SelectDropdown from "../../../components/SelectDropdown"
import SavingsAccountSheet from "../../../components/hr/SavingsAccountSheet"
import SavingsInterestSheet from "../../../components/hr/SavingsInterestSheet"
import { useIsPhone } from "../../../hooks/useMediaQuery"
import { ActiveFilterChips, FilterSheet, HeaderCell, MobileControls } from "../../../components/hr/EmployeeTable"
import { enumOptions, isFilterActive, matchFilter } from "../../../components/hr/columnFilters"
import { sortRows, thaiCollator } from "../../../lib/tableSort"

const TH = "px-3 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap"
const TD = "px-3 py-2.5 tabular-nums whitespace-nowrap"
const norm = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, "")
const NO_NUMBER = "ยังไม่มีเลขที่บัญชี"

const VIEW_OPTIONS = [
  { value: "active", label: "บัญชีที่เปิดอยู่" },
  { value: "missing", label: NO_NUMBER, sublabel: "สร้างจากการปิดงวดเงินเดือน" },
  { value: "closed", label: "บัญชีที่ปิดแล้ว" },
  { value: "all", label: "ทุกบัญชี" },
]

const S_COLUMNS = [
  { key: "account_no", label: "เลขที่บัญชี", type: "text", get: (r) => r.account_no || null },
  { key: "holder_name", label: "เจ้าของบัญชี", type: "text", get: (r) => r.holder_name },
  {
    key: "opened_on", label: "เปิดบัญชี", type: "date", get: (r) => r.opened_on,
    sortGet: (r) => { const t = r.opened_on ? Date.parse(String(r.opened_on).slice(0, 10)) : NaN; return Number.isNaN(t) ? null : t },
  },
  { key: "balance", label: "ยอดคงเหลือ", type: "number", align: "right", get: (r) => toNum(r.balance) },
  { key: "accrued", label: "ดอกเบี้ยค้างรับ", type: "number", align: "right", get: (r) => toNum(r.accrued_interest) },
  { key: "linked", label: "เชื่อมเจ้าหน้าที่", type: "enum", get: (r) => (r.user_id != null ? "เชื่อมแล้ว" : "ยังไม่เชื่อม") },
  { key: "status", label: "สถานะ", type: "enum", get: (r) => statusLabel(r.status) },
]
const S_COL = Object.fromEntries(S_COLUMNS.map((c) => [c.key, c]))
const byName = (a, b) => thaiCollator.compare(a.holder_name ?? "", b.holder_name ?? "")
function sortAccounts(rows, sort) {
  const col = sort && S_COL[sort.key]
  if (!col) return rows
  return sortRows(rows, sort, { get: col.sortGet ?? col.get, text: col.type === "text" || col.type === "enum", tiebreak: byName })
}

/** แถบสรุป — แถวเดียวในการ์ดเดียว */
function SummaryStrip({ data, shown, loading, missing }) {
  const items = [
    { label: "จำนวนบัญชี", value: data ? `${shown.length} บัญชี` : "—", hint: missing > 0 ? `${NO_NUMBER} ${missing} บัญชี` : null, warn: missing > 0 },
    { label: "ยอดเงินสะสมรวม (บาท)", value: money(shown.reduce((s, r) => s + (toNum(r.balance) ?? 0), 0)), strong: true },
    { label: "ดอกเบี้ยค้างรับรวม (บาท)", value: money(shown.reduce((s, r) => s + (toNum(r.accrued_interest) ?? 0), 0)), hint: data ? `ถึง ${thaiDate(data.as_of)}` : null },
  ]
  return (
    <dl className={cx(cardCls, "grid grid-cols-2 lg:grid-cols-3")}>
      {items.map((it, i) => (
        <div key={i} className={cx(
          "min-w-0 border-gray-100 px-4 py-3.5 lg:px-5 dark:border-line",
          i === 0 && "col-span-2 border-b lg:col-span-1 lg:border-b-0",
          i === 2 && "border-l",
          i > 0 && "lg:border-l",
        )}>
          <dt className="text-xs text-gray-500 dark:text-gray-400">{it.label}</dt>
          <dd className={cx("mt-1 tabular-nums text-gray-900 [overflow-wrap:anywhere] dark:text-gray-100", it.strong ? "text-base font-bold sm:text-lg" : "text-base font-semibold")}>
            {loading ? <Skeleton className="block h-6 w-24" /> : it.value}
          </dd>
          {it.hint && !loading && (
            <dd className={cx("mt-0.5 text-xs", it.warn ? "text-amber-700 dark:text-amber-300" : "text-gray-500 dark:text-gray-400")}>{it.hint}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}

export default function HRSavingsTab() {
  const uid = useId()
  const { can } = useCan()
  const isPhone = useIsPhone()
  const canRecord = can("hr.savings.record")
  const [params, setParams] = useSearchParams()

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [view, setView] = useState("active")
  const [query, setQuery] = useState("")
  const [creating, setCreating] = useState(false)
  const [interestOpen, setInterestOpen] = useState(false)

  // บัญชีที่เปิดดูอยู่ — เก็บใน URL (?account=) เพื่อให้ลิงก์จากหน้าเจ้าหน้าที่เปิดตรงได้
  const accountParam = params.get("account")
  const openId = accountParam && /^\d+$/.test(accountParam) ? Number(accountParam) : null
  const setOpenId = useCallback((id) => {
    setParams((prev) => {
      const p = new URLSearchParams(prev)
      if (id == null) p.delete("account")
      else p.set("account", String(id))
      return p
    }, { replace: true, state: keepBackState() })
  }, [setParams])

  const load = useCallback(() => {
    let alive = true
    setLoading(true)
    setError("")
    fetchSavingsAccounts()
      .then((d) => { if (alive) setData(d) })
      .catch((e) => { if (alive) { setData(null); setError(apiErrorText(e, { action: "โหลดทะเบียนเงินสะสม" })) } })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])
  useEffect(() => load(), [load])

  const accounts = useMemo(() => (Array.isArray(data?.accounts) ? data.accounts : []), [data])
  const missingCount = useMemo(() => accounts.filter((a) => a.status === "active" && !a.account_no).length, [accounts])
  const viewRows = useMemo(() => {
    if (view === "all") return accounts
    if (view === "missing") return accounts.filter((a) => !a.account_no)
    return accounts.filter((a) => a.status === view)
  }, [accounts, view])

  const [sort, setSort] = useState(null)
  const [filters, setFilters] = useState({})
  const [filterSheet, setFilterSheet] = useState(false)
  const setFilter = useCallback((key, value) => {
    setFilters((f) => {
      const next = { ...f }
      if (value == null) delete next[key]
      else next[key] = value
      return next
    })
  }, [])
  const filterOptions = useMemo(
    () => ({ linked: enumOptions(S_COL.linked, viewRows), status: enumOptions(S_COL.status, viewRows) }),
    [viewRows],
  )
  const activeFilters = useMemo(
    () => S_COLUMNS.filter((c) => isFilterActive(c.type, filters[c.key])).map((c) => ({ col: c, value: filters[c.key] })),
    [filters],
  )
  const rows = useMemo(() => {
    const q = norm(query)
    let list = q ? viewRows.filter((r) => norm(r.holder_name).includes(q) || norm(r.account_no).includes(q)) : viewRows
    if (activeFilters.length) list = list.filter((r) => activeFilters.every(({ col, value }) => matchFilter(col, r, value)))
    return sortAccounts(list, sort)
  }, [viewRows, query, activeFilters, sort])
  const narrowing = !!query || activeFilters.length > 0
  const clearAll = () => { setQuery(""); setFilters({}) }

  const onChanged = (updated) => {
    if (updated?.id != null) {
      setData((d) => (d ? { ...d, accounts: d.accounts.some((a) => a.id === updated.id)
        ? d.accounts.map((a) => (a.id === updated.id ? { ...a, ...updated } : a))
        : [...d.accounts, updated] } : d))
    }
    load()
  }

  const viewLabel = VIEW_OPTIONS.find((o) => o.value === view)?.label ?? ""
  const emptyState = narrowing && viewRows.length > 0 ? (
    <EmptyState
      title={activeFilters.length ? "ไม่พบบัญชีตามตัวกรอง" : "ไม่พบบัญชีที่ค้นหา"}
      description={activeFilters.length ? "ลองเปลี่ยนคำค้นหรือตัวกรองในหัวคอลัมน์ หรือล้างเพื่อดูทั้งหมด" : `ไม่มีชื่อหรือเลขที่บัญชี “${query}” ใน${viewLabel}`}
      action={<button type="button" onClick={clearAll} className={neutralBtnCls}>{activeFilters.length ? "ล้างตัวกรองทั้งหมด" : "ล้างคำค้นหา"}</button>} />
  ) : view === "missing" ? (
    <EmptyState title="ทุกบัญชีมีเลขที่บัญชีแล้ว" description="บัญชีที่ระบบสร้างตอนปิดงวดเงินเดือนจะขึ้นที่นี่จนกว่าจะกรอกเลขที่บัญชี" />
  ) : (
    <EmptyState
      title={view === "closed" ? "ยังไม่มีบัญชีที่ปิดแล้ว" : "ยังไม่มีบัญชีเงินสะสม"}
      description={view === "closed" ? "บัญชีจะปิดเมื่อถอนเงินสะสมทั้งหมด" : "บัญชีจะถูกสร้างอัตโนมัติเมื่อปิดงวดเงินเดือนที่มียอดหักเงินสะสม"}
      action={canRecord && view !== "closed" ? (
        <button type="button" onClick={() => setCreating(true)} className={primaryBtnCls}><Plus aria-hidden="true" className="size-4" />เปิดบัญชี</button>
      ) : undefined}
    />
  )

  const accountNoCell = (r) => (r.account_no
    ? <span className="font-medium text-gray-900 dark:text-gray-100">{r.account_no}</span>
    : <Badge tone="pending">{NO_NUMBER}</Badge>)

  const nameCell = (r) => (
    <button type="button" onClick={() => setOpenId(r.id)}
      className="cursor-pointer rounded text-left font-medium text-gray-900 hover:text-indigo-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-100 dark:hover:text-indigo-300">
      {r.holder_name ?? "—"}
    </button>
  )

  return (
    <div className="space-y-4">
      {/* แถวเครื่องมือ */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-full min-w-0 sm:w-60">
            <span id={`${uid}-view-l`} className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-300">แสดง</span>
            <SelectDropdown id={`${uid}-view`} size="sm" showSwatch={false} ariaLabelledby={`${uid}-view-l`}
              options={VIEW_OPTIONS.map((o) => (o.value === "missing" && missingCount > 0 ? { ...o, label: `${o.label} (${missingCount})` } : o))}
              value={view} onChange={setView} />
          </div>
          <div className="relative w-full min-w-0 sm:w-64">
            <label htmlFor={`${uid}-q`} className="sr-only">ค้นหาชื่อหรือเลขที่บัญชี</label>
            <Search aria-hidden="true" strokeWidth={1.75} className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
            <input id={`${uid}-q`} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อหรือเลขที่บัญชี" autoComplete="off"
              className={cx(baseField, "!rounded-lg !py-2 !pl-9 !pr-3 md:!text-sm")} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} aria-label="โหลดใหม่" title="โหลดใหม่" className={iconBtnCls}>
            <RotateCw aria-hidden="true" className={cx("size-4", loading && "animate-spin motion-reduce:animate-none")} />
          </button>
          {canRecord && (
            <>
              <button type="button" onClick={() => setInterestOpen(true)} className={cx(neutralBtnCls, "flex-1 md:flex-none md:pointer-fine:!h-10")}>
                <Percent aria-hidden="true" className="size-4" />ลงดอกเบี้ยประจำปี
              </button>
              <button type="button" onClick={() => setCreating(true)} className={cx(primaryBtnCls, "flex-1 md:flex-none md:pointer-fine:!h-10")}>
                <Plus aria-hidden="true" className="size-4" />เปิดบัญชี
              </button>
            </>
          )}
        </div>
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        ยอดหักเงินสะสมจากงวดเงินเดือนลงบัญชีให้อัตโนมัติตอนปิดงวด · ดอกเบี้ยลงบัญชีทุกวันที่ 31 มี.ค. และจ่ายพร้อมการถอน
      </p>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          <SummaryStrip data={data} shown={viewRows} loading={loading && !data} missing={missingCount} />

          {!loading && viewRows.length > 0 && (
            <p className="text-sm tabular-nums text-gray-500 dark:text-gray-400" aria-live="polite">
              {narrowing ? `พบ ${rows.length} จาก ${viewRows.length} บัญชี` : `${viewRows.length} บัญชี`}
              {!sort && " · เรียงตามเลขที่บัญชี"}
            </p>
          )}

          {isPhone && viewRows.length > 0 && (
            <MobileControls columns={S_COLUMNS} sort={sort} onSort={setSort} filterCount={activeFilters.length} onOpenFilters={() => setFilterSheet(true)} />
          )}
          <ActiveFilterChips active={activeFilters} onClear={(key) => setFilter(key, null)} onClearAll={() => setFilters({})} />
          {isPhone && (
            <FilterSheet open={filterSheet} onClose={() => setFilterSheet(false)} columns={S_COLUMNS} filters={filters} onFilter={setFilter}
              options={filterOptions} shown={rows.length} onClearAll={() => setFilters({})} hasFilters={activeFilters.length > 0} />
          )}

          {isPhone ? (
            <DataList
              items={rows}
              loading={loading && !data}
              skeletonRows={4}
              keyOf={(r) => r.id}
              title={(r) => r.holder_name ?? "—"}
              subtitle={(r) => [r.account_no || NO_NUMBER, `เปิด ${thaiDate(r.opened_on)}`, r.user_id == null ? "ยังไม่เชื่อมเจ้าหน้าที่" : null].filter(Boolean).join(" · ")}
              badge={(r) => <Badge tone={statusTone(r.status)}>{statusLabel(r.status)}</Badge>}
              fields={[
                { label: "ดอกเบี้ยค้างรับ", value: (r) => (r.status === "active" ? money(r.accrued_interest) : "—"), align: "right" },
                { label: "ยอดคงเหลือ", value: (r) => money(r.balance), align: "right", emphasis: true },
              ]}
              onClick={(r) => setOpenId(r.id)}
              emptyState={emptyState}
            />
          ) : (
            <div className={cx(cardCls, "overflow-x-auto")}>
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {S_COLUMNS.map((c) => (
                      <HeaderCell key={c.key} col={c} sort={sort} onSort={(key, dir) => setSort(dir ? { key, dir } : null)}
                        filter={filters[c.key]} onFilter={setFilter} options={filterOptions[c.key]} />
                    ))}
                    <th scope="col" className={cx(TH, "border-b border-gray-200 bg-gray-50 pr-4 dark:border-line-strong dark:bg-gray-900")}>
                      <span className="sr-only">จัดการ</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-line">
                  {loading && !data ? (
                    <SkeletonTableRows rows={6} cols={8} />
                  ) : rows.length === 0 ? (
                    <tr><td colSpan={8} className="p-0">{emptyState}</td></tr>
                  ) : rows.map((r) => (
                    <tr key={r.id} className={cx("transition-colors duration-150 hover:bg-gray-50 dark:hover:bg-white/[.03]", r.status === "closed" && "text-gray-500 dark:text-gray-400")}>
                      <td className={TD}>{accountNoCell(r)}</td>
                      <td className="min-w-[10rem] max-w-[14rem] px-3 py-2.5">
                        {nameCell(r)}
                        {r.note && <p className="truncate text-xs italic text-gray-500 dark:text-gray-400" title={r.note}>{r.note}</p>}
                      </td>
                      <td className={cx(TD, "text-gray-700 dark:text-gray-300")}>{thaiDate(r.opened_on)}</td>
                      <td className={cx(TD, "text-right font-semibold text-gray-900 dark:text-gray-100")}>{money(r.balance)}</td>
                      <td className={cx(TD, "text-right text-gray-700 dark:text-gray-300")}>{r.status === "active" ? money(r.accrued_interest) : "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {r.user_id != null
                          ? <span className="text-gray-700 dark:text-gray-300">เชื่อมแล้ว</span>
                          : <span className="text-amber-700 dark:text-amber-300">ยังไม่เชื่อม</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={statusTone(r.status)}>{statusLabel(r.status)}{r.closed_on ? ` ${thaiDate(r.closed_on)}` : ""}</Badge>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pl-3 pr-4 text-right">
                        <button type="button" onClick={() => setOpenId(r.id)} aria-label={`ดูบัญชีเงินสะสมของ ${r.holder_name ?? ""}`} className={cx(editBtnCls, "whitespace-nowrap")}>
                          ดูบัญชี
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <SavingsAccountSheet open={openId != null} accountId={openId} onClose={() => setOpenId(null)} onChanged={onChanged} />
      {canRecord && (
        <>
          <SavingsAccountSheet open={creating} accountId={null} onClose={() => setCreating(false)} onChanged={onChanged} />
          <SavingsInterestSheet open={interestOpen} fiscalYear={savingsFiscalYear() - 1} onClose={() => setInterestOpen(false)} onDone={load} />
        </>
      )}
    </div>
  )
}
