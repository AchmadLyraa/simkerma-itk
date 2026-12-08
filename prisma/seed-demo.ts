import 'dotenv/config'
import { PrismaClient } from './generated/client'
import { adapter } from './adapter-pg'

const prisma = new PrismaClient({ adapter })

type Region = 'LOKAL' | 'NASIONAL' | 'INTERNASIONAL'
type Status = 'TERVALIDASI' | 'MENUNGGU_VALIDASI' | 'DITOLAK'
type DocType = 'MOU' | 'PKS' | 'IA'
type Scenario =
  | 'AKTIF'
  | 'SEGERA'
  | 'KRITIS'
  | 'EXPIRED'
  | 'PENDING'
  | 'RENEWED'
  | 'PKS_EXPIRED'
  | 'REJECTED'

type DocSpec = {
  key: string
  type: DocType
  title: string
  start: Date
  end: Date | null
  status: Status
  note?: string
  parentKey?: string
  renewsKey?: string
  supersededAt?: Date
}

const PARTNERS: { name: string; category: string; region: Region }[] = [
  { name: 'PT PLN (Persero)', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Pertamina (Persero)', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Pertamina Hulu Mahakam', category: 'Industri', region: 'LOKAL' },
  { name: 'PT Komatsu Indonesia', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT United Tractors Tbk', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Kaltim Prima Coal', category: 'Industri', region: 'LOKAL' },
  { name: 'PT Adaro Indonesia', category: 'Industri', region: 'LOKAL' },
  { name: 'PT Pupuk Kalimantan Timur', category: 'Industri', region: 'LOKAL' },
  { name: 'PT Badak NGL', category: 'Industri', region: 'LOKAL' },
  { name: 'PT Telkom Indonesia (Persero) Tbk', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Pelabuhan Indonesia (Persero)', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Wijaya Karya (Persero) Tbk', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Waskita Karya (Persero) Tbk', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Hutama Karya (Persero)', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Semen Indonesia (Persero) Tbk', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Astra International Tbk', category: 'Industri', region: 'NASIONAL' },
  { name: 'PT Bukit Asam Tbk', category: 'Industri', region: 'NASIONAL' },
  { name: 'Universitas Mulawarman', category: 'Perguruan Tinggi', region: 'LOKAL' },
  { name: 'Universitas Lambung Mangkurat', category: 'Perguruan Tinggi', region: 'LOKAL' },
  { name: 'Institut Teknologi Bandung', category: 'Perguruan Tinggi', region: 'NASIONAL' },
  { name: 'Institut Teknologi Sepuluh Nopember', category: 'Perguruan Tinggi', region: 'NASIONAL' },
  { name: 'Universitas Gadjah Mada', category: 'Perguruan Tinggi', region: 'NASIONAL' },
  { name: 'Politeknik Negeri Balikpapan', category: 'Perguruan Tinggi', region: 'LOKAL' },
  { name: 'Pemerintah Provinsi Kalimantan Timur', category: 'Instansi Pemerintah', region: 'LOKAL' },
  { name: 'Pemerintah Kota Balikpapan', category: 'Instansi Pemerintah', region: 'LOKAL' },
  { name: 'Badan Riset dan Inovasi Nasional', category: 'Lembaga Penelitian', region: 'NASIONAL' },
  { name: 'Badan Pusat Statistik', category: 'Instansi Pemerintah', region: 'NASIONAL' },
  { name: 'Universiti Teknologi Malaysia', category: 'Perguruan Tinggi', region: 'INTERNASIONAL' },
  { name: 'Universiti Teknologi PETRONAS', category: 'Perguruan Tinggi', region: 'INTERNASIONAL' },
  { name: 'Yayasan Konservasi Alam Nusantara', category: 'Organisasi Nirlaba', region: 'NASIONAL' },
]

// Urutan skenario diulang, sehingga setiap kondisi muncul di beberapa fakultas.
const SCENARIOS: Scenario[] = [
  'AKTIF',
  'AKTIF',
  'SEGERA',
  'AKTIF',
  'KRITIS',
  'PENDING',
  'RENEWED',
  'AKTIF',
  'EXPIRED',
  'PKS_EXPIRED',
  'AKTIF',
  'SEGERA',
  'REJECTED',
  'AKTIF',
  'KRITIS',
]

// Jumlah mitra per fakultas sengaja dibedakan: 14, 10, 6 (dibagi ulang jika fakultas kurang).
function facultyIndex(partnerIndex: number) {
  if (partnerIndex < 14) return 0
  if (partnerIndex < 24) return 1
  return 2
}

