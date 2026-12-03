import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { stockItemUpdateSchema } from '@/lib/validations-resources'
import { requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'

type RouteContext = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    const existing = await prisma.stockItem.findFirst({ where: { id, schoolId } })
    if (!existing) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

    const parsed = stockItemUpdateSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const payload = parsed.data

    const item = await prisma.stockItem.update({
      where: { id },
      data: {
        name: payload.name,
        category: payload.category,
        unit: payload.unit,
        reorderLevel: payload.reorderLevel,
        unitCost: payload.unitCost,
        supplier: payload.supplier,
        notes: payload.notes,
      },
    })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'stock_item',
      resourceId: id,
      action: 'update',
      summary: `Stock item ${item.name} updated`,
      metadata: {
        before: { name: existing.name, reorderLevel: existing.reorderLevel, unit: existing.unit },
        after: { name: item.name, reorderLevel: item.reorderLevel, unit: item.unit },
      },
    })

    return NextResponse.json({ item })
  } catch (error) {
    console.error('Error updating stock item:', error)
    return NextResponse.json({ error: 'Failed to update stock item' }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    const existing = await prisma.stockItem.findFirst({ where: { id, schoolId } })
    if (!existing) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

    await prisma.stockItem.delete({ where: { id } })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'stock_item',
      resourceId: id,
      action: 'delete',
      summary: `Stock item ${existing.name} deleted`,
      metadata: { name: existing.name, quantity: existing.quantity, category: existing.category },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting stock item:', error)
    return NextResponse.json({ error: 'Failed to delete stock item' }, { status: 500 })
  }
}
