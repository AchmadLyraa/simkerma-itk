import assert from 'node:assert/strict'
import { getExpiryStatus, remainingLabel } from '../lib/document-status'
import {
  futureIssueDateMessage,
  mouRequirementMessage,
  pickLatestMou,
  singleMouMessage,
  summarizePartnerDocuments,
} from '../lib/document-rules'
import { canChooseOwnerUnit, canInputRole, isAutoValidatedRole } from '../lib/roles'
import {
  breakdownByChild,
  isProposingUnit,
  proposingUnitMessage,
  studyProgramsUnder,
  subtreeIds,
} from '../lib/org-tree'
import { involvedUnitMessage } from '../lib/activity-rules'
import { unitSummaryRows } from '../lib/unit-summary'
import {
  documentYear,
  normalizeYearRange,
  yearBounds,
  yearOptionsFrom,
  yearSeries,
} from '../lib/dashboard-years'

let passed = 0
function check(name: string, fn: () => void) {
  fn()
  passed++
  console.log(`ok  ${name}`)
}

const now = new Date(2026, 11, 5)

check('tanpa tanggal', () => {
  assert.equal(getExpiryStatus(null, now), 'TANPA_TANGGAL')
})
check('kemarin = kedaluwarsa', () => {
  assert.equal(getExpiryStatus(new Date(2026, 11, 4), now), 'KEDALUWARSA')
})
check('2 bulan 29 hari = kritis', () => {
  assert.equal(getExpiryStatus(new Date(2027, 2, 4), now), 'KRITIS')
})
check('3 bulan 1 hari = segera habis', () => {
  assert.equal(getExpiryStatus(new Date(2027, 2, 6), now), 'SEGERA_HABIS')
})
check('5 bulan 29 hari = segera habis', () => {
  assert.equal(getExpiryStatus(new Date(2027, 5, 4), now), 'SEGERA_HABIS')
})
check('6 bulan 1 hari = aktif', () => {
  assert.equal(getExpiryStatus(new Date(2027, 5, 6), now), 'AKTIF')
})

const doc = (documentType: string, validationStatus: string, endDate: Date | null) => ({
  documentType,
  validationStatus,
  endDate,
})

check('MOU terbaru = tervalidasi dengan akhir paling jauh', () => {
  const old = doc('MOU', 'TERVALIDASI', new Date(2027, 0, 1))
  const fresh = doc('MOU', 'TERVALIDASI', new Date(2029, 0, 1))
  assert.equal(pickLatestMou([old, fresh]), fresh)
})
check('MOU menunggu, MOU tanpa tanggal, dan PKS diabaikan', () => {
  const valid = doc('MOU', 'TERVALIDASI', new Date(2027, 0, 1))
  const pending = doc('MOU', 'MENUNGGU_VALIDASI', new Date(2031, 0, 1))
  const noDate = doc('MOU', 'TERVALIDASI', null)
  const pks = doc('PKS', 'TERVALIDASI', new Date(2032, 0, 1))
  assert.equal(pickLatestMou([pending, noDate, pks, valid]), valid)
})
check('tanpa MOU tervalidasi = null', () => {
  assert.equal(pickLatestMou([doc('PKS', 'TERVALIDASI', new Date(2030, 0, 1))]), null)
})

check('MOU selalu boleh', () => {
  assert.equal(mouRequirementMessage('MOU', 0), null)
})
check('PKS dan IA ditolak tanpa MOU', () => {
  assert.notEqual(mouRequirementMessage('PKS', 0), null)
  assert.notEqual(mouRequirementMessage('IA', 0), null)
})
check('PKS dan IA lolos jika mitra punya MOU', () => {
  assert.equal(mouRequirementMessage('PKS', 1), null)
  assert.equal(mouRequirementMessage('IA', 2), null)
})

const full = (
  documentType: string,
  validationStatus: string,
  endDate: Date | null,
  supersededAt: Date | null = null,
) => ({ documentType, validationStatus, endDate, supersededAt })

