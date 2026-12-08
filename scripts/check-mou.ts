import 'dotenv/config'
import { PrismaClient } from '../prisma/generated/client'
import { adapter } from '../prisma/adapter-pg'

const prisma = new PrismaClient({ adapter })

async function main() {
  const mous = await prisma.cooperationDocument.findMany({
    where: {
      documentType: 'MOU',
      supersededAt: null,
      closedAt: null,
      validationStatus: { not: 'DITOLAK' },
    },
    select: {
      title: true,
      validationStatus: true,
      cooperation: { select: { partner: { select: { id: true, name: true } } } },
    },
  })

  const byPartner = new Map<string, { name: string; titles: string[] }>()
  for (const mou of mous) {
    const partner = mou.cooperation.partner
    const entry = byPartner.get(partner.id) ?? { name: partner.name, titles: [] }
    entry.titles.push(`${mou.title} (${mou.validationStatus})`)
    byPartner.set(partner.id, entry)
  }

  const duplicates = [...byPartner.values()].filter((entry) => entry.titles.length > 1)
  if (duplicates.length === 0) {
    console.log('Aman: tidak ada mitra dengan lebih dari satu MOU hidup.')
    return
  }
  console.log(`${duplicates.length} mitra punya lebih dari satu MOU hidup:`)
  for (const entry of duplicates) {
    console.log(`- ${entry.name}`)
    for (const title of entry.titles) console.log(`    ${title}`)
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