function today() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

function monthsFromNow(months: number) {
  const d = today()
  d.setMonth(d.getMonth() + months)
  return d
}

function daysAgo(days: number) {
  const d = today()
  d.setDate(d.getDate() - days)
  return d
}

function addMonthsTo(date: Date, months: number) {
  const d = new Date(date)
  d.setMonth(d.getMonth() + months)
  return d
}

function addYears(date: Date, years: number) {
  return new Date(date.getFullYear() + years, date.getMonth(), date.getDate())
}

function earlier(a: Date, b: Date) {
  return a < b ? a : b
}

function slug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

function buildDocs(scenario: Scenario, name: string, index: number): DocSpec[] {
  const years = index % 2 === 0 ? 5 : 3

  const mou = (endMonths: number, duration: number, status: Status = 'TERVALIDASI'): DocSpec => {
    const end = monthsFromNow(endMonths)
    const start = addYears(end, -duration)
    return {
      key: 'mou',
      type: 'MOU',
      title: `MoU ${name} ${start.getFullYear()}`,
      start,
      end,
      status,
    }
  }

  const pks = (parent: DocSpec, endMonths: number, status: Status = 'TERVALIDASI'): DocSpec => {
    const start = addMonthsTo(parent.start, 1)
    const end = earlier(monthsFromNow(endMonths), parent.end as Date)
    return {
      key: 'pks',
      type: 'PKS',
      title: `PKS ${name} Pendidikan ${start.getFullYear()}`,
      start,
      end,
      status,
      parentKey: parent.key,
    }
  }

  const ia = (parent: DocSpec, status: Status = 'TERVALIDASI'): DocSpec => {
    const start = addMonthsTo(parent.start, 1)
    return {
      key: 'ia',
      type: 'IA',
      title: `IA ${name} Magang ${start.getFullYear()}`,
      start,
      end: parent.end,
      status,
      parentKey: parent.key,
    }
  }

  switch (scenario) {
    case 'AKTIF': {
      const m = mou(30, years)
      const p = pks(m, 20)
      return [m, p, ia(p)]
    }
    case 'SEGERA': {
      const m = mou(5, years)
      return [m, pks(m, 4)]
    }
    case 'KRITIS': {
      const m = mou(2, years)
      return [m, pks(m, 1)]
    }
    case 'EXPIRED': {
      const m = mou(-4, 5)
      return [m, pks(m, -5)]
    }
    case 'PENDING': {
      const m = mou(40, years, 'MENUNGGU_VALIDASI')
      return [m, pks(m, 20, 'MENUNGGU_VALIDASI')]
    }
    case 'RENEWED': {
      const old = mou(-2, 5)
      old.key = 'mouOld'
      old.supersededAt = monthsFromNow(-1)
      const start = monthsFromNow(-2)
      const fresh: DocSpec = {
        key: 'mou',
        type: 'MOU',
        title: `MoU ${name} ${start.getFullYear()} (perpanjangan)`,
        start,
        end: monthsFromNow(48),
        status: 'TERVALIDASI',
        renewsKey: 'mouOld',
      }
      return [old, fresh, pks(fresh, 30)]
    }
    case 'PKS_EXPIRED': {
      const m = mou(30, 5)
      const p = pks(m, -2)
      return [m, p, ia(p)]
    }
    case 'REJECTED': {
      const m = mou(36, years, 'DITOLAK')
      m.note = 'Nomor dokumen tidak sesuai dengan lampiran. Mohon perbaiki.'
      return [m]
    }
  }
}

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@simkerma.test').trim().toLowerCase()
  const admin = await prisma.user.findUnique({ where: { email: adminEmail } })
  if (!admin) throw new Error('Jalankan `pnpm prisma:seed` dulu: akun admin belum ada.')
  const lppm = (await prisma.user.findUnique({ where: { email: 'lppm@simkerma.test' } })) ?? admin

  const units = await prisma.organizationalUnit.findMany({
    select: { id: true, name: true, type: true, parentId: true },
  })
  const faculties = units
    .filter((u) => u.type === 'FACULTY')
    .sort((a, b) => a.name.localeCompare(b.name))
  if (faculties.length === 0) throw new Error('Belum ada fakultas. Jalankan `pnpm prisma:seed` dulu.')

  const programsOf = (facultyId: string) => {
    const departmentIds = new Set(
      units
        .filter((u) => u.type === 'DEPARTMENT' && u.parentId === facultyId)
        .map((u) => u.id),
    )
    return units
      .filter((u) => u.type === 'STUDY_PROGRAM' && u.parentId && departmentIds.has(u.parentId))
      .slice(0, 2)
  }

  const categories = new Map(
    (await prisma.partnerCategory.findMany()).map((c) => [c.name, c.id]),
  )
  const regions = new Map((await prisma.cooperationRegion.findMany()).map((r) => [r.name, r.id]))
  const tridharma = (await prisma.tridharmaCategory.findMany({ orderBy: { name: 'asc' } })).map(
    (t) => t.id,
  )

  let newPartners = 0
  let newCooperations = 0
  let newDocuments = 0
  let updatedDocuments = 0

  for (const [i, entry] of PARTNERS.entries()) {
    const faculty = faculties[facultyIndex(i) % faculties.length]
    const categoryId = categories.get(entry.category)
    const regionId = regions.get(entry.region)
    if (!categoryId || !regionId) throw new Error('Kategori atau wilayah belum di-seed.')

    let partner = await prisma.partner.findFirst({
      where: { name: { equals: entry.name, mode: 'insensitive' } },
    })
    if (!partner) {
      partner = await prisma.partner.create({
        data: {
          name: entry.name,
          categoryId,
          organizationalUnitId: faculty.id,
        },
      })
      newPartners++
    }

    const cooperationName = `Kerja sama ${entry.name}`
    let cooperation = await prisma.cooperation.findFirst({
      where: { partnerId: partner.id, name: cooperationName },
    })
    if (!cooperation) {
      const tridharmaIds = tridharma.length
        ? [...new Set([tridharma[i % tridharma.length], ...(i % 4 === 0 ? [tridharma[0]] : [])])]
        : []
      cooperation = await prisma.cooperation.create({
        data: {
          partnerId: partner.id,
          name: cooperationName,
          regionId,
          organizationalUnitId: faculty.id,
          createdById: admin.id,
          studyPrograms: {
            create: programsOf(faculty.id).map((p) => ({ organizationalUnitId: p.id })),
          },
          tridharmaCategories: {
            create: tridharmaIds.map((tridharmaCategoryId) => ({ tridharmaCategoryId })),
          },
        },
      })
      newCooperations++
    }

    const scenario = SCENARIOS[i % SCENARIOS.length]
    const idByKey = new Map<string, string>()

    for (const spec of buildDocs(scenario, entry.name, i)) {
      const existing = await prisma.cooperationDocument.findFirst({
        where: { cooperationId: cooperation.id, title: spec.title },
        select: { id: true, endDate: true },
      })
      if (existing) {
        idByKey.set(spec.key, existing.id)
        // IA demo lama dibuat tanpa tanggal berakhir: lengkapi (hanya IA, hanya yang masih kosong).
        if (spec.type === 'IA' && spec.end && !existing.endDate) {
          await prisma.cooperationDocument.update({
            where: { id: existing.id },
            data: { endDate: spec.end },
          })
          updatedDocuments++
        }
        continue
      }
      const reviewed = spec.status !== 'MENUNGGU_VALIDASI'
      const created = await prisma.cooperationDocument.create({
        data: {
          cooperationId: cooperation.id,
          ownerUnitId: faculty.id,
          documentType: spec.type,
          documentNumber: `${String(i + 1).padStart(3, '0')}/${spec.type}/ITK/${spec.start.getFullYear()}`,
          title: spec.title,
          documentSource: 'LINK',
          fileUrl: `https://example.com/dokumen/${slug(spec.title)}`,
          issueDate: spec.start,
          startDate: spec.start,
          endDate: spec.end,
          validationStatus: spec.status,
          validationNote: spec.status === 'DITOLAK' ? (spec.note ?? null) : null,
          validatedAt: reviewed ? daysAgo(10 + i) : null,
          validatedById: reviewed ? lppm.id : null,
          supersededAt: spec.supersededAt ?? null,
          parentDocumentId: spec.parentKey ? idByKey.get(spec.parentKey) : undefined,
          renewsDocumentId: spec.renewsKey ? idByKey.get(spec.renewsKey) : undefined,
          uploadedById: admin.id,
        },
      })
      idByKey.set(spec.key, created.id)
      newDocuments++
    }
  }

  console.log(
    `Seed demo selesai: ${newPartners} mitra, ${newCooperations} kerja sama, ${newDocuments} dokumen baru, ${updatedDocuments} IA dilengkapi tanggal berakhir.`,
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
