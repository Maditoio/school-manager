import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { stockItemSchema } from '@/lib/validations-resources'
import { stockHealth } from '@/lib/stock'
import { requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'

export async function GET() {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, schoolName } = guard.ctx

    const items = await prisma.stockItem.findMany({
      where: { schoolId },
      orderBy: [{ name: 'asc' }],
    })

    const withHealth = items.map((item) => ({
      ...item,
      health: stockHealth(item.quantity, item.reorderLevel),
    }))

    const summary = {
      total: withHealth.length,
      healthy: withHealth.filter((i) => i.health === 'HEALTHY').length,
      low: withHealth.filter((i) => i.health === 'LOW').length,
      out: withHealth.filter((i) => i.health === 'OUT').length,
    }

    return NextResponse.json({ items: withHealth, summary, schoolName })
  } catch (error) {
    console.error('Error fetching inventory:', error)
    return NextResponse.json({ error: 'Failed to fetch inventory' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx

    const parsed = stockItemSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const payload = parsed.data

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.stockItem.create({
        data: {
          schoolId,
          name: payload.name,
          category: payload.category,
          unit: payload.unit,
          quantity: payload.quantity,
          reorderLevel: payload.reorderLevel,
          unitCost: payload.unitCost,
          supplier: payload.supplier,
          notes: payload.notes,
          createdById: userId,
        },
      })

      if (payload.quantity > 0) {
        await tx.stockMovement.create({
          data: {
            schoolId,
            itemId: created.id,
            type: 'INITIAL',
            quantityChange: payload.quantity,
            balanceAfter: payload.quantity,
            note: 'Opening stock',
            actorId: userId,
          },
        })
      }
      return created
    })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'stock_item',
      resourceId: item.id,
      action: 'create',
      summary: `Stock item ${item.name} added`,
      metadata: { quantity: item.quantity, reorderLevel: item.reorderLevel },
    })

    return NextResponse.json({ item }, { status: 201 })
  } catch (error) {
    console.error('Error creating stock item:', error)
    return NextResponse.json({ error: 'Failed to create stock item' }, { status: 500 })
  }
}
