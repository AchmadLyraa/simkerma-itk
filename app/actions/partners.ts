'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import {
  canInputCooperation,
  requireScope,
  scopedOrganizationalUnitIds,
} from '@/lib/rbac'
import { writeAuditLog } from '@/lib/audit'
import { safe } from '@/lib/error-message'
import { resolvePage } from '@/lib/pagination'

type PartnerWhere = NonNullable<Parameters<typeof prisma.partner.findMany>[0]>['where']

export async function getPartnerCategories() {
  await requireScope()
  return prisma.partnerCategory.findMany({ orderBy: { name: 'asc' } })
}

// includeInactive = true dipakai halaman Mitra. Dropdown di form lain memakai default (aktif saja).
export async function getPartners(includeInactive = false) {
  const scope = await requireScope()
  const ids = await scopedOrganizationalUnitIds(scope)
  const canWrite = canInputCooperation(String(scope.role))
  const rows = await prisma.partner.findMany({
    where: includeInactive ? {} : { isActive: true },
    include: {
      category: true,
      contacts: true,
      organizationalUnit: { select: { name: true } },
      _count: { select: { cooperations: true } },
    },
    orderBy: { updatedAt: 'desc' },
  })
  // canEdit: role input DAN mitra milik unit user atau unit di bawahnya.
  return rows.map((row) => ({
    ...row,
    canEdit: canWrite && (ids === undefined || ids.includes(row.organizationalUnitId)),
  }))
}

// Daftar halaman Mitra: tab, pencarian, dan paginasi dikerjakan di server.
// Jumlah tab (aktif/nonaktif) tidak terpengaruh kata pencarian.
export async function getPartnersPage(params: {
  q?: string
  tab?: 'active' | 'inactive'
  page?: number
  pageSize?: number
}) {
  const scope = await requireScope()
  const ids = await scopedOrganizationalUnitIds(scope)
  const canWrite = canInputCooperation(String(scope.role))

  const where: NonNullable<PartnerWhere> = { isActive: params.tab !== 'inactive' }
  const q = params.q?.trim()
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { category: { name: { contains: q, mode: 'insensitive' } } },
      { organizationalUnit: { name: { contains: q, mode: 'insensitive' } } },
    ]
  }

  const [total, activeCount, inactiveCount] = await Promise.all([
    prisma.partner.count({ where }),
    prisma.partner.count({ where: { isActive: true } }),
    prisma.partner.count({ where: { isActive: false } }),
  ])
  const { page, pageSize, skip, take } = resolvePage(params, total)

  const rows = await prisma.partner.findMany({
    where,
    include: {
      category: true,
      contacts: true,
      organizationalUnit: { select: { name: true } },
      _count: { select: { cooperations: true } },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    skip,
    take,
  })

  return {
    rows: rows.map((row) => ({
      ...row,
      canEdit: canWrite && (ids === undefined || ids.includes(row.organizationalUnitId)),
    })),
    total,
    page,
    pageSize,
    activeCount,
    inactiveCount,
  }
}

// Pilihan mitra untuk kotak cari: maksimal 20, urut nama. Form hanya menawarkan mitra aktif;
// filter daftar boleh menyertakan yang nonaktif.
export async function searchPartnerOptions(query: string, includeInactive = false) {
  await requireScope()
  const term = query.trim()
  const rows = await prisma.partner.findMany({
    where: {
      ...(includeInactive ? {} : { isActive: true }),
      ...(term ? { name: { contains: term, mode: 'insensitive' as const } } : {}),
    },
    select: { id: true, name: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 20,
  })
  return rows.map((row) => ({ label: row.name, value: row.id }))
}

export async function addPartner(input: {
  name: string
  categoryId?: string
  category?: string
  address?: string
  website?: string
  contacts?: Array<{
    name: string
    position?: string
    phone?: string
    email?: string
    isPrimary?: boolean
  }>
}) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
    if (!scope.organizationalUnitId) {
      throw new Error('Akun Anda belum memiliki unit organisasi')
    }
    if (!input.name?.trim()) throw new Error('Nama mitra wajib diisi')
    const duplicate = await prisma.partner.findFirst({
      where: { name: { equals: input.name.trim(), mode: 'insensitive' } },
      select: { name: true, organizationalUnit: { select: { name: true } } },
    })
    if (duplicate) {
      throw new Error(
        `Mitra "${duplicate.name}" sudah terdaftar (milik ${duplicate.organizationalUnit.name}). Pakai mitra yang ada.`,
      )
    }
    const categoryId = input.categoryId ?? input.category
    if (!categoryId) throw new Error('Kategori mitra wajib diisi')
    const partner = await prisma.partner.create({
      data: {
        name: input.name.trim(),
        categoryId,
        organizationalUnitId: scope.organizationalUnitId,
        address: input.address?.trim(),
        website: input.website?.trim(),
        contacts: input.contacts?.length
          ? {
              create: input.contacts.map((contact) => ({
                name: contact.name.trim(),
                position: contact.position,
                phone: contact.phone,
                email: contact.email,
                isPrimary: contact.isPrimary,
              })),
            }
          : undefined,
      },
      include: { category: true, contacts: true },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'partner.create',
      entityType: 'Partner',
      entityId: partner.id,
      newValue: partner,
    })
    revalidatePath('/')
    return partner
  })
}

async function findEditablePartner(id: string) {
  const scope = await requireScope()
  if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
  const existing = await prisma.partner.findUnique({ where: { id } })
  if (!existing) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  if (ids && !ids.includes(existing.organizationalUnitId)) {
    throw new Error('FORBIDDEN_SCOPE')
  }
  return { scope, existing }
}

export async function updatePartner(
  id: string,
  input: {
    name?: string
    categoryId?: string
    address?: string
    website?: string
  },
) {
  return safe(async () => {
    const { scope, existing } = await findEditablePartner(id)
    const partner = await prisma.partner.update({
      where: { id },
      data: {
        name: input.name?.trim() || undefined,
        categoryId: input.categoryId || undefined,
        address: input.address,
        website: input.website,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'partner.update',
      entityType: 'Partner',
      entityId: id,
      oldValue: existing,
      newValue: partner,
    })
    revalidatePath('/')
    return partner
  })
}

export async function setPartnerActive(id: string, isActive: boolean) {
  return safe(async () => {
    const { scope, existing } = await findEditablePartner(id)
    const partner = await prisma.partner.update({
      where: { id },
      data: { isActive },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: isActive ? 'partner.activate' : 'partner.deactivate',
      entityType: 'Partner',
      entityId: id,
      oldValue: { isActive: existing.isActive },
      newValue: { isActive, name: existing.name },
    })
    revalidatePath('/')
    return partner
  })
}

// Hapus permanen: hanya jika mitra belum dipakai kerja sama. Kontak ikut terhapus (cascade).
export async function deletePartner(id: string) {
  return safe(async () => {
    const { scope, existing } = await findEditablePartner(id)
    const used = await prisma.cooperation.count({ where: { partnerId: id } })
    if (used > 0) {
      throw new Error('Mitra sudah dipakai kerja sama. Nonaktifkan saja.')
    }
    await prisma.partner.delete({ where: { id } })
    await writeAuditLog({
      userId: scope.userId,
      action: 'partner.delete',
      entityType: 'Partner',
      entityId: id,
      oldValue: { name: existing.name, categoryId: existing.categoryId },
    })
    revalidatePath('/')
  })
}