check('ringkasan mitra: MOU terbaru, PKS/IA hidup, menunggu', () => {
  const summary = summarizePartnerDocuments(
    [
      full('MOU', 'TERVALIDASI', new Date(2026, 9, 1), new Date(2026, 10, 1)),
      full('MOU', 'TERVALIDASI', new Date(2030, 0, 1)),
      full('PKS', 'TERVALIDASI', new Date(2028, 0, 1)),
      full('PKS', 'TERVALIDASI', new Date(2027, 0, 1), new Date(2026, 10, 1)),
      full('PKS', 'MENUNGGU_VALIDASI', new Date(2028, 0, 1)),
      full('IA', 'TERVALIDASI', null),
    ],
    now,
  )
  assert.equal(summary.mouStatus, 'AKTIF')
  assert.equal(summary.pksCount, 1)
  assert.equal(summary.iaCount, 1)
  assert.equal(summary.pendingCount, 1)
})
check('ringkasan mitra: MOU berakhir 2 bulan = kritis', () => {
  const summary = summarizePartnerDocuments(
    [full('MOU', 'TERVALIDASI', new Date(2027, 1, 5))],
    now,
  )
  assert.equal(summary.mouStatus, 'KRITIS')
})
check('ringkasan mitra: tanpa MOU tervalidasi = status null', () => {
  const summary = summarizePartnerDocuments(
    [full('MOU', 'MENUNGGU_VALIDASI', new Date(2030, 0, 1))],
    now,
  )
  assert.equal(summary.mouStatus, null)
  assert.equal(summary.pendingCount, 1)
})

check('LPPM boleh input; role tak dikenal dan kosong tidak', () => {
  assert.equal(canInputRole('PENGELOLA_LPPM'), true)
  assert.equal(canInputRole('PENGELOLA_PRODI'), true)
  assert.equal(canInputRole('ROLE_ASING'), false)
  assert.equal(canInputRole(null), false)
})
check('hanya Super Admin dan LPPM memilih unit pengusul', () => {
  assert.equal(canChooseOwnerUnit('SUPER_ADMIN'), true)
  assert.equal(canChooseOwnerUnit('PENGELOLA_LPPM'), true)
  assert.equal(canChooseOwnerUnit('PENGELOLA_FAKULTAS'), false)
  assert.equal(canChooseOwnerUnit('PENGELOLA_JURUSAN'), false)
  assert.equal(canChooseOwnerUnit('PENGELOLA_PRODI'), false)
})
check('hanya LPPM yang auto-validasi', () => {
  assert.equal(isAutoValidatedRole('PENGELOLA_LPPM'), true)
  assert.equal(isAutoValidatedRole('SUPER_ADMIN'), false)
  assert.equal(isAutoValidatedRole('PENGELOLA_PRODI'), false)
})

const unit = (id: string, name: string, type: string, parentId: string | null) => ({
  id,
  name,
  type,
  parentId,
})
const tree = [
  unit('inst', 'Institut', 'INSTITUTION', null),
  unit('f1', 'Fakultas 1', 'FACULTY', 'inst'),
  unit('f2', 'Fakultas 2', 'FACULTY', 'inst'),
  unit('d1', 'Jurusan 1', 'DEPARTMENT', 'f1'),
  unit('d2', 'Jurusan 2', 'DEPARTMENT', 'f2'),
  unit('p2', 'Prodi B', 'STUDY_PROGRAM', 'd1'),
  unit('p1', 'Prodi A', 'STUDY_PROGRAM', 'd1'),
  unit('p3', 'Prodi C', 'STUDY_PROGRAM', 'd2'),
]
const ids = (units: { id: string }[]) => units.map((u) => u.id)

check('prodi di bawah fakultas, urut nama', () => {
  assert.deepEqual(ids(studyProgramsUnder(tree, 'f1')), ['p1', 'p2'])
  assert.deepEqual(ids(studyProgramsUnder(tree, 'f2')), ['p3'])
})
check('prodi di bawah jurusan dan prodi itu sendiri', () => {
  assert.deepEqual(ids(studyProgramsUnder(tree, 'd1')), ['p1', 'p2'])
  assert.deepEqual(ids(studyProgramsUnder(tree, 'p3')), ['p3'])
})
check('Institut = semua prodi', () => {
  assert.deepEqual(ids(studyProgramsUnder(tree, 'inst')), ['p1', 'p2', 'p3'])
})
check('unit kosong atau tak dikenal = tanpa prodi', () => {
  assert.deepEqual(studyProgramsUnder(tree, ''), [])
  assert.deepEqual(studyProgramsUnder(tree, 'tidak-ada'), [])
})

