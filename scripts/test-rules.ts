import assert from 'node:assert/strict'
import { getExpiryStatus } from '../lib/document-status'
import {
  mouRequirementMessage,
  pickLatestMou,
  summarizePartnerDocuments,
} from '../lib/document-rules'
import { canChooseOwnerUnit, canInputRole, isAutoValidatedRole } from '../lib/roles'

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

console.log(`${passed} tes lolos.`)
