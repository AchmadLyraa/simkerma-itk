export const INPUT_ROLES = [
  'SUPER_ADMIN',
  'PENGELOLA_FAKULTAS',
  'PENGELOLA_JURUSAN',
  'PENGELOLA_PRODI',
]

export const VALIDATOR_ROLES = [
  'SUPER_ADMIN',
  'PENGELOLA_LPPM',
]

export function canInputRole(role: string | null | undefined) {
  return !!role && INPUT_ROLES.includes(role)
}

export function canValidateRole(role: string | null | undefined) {
  return !!role && VALIDATOR_ROLES.includes(role)
}
