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

export type BreakdownDoc = {
  unitId: string
  endDate: Date | string | null | undefined
}

export type BreakdownRow = {
  id: string
  name: string
  active: number
  inactive: number
}

// Unit anak langsung dari baseId yang memuat unitId. baseId sendiri jika unitId = baseId,
// null jika unitId di luar pohon baseId.
function childContaining(byId: Map<string, UnitNode>, baseId: string, unitId: string) {
  let cursor = byId.get(unitId)
  for (let step = 0; cursor && step < 20; step++) {
    if (cursor.id === baseId) return baseId
    if (cursor.parentId === baseId) return cursor.id
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
  }
  return null
}

// Rincian dokumen per unit anak langsung dari baseId, dihitung ke unit pengusul.
// Baris "(langsung)" hanya muncul jika baseId sendiri punya dokumen. Tanpa unit anak = [].
export function breakdownByChild(
  units: UnitNode[],
  baseId: string,
  docs: BreakdownDoc[],
  now: Date = new Date(),
): BreakdownRow[] {
  const byId = new Map(units.map((u) => [u.id, u]))
  const base = byId.get(baseId)
  const children = units.filter((u) => u.parentId === baseId)
  if (!base || children.length === 0) return []

  const rows = new Map<string, BreakdownRow>(
    children.map((c) => [c.id, { id: c.id, name: c.name, active: 0, inactive: 0 }]),
  )
  const own: BreakdownRow = {
    id: baseId,
    name: `${base.name} (langsung)`,
    active: 0,
    inactive: 0,
  }
  rows.set(baseId, own)

  for (const doc of docs) {
    const key = childContaining(byId, baseId, doc.unitId)
    const row = key ? rows.get(key) : undefined
    if (!row) continue
    const expired = !!doc.endDate && new Date(doc.endDate) < now
    if (expired) row.inactive++
    else row.active++
  }

  const sorted = children
    .map((c) => rows.get(c.id) as BreakdownRow)
    .sort((a, b) => a.name.localeCompare(b.name))
  return own.active + own.inactive > 0 ? [own, ...sorted] : sorted
}

// Id sebuah unit beserta seluruh turunannya. Id tak dikenal = [].
export function subtreeIds(units: UnitNode[], unitId: string): string[] {
  if (!units.some((u) => u.id === unitId)) return []
  const included = new Set<string>([unitId])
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
  return [...included]
}

// Unit pengusul: semua unit kecuali Institut (akar), supaya kerja sama dan dokumen selalu
// masuk ke bagian fakultas, jurusan, atau prodi.
export function isProposingUnit(type: string | null | undefined) {
  return !!type && type !== 'INSTITUTION'
}

// Pesan galat jika unit pengusul tidak boleh dipakai. null = lolos.
export function proposingUnitMessage(type: string | null | undefined) {
  if (isProposingUnit(type)) return null
  return 'Unit pengusul tidak boleh Institut. Pilih fakultas, jurusan, atau program studi.'
}
