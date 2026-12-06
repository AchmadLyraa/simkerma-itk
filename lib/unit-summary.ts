import type { UnitNode } from './org-tree'

export type UnitSummaryDoc = { unitId: string; partnerId: string; documentType: string }
export type UnitSummaryCooperation = { id: string; unitId: string; partnerId: string }

export type UnitSummaryRow = {
  id: string
  name: string
  type: string
  depth: number
  partners: number
  cooperations: number
  mou: number
  pks: number
  ia: number
}

type Counts = {
  partners: Set<string>
  cooperations: Set<string>
  mou: number
  pks: number
  ia: number
}

// Satu baris per unit dalam urutan pohon. Angka milik unit itu sendiri (tidak dijumlahkan
// dengan turunannya). Unit tanpa data dan tanpa turunan berdata tidak ditampilkan.
// Mitra = mitra unik dari kerja sama milik unit atau dokumen yang diusulkan unit.
export function unitSummaryRows(
  units: UnitNode[],
  docs: UnitSummaryDoc[],
  cooperations: UnitSummaryCooperation[],
): UnitSummaryRow[] {
  const counts = new Map<string, Counts>()
  const countsOf = (unitId: string) => {
    let entry = counts.get(unitId)
    if (!entry) {
      entry = { partners: new Set(), cooperations: new Set(), mou: 0, pks: 0, ia: 0 }
      counts.set(unitId, entry)
    }
    return entry
  }

  for (const cooperation of cooperations) {
    const entry = countsOf(cooperation.unitId)
    entry.cooperations.add(cooperation.id)
    entry.partners.add(cooperation.partnerId)
  }
  for (const doc of docs) {
    const entry = countsOf(doc.unitId)
    entry.partners.add(doc.partnerId)
    if (doc.documentType === 'MOU') entry.mou++
    else if (doc.documentType === 'PKS') entry.pks++
    else if (doc.documentType === 'IA') entry.ia++
  }

  // Unit yang induknya tidak ada di daftar dianggap akar.
  const unitIds = new Set(units.map((u) => u.id))
  const childrenOf = new Map<string, UnitNode[]>()
  const roots: UnitNode[] = []
  for (const unit of units) {
    if (unit.parentId && unitIds.has(unit.parentId)) {
      const list = childrenOf.get(unit.parentId) ?? []
      list.push(unit)
      childrenOf.set(unit.parentId, list)
    } else {
      roots.push(unit)
    }
  }
  const byName = (a: UnitNode, b: UnitNode) => a.name.localeCompare(b.name)
  roots.sort(byName)
  for (const list of childrenOf.values()) list.sort(byName)

  const hasData = new Map<string, boolean>()
  const check = (unit: UnitNode): boolean => {
    const cached = hasData.get(unit.id)
    if (cached !== undefined) return cached
    let result = counts.has(unit.id)
    for (const child of childrenOf.get(unit.id) ?? []) {
      if (check(child)) result = true
    }
    hasData.set(unit.id, result)
    return result
  }

  const rows: UnitSummaryRow[] = []
  const emit = (unit: UnitNode, depth: number) => {
    if (!check(unit)) return
    const entry = counts.get(unit.id)
    rows.push({
      id: unit.id,
      name: unit.name,
      type: unit.type,
      depth,
      partners: entry?.partners.size ?? 0,
      cooperations: entry?.cooperations.size ?? 0,
      mou: entry?.mou ?? 0,
      pks: entry?.pks ?? 0,
      ia: entry?.ia ?? 0,
    })
    for (const child of childrenOf.get(unit.id) ?? []) emit(child, depth + 1)
  }
  for (const root of roots) emit(root, 0)
  return rows
}
