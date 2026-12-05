export const INPUT_ROLES = [
  'SUPER_ADMIN',
  'PENGELOLA_LPPM',
  'PENGELOLA_FAKULTAS',
  'PENGELOLA_JURUSAN',
  'PENGELOLA_PRODI',
]

export const VALIDATOR_ROLES = [
  'SUPER_ADMIN',
  'PENGELOLA_LPPM',
]

// Role yang menginput atas nama unit lain, sehingga wajib memilih unit pengusul.
export const OWNER_UNIT_CHOOSER_ROLES = [
  'SUPER_ADMIN',
  'PENGELOLA_LPPM',
]

// Input role ini langsung berstatus tervalidasi.
export const AUTO_VALIDATED_ROLES = [
  'PENGELOLA_LPPM',
]

export function canInputRole(role: string | null | undefined) {
  return !!role && INPUT_ROLES.includes(role)
}

export function canValidateRole(role: string | null | undefined) {
  return !!role && VALIDATOR_ROLES.includes(role)
}

export function canChooseOwnerUnit(role: string | null | undefined) {
  return !!role && OWNER_UNIT_CHOOSER_ROLES.includes(role)
}

export function isAutoValidatedRole(role: string | null | undefined) {
  return !!role && AUTO_VALIDATED_ROLES.includes(role)
}

export const roleLabel: Record<string, string> = {
  SUPER_ADMIN: 'Super admin',
  PENGELOLA_LPPM: 'Pengelola LPPM',
  PENGELOLA_FAKULTAS: 'Pengelola fakultas',
  PENGELOLA_JURUSAN: 'Pengelola jurusan',
  PENGELOLA_PRODI: 'Pengelola prodi',
}

export const roleDescription: Record<string, string> = {
  SUPER_ADMIN:
    'Mengelola semua data, pengguna, unit, dan audit log. Dapat memvalidasi dokumen dan menghapus dokumen tervalidasi.',
  PENGELOLA_LPPM:
    'Melihat semua data, menginput atas nama unit lain (langsung tervalidasi), serta memvalidasi atau menolak dokumen kerja sama dan laporan kegiatan.',
  PENGELOLA_FAKULTAS:
    'Melihat semua data. Menginput, mengubah, dan menghapus data milik fakultas dan unit di bawahnya.',
  PENGELOLA_JURUSAN:
    'Melihat semua data. Menginput, mengubah, dan menghapus data milik jurusan dan prodi di bawahnya.',
  PENGELOLA_PRODI: 'Melihat semua data. Menginput, mengubah, dan menghapus data milik prodi sendiri.',
}

export const unitTypeLabel: Record<string, string> = {
  INSTITUTION: 'Institut',
  FACULTY: 'Fakultas',
  DEPARTMENT: 'Jurusan',
  STUDY_PROGRAM: 'Prodi',
}
