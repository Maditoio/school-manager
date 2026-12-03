import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assetSchema } from '@/lib/validations-resources'
import { personName, requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId } = guard.ctx
    const { id } = await params

    const asset = await prisma.asset.findFirst({ where: { id, schoolId } })
    if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 })

    const history = await prisma.schoolAuditLog.findMany({
      where: { schoolId, resourceType: 'asset', resourceId: id },
      include: { actor: { select: { firstName: true, lastName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })

    return NextResponse.json({
      asset,
      history: history.map((entry) => ({
        id: entry.id,
        action: entry.action,
        summary: entry.summary,
        createdAt: entry.createdAt,
        actorName: personName(entry.actor) || 'System',
      })),
    })
  } catch (error) {
    console.error('Error fetching asset:', error)
    return NextResponse.json({ error: 'Failed to fetch asset' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    const existing = await prisma.asset.findFirst({ where: { id, schoolId } })
    if (!existing) return NextResponse.json({ error: 'Asset not found' }, { status: 404 })

    const parsed = assetSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const payload = parsed.data

    const nextTag = payload.assetTag?.trim() || existing.assetTag
    if (nextTag !== existing.assetTag) {
      const clash = await prisma.asset.findUnique({
        where: { schoolId_assetTag: { schoolId, assetTag: nextTag } },
        select: { id: true },
      })
      if (clash) {
        return NextResponse.json({ error: `Asset tag ${nextTag} is already in use` }, { status: 409 })
      }
    }

    const asset = await prisma.asset.update({
      where: { id },
      data: {
        assetTag: nextTag,
        name: payload.name,
        category: payload.category,
        location: payload.location,
        purchaseDate: payload.purchaseDate ? new Date(payload.purchaseDate) : null,
        cost: payload.cost,
        status: payload.status,
        serialNumber: payload.serialNumber,
        supplier: payload.supplier,
        notes: payload.notes,
        updatedById: userId,
      },
    })

    const statusChanged = existing.status !== asset.status
    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'asset',
      resourceId: asset.id,
      action: statusChanged ? 'status_change' : 'update',
      summary: statusChanged
        ? `Status changed from ${existing.status} to ${asset.status}`
        : `Asset ${asset.assetTag} updated`,
      metadata: {
        before: { status: existing.status, location: existing.location, cost: existing.cost, name: existing.name },
        after: { status: asset.status, location: asset.location, cost: asset.cost, name: asset.name },
      },
    })

    return NextResponse.json({ asset })
  } catch (error) {
    console.error('Error updating asset:', error)
    return NextResponse.json({ error: 'Failed to update asset' }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    const existing = await prisma.asset.findFirst({ where: { id, schoolId } })
    if (!existing) return NextResponse.json({ error: 'Asset not found' }, { status: 404 })

    await prisma.asset.delete({ where: { id } })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'asset',
      resourceId: id,
      action: 'delete',
      summary: `Asset ${existing.assetTag} (${existing.name}) deleted`,
      metadata: {
        assetTag: existing.assetTag,
        name: existing.name,
        category: existing.category,
        cost: existing.cost,
        status: existing.status,
      },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting asset:', error)
    return NextResponse.json({ error: 'Failed to delete asset' }, { status: 500 })
  }
}
