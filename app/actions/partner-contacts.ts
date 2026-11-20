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

type Scope = Awaited<ReturnType<typeof requireScope>>

// Hak tulis kontak = hak tulis mitranya: role input DAN mitra milik unit dalam scope.
async function assertCanWrite(scope: Scope, partnerUnitId: string) {
  if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
  const ids = await scopedOrganizationalUnitIds(scope)
  if (ids && !ids.includes(partnerUnitId)) throw new Error('FORBIDDEN_SCOPE')
}

async function writablePartner(partnerId: string) {
  const scope = await requireScope()
  const partner = await prisma.partner.findUnique({ where: { id: partnerId } })
  if (!partner) throw new Error('NOT_FOUND')
  await assertCanWrite(scope, partner.organizationalUnitId)
  return { partner, scope }
}

async function writableContact(id: string) {
  const scope = await requireScope()
  const contact = await prisma.partnerContact.findUnique({
    where: { id },
    include: { partner: { select: { organizationalUnitId: true } } },
  })
  if (!contact) throw new Error('NOT_FOUND')
  await assertCanWrite(scope, contact.partner.organizationalUnitId)
  return { contact, scope }
}

export async function addPartnerContact(
  partnerId: string,
  input: { name: string; position?: string; phone?: string; email?: string; isPrimary?: boolean },
) {
  return safe(async () => {
    const { scope } = await writablePartner(partnerId)
    if (!input.name?.trim()) throw new Error('Nama kontak wajib diisi')
    const row = await prisma.partnerContact.create({
      data: {
        partnerId,
        name: input.name.trim(),
        position: input.position,
        phone: input.phone,
        email: input.email,
        isPrimary: input.isPrimary,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'partner_contact.create',
      entityType: 'PartnerContact',
      entityId: row.id,
      newValue: row,
    })
    revalidatePath('/partners')
    return row
  })
}

export async function updatePartnerContact(
  id: string,
  input: { name?: string; position?: string; phone?: string; email?: string; isPrimary?: boolean },
) {
  return safe(async () => {
    const { contact, scope } = await writableContact(id)
    const row = await prisma.partnerContact.update({
      where: { id },
      data: {
        name: input.name?.trim() || undefined,
        position: input.position,
        phone: input.phone,
        email: input.email,
        isPrimary: input.isPrimary,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'partner_contact.update',
      entityType: 'PartnerContact',
      entityId: id,
      oldValue: { name: contact.name, position: contact.position, isPrimary: contact.isPrimary },
      newValue: row,
    })
    revalidatePath('/partners')
    return row
  })
}

export async function deletePartnerContact(id: string) {
  return safe(async () => {
    const { contact, scope } = await writableContact(id)
    await prisma.partnerContact.delete({ where: { id } })
    await writeAuditLog({
      userId: scope.userId,
      action: 'partner_contact.delete',
      entityType: 'PartnerContact',
      entityId: id,
      oldValue: { name: contact.name, partnerId: contact.partnerId },
    })
    revalidatePath('/partners')
  })
}
