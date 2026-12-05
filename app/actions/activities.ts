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
import { resolvePage, type PaginationInput } from '@/lib/pagination'
import { involvedUnitMessage } from '@/lib/activity-rules'

type Scope = Awaited<ReturnType<typeof requireScope>>

type ActivityInput = {
  cooperationId: string
  activityType: string
  activityName: string
  organizationalUnitId: string
  startDate?: Date
  endDate?: Date
  implementationPeriod?: string
  description?: string
  notes?: string
}

type ParticipantInput = {
  activityId: string
  name: string
  identityNumber: string
  identityType: 'NIM' | 'NIP' | 'NIPH'
  organizationalUnitId: string
  participantType?: string
  notes?: string
}

// Hak tulis = role input DAN unit data berada dalam scope penulis.
function canWriteUnit(scope: Scope, ids: string[] | undefined, unitId: string) {
  return canInputCooperation(String(scope.role)) && (ids === undefined || ids.includes(unitId))
}

async function writableActivity(id: string, scope: Scope) {
  if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
  const existing = await prisma.cooperationActivity.findUnique({ where: { id } })
  if (!existing) throw new Error('NOT_FOUND')
  const ids = await scopedOrganizationalUnitIds(scope)
  if (ids && !ids.includes(existing.organizationalUnitId)) {
    throw new Error('FORBIDDEN_SCOPE')
  }
  return { existing, ids }
}

async function involvedUnitIds(cooperationId: string) {
  const rows = await prisma.cooperationStudyProgram.findMany({
    where: { cooperationId },
    select: { organizationalUnitId: true },
  })
  return rows.map((row) => row.organizationalUnitId)
}

