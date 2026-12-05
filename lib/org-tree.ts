export type UnitNode = {
  id: string
  name: string
  type: string
  parentId: string | null
}

// Prodi di bawah sebuah unit (unit itu sendiri jika prodi). Institut = semua prodi.
export function studyProgramsUnder(units: UnitNode[], unitId: string): UnitNode[] {
  if (!unitId) return []
  const root = units.find((u) => u.id === unitId)
  if (!root) return []
  const included = new Set<string>([root.id])
  let changed = true
  while (changed) {
    changed = false
    for (const unit of units) {
      if (unit.parentId && included.has(unit.parentId) && !included.has(unit.id)) {
        included.add(unit.id)
        changed = true
      }
    }
  }
  return units
    .filter((u) => included.has(u.id) && u.type === 'STUDY_PROGRAM')
    .sort((a, b) => a.name.localeCompare(b.name))
}
