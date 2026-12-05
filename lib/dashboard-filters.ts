export type DashboardFilters = {
  // Dipakai jika unitId kosong. Akun yang scope-nya sudah seluruh ITK selalu 'all'.
  mode?: 'mine' | 'all'
  // Unit pilihan (fakultas, jurusan, atau prodi); menggantikan mode.
  unitId?: string
}
