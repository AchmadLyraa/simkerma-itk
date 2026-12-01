# SIMKERMA ITK

Arsip dokumen kerja sama Institut Teknologi Kalimantan (MOU, PKS, IA) yang sudah final dan ditandatangani. Sistem ini hanya untuk pendataan dan pengarsipan. Tidak ada pengajuan berjenjang dan tidak ada penyusunan draf.

## Fitur

- Mitra dan kontak
- Kerja sama: periode, wilayah, tridharma, prodi terlibat
- Dokumen kerja sama (MOU, PKS, IA): link atau unggah file ke S3, dengan relasi dokumen induk
- Kegiatan, peserta, dan dokumen kegiatan (laporan pelaksanaan)
- Validasi dokumen oleh LPPM
- Dashboard dengan peringatan dini masa berlaku dokumen
- Filter metadata di daftar kerja sama
- Struktur organisasi, pengguna, dan audit log

## Hak akses

| Role | Lihat semua | Input, ubah, hapus | Validasi |
|---|---|---|---|
| Pengelola Prodi, Jurusan, Fakultas | ya | unit sendiri dan turunannya | tidak |
| Pengelola LPPM | ya | tidak | ya |
| Pengelola Institut | ya | tidak | tidak |
| Super Admin | ya | semua | ya |

Hak tulis selalu dua syarat: role boleh input, dan data milik unit sendiri atau turunannya. Dokumen yang sudah tervalidasi hanya bisa dihapus Super Admin. Audit log hanya untuk Super Admin.

## Aturan dokumen

- MOU tidak punya induk. PKS hanya mengacu ke MOU. IA mengacu ke MOU atau PKS. Induk harus pada kerja sama yang sama, dan rentang tanggal anak tidak boleh keluar dari induk.
- Tanggal berakhir wajib untuk MOU dan PKS, opsional untuk IA.
- Semua dokumen mulai dari status Menunggu validasi. LPPM memvalidasi atau menolak (penolakan wajib beralasan). Dokumen ditolak: hapus lalu unggah ulang.
- Peringatan dini dihitung dari tanggal berakhir dokumen: Kritis (3 bulan atau kurang, merah), Segera habis (3 sampai 6 bulan, kuning), Aktif (lebih dari 6 bulan), Kedaluwarsa. Ambang ada di `lib/document-status.ts`.
- Hanya dokumen tervalidasi yang dipantau (dashboard, badge, filter masa berlaku). Dokumen menunggu atau ditolak tidak dihitung.
- Perpanjangan: saat mengunggah MOU/PKS baru, pilih dokumen lama yang diperpanjang (jenis sama). Setelah LPPM memvalidasi dokumen baru, yang lama otomatis menjadi Diperpanjang dan keluar dari peringatan.
- Ubah dokumen (judul, nomor, tanggal): pemilik unit boleh selama belum tervalidasi. Dokumen ditolak yang diubah otomatis diajukan ulang. Dokumen tervalidasi terkunci: hanya LPPM dan Super Admin yang bisa mengubah atau menghapus.
- Tanggal masa berlaku hanya di level dokumen. Kolom tanggal di kerja sama tidak dipakai lagi.
- Ekspor Excel di halaman Kerja sama: satu baris per dokumen, mengikuti filter, tanpa data peserta.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, Prisma 7 + PostgreSQL, penyimpanan S3-compatible, pnpm. Auth memakai cookie sesi bertanda tangan HMAC (tanpa NextAuth).

## Menjalankan

Buat `.env` dengan variabel berikut:

```
DATABASE_URL=
NEXTAUTH_SECRET=            # minimal 32 karakter, penanda tangan cookie sesi
SEED_ADMIN_EMAIL=
SEED_ADMIN_PASSWORD=        # minimal 8 karakter
SEED_INSTITUTION_NAME=
SEED_DEMO_PASSWORD=         # opsional, minimal 8 karakter; membuat akun demo semua role
S3_ENDPOINT_URL=            # tanpa nama bucket
S3_ACCESS_KEY=
S3_SECRET_KEY=
S3_BUCKET=
S3_REGION=
```

Lalu:

```bash
pnpm install
pnpm exec prisma db push
pnpm exec prisma generate
pnpm prisma:seed
pnpm dev
```

Tidak ada folder migrations. Skema dipush langsung dengan `db push`, dan `prisma generate` selalu dijalankan sesudahnya. Jangan pakai `migrate reset`. Seed aman dijalankan berulang: tidak menghapus data, hanya membuat role, master data, unit organisasi, dan admin bila belum ada.

User LPPM dibuat lewat halaman Pengguna: role Pengelola LPPM, unit Institut Teknologi Kalimantan.

## Struktur singkat

- `app/actions/`: Server Action, tempat semua aturan akses
- `app/api/documents/`: unggah dan buka dokumen
- `lib/rbac.ts`: scope dan cek hak (server). `lib/roles.ts`: helper role yang aman untuk client
- `lib/document-status.ts`: ambang dan label masa berlaku serta validasi
- `lib/documents.ts`: simpan dokumen, aturan induk, S3
- `prisma/schema.prisma`, `prisma/seed.ts`

## Utang teknis yang diketahui

- Tidak ada rate limit login dan tidak ada tes otomatis.
- Halaman client memakai pola `useEffect` dan banyak bertipe `any`.
- Tabel `CooperationApproval`, `Permission`, `RolePermission` tidak dipakai.
- Role Pengelola Institut hanya lihat. Hapus bila mitra menyatakan LPPM sama dengan Institut.
- Tanggal mulai dan berakhir ada di kerja sama dan di dokumen. Peringatan dini memakai tanggal dokumen.
- Belum jelas apakah IA sama dengan laporan kegiatan atau dokumen terpisah.
- Data peserta (NIM/NIP) terlihat semua role.