const past = new Date(2026, 0, 1)
const future = new Date(2030, 0, 1)

check('rincian fakultas: dihitung ke jurusan dan unit sendiri, fakultas lain diabaikan', () => {
  const rows = breakdownByChild(
    tree,
    'f1',
    [
      { unitId: 'p1', endDate: future },
      { unitId: 'p2', endDate: past },
      { unitId: 'f1', endDate: null },
      { unitId: 'p3', endDate: future },
    ],
    now,
  )
  assert.deepEqual(rows, [
    { id: 'f1', name: 'Fakultas 1 (langsung)', active: 1, inactive: 0 },
    { id: 'd1', name: 'Jurusan 1', active: 1, inactive: 1 },
  ])
})
check('rincian Institut: per fakultas, tanpa baris langsung jika kosong', () => {
  const rows = breakdownByChild(tree, 'inst', [{ unitId: 'p3', endDate: future }], now)
  assert.deepEqual(rows, [
    { id: 'f1', name: 'Fakultas 1', active: 0, inactive: 0 },
    { id: 'f2', name: 'Fakultas 2', active: 1, inactive: 0 },
  ])
})
check('rincian prodi tanpa unit anak = kosong', () => {
  assert.deepEqual(breakdownByChild(tree, 'p1', [{ unitId: 'p1', endDate: future }], now), [])
})

check('subtreeIds: fakultas = dirinya + semua turunan', () => {
  assert.deepEqual(subtreeIds(tree, 'f1').sort(), ['d1', 'f1', 'p1', 'p2'])
})
check('subtreeIds: prodi = dirinya, id tak dikenal = kosong', () => {
  assert.deepEqual(subtreeIds(tree, 'p3'), ['p3'])
  assert.deepEqual(subtreeIds(tree, 'tidak-ada'), [])
})

check('kegiatan ditolak jika kerja sama belum punya prodi terlibat', () => {
  const message = involvedUnitMessage('kegiatan', [], 'p1')
  assert.ok(message && message.includes('belum memiliki program studi terlibat'))
})
check('kegiatan dan peserta ditolak jika unit bukan prodi terlibat', () => {
  assert.ok(involvedUnitMessage('kegiatan', ['p1'], 'p2')?.includes('Unit kegiatan'))
  assert.ok(involvedUnitMessage('peserta', ['p1'], 'p2')?.includes('Unit peserta'))
})
check('prodi terlibat lolos', () => {
  assert.equal(involvedUnitMessage('kegiatan', ['p1', 'p2'], 'p2'), null)
  assert.equal(involvedUnitMessage('peserta', ['p1'], 'p1'), null)
})

check('rentang tahun: tidak valid diabaikan, terbalik ditukar', () => {
  const reversed = normalizeYearRange(2026, 2024)
  assert.equal(reversed.from, 2024)
  assert.equal(reversed.to, 2026)
  const invalid = normalizeYearRange('abc', 5)
  assert.equal(invalid.from, undefined)
  assert.equal(invalid.to, undefined)
  const partial = normalizeYearRange('2025', undefined)
  assert.equal(partial.from, 2025)
  assert.equal(partial.to, undefined)
})
check('batas tahun: 1 Januari tahun awal sampai sebelum 1 Januari setelah tahun akhir', () => {
  const bounds = yearBounds({ from: 2024, to: 2025 })
  assert.equal(bounds.gte?.getTime(), new Date(2024, 0, 1).getTime())
  assert.equal(bounds.lt?.getTime(), new Date(2026, 0, 1).getTime())
  assert.deepEqual(yearBounds({}), {})
})
check('tahun dokumen: tanggal terbit, cadangan tanggal mulai, kosong = null', () => {
  assert.equal(documentYear(new Date(2025, 5, 1), new Date(2023, 0, 1)), 2025)
  assert.equal(documentYear(null, new Date(2023, 0, 1)), 2023)
  assert.equal(documentYear(null, null), null)
})
check('pilihan tahun: dari terkecil sampai tahun berjalan', () => {
  assert.deepEqual(yearOptionsFrom([2024, 2021], 2026), [2021, 2022, 2023, 2024, 2025, 2026])
  assert.deepEqual(yearOptionsFrom([], 2026), [2026])
})
check('pilihan tahun dibatasi 60 tahun ke belakang', () => {
  const options = yearOptionsFrom([1950], 2026)
  assert.equal(options[0], 1966)
  assert.equal(options.length, 61)
})
check('deret tahun: tahun kosong diisi 0 dan rentang dihormati', () => {
  const years = [2024, 2024, 2026]
  const options = [2023, 2024, 2025, 2026]
  assert.deepEqual(yearSeries(years, options, {}), [
    { year: 2023, count: 0 },
    { year: 2024, count: 2 },
    { year: 2025, count: 0 },
    { year: 2026, count: 1 },
  ])
  assert.deepEqual(yearSeries(years, options, { from: 2024, to: 2025 }), [
    { year: 2024, count: 2 },
    { year: 2025, count: 0 },
  ])
})

