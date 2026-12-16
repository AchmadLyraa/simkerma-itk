import 'dotenv/config'
import { PrismaClient } from './generated/client'
import { adapter } from './adapter-pg'

const prisma = new PrismaClient({ adapter })

type Status = 'TERVALIDASI' | 'MENUNGGU_VALIDASI' | 'DITOLAK'
type ActivityState = 'ONGOING' | 'COMPLETED' | 'CANCELLED'

const ACTIVITY_TYPES = ['Magang', 'MBKM', 'Penelitian', 'Pengabdian', 'Pelatihan']
const FIRST_NAMES = [
  'Andi',
  'Budi',
  'Citra',
  'Dewi',
  'Eko',
  'Fajar',
  'Gita',
  'Hadi',
  'Intan',
  'Joko',
  'Kartika',
  'Lukman',
]
const LAST_NAMES = [
  'Pratama',
  'Santoso',
  'Wijaya',
  'Lestari',
  'Rahman',
  'Nugroho',
  'Saputra',
  'Hidayat',
]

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

function addMonthsTo(date: Date, months: number) {
  const d = new Date(date)
  d.setMonth(d.getMonth() + months)
  return d
}

function earlier(a: Date, b: Date) {
  return a < b ? a : b
}

function daysAgo(days: number) {
  const d = today()
  d.setDate(d.getDate() - days)
  return d
}

function slug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

// 4 dari 6 tervalidasi, 1 menunggu, 1 ditolak.
function pickStatus(seed: number): Status {
  const slot = seed % 6
  if (slot === 4) return 'MENUNGGU_VALIDASI'
  if (slot === 5) return 'DITOLAK'
  return 'TERVALIDASI'
}

