// src/components/hr/useBranchFilter.js — state ของตัวกรองสาขา (UI อยู่ใน BranchFilter.jsx)
//   const bf = useBranchFilter(rows)   rows ต้องมี branch_name (ไม่มี = "ไม่ระบุสาขา")
//   bf.matches(row)                    ผ่านตัวกรองสาขาที่เลือกอยู่หรือไม่
import { useMemo, useState } from "react"

export const branchOf = (r) => r.branch_name || "ไม่ระบุสาขา"

export function useBranchFilter(rows) {
  const [branch, setBranch] = useState("")
  const options = useMemo(() => {
    const names = [...new Set(rows.map(branchOf))].sort((a, b) => a.localeCompare(b, "th"))
    return [{ value: "", label: "ทุกสาขา" }, ...names.map((n) => ({ value: n, label: n }))]
  }, [rows])
  const active = branch && options.some((o) => o.value === branch) ? branch : ""
  return { branch: active, setBranch, options, matches: (r) => !active || branchOf(r) === active, show: options.length > 2 }
}
