import { NextResponse } from 'next/server'
import { requireScope } from '@/lib/rbac'
import { safe } from '@/lib/error-message'
import { saveActivityDocument, saveCooperationDocument } from '@/lib/documents'

// Field activityId = dokumen kegiatan; selain itu dokumen kerja sama.
export async function POST(request: Request) {
  const result = await safe(async () => {
    const scope = await requireScope()
    const formData = await request.formData()
    return formData.get('activityId')
      ? saveActivityDocument(scope, formData)
      : saveCooperationDocument(scope, formData)
  })
  return NextResponse.json(result, { status: result.ok ? 200 : 400 })
}
