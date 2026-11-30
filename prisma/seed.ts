import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from './generated/client'
import { adapter } from './adapter-pg'
import { hashPassword } from '../lib/password'

const prisma = new PrismaClient({ adapter })

type UnitJson = {
  institution: {
    faculties: {
      name: string
      departments: {
        name: string
        programs: { name: string }[]
      }[]
    }[]
  }
}

type UnitType = 'FACULTY' | 'DEPARTMENT' | 'STUDY_PROGRAM'

// Cari unit dengan nama, tipe, dan parent yang sama. Buat jika belum ada.
async function ensureUnit(name: string, type: UnitType, parentId: string) {
  const existing = await prisma.organizationalUnit.findFirst({
    where: { name, type, parentId },
    select: { id: true },
  })
  if (existing) return { id: existing.id, created: false }
  const row = await prisma.organizationalUnit.create({
    data: { name, type, parentId },
    select: { id: true },
  })
  return { id: row.id, created: true }
}

type DemoRole =
  | 'PENGELOLA_INSTITUT'
  | 'PENGELOLA_LPPM'
  | 'PENGELOLA_FAKULTAS'
  | 'PENGELOLA_JURUSAN'
  | 'PENGELOLA_PRODI'

// Buat akun demo hanya jika emailnya belum ada. Tidak ada penghapusan.
async function ensureUser(input: {
  email: string
  name: string
  role: DemoRole
  unitId: string
  unitName: string
  password: string
}) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } })
  if (existing) {
    console.log(`  ${input.email} sudah ada, dilewati.`)
    return
  }
  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    },
  })
  const role = await prisma.role.findUniqueOrThrow({ where: { name: input.role } })
  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } })
  await prisma.userOrganizationalUnit.create({
    data: { userId: user.id, organizationalUnitId: input.unitId },
  })
  console.log(`  ${input.email} dibuat (${input.role}, ${input.unitName}).`)
}

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@simkerma.test').trim().toLowerCase()

  for (const name of [
    'SUPER_ADMIN',
    'PENGELOLA_INSTITUT',
    'PENGELOLA_LPPM',
    'PENGELOLA_FAKULTAS',
    'PENGELOLA_JURUSAN',
    'PENGELOLA_PRODI',
  ] as const) {
    await prisma.role.upsert({ where: { name }, update: {}, create: { name } })
  }
  for (const name of ['LOKAL', 'NASIONAL', 'INTERNASIONAL'] as const) {
    await prisma.cooperationRegion.upsert({ where: { name }, update: {}, create: { name } })
  }
  for (const name of ['Pendidikan', 'Penelitian', 'Pengabdian kepada Masyarakat']) {
    await prisma.tridharmaCategory.upsert({ where: { name }, update: {}, create: { name } })
  }
  for (const name of ['Industri', 'Perguruan Tinggi', 'Instansi Pemerintah', 'Lembaga Penelitian', 'Organisasi Nirlaba']) {
    await prisma.partnerCategory.upsert({ where: { name }, update: {}, create: { name } })
  }

  const root =
    (await prisma.organizationalUnit.findFirst({ where: { type: 'INSTITUTION', parentId: null } })) ??
    (await prisma.organizationalUnit.create({
      data: { name: process.env.SEED_INSTITUTION_NAME ?? 'Institut Teknologi Kalimantan', type: 'INSTITUTION' },
    }))

  const raw = readFileSync(
    join(process.cwd(), 'prisma', 'data', 'organizational-units.json'),
    'utf-8',
  )
  const units = JSON.parse(raw) as UnitJson
  let createdCount = 0

  for (const faculty of units.institution.faculties) {
    const f = await ensureUnit(faculty.name, 'FACULTY', root.id)
    if (f.created) createdCount++
    for (const department of faculty.departments) {
      const d = await ensureUnit(department.name, 'DEPARTMENT', f.id)
      if (d.created) createdCount++
      for (const program of department.programs) {
        const p = await ensureUnit(program.name, 'STUDY_PROGRAM', d.id)
        if (p.created) createdCount++
      }
    }
  }
  console.log(`Unit organisasi: ${createdCount} unit baru dibuat.`)

  const password = process.env.SEED_ADMIN_PASSWORD
  if (!password || password.length < 8) throw new Error('Isi SEED_ADMIN_PASSWORD (minimal 8 karakter) di .env')

  // Admin dibuat hanya jika belum ada. Tidak ada penghapusan: admin lama
  // punya riwayat audit_logs, jadi FK menolak delete.
  const existingAdmin = await prisma.user.findUnique({ where: { email } })
  if (existingAdmin) {
    console.log(`Admin ${email} sudah ada, dilewati.`)
  } else {
    const admin = await prisma.user.create({
      data: { name: 'Super Admin', email, passwordHash: await hashPassword(password) },
    })
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'SUPER_ADMIN' } })
    await prisma.userRole.create({ data: { userId: admin.id, roleId: adminRole.id } })
    await prisma.userOrganizationalUnit.create({
      data: { userId: admin.id, organizationalUnitId: root.id },
    })
    console.log(`Admin ${email} dibuat, unit root: ${root.name}`)
  }
  const demoPassword = process.env.SEED_DEMO_PASSWORD
  if (!demoPassword || demoPassword.length < 8) {
    console.log('SEED_DEMO_PASSWORD kosong atau kurang dari 8 karakter: akun demo dilewati.')
  } else {
    const prodi = await prisma.organizationalUnit.findFirstOrThrow({
      where: { name: 'Sistem Informasi', type: 'STUDY_PROGRAM' },
      include: { parent: { include: { parent: true } } },
    })
    const department = prodi.parent
    const faculty = department?.parent
    if (!department || !faculty) throw new Error('Hierarki Sistem Informasi tidak lengkap')
    const otherProdi = await prisma.organizationalUnit.findFirstOrThrow({
      where: { type: 'STUDY_PROGRAM', parent: { parentId: { not: faculty.id } } },
      orderBy: { name: 'asc' },
    })

    console.log('Akun demo:')
    const demo: { email: string; name: string; role: DemoRole; unitId: string; unitName: string }[] = [
      { email: 'institut@simkerma.test', name: 'Demo Pengelola Institut', role: 'PENGELOLA_INSTITUT', unitId: root.id, unitName: root.name },
      { email: 'lppm@simkerma.test', name: 'Demo Pengelola LPPM', role: 'PENGELOLA_LPPM', unitId: root.id, unitName: root.name },
      { email: 'fakultas@simkerma.test', name: `Demo Pengelola ${faculty.name}`, role: 'PENGELOLA_FAKULTAS', unitId: faculty.id, unitName: faculty.name },
      { email: 'jurusan@simkerma.test', name: `Demo Pengelola ${department.name}`, role: 'PENGELOLA_JURUSAN', unitId: department.id, unitName: department.name },
      { email: 'prodi.si@simkerma.test', name: `Demo Pengelola ${prodi.name}`, role: 'PENGELOLA_PRODI', unitId: prodi.id, unitName: prodi.name },
      { email: 'prodi.lain@simkerma.test', name: `Demo Pengelola ${otherProdi.name}`, role: 'PENGELOLA_PRODI', unitId: otherProdi.id, unitName: otherProdi.name },
    ]
    for (const account of demo) await ensureUser({ ...account, password: demoPassword })
  }
  console.log('Seed selesai.')
}

main().catch((e) => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