const sumDocs = [
  { unitId: 'p1', partnerId: 'A', documentType: 'MOU' },
  { unitId: 'p1', partnerId: 'A', documentType: 'PKS' },
  { unitId: 'p2', partnerId: 'B', documentType: 'IA' },
  { unitId: 'f1', partnerId: 'A', documentType: 'PKS' },
]
const sumCooperations = [
  { id: 'c1', unitId: 'f1', partnerId: 'A' },
  { id: 'c2', unitId: 'p3', partnerId: 'C' },
]

check('ringkasan per unit: urutan pohon, hitung per jenis, mitra unik', () => {
  const rows = unitSummaryRows(tree, sumDocs, sumCooperations)
  assert.deepEqual(
    rows.map((r) => r.id),
    ['inst', 'f1', 'd1', 'p1', 'p2', 'f2', 'd2', 'p3'],
  )
  const byRow = new Map(rows.map((r) => [r.id, r]))
  assert.deepEqual(byRow.get('p1'), {
    id: 'p1',
    name: 'Prodi A',
    type: 'STUDY_PROGRAM',
    depth: 3,
    partners: 1,
    cooperations: 0,
    mou: 1,
    pks: 1,
    ia: 0,
  })
  assert.equal(byRow.get('f1')?.partners, 1)
  assert.equal(byRow.get('f1')?.cooperations, 1)
  assert.equal(byRow.get('f1')?.pks, 1)
  assert.equal(byRow.get('p2')?.ia, 1)
  assert.equal(byRow.get('d1')?.partners, 0)
})
check('ringkasan per unit: unit tanpa data dan tanpa turunan berdata dibuang', () => {
  const extended = [...tree, unit('p9', 'Prodi Z', 'STUDY_PROGRAM', 'd2')]
  const rows = unitSummaryRows(
    extended,
    [{ unitId: 'p1', partnerId: 'A', documentType: 'MOU' }],
    [],
  )
  assert.deepEqual(
    rows.map((r) => r.id),
    ['inst', 'f1', 'd1', 'p1'],
  )
})
check('ringkasan per unit: unit yang induknya tidak ada di daftar menjadi akar', () => {
  const rows = unitSummaryRows(
    [unit('f1', 'Fakultas 1', 'FACULTY', 'inst'), unit('p1', 'Prodi A', 'STUDY_PROGRAM', 'f1')],
    [{ unitId: 'p1', partnerId: 'A', documentType: 'IA' }],
    [],
  )
  assert.deepEqual(
    rows.map((r) => [r.id, r.depth]),
    [
      ['f1', 0],
      ['p1', 1],
    ],
  )
})

check('unit pengusul: semua unit kecuali Institut', () => {
  assert.equal(isProposingUnit('FACULTY'), true)
  assert.equal(isProposingUnit('DEPARTMENT'), true)
  assert.equal(isProposingUnit('STUDY_PROGRAM'), true)
  assert.equal(isProposingUnit('INSTITUTION'), false)
  assert.equal(isProposingUnit(null), false)
  assert.equal(isProposingUnit(undefined), false)
})
check('pesan unit pengusul: galat hanya untuk Institut', () => {
  assert.equal(proposingUnitMessage('FACULTY'), null)
  assert.equal(proposingUnitMessage('STUDY_PROGRAM'), null)
  assert.ok(proposingUnitMessage('INSTITUTION')?.includes('tidak boleh Institut'))
})

