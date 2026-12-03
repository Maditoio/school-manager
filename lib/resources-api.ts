import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { hasRole } from '@/lib/auth-utils'

/**
 * Shared guard for the "Resources" modules (assets, stock, library).
 * Only school admins and deputy admins may use them.
 */
export type ResourceContext = {
  schoolId: string
  userId: string
  schoolName: string
}

export async function requireResourceAdmin(): Promise<
  { ok: true; ctx: ResourceContext } | { ok: false; response: NextResponse }
> {
  const session = await auth()

  if (!session?.user) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  if (!hasRole(session.user.role, ['SCHOOL_ADMIN', 'DEPUTY_ADMIN'])) {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }

  let schoolId = session.user.schoolId || null
  let userId = session.user.id || null

  if ((!schoolId || !userId) && session.user.email) {
    const user = await prisma.user.findUnique({
      where: { email: session.user.email.toLowerCase() },
      select: { id: true, schoolId: true },
    })
    schoolId = schoolId || user?.schoolId || null
    userId = userId || user?.id || null
  }

  if (!schoolId || !userId) {
    return { ok: false, response: NextResponse.json({ error: 'School ID required' }, { status: 400 }) }
  }

  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { name: true } })

  return { ok: true, ctx: { schoolId, userId, schoolName: school?.name || '' } }
}

export async function writeResourceAudit(params: {
  schoolId: string
  actorId: string
  resourceType: 'asset' | 'stock_item' | 'book' | 'book_loan'
  resourceId: string
  action: string
  summary: string
  metadata?: Prisma.InputJsonValue
  db?: Prisma.TransactionClient
}) {
  const db = params.db ?? prisma
  await db.schoolAuditLog.create({
    data: {
      schoolId: params.schoolId,
      actorId: params.actorId,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      action: params.action,
      summary: params.summary,
      metadata: params.metadata ?? undefined,
    },
  })
}

export function validationError(issues: unknown) {
  return NextResponse.json({ error: issues }, { status: 400 })
}

export function personName(user: { firstName: string | null; lastName: string | null; email?: string | null } | null | undefined) {
  if (!user) return null
  return `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || null
}