const REJECT_NOTE = 'Dokumen belum lengkap. Mohon lengkapi lalu ajukan ulang.'

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@simkerma.test').trim().toLowerCase()
  const admin = await prisma.user.findUnique({ where: { email: adminEmail } })
  if (!admin) throw new Error('Jalankan `pnpm prisma:seed` dulu: akun admin belum ada.')
  const lppm = (await prisma.user.findUnique({ where: { email: 'lppm@simkerma.test' } })) ?? admin

  const units = await prisma.organizationalUnit.findMany({
    select: { id: true, name: true, type: true, parentId: true },
  })
  const byId = new Map(units.map((u) => [u.id, u]))

  const cooperations = await prisma.cooperation.findMany({
    where: { name: { startsWith: 'Kerja sama ' }, createdById: admin.id },
    include: {
      partner: { select: { name: true } },
      studyPrograms: { select: { organizationalUnitId: true } },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  if (cooperations.length === 0) {
    throw new Error('Jalankan `pnpm prisma:seed:demo` dulu: belum ada kerja sama demo.')
  }

  let newDocuments = 0
  let updatedDocuments = 0
  let newActivities = 0
  let newParticipants = 0
  let newEvidence = 0

  for (const [i, cooperation] of cooperations.entries()) {
    const partnerName = cooperation.partner.name
    const departments = units.filter(
      (u) => u.type === 'DEPARTMENT' && u.parentId === cooperation.organizationalUnitId,
    )
    const programIds = cooperation.studyPrograms.map((p) => p.organizationalUnitId)
    const ownerPool = [
      ...programIds,
      ...departments.map((d) => d.id),
      cooperation.organizationalUnitId,
    ]

    // 1. Dokumen IA tambahan, unit pengusul bervariasi, induk = MoU tervalidasi terbaru.
    const mou = await prisma.cooperationDocument.findFirst({
      where: {
        cooperationId: cooperation.id,
        documentType: 'MOU',
        validationStatus: 'TERVALIDASI',
        supersededAt: null,
        endDate: { not: null },
      },
      orderBy: { endDate: 'desc' },
    })
    if (mou && mou.startDate && mou.endDate && mou.endDate > today()) {
      const extra = 1 + (i % 3)
      for (let n = 0; n < extra; n++) {
        const title = `IA ${partnerName} Kegiatan ${n + 1}`
        const exists = await prisma.cooperationDocument.findFirst({
          where: { cooperationId: cooperation.id, title },
          select: { id: true, endDate: true },
        })
        // Tanggal mulai IA tidak melewati hari ini.
        const start = earlier(addMonthsTo(mou.startDate, 2 + n), today())
        // IA punya masa berlaku sendiri, tidak melewati tanggal berakhir MoU induknya.
        const end = earlier(mou.endDate, addMonthsTo(today(), 8 + n * 6 + (i % 4) * 3))
        if (exists) {
          // IA lama dibuat tanpa tanggal berakhir: lengkapi yang masih kosong.
          if (!exists.endDate) {
            await prisma.cooperationDocument.update({
              where: { id: exists.id },
              data: { endDate: end },
            })
            updatedDocuments++
          }
          continue
        }
        const status = pickStatus(i + n)
        const reviewed = status !== 'MENUNGGU_VALIDASI'
        await prisma.cooperationDocument.create({
          data: {
            cooperationId: cooperation.id,
            ownerUnitId: ownerPool[(i + n) % ownerPool.length],
            documentType: 'IA',
            documentNumber: `L${String(i + 1).padStart(3, '0')}/IA/ITK/${start.getFullYear()}`,
            title,
            documentSource: 'LINK',
            fileUrl: `https://example.com/dokumen/${slug(title)}`,
            issueDate: start,
            startDate: start,
            endDate: end,
            validationStatus: status,
            validationNote: status === 'DITOLAK' ? REJECT_NOTE : null,
            validatedAt: reviewed ? daysAgo(5 + i) : null,
            validatedById: reviewed ? lppm.id : null,
            parentDocumentId: mou.id,
            uploadedById: admin.id,
          },
        })
        newDocuments++
      }
    }

    // 2. Kegiatan, peserta, dan laporan kegiatan; hanya untuk prodi yang terlibat.
    if (programIds.length === 0) continue
    const activityCount = 1 + (i % 3)
    for (let n = 0; n < activityCount; n++) {
      const k = i + n
      const type = ACTIVITY_TYPES[k % ACTIVITY_TYPES.length]
      const start = monthsFromNow(-(4 + (k % 8)))
      const name = `${type} ${partnerName} ${start.getFullYear()}`
      const unitId = programIds[k % programIds.length]
      const state: ActivityState = k % 7 === 6 ? 'CANCELLED' : k % 3 === 0 ? 'ONGOING' : 'COMPLETED'

      let activity = await prisma.cooperationActivity.findFirst({
        where: { cooperationId: cooperation.id, activityName: name },
      })
      if (!activity) {
        activity = await prisma.cooperationActivity.create({
          data: {
            cooperationId: cooperation.id,
            activityType: type,
            activityName: name,
            organizationalUnitId: unitId,
            startDate: start,
            endDate: state === 'ONGOING' ? monthsFromNow(2) : addMonthsTo(start, 3),
            status: state,
            description: `${type} bersama ${partnerName} oleh ${byId.get(unitId)?.name ?? 'prodi terlibat'}.`,
          },
        })
        newActivities++
      }

      const participantCount = await prisma.activityParticipant.count({
        where: { activityId: activity.id },
      })
      if (participantCount === 0) {
        const total = 3 + (k % 3)
        for (let j = 0; j < total; j++) {
          const isStaff = j % 5 === 4
          const serial = String(i * 10 + j)
          await prisma.activityParticipant.create({
            data: {
              activityId: activity.id,
              name: `${FIRST_NAMES[(i * 3 + j) % FIRST_NAMES.length]} ${LAST_NAMES[(i + j * 2) % LAST_NAMES.length]}`,
              identityType: isStaff ? 'NIP' : 'NIM',
              identityNumber: isStaff
                ? `19800101${serial.padStart(10, '0')}`
                : `11${21 + (j % 5)}${serial.padStart(4, '0')}`,
              organizationalUnitId: unitId,
              participantType: isStaff ? 'Dosen' : 'Mahasiswa',
            },
          })
          newParticipants++
        }
      }

      const evidenceTitles = ['Laporan Akhir', 'Dokumentasi Kegiatan']
      const evidenceCount = 1 + (k % 2)
      for (let d = 0; d < evidenceCount; d++) {
        const title = evidenceTitles[d]
        const exists = await prisma.activityDocument.findFirst({
          where: { activityId: activity.id, title },
          select: { id: true },
        })
        if (exists) continue
        const status = pickStatus(k + d)
        const reviewed = status !== 'MENUNGGU_VALIDASI'
        await prisma.activityDocument.create({
          data: {
            activityId: activity.id,
            title,
            documentType: d === 0 ? 'Laporan' : 'Dokumentasi',
            documentSource: 'LINK',
            fileUrl: `https://example.com/bukti/${slug(name)}-${d + 1}`,
            validationStatus: status,
            validationNote: status === 'DITOLAK' ? REJECT_NOTE : null,
            validatedAt: reviewed ? daysAgo(3 + k) : null,
            validatedById: reviewed ? lppm.id : null,
            uploadedById: admin.id,
          },
        })
        newEvidence++
      }
    }
  }

  // Tanggal terbit tidak boleh di masa depan: rapikan dokumen demo lama yang terlanjur begitu.
  // Hanya kolom tanggal terbit; tanggal mulai berlaku di masa depan tetap sah.
  const repaired = await prisma.cooperationDocument.updateMany({
    where: {
      fileUrl: { startsWith: 'https://example.com/dokumen/' },
      issueDate: { gt: today() },
    },
    data: { issueDate: today() },
  })

  console.log(
    `Seed besar selesai: ${newDocuments} dokumen, ${newActivities} kegiatan, ${newParticipants} peserta, ${newEvidence} laporan kegiatan baru, ${updatedDocuments} IA dilengkapi tanggal berakhir, ${repaired.count} tanggal terbit dirapikan.`,
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