// Pilihan unit untuk form kegiatan dan peserta: prodi terlibat yang berada di scope akun.
export async function getInvolvedUnitOptions(cooperationId: string) {
  const scope = await requireScope()
  const ids = await scopedOrganizationalUnitIds(scope)
  const rows = await prisma.cooperationStudyProgram.findMany({
    where: {
      cooperationId,
      ...(ids ? { organizationalUnitId: { in: ids } } : {}),
    },
    select: { organizationalUnit: { select: { id: true, name: true } } },
  })
  return rows
    .map((row) => row.organizationalUnit)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function getActivitiesByCooperation(
  cooperationId: string,
  pagination: PaginationInput = {},
) {
  const scope = await requireScope()
  const ids = await scopedOrganizationalUnitIds(scope)
  const cooperation = await prisma.cooperation.findUnique({
    where: { id: cooperationId },
    select: { id: true },
  })
  if (!cooperation) throw new Error('NOT_FOUND')
  const total = await prisma.cooperationActivity.count({ where: { cooperationId } })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const rows = await prisma.cooperationActivity.findMany({
    where: { cooperationId },
    include: {
      organizationalUnit: { select: { name: true } },
      _count: { select: { participants: true, documents: true } },
    },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    skip,
    take,
  })
  return {
    rows: rows.map((row) => ({
      ...row,
      canEdit: canWriteUnit(scope, ids, row.organizationalUnitId),
    })),
    total,
    page,
    pageSize,
  }
}

export async function getActivityParticipants(
  activityId: string,
  pagination: PaginationInput = {},
) {
  const scope = await requireScope()
  const ids = await scopedOrganizationalUnitIds(scope)
  const activity = await prisma.cooperationActivity.findUnique({
    where: { id: activityId },
    select: { id: true },
  })
  if (!activity) throw new Error('NOT_FOUND')
  const total = await prisma.activityParticipant.count({ where: { activityId } })
  const { page, pageSize, skip, take } = resolvePage(pagination, total)
  const rows = await prisma.activityParticipant.findMany({
    where: { activityId },
    include: { organizationalUnit: { select: { name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip,
    take,
  })
  return {
    rows: rows.map((row) => ({
      ...row,
      canEdit: canWriteUnit(scope, ids, row.organizationalUnitId),
    })),
    total,
    page,
    pageSize,
  }
}

export async function getActivityInfo(activityId: string) {
  await requireScope()
  const activity = await prisma.cooperationActivity.findUnique({
    where: { id: activityId },
    select: {
      activityName: true,
      activityType: true,
      cooperation: { select: { id: true, name: true } },
      organizationalUnit: { select: { name: true } },
    },
  })
  if (!activity) throw new Error('NOT_FOUND')
  return activity
}

export async function createActivity(input: ActivityInput) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
    const ids = await scopedOrganizationalUnitIds(scope)
    if (ids && !ids.includes(input.organizationalUnitId)) {
      throw new Error('FORBIDDEN_SCOPE')
    }
    const cooperation = await prisma.cooperation.findUnique({
      where: { id: input.cooperationId },
      select: { id: true },
    })
    if (!cooperation) throw new Error('NOT_FOUND')
    const involved = await involvedUnitIds(input.cooperationId)
    const involvedMessage = involvedUnitMessage('kegiatan', involved, input.organizationalUnitId)
    if (involvedMessage) throw new Error(involvedMessage)
    if (!input.activityName?.trim() || !input.activityType?.trim()) {
      throw new Error('Jenis dan nama kegiatan wajib diisi')
    }
    const row = await prisma.cooperationActivity.create({
      data: {
        cooperationId: input.cooperationId,
        organizationalUnitId: input.organizationalUnitId,
        activityType: input.activityType.trim(),
        activityName: input.activityName.trim(),
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        implementationPeriod: input.implementationPeriod || undefined,
        description: input.description || undefined,
        notes: input.notes || undefined,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'activity.create',
      entityType: 'CooperationActivity',
      entityId: row.id,
      newValue: row,
    })
    revalidatePath('/')
    return row
  })
}

export async function updateActivity(
  id: string,
  input: Partial<ActivityInput> & { status?: 'ONGOING' | 'COMPLETED' | 'CANCELLED' },
) {
  return safe(async () => {
    const scope = await requireScope()
    const { existing } = await writableActivity(id, scope)
    const row = await prisma.cooperationActivity.update({
      where: { id },
      data: {
        activityType: input.activityType?.trim() || undefined,
        activityName: input.activityName?.trim() || undefined,
        startDate: input.startDate ? new Date(input.startDate) : undefined,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
        implementationPeriod: input.implementationPeriod,
        description: input.description,
        notes: input.notes,
        status: input.status,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'activity.update',
      entityType: 'CooperationActivity',
      entityId: id,
      oldValue: existing,
      newValue: row,
    })
    return row
  })
}

export async function addParticipant(input: ParticipantInput) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
    const ids = await scopedOrganizationalUnitIds(scope)
    const activity = await prisma.cooperationActivity.findUnique({
      where: { id: input.activityId },
      select: { id: true, organizationalUnitId: true, cooperationId: true },
    })
    if (!activity) throw new Error('NOT_FOUND')
    if (
      ids &&
      (!ids.includes(activity.organizationalUnitId) ||
        !ids.includes(input.organizationalUnitId))
    ) {
      throw new Error('FORBIDDEN_SCOPE')
    }
    const involved = await involvedUnitIds(activity.cooperationId)
    const involvedMessage = involvedUnitMessage('peserta', involved, input.organizationalUnitId)
    if (involvedMessage) throw new Error(involvedMessage)
    if (!input.name?.trim() || !input.identityNumber?.trim()) {
      throw new Error('Nama dan nomor identitas wajib diisi')
    }
    const participant = await prisma.activityParticipant.create({
      data: {
        activityId: input.activityId,
        organizationalUnitId: input.organizationalUnitId,
        name: input.name.trim(),
        identityNumber: input.identityNumber.trim(),
        identityType: input.identityType,
        participantType: input.participantType,
        notes: input.notes,
      },
    })
    await writeAuditLog({
      userId: scope.userId,
      action: 'participant.add',
      entityType: 'ActivityParticipant',
      entityId: participant.id,
      newValue: participant,
    })
    return participant
  })
}

export async function removeParticipant(id: string) {
  return safe(async () => {
    const scope = await requireScope()
    if (!canInputCooperation(String(scope.role))) throw new Error('FORBIDDEN')
    const participant = await prisma.activityParticipant.findUnique({ where: { id } })
    if (!participant) throw new Error('NOT_FOUND')
    const ids = await scopedOrganizationalUnitIds(scope)
    if (ids && !ids.includes(participant.organizationalUnitId)) {
      throw new Error('FORBIDDEN_SCOPE')
    }
    await prisma.activityParticipant.delete({ where: { id } })
    await writeAuditLog({
      userId: scope.userId,
      action: 'participant.remove',
      entityType: 'ActivityParticipant',
      entityId: id,
      oldValue: participant,
    })
  })
}
