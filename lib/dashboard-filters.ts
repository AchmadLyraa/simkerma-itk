export type DashboardDocumentType = 'MOU' | 'PKS' | 'IA'

export const DASHBOARD_DOCUMENT_TYPES: DashboardDocumentType[] = ['MOU', 'PKS', 'IA']

export type DashboardFilters = {
  // Dipakai jika unitId kosong. Akun yang scope-nya sudah seluruh ITK selalu 'all'.
  mode?: 'mine' | 'all'
  // Unit pilihan (fakultas, jurusan, atau prodi); menggantikan mode.
  unitId?: string
  // Hanya untuk kartu status dan donut. Daftar kritis dan kedaluwarsa selalu semua jenis.
  documentType?: DashboardDocumentType
  // Rentang tahun. Hanya untuk dokumen dibuat, kegiatan, dan rekap tahunan.
  yearFrom?: number
  yearTo?: number
}
