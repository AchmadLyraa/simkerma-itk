// Pesan galat jika unit kegiatan/peserta bukan prodi yang terlibat. null = lolos.
export function involvedUnitMessage(
  subject: 'kegiatan' | 'peserta',
  involvedUnitIds: string[],
  unitId: string,
) {
  if (involvedUnitIds.length === 0) {
    return 'Kerja sama ini belum memiliki program studi terlibat. Ubah kerja sama dan centang program studi yang terlibat terlebih dahulu.'
  }
  if (!involvedUnitIds.includes(unitId)) {
    return subject === 'kegiatan'
      ? 'Unit kegiatan harus salah satu program studi yang terlibat dalam kerja sama ini.'
      : 'Unit peserta harus salah satu program studi yang terlibat dalam kerja sama ini.'
  }
  return null
}