check('satu MOU per mitra: boleh jika belum ada MOU hidup', () => {
  assert.equal(singleMouMessage([]), null)
  assert.equal(singleMouMessage([], 'apa-saja'), null)
})
check('satu MOU per mitra: MOU kedua tanpa perpanjangan ditolak', () => {
  assert.ok(singleMouMessage(['m1'])?.includes('sudah memiliki MOU'))
})
check('satu MOU per mitra: perpanjangan dari MOU hidup lolos', () => {
  assert.equal(singleMouMessage(['m1'], 'm1'), null)
})
check('satu MOU per mitra: perpanjangan dari dokumen yang bukan MOU hidup ditolak', () => {
  assert.ok(singleMouMessage(['m1'], 'm2')?.includes('MOU aktif'))
})

check('mitra: semua MOU selesai = status null dan mouClosed', () => {
  const summary = summarizePartnerDocuments(
    [{ ...full('MOU', 'TERVALIDASI', new Date(2026, 9, 1)), closedAt: new Date(2026, 9, 2) }],
    now,
  )
  assert.equal(summary.mouStatus, null)
  assert.equal(summary.mouClosed, true)
})
check('mitra: MOU yang belum selesai diutamakan atas MOU selesai yang berakhir lebih jauh', () => {
  const summary = summarizePartnerDocuments(
    [
      { ...full('MOU', 'TERVALIDASI', new Date(2030, 0, 1)), closedAt: new Date(2026, 9, 2) },
      full('MOU', 'TERVALIDASI', new Date(2028, 0, 1)),
    ],
    now,
  )
  assert.equal(summary.mouStatus, 'AKTIF')
  assert.equal(summary.mouClosed, false)
})
check('mitra: PKS yang selesai tidak dihitung', () => {
  const summary = summarizePartnerDocuments(
    [
      full('MOU', 'TERVALIDASI', new Date(2030, 0, 1)),
      { ...full('PKS', 'TERVALIDASI', new Date(2028, 0, 1)), closedAt: new Date(2026, 9, 2) },
      full('PKS', 'TERVALIDASI', new Date(2028, 0, 1)),
    ],
    now,
  )
  assert.equal(summary.pksCount, 1)
})

const DAY_MS = 24 * 60 * 60 * 1000

check('sisa waktu: hari ke depan', () => {
  assert.equal(remainingLabel(new Date(2026, 11, 25), now), '20 hari lagi')
})
check('sisa waktu: bulan dan tahun ke depan', () => {
  assert.equal(remainingLabel(new Date(2027, 3, 5), now), '4 bulan lagi')
  assert.equal(remainingLabel(new Date(now.getTime() + 400 * DAY_MS), now), '1 tahun lagi')
})
check('sisa waktu: hari ini dan yang sudah lewat', () => {
  assert.equal(remainingLabel(now, now), 'berakhir hari ini')
  assert.equal(remainingLabel(new Date(now.getTime() - 30 * DAY_MS), now), 'lewat 30 hari')
  assert.equal(remainingLabel(new Date(now.getTime() - 90 * DAY_MS), now), 'lewat 3 bulan')
  assert.equal(remainingLabel(new Date(now.getTime() - 400 * DAY_MS), now), 'lewat 1 tahun')
})
check('sisa waktu: tanpa tanggal = null', () => {
  assert.equal(remainingLabel(null, now), null)
  assert.equal(remainingLabel(undefined, now), null)
})
check('tanggal terbit di masa depan ditolak', () => {
  const message = futureIssueDateMessage(new Date(now.getTime() + 30 * DAY_MS), now)
  assert.ok(message?.includes('tidak boleh setelah hari ini'))
})
check('tanggal terbit hari ini, kemarin, dan kosong lolos', () => {
  assert.equal(futureIssueDateMessage(now, now), null)
  assert.equal(futureIssueDateMessage(new Date(now.getTime() - DAY_MS), now), null)
  assert.equal(futureIssueDateMessage(null, now), null)
})
check('tanggal terbit: toleransi satu hari untuk zona waktu', () => {
  assert.equal(futureIssueDateMessage(new Date(now.getTime() + 12 * 60 * 60 * 1000), now), null)
})

console.log(`${passed} tes lolos.`)
